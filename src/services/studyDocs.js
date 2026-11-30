const fs = require('fs');
const os = require('os');
const path = require('path');
const { exec } = require('child_process');
const storage = require('./storage');
const paths = require('./paths');

const WORK_DIR = paths.getWorkspaceDir();
const LOG_FILE = path.join(WORK_DIR, 'sync.log');
const DEFAULT_DOC_PATH = '';
const GOOGLE_DOC_ID = '';
const GOOGLE_DOC_URL = '';

function getTodayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isPast0001Time(d = new Date()) {
  const hours = d.getHours();
  const minutes = d.getMinutes();
  return (hours > 0) || (hours === 0 && minutes >= 1);
}

/**
 * Controlla ed esegue il reset della sessione di studio alle 00:01 di ogni giorno,
 * oppure al primo avvio di EVE successivo alle 00:01.
 * Riavvia il contatore da 0 secondi e 0%.
 */
function checkAndPerformDailyReset(force = false) {
  const config = storage.loadConfig();
  const now = new Date();
  const todayKey = getTodayKey(now);
  const isPast = isPast0001Time(now);

  let hasChanged = false;

  if (!config.studySessions) {
    config.studySessions = {};
    hasChanged = true;
  }
  if (!config.currentSession) {
    config.currentSession = { isActive: false, startTime: null };
    hasChanged = true;
  }

  // Se c'era una sessione rimasta attiva da un giorno precedente, chiudila per evitare accumulo di ore
  if (config.currentSession.isActive && config.currentSession.startTime) {
    const sessionStartDate = getTodayKey(new Date(config.currentSession.startTime));
    if (sessionStartDate !== todayKey) {
      config.currentSession = { isActive: false, startTime: null };
      hasChanged = true;
      const stopScript = path.join(WORK_DIR, 'stop_all_background.ps1');
      if (fs.existsSync(stopScript)) {
        exec(`powershell -ExecutionPolicy Bypass -File "${stopScript}"`, () => {});
      }
    }
  }

  // Se forzato (es. timer 00:01) oppure se è passata l'ora 00:01 e non è ancora stato effettuato il reset per oggi:
  if (force || (isPast && config.lastStudyResetDate !== todayKey)) {
    console.log(`[EVE Study] Reset giornaliero studio alle 00:01 applicato per la data ${todayKey}.`);
    config.studySessions[todayKey] = 0;
    config.currentSession = { isActive: false, startTime: null };
    config.lastStudyResetDate = todayKey;
    hasChanged = true;

    const stopScript = path.join(WORK_DIR, 'stop_all_background.ps1');
    if (fs.existsSync(stopScript)) {
      exec(`powershell -ExecutionPolicy Bypass -File "${stopScript}"`, () => {});
    }

    storage.saveConfig(config);
    return true;
  }

  if (hasChanged) {
    storage.saveConfig(config);
  }

  return false;
}

function resetDailyStudySession(force = true) {
  return checkAndPerformDailyReset(force);
}

function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return '0m';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) {
    return `${h}h ${m}m`;
  }
  if (m > 0) {
    return `${m}m ${s}s`;
  }
  return `${s}s`;
}

