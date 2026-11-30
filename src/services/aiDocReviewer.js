const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execSync, spawn } = require('child_process');
const storage = require('./storage');
const paths = require('./paths');
const { GoogleGenAI } = require('@google/genai');
const docxMasterStyler = require('./docxMasterStyler');

const WORK_DIR = paths.getWorkspaceDir();

function getGdriveExecutable() {
  const config = storage.loadConfig();
  if (config.gdriveCliPath && fs.existsSync(config.gdriveCliPath)) {
    return config.gdriveCliPath;
  }
  const home = os.homedir();
  const binDir = path.join(home, '.gemini', 'antigravity', 'plugin_data', 'gdrive', 'bin');
  try {
    if (fs.existsSync(binDir)) {
      const files = fs.readdirSync(binDir).filter(f => f.startsWith('gdrive') && f.endsWith('.exe'));
      if (files.length > 0) {
        files.sort().reverse();
        return path.join(binDir, files[0]);
      }
    }
  } catch (e) {}
  const cmd = path.join(home, '.gemini', 'antigravity', 'bin', 'gdrive.cmd');
  if (fs.existsSync(cmd)) return cmd;
  return 'gdrive';
}

const NOTIFY_SCRIPT = path.join(WORK_DIR, 'notify.ps1');
const PENGUIN_IMG = path.join(WORK_DIR, 'penguin.jpg');
const OPEN_WORD_SCRIPT = paths.getBundledPath('scripts', 'open_word_doc.ps1');
const SAFE_CLOSE_SCRIPT = paths.getBundledPath('scripts', 'safe_close_word.ps1');
const CACHE_FILE = path.join(WORK_DIR, 'reviewed_paragraphs_cache.json');

// Active and verified Gemini models in order of speed and quota resilience
const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite',
  'gemini-3.7-flash'
];

function getDocPath() {
  const config = storage.loadConfig();
  if (config.currentDocPath && fs.existsSync(config.currentDocPath)) {
    return config.currentDocPath;
  }
  if (config.lastModifiedDocPath && fs.existsSync(config.lastModifiedDocPath)) {
    return config.lastModifiedDocPath;
  }
  return '';
}

function normalizeText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function computeHash(text) {
  return crypto.createHash('sha256').update(normalizeText(text)).digest('hex');
}

function getDocCacheKey(docPath) {
  return path.resolve(docPath || '').toLowerCase();
}

function loadReviewedCache() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const raw = fs.readFileSync(CACHE_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed.byDoc) parsed.byDoc = {};
      return parsed;
    }
  } catch (e) {
    console.warn('[AI Doc Reviewer] Impossibile caricare cache revisione:', e.message);
  }
  return { reviewedHashes: {}, byDoc: {} };
}

function getDocHashesMap(cache, docPath) {
  const key = getDocCacheKey(docPath);
  if (!cache.byDoc) cache.byDoc = {};
  if (!cache.byDoc[key]) {
    if (cache.reviewedHashes && Object.keys(cache.reviewedHashes).length > 0 && key.includes('penale')) {
      cache.byDoc[key] = { ...cache.reviewedHashes };
    } else {
      cache.byDoc[key] = {};
    }
  }
  return cache.byDoc[key];
}

function saveReviewedCache(cache) {
  try {
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8');
  } catch (e) {
    console.warn('[AI Doc Reviewer] Impossibile salvare cache revisione:', e.message);
  }
}

/**
 * Safely saves and closes Word, then waits for the file lock to release
 */
async function ensureWordClosedAndUnlocked(docPath) {
  console.log('[AI Doc Reviewer] Chiusura sicura di Word e sblocco file...');
  try {
    if (fs.existsSync(SAFE_CLOSE_SCRIPT)) {
      execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${SAFE_CLOSE_SCRIPT}"`, { encoding: 'utf8' });
    } else {
      execSync('powershell -Command "Get-Process WINWORD -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue"');
    }
  } catch (e) {}

  for (let i = 0; i < 15; i++) {
    try {
      const fd = fs.openSync(docPath, 'r+');
      fs.closeSync(fd);
      console.log('[AI Doc Reviewer] File Word accessibile e sbloccato.');
      return true;
    } catch (e) {
      await new Promise(r => setTimeout(r, 400));
    }
  }
  return false;
}

