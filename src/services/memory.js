/**
 * EVE Dynamic & Episodic Memory Service
 * 
 * Provides:
 * 1. Conversational memory (multi-turn short-term dialogue buffer)
 * 2. Persistent semantic memory (facts, preferences, habits, updates to user profile)
 * 3. Autonomous learning engine (extracts and stores new knowledge from conversations)
 * 4. Transparent memory queries & forget commands
 */

const fs = require('fs');
const path = require('path');
const { GoogleGenAI } = require('@google/genai');
const paths = require('./paths');

function getMemoryPath() {
  return path.join(paths.getUserDataDir(), 'eve-memory.json');
}

class MemoryService {
  constructor() {
    this.memoryPath = getMemoryPath();
    this.data = this.loadMemory();
  }

  loadMemory() {
    try {
      const p = this.memoryPath;
      if (fs.existsSync(p)) {
        const raw = fs.readFileSync(p, 'utf8');
        const parsed = JSON.parse(raw);
        return {
          conversationHistory: Array.isArray(parsed.conversationHistory) ? parsed.conversationHistory : [],
          learnedFacts: Array.isArray(parsed.learnedFacts) ? parsed.learnedFacts : [],
          profileEnrichments: parsed.profileEnrichments || {}
        };
      }
    } catch (err) {
      console.warn('[Memory] Errore caricamento memoria da disco:', err.message);
    }

    return {
      conversationHistory: [],
      learnedFacts: [],
      profileEnrichments: {}
    };
  }

  saveMemory() {
    try {
      const p = this.memoryPath;
      const dir = path.dirname(p);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(p, JSON.stringify(this.data, null, 2), 'utf8');
      return true;
    } catch (err) {
      console.error('[Memory] Errore salvataggio memoria:', err.message);
      return false;
    }
  }

  // ==============================================================
  // 1. Cronologia Conversazionale a Breve Termine
  // ==============================================================

  addMessageToHistory(role, text) {
    if (!text || typeof text !== 'string') return;
    const cleanText = text.trim();
    if (!cleanText) return;

    this.data.conversationHistory.push({
      role: role === 'user' ? 'user' : 'assistant',
      text: cleanText,
      timestamp: new Date().toISOString()
    });

    // Mantieni gli ultimi 100 messaggi per una cronologia completa e ricca
    if (this.data.conversationHistory.length > 100) {
      this.data.conversationHistory = this.data.conversationHistory.slice(-100);
    }

    this.saveMemory();
  }

  getRecentHistory(limit = 100) {
    return this.data.conversationHistory.slice(-limit);
  }

  getFormattedHistory(limit = 6) {
    const recent = this.getRecentHistory(limit);
    if (!recent || recent.length === 0) return '';
    const cfg = require('./storage').loadConfig();
    const uName = cfg.userName || 'Utente';
    return recent
      .map(m => `${m.role === 'user' ? uName : 'EVE'}: "${m.text}"`)
      .join('\n');
  }

  clearHistory() {
    this.data.conversationHistory = [];
    this.saveMemory();
    return true;
  }

  // ==============================================================
  // 2. Fatti Appresi & Memoria a Lungo Termine
  // ==============================================================

  addFact(input) {
    if (!input) return null;
    let fact = typeof input === 'string' ? input : (input.fact && typeof input.fact === 'string' ? input.fact : (typeof input.fact === 'object' && input.fact && input.fact.fact ? input.fact.fact : null));
    let category = (input.category) || (typeof input.fact === 'object' && input.fact && input.fact.category ? input.fact.category : 'generale');
    let source = (input.source) || 'conversation';
    if (!fact || typeof fact !== 'string') return null;
    const cleanFact = fact.trim();
    if (cleanFact.length < 3) return null;

    // Controllo duplicati o fatti molto simili
    const lower = cleanFact.toLowerCase();
    const existing = this.data.learnedFacts.find(f => 
      f.fact.toLowerCase() === lower ||
      (lower.length > 15 && f.fact.toLowerCase().includes(lower)) ||
      (f.fact.length > 15 && lower.includes(f.fact.toLowerCase()))
    );

    if (existing) {
      // Aggiorna data dell'esistente
      existing.timestamp = new Date().toISOString();
      this.saveMemory();
      return existing;
    }

    const newFact = {
      id: 'mem_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      fact: cleanFact,
      category: category || 'generale',
      source: source || 'conversation',
      timestamp: new Date().toISOString()
    };

    this.data.learnedFacts.unshift(newFact);

    // Limita a max 150 ricordi a lungo termine
    if (this.data.learnedFacts.length > 150) {
      this.data.learnedFacts = this.data.learnedFacts.slice(0, 150);
    }

    this.saveMemory();
    console.log(`[Memory] Nuovo fatto appreso con successo [${category}]: "${cleanFact}"`);
    return newFact;
  }