function formatTimerClock(seconds) {
  if (!seconds || seconds <= 0) return '00:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (h > 0) {
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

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

function getActiveDocPath() {
  const config = storage.loadConfig();
  if (config.currentDocPath && fs.existsSync(config.currentDocPath)) {
    return config.currentDocPath;
  }
  if (config.lastModifiedDocPath && fs.existsSync(config.lastModifiedDocPath)) {
    return config.lastModifiedDocPath;
  }
  return '';
}

function getDocTitle(docPath) {
  if (!docPath) return 'Nessun documento selezionato';
  const base = path.basename(docPath);
  return base.replace(/\.docx?$/i, '');
}

/**
 * Searches for an existing Google Doc with the exact same name, or creates a new one by uploading
 */
function findOrCreateGoogleDoc(docPath) {
  if (!docPath || !fs.existsSync(docPath)) {
    return { id: null, url: null, created: false };
  }
  const gdriveExe = getGdriveExecutable();
  if (!gdriveExe || (path.isAbsolute(gdriveExe) && !fs.existsSync(gdriveExe))) {
    return { id: null, url: null, created: false };
  }

  const docTitle = getDocTitle(docPath);
  const { execFileSync } = require('child_process');

  try {
    const searchOut = execFileSync(gdriveExe, ['readonly', 'search', '--name-contains', docTitle, '--json'], { encoding: 'utf8' });
    const found = JSON.parse(searchOut || '[]');
    const exact = found.find(f => f.name.trim().toLowerCase() === docTitle.trim().toLowerCase() && f.mimeType === 'application/vnd.google-apps.document');
    if (exact) {
      return {
        id: exact.id,
        url: `https://docs.google.com/document/d/${exact.id}/edit`,
        created: false,
        name: exact.name
      };
    }
  } catch (err) {
    console.warn('[studyDocs] Errore ricerca Google Drive:', err.message);
  }

  // Se non esiste, crealo caricando il file Word locale formattato come Google Doc
  try {
    console.log(`[studyDocs] Documento "${docTitle}" non presente su Google Drive. Creazione nuovo Google Doc in corso...`);
    const uploadOut = execFileSync(gdriveExe, [
      'mutate', 'upload', docPath,
      '--mime-type', 'application/vnd.google-apps.document'
    ], { encoding: 'utf8' });

    let newDocId = null;
    let newDocName = docTitle;

    const idMatch = uploadOut.match(/ID:\s*([a-zA-Z0-9_-]+)/i);
    if (idMatch) {
      newDocId = idMatch[1];
    } else {
      try {
        const parsed = JSON.parse(uploadOut);
        newDocId = parsed.id;
        newDocName = parsed.name || docTitle;
      } catch (e) {}
    }

    if (newDocId) {
      console.log(`[studyDocs] Creato con successo nuovo Google Doc "${newDocName}" (ID: ${newDocId})`);
      return {
        id: newDocId,
        url: `https://docs.google.com/document/d/${newDocId}/edit`,
        created: true,
        name: newDocName
      };
    }
    return { id: null, url: null, created: false };
  } catch (upErr) {
    console.warn('[studyDocs] Google Drive CLI non disponibile o errore upload:', upErr.message);
    return { id: null, url: null, created: false };
  }
}

function getStatus() {
  checkAndPerformDailyReset();
  const config = storage.loadConfig();
  const activePath = getActiveDocPath();
  const fileExists = !!(activePath && fs.existsSync(activePath));
  const docTitle = getDocTitle(activePath);
  const todayKey = getTodayKey();

  if (!config.studySessions) config.studySessions = {};
  if (!config.currentSession) config.currentSession = { isActive: false, startTime: null };

  const savedTodaySeconds = config.studySessions[todayKey] || 0;
  let currentSessionSeconds = 0;
  const isStudyActive = !!config.currentSession.isActive;

  if (isStudyActive && config.currentSession.startTime) {
    currentSessionSeconds = Math.max(0, Math.round((Date.now() - config.currentSession.startTime) / 1000));
  }

  const totalTodaySeconds = savedTodaySeconds + currentSessionSeconds;
  const goalHours = config.studyGoalHours || 3;
  const goalSeconds = goalHours * 3600;
  const progressPercent = Math.min(100, Math.round((totalTodaySeconds / goalSeconds) * 100));

  // Drive sync status
  let lastSyncText = 'Nessuna sincronizzazione recente';
  let lastSyncTime = null;
  let isSyncOk = false;

  if (fs.existsSync(LOG_FILE)) {
    try {
      const content = fs.readFileSync(LOG_FILE, 'utf8');
      const lines = content.trim().split(/\r?\n/).filter(Boolean);
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (line.includes('SYNC OK')) {
          const match = line.match(/\[(.*?)\]/);
          lastSyncTime = match ? match[1] : '';
          lastSyncText = `Google Drive aggiornato (${lastSyncTime})`;
          isSyncOk = true;
          break;
        } else if (line.includes('Rilevato salvataggio')) {
          if (!lastSyncTime) {
            const match = line.match(/\[(.*?)\]/);
            lastSyncText = `Salvataggio rilevato (${match ? match[1] : ''})`;
          }
        }
      }
    } catch (e) {
      console.warn('Error reading sync.log:', e);
    }
  }

  // Google Doc URL correlato
  const gDoc = findOrCreateGoogleDoc(activePath);

  return {
    docPath: activePath,
    docTitle,
    docExists: fileExists,
    googleDocUrl: gDoc.url || null,
    googleDocId: gDoc.id || null,
    lastModifiedDocPath: config.lastModifiedDocPath || null,
    recentDocs: config.recentDocs || [],
    lastSyncText,
    lastSyncTime,
    isSyncOk,
    isStudyActive,
    currentSessionStartTime: config.currentSession.startTime,
    currentSessionSeconds,
    currentSessionClock: formatTimerClock(currentSessionSeconds),
    savedTodaySeconds,
    totalTodaySeconds,
    todayFormatted: formatDuration(totalTodaySeconds),
    goalFormatted: `${goalHours}h 00m`,
    goalHours,
    progressPercent
  };
}