/**
 * Reviews a batch of paragraphs using Gemini with Master Impaginato (Istologia / Diritto Internazionale) rules
 */
async function reviewBatchWithAI(ai, batch, docTitle) {
  const config = storage.loadConfig();
  const authorName = config.userName || 'autore';
  const prompt = `
Sei il massimo tutor accademico e curatore editoriale universitario.
Stai revisionando una sezione del documento: "${docTitle}".

DEVI CORREGGERE E VALORIZZARE METICOLOSAMENTE:
1. ORTOGRAFIA, PUNTEGGIATURA E REFUSI DI BATTITURA: correggi qualsiasi refuso, spazio mancante o apostrofo errato (es. "consentando" -> "consentendo", "relativee" -> "relative", "L'art.14" -> "L'art. 14", "art.59" -> "art. 59", "Un'ulteriore sbarramento" -> "Un ulteriore sbarramento").
2. ERRORI SEMANTICI E LESSICALI: correggi vocaboli scambiati per assonanza o fretta che non hanno senso nel contesto giuridico, scientifico o umanistico della frase.
3. SINTASSI E FLUIDITÀ: separa parole unite per errore, sistema concordanze verbali e punteggiatura senza mai tagliare, riassumere o alterare i concetti scritti da ${authorName}.
4. RIGORE TERMINOLOGICO: garantisci precisione assoluta nella terminologia tecnica della materia trattata nel documento (es. diritto, medicina, biologia, ingegneria, economia o discipline umanistiche).
5. GRASSETTI CONTESTUALI (**...**) E CORSIVI (*...*):
   - Racchiudi tra **doppi asterischi** i nuclei concettuali, gli istituti chiave, i requisiti, le *ratio*, gli articoli di legge/trattati, gli organi o i meccanismi tecnici salienti del paragrafo. NON mettere in grassetto intere frasi lunghe, ma i concetti portanti che guidano l'occhio nello studio.
   - Racchiudi tra *singoli asterischi* i latinismi e brocardi (*in malam partem*, *in bonam partem*, *ne bis in idem*, *ius cogens*, *erga omnes*, *inter partes*, *ratio*), i nomi di sentenze o termini tecnici/specie in latino.
6. LAYOUT EDITORIALE "MASTER IMPAGINATO" (stile editoriale premium):
   Assegna il campo "styleType" SOLO quando il paragrafo rientra in uno di questi ruoli strutturali o box di evidenza:
   - "level1_banner": titoli di Capitoli, Parti o Sezioni principali (es. "CAPITOLO IV", "PARTE PRIMA", "SEZIONE II", "INTRODUZIONE").
   - "level2_heading": titoli di paragrafi principali numerati (es. "1. Titolo principale", "2. Secondo argomento").
   - "level3_subheading": sottoparagrafi brevi autonomi (es. "2.1 Premessa", "3.1.1 Ambito applicativo").
   - "callout_key": box azzurro con barra laterale blu reale per **definizioni cardine, enunciati fondamentali, principi generali o regole auree** (usalo con misura solo sui passaggi davvero centrali).
   - "callout_note": box verde smeraldo per **pronunce giurisprudenziali rilevanti, casi clinici/pratici, esempi applicativi o note metodologiche**.
   - "callout_important": box ambra per **eccezioni tassative, deroghe importanti, divieti assoluti o avvertenze critiche d'esame**.
   - Lascia "styleType": null per tutti i normali paragrafi discorsivi o punti elenco.

REGOLE DI INTEGRITÀ ASSOLUTA:
- Non riassumere, non eliminare frasi e non aggiungere commenti esterni: preserva al 100% i contenuti originali.
- Restituisci i paragrafi in cui hai corretto errori, inserito grassetti/corsivi o assegnato uno "styleType".

PARAGRAFI DA REVISIONARE:
${JSON.stringify(batch, null, 2)}

Rispondi ESCLUSIVAMENTE in JSON valido:
{
  "corrections": [
    {
      "index": 819,
      "original": "testo originale",
      "corrected": "testo corretto con **grassetti** e *corsivi*",
      "styleType": "callout_key",
      "reason": "breve spiegazione della correzione o del box applicato"
    }
  ]
}
`;

  let lastError = null;
  for (const model of GEMINI_MODELS) {
    try {
      const resp = await ai.models.generateContent({
        model: model,
        contents: prompt,
        config: { responseMimeType: 'application/json' }
      });
      const text = typeof resp.text === 'function' ? resp.text() : resp.text;
      const parsed = JSON.parse(text);
      return parsed.corrections || [];
    } catch (err) {
      lastError = err;
      console.warn(`[AI Doc Reviewer] Modello ${model} non disponibile o errore: ${err.message}. Tento modello successivo...`);
    }
  }

  console.error('[AI Doc Reviewer] Tutti i modelli Gemini hanno fallito per il batch corrente:', lastError ? lastError.message : 'Unknown');
  return [];
}