  deleteFact(queryOrId) {
    if (!queryOrId) return false;
    const q = (queryOrId || '').toLowerCase().trim();

    // Se è un ID esatto
    let target = this.data.learnedFacts.find(f => f.id === queryOrId);

    // Altrimenti cerchiamo per corrispondenza di testo
    if (!target) {
      target = this.data.learnedFacts.find(f => {
        const factLower = f.fact.toLowerCase();
        if (factLower.includes(q) || q.includes(factLower)) return true;

        // Token matching su parole significative (>3 caratteri)
        const stopWords = new Set(['che', 'per', 'con', 'del', 'della', 'delle', 'dei', 'degli', 'dal', 'dalla', 'nel', 'nella', 'mio', 'mia', 'miei', 'mie', 'tuo', 'tua', 'ha', 'hanno', 'era', 'sono', 'stato']);
        const qWords = q.split(/\s+/).filter(w => w.length > 3 && !stopWords.has(w));
        if (qWords.length > 0) {
          const matchCount = qWords.filter(w => factLower.includes(w)).length;
          if (matchCount / qWords.length >= 0.6) return true;
        }
        return false;
      });
    }

    if (target) {
      this.data.learnedFacts = this.data.learnedFacts.filter(f => f.id !== target.id);
      this.saveMemory();
      console.log(`[Memory] Ricordo eliminato: "${target.fact}"`);
      return true;
    }

    return false;
  }

  clearAllFacts() {
    this.data.learnedFacts = [];
    this.data.profileEnrichments = {};
    this.saveMemory();
    return true;
  }

  getAllFacts() {
    return this.data.learnedFacts || [];
  }

  /**
   * Restituisce un blocco formattato per i prompt di Gemini e del briefing mattutino
   */
  getLearnedContextPrompt() {
    const facts = this.getAllFacts();
    if (!facts || facts.length === 0) {
      return '';
    }

    const categoriesMap = {
      'lavoro': '💼 Lavoro & Turni',
      'studio_universita': '🎓 Università & Studi',
      'preferenze_gusti': '⭐ Preferenze & Abitudini',
      'relazioni_persone': '👥 Persone & Relazioni',
      'progetti_tech': '💻 Progetti Tech & Passioni',
      'generale': '📌 Cose da ricordare'
    };

    const grouped = {};
    for (const item of facts.slice(0, 25)) { // I 25 fatti più recenti/rilevanti
      const cat = categoriesMap[item.category] || '📌 Note e ricordi';
      if (!grouped[cat]) grouped[cat] = [];
      grouped[cat].push(item.fact);
    }

    let out = '\nMEMORIA DINAMICA APPRESA DA EVE (AGGIORNAMENTI RECENTI SULL\'UTENTE):\n';
    for (const [catName, list] of Object.entries(grouped)) {
      out += `${catName}:\n` + list.map(f => `  • ${f}`).join('\n') + '\n';
    }
    return out;
  }

  // ==============================================================
  // 3. Comandi Vocali / Chat per la Memoria
  // ==============================================================

  /**
   * Riconosce comandi espliciti di memorizzazione ("ricordati che...", "tieni a mente che...")
   */
  isExplicitRememberRequest(msg) {
    const lower = (msg || '').toLowerCase().trim();
    return /^(?:eve[,\s]+)?(?:ti\s+prego\s+di\s+)?(?:ricordati|ricorda|tieni\s+a\s+mente|memorizza|impara|non\s+dimenticare|ti\s+volevo\s+dire\s+che|segna\s+nella\s+tua\s+memoria|aggiorna\s+la\s+tua\s+memoria|aggiorna\s+il\s+mio\s+profilo)(?:\s+che|\s+di|\s*:)?\s+/i.test(lower);
  }