function openStudyWordDoc(customPath = null) {
  const targetPath = customPath || getActiveDocPath();
  if (!fs.existsSync(targetPath)) return false;

  // Track as last modified / accessed document
  const config = storage.loadConfig();
  config.lastModifiedDocPath = targetPath;
  config.currentDocPath = targetPath;
  if (!config.recentDocs) config.recentDocs = [];
  config.recentDocs = [targetPath, ...config.recentDocs.filter(p => p !== targetPath)].slice(0, 10);
  storage.saveConfig(config);

  // Assicura che esista o venga creato su Google Drive parallelamente e aggiorna active_target.json
  try {
    const gDoc = findOrCreateGoogleDoc(targetPath);
    fs.writeFileSync(
      path.join(WORK_DIR, 'active_target.json'),
      JSON.stringify({ docPath: targetPath, googleDocId: gDoc.id || null }, null, 2),
      'utf8'
    );
  } catch (gErr) {
    console.warn('[studyDocs] Errore verifica sync Google Drive per documento:', gErr.message);
  }

  const openScript = paths.getBundledPath('scripts', 'open_word_doc.ps1');
  if (fs.existsSync(openScript)) {
    exec(`powershell -NoProfile -ExecutionPolicy Bypass -File "${openScript}" -DocPath "${targetPath}"`, (err) => {
      if (err) {
        exec(`powershell -Command "Start-Process '${targetPath.replace(/'/g, "''")}'"`, () => {});
      }
    });
    return true;
  }

  exec(`powershell -Command "Start-Process '${targetPath.replace(/'/g, "''")}'"`, (err) => {
    if (err) console.error('Errore avvio Word:', err);
  });
  return true;
}

function selectCustomWordDoc(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('Percorso del file non valido o inesistente.');
  }

  const config = storage.loadConfig();
  config.currentDocPath = filePath;
  config.lastModifiedDocPath = filePath;
  if (!config.recentDocs) config.recentDocs = [];
  config.recentDocs = [filePath, ...config.recentDocs.filter(p => p !== filePath)].slice(0, 10);
  storage.saveConfig(config);

  // Assicura che esista un Google Doc su Drive con lo stesso nome, altrimenti caricalo
  const gDoc = findOrCreateGoogleDoc(filePath);
  try {
    fs.writeFileSync(
      path.join(WORK_DIR, 'active_target.json'),
      JSON.stringify({ docPath: filePath, googleDocId: gDoc.id || null }, null, 2),
      'utf8'
    );
  } catch (e) {}
  try {
    if (fileWatcher) {
      fileWatcher.close();
      fileWatcher = null;
    }
    initFileWatcher();
  } catch (e) {}
  return {
    success: true,
    docPath: filePath,
    docTitle: getDocTitle(filePath),
    googleDocUrl: gDoc.url,
    googleDocId: gDoc.id
  };
}

function openLastModifiedDoc() {
  const config = storage.loadConfig();
  const lastDoc = config.lastModifiedDocPath || config.currentDocPath || '';
  if (lastDoc && fs.existsSync(lastDoc)) {
    return openStudyWordDoc(lastDoc);
  }
  return false;
}