/**
 * Reviews paragraphs concurrently in chunks to minimize total waiting time
 */
async function reviewParagraphsConcurrently(ai, paragraphs, docTitle, batchSize = 40, concurrency = 4) {
  const batches = [];
  for (let i = 0; i < paragraphs.length; i += batchSize) {
    batches.push(paragraphs.slice(i, i + batchSize));
  }

  const allCorrections = [];
  for (let i = 0; i < batches.length; i += concurrency) {
    const chunk = batches.slice(i, i + concurrency);
    const chunkResults = await Promise.all(chunk.map((b, idx) => {
      const bNum = i + idx + 1;
      console.log(`[AI Doc Reviewer] Revisione batch ${bNum}/${batches.length} (${b.length} paragrafi)...`);
      return reviewBatchWithAI(ai, b, docTitle);
    }));

    chunkResults.forEach(res => {
      if (res && res.length > 0) allCorrections.push(...res);
    });

    if (i + concurrency < batches.length) {
      await new Promise(r => setTimeout(r, 250));
    }
  }

  return allCorrections;
}

/**
 * Syncs Word document with Google Docs asynchronously in background without blocking UI or Word reopen
 */
function syncGoogleDriveInBackground(docPath) {
  const gdriveExe = getGdriveExecutable();
  if (!fs.existsSync(gdriveExe)) return;
  const tempCopy = path.join(WORK_DIR, 'sync_temp_manual.docx');
  try {
    fs.copyFileSync(docPath, tempCopy);
  } catch (e) {
    console.warn('[AI Doc Reviewer] Errore copia file per sync Google Drive:', e.message);
    return;
  }

  try {
    console.log('[AI Doc Reviewer] Controllo o creazione Google Doc per sincronizzazione...');
    const studyDocs = require('./studyDocs');
    const gDoc = studyDocs.findOrCreateGoogleDoc(docPath);
    const targetGoogleDocId = gDoc && gDoc.id ? gDoc.id : null;
    if (!targetGoogleDocId) {
      console.log('[AI Doc Reviewer] Sync Google Docs non configurato o file non trovato, salto sync cloud.');
      return;
    }

    console.log(`[AI Doc Reviewer] Avvio sincronizzazione Google Docs in background su ID: ${targetGoogleDocId}...`);
    const child = spawn(gdriveExe, [
      'mutate', 'update', targetGoogleDocId, tempCopy,
      '--mime-type', 'application/vnd.google-apps.document'
    ], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    child.unref();

    const timer = setTimeout(() => {
      try {
        if (fs.existsSync(tempCopy)) fs.unlinkSync(tempCopy);
      } catch (e) {}
    }, 45000);
    if (timer.unref) timer.unref();
  } catch (e) {
    console.warn('[AI Doc Reviewer] Avviso lancio sync Google Docs background:', e.message);
  }
}

function reopenWordDocument(docPath) {
  try {
    const launchExe = path.join(WORK_DIR, 'LaunchWord.exe');
    if (fs.existsSync(OPEN_WORD_SCRIPT)) {
      execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${OPEN_WORD_SCRIPT}" -DocPath "${docPath}"`, { encoding: 'utf8' });
      console.log('[AI Doc Reviewer] Word riaperto e massimizzato in primo piano:', docPath);
      return;
    }
    if (fs.existsSync(launchExe)) {
      const child = spawn(launchExe, [docPath], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
      return;
    }
    execSync(`powershell -NoProfile -Command "Start-Process '${docPath.replace(/'/g, "''")}'"`);
  } catch (e) {
    console.warn('[AI Doc Reviewer] Avviso riapertura Word:', e.message);
  }
}

/**
 * Executes Differential/Incremental AI Review + Full-Document "Master Impaginato" Layout Restyling
 * (Istologia & Diritto Internazionale editorial design system)
 */
async function performDocReview(options = {}) {
  const forceFull = options && options.forceFull === true;
  const docPath = getDocPath();
  if (!fs.existsSync(docPath)) {
    throw new Error(`File Word non trovato: ${docPath}`);
  }

  const config = storage.loadConfig();
  if (!config.geminiApiKey || !config.geminiApiKey.trim()) {
    throw new Error('API Key di Gemini non configurata nelle impostazioni di EVE.');
  }

  const docTitle = path.basename(docPath).replace(/\.docx?$/i, '').trim();
  console.log(`[AI Doc Reviewer] Inizio revisione ${forceFull ? 'COMPLETA' : 'INCREMENTALE'} + Layout Master Impaginato su:`, docPath);

  // 1. Chiudi Word in sicurezza e attendi sblocco
  const unlocked = await ensureWordClosedAndUnlocked(docPath);
  if (!unlocked) {
    throw new Error('Impossibile accedere al file Word: risulta ancora bloccato da un processo in esecuzione.');
  }

  // 2. Crea Backup di sicurezza
  const safeBase = docTitle.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 35) || 'Doc';
  const backupPath = path.join(WORK_DIR, `${safeBase}_backup_before_review_${Date.now()}.docx`);
  fs.copyFileSync(docPath, backupPath);
  console.log('[AI Doc Reviewer] Backup di sicurezza creato in:', backupPath);

  // 3. Estrai dinamicamente i paragrafi del corpo (funziona su QUALSIASI file .docx!)
  const extractedInfo = docxMasterStyler.extractBodyParagraphsFromDocx(docPath, WORK_DIR);
  const allParagraphs = extractedInfo.paragraphs || [];

  if (allParagraphs.length === 0) {
    console.log('[AI Doc Reviewer] Nessun paragrafo di testo trovato nel documento.');
    reopenWordDocument(docPath);
    return { success: true, count: 0, corrections: [], message: 'Nessun testo trovato nel documento da revisionare.' };
  }

  // 4. Rilevamento differenziale per documento: individua SOLO i paragrafi nuovi o modificati
  const cache = loadReviewedCache();
  const docHashes = getDocHashesMap(cache, docPath);
  const unreviewedParagraphs = [];

  for (const p of allParagraphs) {
    const hash = computeHash(p.text);
    if (!forceFull && docHashes[hash]) {
      continue;
    }
    unreviewedParagraphs.push(p);
  }

  console.log(`[AI Doc Reviewer] Totale paragrafi corpo: ${allParagraphs.length}. Nuovi/modificati da revisionare con AI: ${unreviewedParagraphs.length}.`);

  const allCorrections = [];
  if (unreviewedParagraphs.length > 0) {
    const ai = new GoogleGenAI({ apiKey: config.geminiApiKey.trim() });
    const corrections = await reviewParagraphsConcurrently(ai, unreviewedParagraphs, docTitle, 40, 4);
    if (corrections && corrections.length > 0) {
      allCorrections.push(...corrections);
    }

    const correctedMap = new Map();
    for (const c of allCorrections) {
      if (c && typeof c.index === 'number' && c.corrected) {
        correctedMap.set(c.index, c.corrected);
      }
    }

    for (const p of unreviewedParagraphs) {
      if (correctedMap.has(p.index)) {
        const cleanText = String(correctedMap.get(p.index)).replace(/\*\*/g, '').replace(/\*/g, '');
        docHashes[computeHash(cleanText)] = true;
      } else {
        docHashes[computeHash(p.text)] = true;
      }
    }
    cache.lastUpdated = Date.now();
    saveReviewedCache(cache);
  } else {
    console.log('[AI Doc Reviewer] Nessun testo nuovo per Gemini: applico direttamente il layout Master Impaginato e sync indice!');
  }

  // 5. Applica correzioni AI + Layout Editoriale "Master Impaginato" (stile Istologia / Diritto Internazionale) + Sync Indice
  const layoutResult = docxMasterStyler.applyCorrectionsAndMasterLayout(docPath, allCorrections, WORK_DIR);
  console.log('[AI Doc Reviewer] Layout Master Impaginato completato:', layoutResult.stats, 'Nuovi link indice:', layoutResult.newlyLinkedTocCount);

  // 6. Riapri SUBITO Word sul documento attivo e massimizzalo
  reopenWordDocument(docPath);

  // 7. Sincronizza su Google Drive IN BACKGROUND (asincrono / non bloccante)
  syncGoogleDriveInBackground(docPath);

  // 8. Notifica Desktop tramite Guido
  const styleCount = allCorrections.filter(c => c.styleType).length;
  const st = layoutResult.stats;
  try {
    const notifyMsg = unreviewedParagraphs.length > 0
      ? `Controllo e Layout Master completati! Revisionati ${unreviewedParagraphs.length} paragrafi (${allCorrections.length} correzioni/box) e impaginati ${st.banners} banner, ${st.h2} sezioni e ${st.callouts} callout!`
      : `Layout Master Impaginato applicato (${st.banners} banner, ${st.h2} sezioni, ${st.callouts} callout) e indice interattivo sincronizzato!`;
    if (fs.existsSync(NOTIFY_SCRIPT)) {
      execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${NOTIFY_SCRIPT}" -Title "EVE - Revisione & Layout Master" -Message "${notifyMsg.replace(/"/g, "'")}" -ImagePath "${PENGUIN_IMG}"`, { encoding: 'utf8' });
    } else {
      try {
        const { Notification } = require('electron');
        if (Notification.isSupported()) {
          new Notification({ title: 'EVE - Revisione & Layout Master', body: notifyMsg }).show();
        }
      } catch (ne) {}
    }
  } catch (e) {}

  const summary = allCorrections.slice(0, 35).map(c => `• Paragrafo ${c.index}${c.styleType ? ` [${c.styleType}]` : ''}: ${c.reason}`).join('\n') +
    (allCorrections.length > 35 ? `\n... e altre ${allCorrections.length - 35} correzioni/evidenziazioni applicate.` : '');

  return {
    success: true,
    newCount: unreviewedParagraphs.length,
    count: allCorrections.length,
    styleCount,
    layoutStats: st,
    corrections: allCorrections,
    summary,
    message: unreviewedParagraphs.length > 0
      ? `Revisione e Layout Master (stile Istologia / Diritto Internazionale) completati: esaminati ${unreviewedParagraphs.length} paragrafi nuovi, applicate ${allCorrections.length} correzioni, impaginati ${st.banners} banner, ${st.h2} titoli di sezione e ${st.callouts} box callout!`
      : `Layout Master Impaginato (stile Istologia / Diritto Internazionale) aggiornato sull'intero documento (${st.banners} banner, ${st.h2} sezioni, ${st.callouts} box callout) e indice sincronizzato!`
  };
}

module.exports = {
  performDocReview,
  getDocPath
};