  extractExplicitFact(msg) {
    let fact = msg
      .replace(/^(?:ciao\s+)?(?:eve[,\s]+)?/i, '')
      .replace(/^(?:ti\s+prego\s+di\s+)?(?:ricordati|ricorda|tieni\s+a\s+mente|memorizza|impara|non\s+dimenticare|ti\s+volevo\s+dire|segna\s+nella\s+tua\s+memoria|aggiorna\s+la\s+tua\s+memoria|aggiorna\s+il\s+mio\s+profilo)(?:\s+che|\s+di|\s*:)?\s*/i, '')
      .trim();

    // Rileva la categoria
    const lower = fact.toLowerCase();
    let category = 'generale';
    if (/(lavor|ufficio|turno|colleg|casa\s+carusio)/i.test(lower)) {
      category = 'lavoro';
    } else if (/(universit|esame|esami|studi|penale|prof|docente|voto|materia|lezione)/i.test(lower)) {
      category = 'studio_universita';
    } else if (/(piace|preferisc|adoro|odio|non\s+mi\s+piace|cibo|pizza|caff[eè]|mangiare|musica|canzone)/i.test(lower)) {
      category = 'preferenze_gusti';
    } else if (/(amico|amica|fidanzat|mamma|pap[aà]|fratello|sorella|ragazz|pia|famiglia)/i.test(lower)) {
      category = 'relazioni_persone';
    } else if (/(progett|app|video|codice|programma|react|electron|python|pc)/i.test(lower)) {
      category = 'progetti_tech';
    }

    return { fact, category };
  }

  /**
   * Riconosce domande sulla memoria ("cosa ti ricordi?", "cosa hai imparato?")
   */
  isMemoryQuery(msg) {
    const lower = (msg || '').toLowerCase().trim();
    return /(cosa\s+ti\s+ricordi|cosa\s+hai\s+imparato|quali\s+sono\s+i\s+tuoi\s+ricordi|mostrami\s+la\s+tua\s+memoria|cosa\s+sai\s+delle\s+nostre\s+chat|cosa\s+hai\s+memorizzato|la\s+tua\s+memoria|i\s+tuoi\s+ricordi\s+su\s+di\s+me)/i.test(lower);
  }

  /**
   * Riconosce richieste di cancellazione ricordo ("dimentica che...", "cancella il ricordo...")
   */
  isForgetMemoryRequest(msg) {
    const lower = (msg || '').toLowerCase().trim();
    return /(dimentica\s+che|dimenticati|cancella\s+il\s+ricordo|elimina\s+dalla\s+tua\s+memoria|cancella\s+dalla\s+memoria|scorda\s+che)/i.test(lower);
  }

  extractForgetQuery(msg) {
    return msg
      .replace(/^(?:ciao\s+)?(?:eve[,\s]+)?/i, '')
      .replace(/(?:dimentica\s+che|dimenticati\s+che|cancella\s+il\s+ricordo\s+su|cancella\s+il\s+ricordo\s+che|elimina\s+dalla\s+tua\s+memoria\s+che|cancella\s+dalla\s+memoria\s+che|scorda\s+che)\s*/i, '')
      .trim();
  }

  // ==============================================================
  // 4. Motore di Apprendimento Autonomo (Continuous Background Learner)
  // ==============================================================