function startStudySession() {
  checkAndPerformDailyReset();
  const config = storage.loadConfig();
  if (!config.studySessions) config.studySessions = {};

  if (!config.currentSession || !config.currentSession.isActive) {
    config.currentSession = {
      isActive: true,
      startTime: Date.now()
    };
    storage.saveConfig(config);
  }

  // Open Word document and maximize
  openStudyWordDoc();

  // Launch background sync / timer script
  const startScript = path.join(WORK_DIR, 'start_all_background.ps1');
  if (fs.existsSync(startScript)) {
    exec(`powershell -ExecutionPolicy Bypass -File "${startScript}"`, () => {});
  }

  return getStatus();
}

function stopStudySession() {
  checkAndPerformDailyReset();
  const config = storage.loadConfig();
  const todayKey = getTodayKey();
  if (!config.studySessions) config.studySessions = {};

  if (config.currentSession && config.currentSession.isActive && config.currentSession.startTime) {
    const elapsedSeconds = Math.max(0, Math.round((Date.now() - config.currentSession.startTime) / 1000));
    config.studySessions[todayKey] = (config.studySessions[todayKey] || 0) + elapsedSeconds;
  }

  config.currentSession = {
    isActive: false,
    startTime: null
  };
  storage.saveConfig(config);

  // Stop background script if present
  const stopScript = path.join(WORK_DIR, 'stop_all_background.ps1');
  if (fs.existsSync(stopScript)) {
    exec(`powershell -ExecutionPolicy Bypass -File "${stopScript}"`, () => {});
  }

  return getStatus();
}

let aiDocReviewer = null;
try {
  aiDocReviewer = require('./aiDocReviewer');
} catch (e) {
  console.warn('aiDocReviewer load error:', e);
}

async function triggerReview(options = {}) {
  if (aiDocReviewer && typeof aiDocReviewer.performDocReview === 'function') {
    return await aiDocReviewer.performDocReview(options);
  }

  return new Promise((resolve) => {
    const scriptPath = path.join(WORK_DIR, 'execute_manual_review.ps1');
    exec(`powershell -ExecutionPolicy Bypass -File "${scriptPath}"`, (err, stdout, stderr) => {
      if (err) {
        console.error('triggerReview error:', err, stderr);
        resolve({ success: false, error: stderr || err.message });
      } else {
        resolve({ success: true, message: 'Revisione completata: testo corretto, grassetti applicati e documento sincronizzato su Google Drive!' });
      }
    });
  });
}

// Inactivity & Save Tracking for Native Guido
let onInactivityCallback = null;
let onSaveCallback = null;
let inactivityTimer = null;
let lastSaveTime = Date.now();
let fileWatcher = null;

function setGuidoCallbacks({ onInactivity, onSave }) {
  onInactivityCallback = onInactivity;
  onSaveCallback = onSave;
}

function initFileWatcher() {
  if (fileWatcher) return;
  const activeDoc = getActiveDocPath();
  if (!activeDoc || !fs.existsSync(activeDoc)) return;

  const folder = path.dirname(activeDoc);
  const targetName = path.basename(activeDoc).toLowerCase();

  try {
    fileWatcher = fs.watch(folder, (eventType, changedFile) => {
      if (changedFile && changedFile.toLowerCase().includes(targetName)) {
        lastSaveTime = Date.now();
        if (onSaveCallback) onSaveCallback();
      }
    });
  } catch (e) {
    console.warn('fs.watch error on doc folder:', e);
  }

  if (!inactivityTimer) {
    inactivityTimer = setInterval(() => {
      try {
        const status = getStatus();
        if (status.isStudyActive) {
          const elapsedMinutes = (Date.now() - lastSaveTime) / (1000 * 60);
          if (elapsedMinutes >= 5) {
            if (onInactivityCallback) onInactivityCallback();
          }
        }
      } catch (err) {
        console.warn('Inactivity check error:', err);
      }
    }, 30000);
  }
}

module.exports = {
  getStatus,
  startStudySession,
  stopStudySession,
  checkAndPerformDailyReset,
  resetDailyStudySession,
  triggerReview,
  openStudyWordDoc,
  selectCustomWordDoc,
  openLastModifiedDoc,
  getActiveDocPath,
  findOrCreateGoogleDoc,
  setGuidoCallbacks,
  initFileWatcher,
  GOOGLE_DOC_URL,
  DEFAULT_DOC_PATH
};