  /**
   * Analizza automaticamente il turno di conversazione per scoprire fatti personali
   */
  async learnFromTurn({ userMessage, assistantReply, config = {} }) {
    if (!userMessage || userMessage.trim().length < 6) return null;
    const lower = userMessage.toLowerCase().trim();

    // Salta comandi operativi puri o frasi generiche che non contengono fatti personali
    if (
      /^(ok|va\s+bene|perfetto|grazie|ciao|buongiorno|buonasera|sì|si|no|esatto|dimmi|aiuto|controlla|apri\s+word|stop|avvia)\b/i.test(lower) ||
      /(che\s+ora|che\s+giorno|il\s+meteo|le\s+notizie|cerca\s+online|mandami\s+una\s+notifica|elimina|cancella)/i.test(lower)
    ) {
      return null;
    }

    // 1. Approccio con Gemini (se configurato e attivo)
    if (config.geminiApiKey && config.geminiApiKey.trim()) {
      try {
        const uName = (config.userName || 'Utente').trim();
        const ai = new GoogleGenAI({ apiKey: config.geminiApiKey.trim() });
        const extractPrompt = `
Sei l'analista di memoria personale di EVE per l'utente ${uName}.
Analizza il seguente messaggio di ${uName} in chat.
Messaggio: "${userMessage}"

Determina se ${uName} sta rivelando o aggiornando un'informazione PERSONALE o PREFERENZA durevole su di sé (es. abitudini, gusti, esami universitari, lavoro, amici/relazioni, hobby, novità della sua vita).
NON memorizzare domande passeggere (es. "che ore sono?", "come si fa X?"), saluti o commenti momentanei.

Rispondi ESCLUSIVAMENTE in formato JSON valido:
{
  "hasNewFact": true o false,
  "fact": "Sintesi chiara in italiano in terza persona (es: 'Preferisce il caffè amaro', 'Ha superato l'esame con 30', 'Nel weekend gioca a calcetto')",
  "category": "lavoro" | "studio_universita" | "preferenze_gusti" | "relazioni_persone" | "progetti_tech" | "generale"
}
`;

        const resp = await ai.models.generateContent({
          model: 'gemini-3.5-flash',
          contents: extractPrompt,
          config: { responseMimeType: 'application/json' }
        });

        const text = typeof resp.text === 'function' ? resp.text() : resp.text;
        const parsed = JSON.parse(text);

        if (parsed && parsed.hasNewFact && parsed.fact) {
          return this.addFact({
            fact: parsed.fact,
            category: parsed.category || 'generale',
            source: 'autonomous_ai'
          });
        }
      } catch (gemErr) {
        // Fallback al riconoscitore locale
      }
    }

    // 2. Riconoscitore semantico locale di riserva (Zero API)
    return this.extractLocalFactsHeuristic(userMessage);
  }

  /**
   * Riconoscitore euristico locale per messaggi personali spontanei
   */
  extractLocalFactsHeuristic(userMessage) {
    const lower = userMessage.toLowerCase().trim();

    // Pattern: "mi piace / preferisco / adoro..."
    const prefMatch = lower.match(/(?:a\s+me\s+)?(?:mi\s+piace|adoro|preferisco|vado\s+matto\s+per)\s+([^,\.\!\?]{3,60})/i);
    if (prefMatch) {
      const item = prefMatch[1].trim();
      return this.addFact({
        fact: `Gli piace/adora: ${item}`,
        category: 'preferenze_gusti',
        source: 'heuristic'
      });
    }

    // Pattern: "non mi piace / odio / detesto..."
    const hateMatch = lower.match(/(?:non\s+mi\s+piace|odio|detesto|non\s+sopporto)\s+([^,\.\!\?]{3,60})/i);
    if (hateMatch) {
      const item = hateMatch[1].trim();
      return this.addFact({
        fact: `Non gli piace/odia: ${item}`,
        category: 'preferenze_gusti',
        source: 'heuristic'
      });
    }

    // Pattern: "ho iniziato a / sto studiando / sto lavorando a..."
    const studyMatch = lower.match(/(?:sto\s+studiando|sto\s+preparando|ho\s+iniziato\s+a\s+studiare)\s+([^,\.\!\?]{3,60})/i);
    if (studyMatch) {
      const item = studyMatch[1].trim();
      return this.addFact({
        fact: `Sta studiando/preparando: ${item}`,
        category: 'studio_universita',
        source: 'heuristic'
      });
    }

    // Pattern: "ho superato l'esame / ho passato l'esame..."
    const examMatch = lower.match(/(?:ho\s+superato|ho\s+passato|ho\s+fatto)\s+l['’]esame\s+di\s+([^,\.\!\?]{3,50})/i);
    if (examMatch) {
      const item = examMatch[1].trim();
      return this.addFact({
        fact: `Ha superato l'esame di ${item}`,
        category: 'studio_universita',
        source: 'heuristic'
      });
    }

    return null;
  }
}

module.exports = new MemoryService();
