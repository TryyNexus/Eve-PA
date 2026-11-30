// EVE Client Application Controller

let currentBriefing = null;
let currentConfig = null;
let discoveredCaldavCalendars = {};
let onboardingShownThisSession = false;
let audioContext = null;
let analyser = null;
let audioSourceNode = null;
let isVisualizerRunning = false;
let isSpeaking = false;

// ==========================================
// Icon System (SVG lineari stile Lucide)
// ==========================================
const ICON_PATHS = {
  volume: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  play: '<polygon points="7 4 20 12 7 20 7 4"/>',
  widget: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
  refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
  settings: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
  waveform: '<path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
  calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/>',
  book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
  file: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" x2="8" y1="13" y2="13"/><line x1="16" x2="8" y1="17" y2="17"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  bird: '<path d="M16 7h.01"/><path d="M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20"/><path d="m20 7 2 .5-2 .5"/><path d="M10 18v3"/><path d="M14 17.75V21"/><path d="M7 18a6 6 0 0 0 3.84-10.61"/>',
  card: '<rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>',
  send: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  phone: '<rect width="14" height="20" x="5" y="2" rx="2.5"/><path d="M12 18h.01"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  minus: '<line x1="5" x2="19" y1="12" y2="12"/>',
  square: '<rect x="5" y="5" width="14" height="14" rx="1.5"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" x2="12.01" y1="20" y2="20"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  arrowUpRight: '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  chevronUp: '<polyline points="18 15 12 9 6 15"/>',
  chevronDown: '<polyline points="6 9 12 15 18 9"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>'
};

function iconSvg(name, extraClass = '') {
  const paths = ICON_PATHS[name] || '';
  const spin = name === 'loader' ? ' ico-spin' : '';
  return `<svg class="ico${spin}${extraClass ? ' ' + extraClass : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

function setIcon(el, name) {
  if (el) el.innerHTML = iconSvg(name);
}

// Idrata tutti i segnaposto [data-icon] presenti nell'HTML
document.querySelectorAll('[data-icon]').forEach(el => setIcon(el, el.dataset.icon));

// DOM Elements
const visualizerCanvas = document.getElementById('visualizerCanvas');
const canvasCtx = visualizerCanvas.getContext('2d');
const audioPlayer = document.getElementById('audioPlayer');

const statusIndicator = document.getElementById('statusIndicator');
const statusText = document.getElementById('statusText');
const currentDateDisplay = document.getElementById('currentDateDisplay');
const greetingHeader = document.getElementById('greetingHeader');
const subGreeting = document.getElementById('subGreeting');

const btnPlayVoice = document.getElementById('btnPlayVoice');
const btnPlayVoiceText = document.getElementById('btnPlayVoiceText');
const btnRefresh = document.getElementById('btnRefresh');
const btnOpenSettings = document.getElementById('btnOpenSettings');
const btnCopySpeech = document.getElementById('btnCopySpeech');

const speechTextDisplay = document.getElementById('speechTextDisplay');
const writtenSummaryBox = document.getElementById('writtenSummaryBox');
const scheduleTimeline = document.getElementById('scheduleTimeline');
const scheduleCountBadge = document.getElementById('scheduleCountBadge');
const btnRegenerateSchedule = document.getElementById('btnRegenerateSchedule');
const btnAddScheduleItem = document.getElementById('btnAddScheduleItem');

const scheduleModal = document.getElementById('scheduleModal');
const scheduleModalTitle = document.getElementById('scheduleModalTitle');
const btnCloseScheduleModal = document.getElementById('btnCloseScheduleModal');
const btnCancelScheduleModal = document.getElementById('btnCancelScheduleModal');
const btnSaveScheduleItem = document.getElementById('btnSaveScheduleItem');
const scheduleItemId = document.getElementById('scheduleItemId');
const scheduleItemTitle = document.getElementById('scheduleItemTitle');
const scheduleItemTime = document.getElementById('scheduleItemTime');
const scheduleItemCategory = document.getElementById('scheduleItemCategory');
const scheduleItemDesc = document.getElementById('scheduleItemDesc');

const calendarList = document.getElementById('calendarList');
const calendarCountBadge = document.getElementById('calendarCountBadge');
const installmentsList = document.getElementById('installmentsList');
const mailList = document.getElementById('mailList');
const mailCountBadge = document.getElementById('mailCountBadge');
const remindersList = document.getElementById('remindersList');
const remindersCountBadge = document.getElementById('remindersCountBadge');
const btnAddReminder = document.getElementById('btnAddReminder');
const btnTestReminder = document.getElementById('btnTestReminder');

// Modals
const reminderModal = document.getElementById('reminderModal');
const btnCloseReminderModal = document.getElementById('btnCloseReminderModal');
const btnCancelReminderModal = document.getElementById('btnCancelReminderModal');
const btnSaveReminder = document.getElementById('btnSaveReminder');
const reminderTitleInput = document.getElementById('reminderTitleInput');
const reminderMinutesInput = document.getElementById('reminderMinutesInput');
const reminderExactTimeInput = document.getElementById('reminderExactTimeInput');
const reminderSpeakTextInput = document.getElementById('reminderSpeakTextInput');

const desktopNotificationToast = document.getElementById('desktopNotificationToast');
const toastReminderTitle = document.getElementById('toastReminderTitle');
const toastReminderMessage = document.getElementById('toastReminderMessage');
const toastReminderTime = document.getElementById('toastReminderTime');
const btnCloseNotificationToast = document.getElementById('btnCloseNotificationToast');
const settingsModal = document.getElementById('settingsModal');
const btnCloseSettings = document.getElementById('btnCloseSettings');
const btnCancelSettings = document.getElementById('btnCancelSettings');
const btnSaveSettings = document.getElementById('btnSaveSettings');

const installmentModal = document.getElementById('installmentModal');
const btnAddInstallment = document.getElementById('btnAddInstallment');
const btnCloseInstallment = document.getElementById('btnCloseInstallment');
const btnCancelInstallment = document.getElementById('btnCancelInstallment');
const btnSaveInstallment = document.getElementById('btnSaveInstallment');

const mobileModal = document.getElementById('mobileModal');
const btnOpenMobileModal = document.getElementById('btnOpenMobileModal');
const btnCloseMobileModal = document.getElementById('btnCloseMobileModal');
const btnDoneMobileModal = document.getElementById('btnDoneMobileModal');
const mobileQrImg = document.getElementById('mobileQrImg');
const mobileLinkUrl = document.getElementById('mobileLinkUrl');

// Window Controls
document.getElementById('btnMinimize').addEventListener('click', () => window.eveAPI.windowAction('minimize'));
document.getElementById('btnMaximize').addEventListener('click', () => window.eveAPI.windowAction('maximize'));
document.getElementById('btnClose').addEventListener('click', () => window.eveAPI.windowAction('close'));

// Initialize on Load
window.addEventListener('DOMContentLoaded', async () => {
  setupVisualizer();
  updateDateDisplay();
  initCollapsibleCards();
  await loadApplicationData();
});

function updateDateDisplay() {
  const now = new Date();
  const options = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
  currentDateDisplay.textContent = new Intl.DateTimeFormat('it-IT', options).format(now);
}

// Visualizer Setup with Web Audio API
function setupVisualizer() {
  startIdleAnimation();

  audioPlayer.addEventListener('play', () => {
    isSpeaking = true;
    statusIndicator.className = 'status-indicator speaking';
    statusText.textContent = 'EVE sta parlando...';
    btnPlayVoiceText.textContent = 'Ferma Voce';
    setIcon(btnPlayVoice.querySelector('.btn-icon'), 'stop');

    try {
      if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 64;
        audioSourceNode = audioContext.createMediaElementSource(audioPlayer);
        audioSourceNode.connect(analyser);
        analyser.connect(audioContext.destination);
      }
      if (audioContext.state === 'suspended') {
        audioContext.resume();
      }
    } catch (e) {
      console.warn('AudioContext setup fallback:', e);
    }
  });

  audioPlayer.addEventListener('pause', () => {
    setIdleState();
  });

  audioPlayer.addEventListener('ended', () => {
    setIdleState();
  });

  audioPlayer.addEventListener('error', (e) => {
    console.warn('[EVE] AudioPlayer playback error:', e);
    setIdleState();
  });
}

function setIdleState() {
  isSpeaking = false;
  statusIndicator.className = 'status-indicator active';
  statusText.textContent = 'EVE è pronta';
  btnPlayVoiceText.textContent = 'Riascolta EVE';
  setIcon(btnPlayVoice.querySelector('.btn-icon'), 'volume');
}

// Resilient Web Speech API fallback engine
let webSpeechUtterance = null;
if ('speechSynthesis' in window) {
  window.speechSynthesis.onvoiceschanged = () => {
    window.speechSynthesis.getVoices();
  };
}

function speakWithBrowserSpeech(text) {
  if (!('speechSynthesis' in window) || !text) {
    setIdleState();
    return;
  }
  try {
    window.speechSynthesis.cancel();

    // Clean text: strip HTML, markdown and URLs
    const cleaned = text
      .replace(/<[^>]*>/g, '')
      .replace(/[*_#`~>]/g, '')
      .replace(/https?:\/\/[^\s]+/g, 'il link')
      .trim();

    if (!cleaned) {
      setIdleState();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = 'it-IT';
    utterance.rate = 1.0;
    utterance.pitch = 1.05;

    const voices = window.speechSynthesis.getVoices();
    const itVoices = voices.filter(v => v.lang === 'it-IT' || (v.lang && v.lang.startsWith('it')));
    // Prioritize female Italian voice (Elsa, Isabella, Chiara, Alice, Federica, or female in name)
    const femaleVoice = itVoices.find(v => {
      const name = (v.name || '').toLowerCase();
      return name.includes('elsa') || name.includes('isabella') || name.includes('alice') || 
             name.includes('federica') || name.includes('chiara') || name.includes('female') || 
             name.includes('femminile');
    }) || itVoices.find(v => !(v.name || '').toLowerCase().includes('cosimo') && !(v.name || '').toLowerCase().includes('diego') && !(v.name || '').toLowerCase().includes('giuseppe')) || itVoices[0] || voices[0];

    if (femaleVoice) {
      utterance.voice = femaleVoice;
    }

    utterance.onstart = () => {
      isSpeaking = true;
      statusIndicator.className = 'status-indicator speaking';
      statusText.textContent = 'EVE sta parlando...';
      btnPlayVoiceText.textContent = 'Ferma Voce';
      setIcon(btnPlayVoice.querySelector('.btn-icon'), 'stop');
    };

    utterance.onend = () => {
      webSpeechUtterance = null;
      setIdleState();
    };

    utterance.onerror = (e) => {
      console.warn('[EVE] Browser Speech error:', e);
      webSpeechUtterance = null;
      setIdleState();
    };

    webSpeechUtterance = utterance;
    window.speechSynthesis.speak(utterance);
  } catch (err) {
    console.error('[EVE] Failed to run browser speech fallback:', err);
    setIdleState();
  }
}

async function playVocalAudio(audioUrl, fallbackText) {
  if ('speechSynthesis' in window && window.speechSynthesis.speaking) {
    window.speechSynthesis.cancel();
  }

  if (audioUrl) {
    try {
      if (audioContext && audioContext.state === 'suspended') {
        await audioContext.resume();
      }
      audioPlayer.src = audioUrl;
      await audioPlayer.play();
      return;
    } catch (playErr) {
      console.warn('[EVE] AudioPlayer play failed, falling back to Browser Speech:', playErr);
    }
  }

  if (fallbackText) {
    speakWithBrowserSpeech(fallbackText);
  } else {
    setIdleState();
  }
}

function startIdleAnimation() {
  const width = visualizerCanvas.width;
  const height = visualizerCanvas.height;
  const centerX = width / 2;
  const centerY = height / 2;
  let angle = 0;

  function draw() {
    requestAnimationFrame(draw);
    canvasCtx.clearRect(0, 0, width, height);

    if (isSpeaking && analyser) {
      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      analyser.getByteFrequencyData(dataArray);

      let sum = 0;
      for (let i = 0; i < bufferLength; i++) sum += dataArray[i];
      const avg = sum / bufferLength;
      const baseRadius = 14 + (avg / 255) * 12;

      // Speaking pulse: outer ring in Electric Iris, core in Saffron Spark
      canvasCtx.beginPath();
      canvasCtx.arc(centerX, centerY, baseRadius + 6, 0, Math.PI * 2);
      canvasCtx.strokeStyle = '#8052ff';
      canvasCtx.lineWidth = 1.5;
      canvasCtx.stroke();

      canvasCtx.beginPath();
      canvasCtx.arc(centerX, centerY, baseRadius, 0, Math.PI * 2);
      canvasCtx.fillStyle = '#ffb829';
      canvasCtx.fill();
    } else {
      // Gentle idle breath in Electric Iris
      angle += 0.04;
      const breathRadius = 12 + Math.sin(angle) * 3;

      // Outer ring in Electric Iris
      canvasCtx.beginPath();
      canvasCtx.arc(centerX, centerY, breathRadius + 4, 0, Math.PI * 2);
      canvasCtx.strokeStyle = 'rgba(128, 82, 255, 0.4)';
      canvasCtx.lineWidth = 1.5;
      canvasCtx.stroke();

      // Core in Electric Iris
      canvasCtx.beginPath();
      canvasCtx.arc(centerX, centerY, breathRadius, 0, Math.PI * 2);
      canvasCtx.fillStyle = '#8052ff';
      canvasCtx.fill();
    }
  }

  draw();
}

// Load Application Data
async function loadApplicationData() {
  statusText.textContent = 'Analisi in corso...';
  statusIndicator.className = 'status-indicator';

  try {
    currentConfig = await window.eveAPI.getConfig();
    greetingHeader.textContent = currentConfig.userName
      ? `Buongiorno, ${currentConfig.userName}`
      : 'Buongiorno!';

    if (currentConfig && currentConfig.setupCompleted === false && !onboardingShownThisSession) {
      onboardingShownThisSession = true;
      openOnboardingWizard();
    }

    const result = await window.eveAPI.refreshBriefing();

    if (result && result.success) {
      currentBriefing = result;
      renderBriefing(result);
      await loadConversationHistory();
      await loadSchedule();
      await loadReminders();

      // Auto play speech if enabled
      if (currentConfig.autoSpeakOnStartup && (result.audioData || (result.briefing && result.briefing.speechText))) {
        playVocalAudio(result.audioData, result.briefing && result.briefing.speechText);
      }
    } else {
      speechTextDisplay.textContent = 'Si è verificato un errore durante la generazione del briefing.';
      await loadConversationHistory();
      await loadReminders();
    }
  } catch (err) {
    console.error('Failed to load application data:', err);
    speechTextDisplay.textContent = 'Errore di connessione. Verifica le impostazioni.';
  } finally {
    if (!isSpeaking) {
      setIdleState();
    }
  }
}

// Render Dashboard Data
function renderBriefing(data) {
  const { briefing, events, installments, emails, studyStatus } = data;

  // Spoken text & Summary
  if (briefing) {
    speechTextDisplay.textContent = `"${briefing.speechText || ''}"`;
    writtenSummaryBox.innerHTML = formatMarkdown(briefing.writtenSummary || '');

    const bTime = document.getElementById('briefingTime');
    if (bTime) {
      const now = new Date();
      bTime.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    }

    // Schedule Timeline
    renderSchedule(briefing.schedule || []);
  }

  // iCloud Events
  renderCalendar(events || []);

  // Installments (Klarna, Scalapay, PayPal)
  renderInstallments(installments || []);

  // Emails
  renderEmails(emails || []);

  // Study & Google Drive Sync
  if (studyStatus) {
    renderStudyStatus(studyStatus);
  } else {
    refreshStudyCard();
  }
}

let currentScheduleItems = [];

async function loadSchedule() {
  if (!window.eveAPI || !window.eveAPI.getSchedule) return;
  try {
    const list = await window.eveAPI.getSchedule();
    renderSchedule(list || []);
  } catch (err) {
    console.warn('Failed to load schedule:', err);
  }
}

function renderSchedule(schedule) {
  currentScheduleItems = schedule || [];
  if (!scheduleTimeline) return;
  scheduleTimeline.innerHTML = '';

  if (scheduleCountBadge) {
    scheduleCountBadge.textContent = currentScheduleItems.length;
  }

  if (currentScheduleItems.length === 0) {
    scheduleTimeline.innerHTML = `
      <div style="padding: 14px 12px; text-align: center; color: var(--text-dim); font-size: 12px; border: 1px dashed var(--border); border-radius: var(--radius-sm); background: var(--surface-muted);">
        <p style="margin-bottom: 4px; color: var(--text-muted); font-weight: 500;">Nessuna attività in programma per oggi.</p>
        <span style="font-size: 11px; color: var(--text-dim);">Clicca <strong>+ Attività</strong> o <strong>Ricalcola</strong> per creare la scaletta.</span>
      </div>
    `;
    return;
  }

  currentScheduleItems.forEach(item => {
    const el = document.createElement('div');
    el.className = `timeline-item ${item.completed ? 'completed' : ''}`;

    const cat = (item.category || 'study').toLowerCase();
    const tagText = item.tag || item.category || 'Attività';

    el.innerHTML = `
      <button class="schedule-check-btn" title="${item.completed ? 'Segna come da fare' : 'Segna come completato'}" aria-label="Stato completamento">
        <span class="btn-icon" data-icon="check"></span>
      </button>
      <div class="timeline-time-badge">${escapeHtml(item.time || '')}</div>
      <div class="timeline-item-body">
        <div class="timeline-header">
          <div class="timeline-title">${escapeHtml(item.title || '')}</div>
          <span class="timeline-tag tag-${cat}">${escapeHtml(tagText)}</span>
        </div>
        ${item.description ? `<div class="timeline-desc">${escapeHtml(item.description)}</div>` : ''}
      </div>
      <div class="timeline-item-actions">
        <button class="schedule-item-btn edit" title="Modifica attività" aria-label="Modifica">
          <span class="btn-icon" data-icon="edit"></span>
        </button>
        <button class="schedule-item-btn delete" title="Elimina attività" aria-label="Elimina">
          <span class="btn-icon" data-icon="trash"></span>
        </button>
      </div>
    `;

    // Hydrate icons
    const checkIco = el.querySelector('.schedule-check-btn [data-icon="check"]');
    if (checkIco) setIcon(checkIco, 'check');
    const editIco = el.querySelector('.schedule-item-btn.edit [data-icon="edit"]');
    if (editIco) setIcon(editIco, 'edit');
    const delIco = el.querySelector('.schedule-item-btn.delete [data-icon="trash"]');
    if (delIco) setIcon(delIco, 'trash');

    // Event listeners
    const checkBtn = el.querySelector('.schedule-check-btn');
    if (checkBtn) {
      checkBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await window.eveAPI.toggleScheduleItem(item.id);
        await loadSchedule();
      });
    }

    const editBtn = el.querySelector('.schedule-item-btn.edit');
    if (editBtn) {
      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openScheduleModal(item);
      });
    }

    const delBtn = el.querySelector('.schedule-item-btn.delete');
    if (delBtn) {
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await window.eveAPI.deleteScheduleItem(item.id);
        await loadSchedule();
      });
    }

    scheduleTimeline.appendChild(el);
  });
}

function renderCalendar(events) {
  calendarList.innerHTML = '';
  calendarCountBadge.textContent = events.length;

  if (events.length === 0) {
    calendarList.innerHTML = '<p class="form-help">Nessun impegno in programma per oggi su iCloud.</p>';
    return;
  }

  events.forEach(ev => {
    const el = document.createElement('div');
    el.className = 'cal-item';
    el.innerHTML = `
      <span class="cal-time">${ev.timeFormatted}</span>
      <span class="cal-title">${ev.title}</span>
      ${ev.location ? `<span class="cal-loc">${iconSvg('pin')} ${ev.location}</span>` : ''}
    `;
    calendarList.appendChild(el);
  });
}

let currentInstallments = [];

function renderInstallments(installments) {
  currentInstallments = installments || [];
  installmentsList.innerHTML = '';

  if (currentInstallments.length === 0) {
    installmentsList.innerHTML = '<p class="form-help">Nessuna rata registrata.</p>';
    return;
  }

  currentInstallments.forEach(item => {
    const el = document.createElement('div');
    el.className = `inst-item ${item.urgency || 'normal'}`;

    const providerClass = `provider-${(item.provider || 'altro').toLowerCase()}`;
    const dueDateIt = item.dueDate
      ? new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' }).format(new Date(item.dueDate))
      : '';

    el.innerHTML = `
      <div class="inst-left">
        <span class="inst-provider-badge ${providerClass}">${item.provider}</span>
        <div class="inst-desc">${item.description} ${item.installmentNumber ? `(${item.installmentNumber})` : ''}</div>
        <div class="inst-status">Scadenza: ${item.statusText}${dueDateIt ? ` • ${dueDateIt}` : ''}</div>
      </div>
      <div class="inst-right">
        <span class="inst-amount">${item.amount}</span>
        <div class="inst-actions">
          <button class="inst-edit-btn" title="Modifica rata" onclick="editInstallment('${item.id}')">Modifica</button>
          <button class="inst-del-btn" title="Elimina rata" onclick="deleteInstallment('${item.id}')">Rimuovi</button>
        </div>
      </div>
    `;
    installmentsList.appendChild(el);
  });
}

function renderEmails(emails) {
  mailList.innerHTML = '';
  mailCountBadge.textContent = emails.length;

  if (emails.length === 0) {
    mailList.innerHTML = '<p class="form-help">Nessuna nuova email importante.</p>';
    return;
  }

  emails.forEach(m => {
    const el = document.createElement('div');
    el.className = 'mail-item';
    el.innerHTML = `
      <div class="mail-header">
        <span class="mail-from">${m.from}</span>
        <span class="mail-date">${m.date || ''}</span>
      </div>
      <div class="mail-subject">${m.subject}</div>
      <div class="mail-snippet">${m.snippet || ''}</div>
    `;
    mailList.appendChild(el);
  });
}

// ==========================================================================
// Reminders & Notifiche a Schermo PC Controller
// ==========================================================================
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatReminderRemaining(triggerIso) {
  const diffMs = new Date(triggerIso).getTime() - Date.now();
  if (diffMs <= 0) return 'Adesso';
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return '< 1 min';
  if (mins < 60) return `Tra ${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) {
    return remMins > 0 ? `Tra ${hours}h ${remMins}m` : `Tra ${hours}h`;
  }
  const dateObj = new Date(triggerIso);
  return dateObj.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
}

let currentReminders = [];

async function loadReminders() {
  if (!window.eveAPI || !window.eveAPI.getPendingReminders) return;
  try {
    const list = await window.eveAPI.getPendingReminders();
    renderReminders(list || []);
  } catch (err) {
    console.warn('Failed to load reminders:', err);
  }
}

function renderReminders(reminders) {
  currentReminders = reminders || [];
  if (!remindersList) return;
  remindersList.innerHTML = '';

  const count = currentReminders.length;
  if (remindersCountBadge) remindersCountBadge.textContent = count;

  if (count === 0) {
    remindersList.innerHTML = `
      <div style="padding: 14px 12px; text-align: center; color: var(--text-dim); font-size: 12px; border: 1px dashed var(--border); border-radius: var(--radius-sm); background: var(--surface-muted);">
        <p style="margin-bottom: 4px; color: var(--text-muted); font-weight: 500;">Nessuna notifica in programma.</p>
        <span style="font-size: 11px; color: var(--text-dim);">Clicca <strong>+ Nuova</strong> o chiedi a voce a EVE ("ricordami tra 10 min di...")</span>
      </div>
    `;
    return;
  }

  currentReminders.forEach(r => {
    const el = document.createElement('div');
    el.className = 'reminder-item';

    const d = new Date(r.triggerTime);
    const timeFormatted = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    const remainingText = formatReminderRemaining(r.triggerTime);

    el.innerHTML = `
      <div class="reminder-item-left">
        <div class="reminder-bell-wrap">
          <span class="btn-icon" data-icon="bell"></span>
        </div>
        <div class="reminder-item-info">
          <div class="reminder-item-title">${escapeHtml(r.title || 'Promemoria')}</div>
          <div class="reminder-item-meta">
            <span class="reminder-meta-time">Ore ${timeFormatted}</span>
            <span class="reminder-meta-badge">${remainingText}</span>
            ${r.source && r.source !== 'manual' ? `<span class="reminder-meta-source">${escapeHtml(r.source)}</span>` : ''}
          </div>
        </div>
      </div>
      <div class="reminder-item-actions">
        <button class="reminder-action-btn delete" data-id="${r.id}" title="Elimina notifica">
          <span class="btn-icon" data-icon="trash"></span>
        </button>
      </div>
    `;

    const iconEl = el.querySelector('[data-icon="bell"]');
    if (iconEl) setIcon(iconEl, 'bell');
    const trashEl = el.querySelector('[data-icon="trash"]');
    if (trashEl) setIcon(trashEl, 'trash');

    const btnDel = el.querySelector('.reminder-action-btn.delete');
    if (btnDel) {
      btnDel.addEventListener('click', async (e) => {
        e.stopPropagation();
        await window.eveAPI.deleteReminder(r.id);
        await loadReminders();
      });
    }

    remindersList.appendChild(el);
  });
}

// Study & Google Drive Sync Controller
let currentStudyStatus = null;
let studyLiveTimerInterval = null;

function startLiveStudyTicker() {
  if (studyLiveTimerInterval) clearInterval(studyLiveTimerInterval);
  studyLiveTimerInterval = setInterval(() => {
    if (currentStudyStatus && currentStudyStatus.isStudyActive && currentStudyStatus.currentSessionStartTime) {
      const elapsedSec = Math.max(0, Math.floor((Date.now() - currentStudyStatus.currentSessionStartTime) / 1000));
      const hours = Math.floor(elapsedSec / 3600);
      const minutes = Math.floor((elapsedSec % 3600) / 60);
      const seconds = elapsedSec % 60;
      const pad = (n) => String(n).padStart(2, '0');
      const clockStr = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;

      const liveTimerEl = document.getElementById('liveSessionTimer');
      if (liveTimerEl) liveTimerEl.textContent = clockStr;

      // Update total today
      const totalSec = (currentStudyStatus.savedTodaySeconds || 0) + elapsedSec;
      const totH = Math.floor(totalSec / 3600);
      const totM = Math.floor((totalSec % 3600) / 60);
      const todayEl = document.getElementById('todayTotalStudy');
      if (todayEl) {
        const durStr = totH > 0 ? `${totH}h ${totM}m` : `${totM}m ${totalSec % 60}s`;
        const goalSec = (currentStudyStatus.goalHours || 3) * 3600;
        const pct = Math.min(100, Math.round((totalSec / goalSec) * 100));
        todayEl.textContent = `${durStr} / ${currentStudyStatus.goalFormatted} (${pct}%)`;
        const fillEl = document.getElementById('studyProgressFill');
        if (fillEl) fillEl.style.width = `${pct}%`;
      }
    }
  }, 1000);
}

async function refreshStudyCard() {
  try {
    if (window.eveAPI && window.eveAPI.getStudyStatus) {
      const status = await window.eveAPI.getStudyStatus();
      renderStudyStatus(status);
    }
  } catch (err) {
    console.warn('Failed to refresh study status:', err);
  }
}

function renderStudyStatus(status) {
  if (!status) return;
  currentStudyStatus = status;

  const card = document.getElementById('studyCard');
  const badge = document.getElementById('studyStatusBadge');
  const syncStatus = document.getElementById('studySyncStatus');
  const btnToggle = document.getElementById('btnToggleStudySession');
  const btnIcon = document.getElementById('studyBtnIcon');
  const btnText = document.getElementById('studyBtnText');
  const liveTimer = document.getElementById('liveSessionTimer');
  const todayTotal = document.getElementById('todayTotalStudy');
  const progressFill = document.getElementById('studyProgressFill');

  if (card) {
    card.classList.toggle('active', !!status.isStudyActive);
  }

  if (badge) {
    if (status.isStudyActive) {
      badge.className = 'status-pill active';
      badge.textContent = 'Sessione Attiva';
    } else {
      badge.className = 'status-pill';
      badge.textContent = 'Inattivo';
    }
  }

  if (btnToggle && btnIcon && btnText) {
    if (status.isStudyActive) {
      btnToggle.className = 'study-action-btn active-stop';
      setIcon(btnIcon, 'stop');
      btnText.textContent = 'Ferma Studio';
    } else {
      btnToggle.className = 'study-action-btn primary';
      setIcon(btnIcon, 'play');
      btnText.textContent = 'Avvia Studio';
    }
  }

  const cardHeadingEl = document.getElementById('studyCardHeading');
  if (cardHeadingEl) {
    cardHeadingEl.textContent = (status.docExists && status.docTitle)
      ? `Studio • ${status.docTitle}`
      : 'Studio & Documenti';
  }

  const docTitleEl = document.getElementById('studyDocTitle');
  if (docTitleEl) {
    docTitleEl.textContent = status.docTitle || 'Nessun documento selezionato';
    docTitleEl.title = status.docPath ? `Percorso: ${status.docPath}` : 'Seleziona un documento Word con Sfoglia';
  }

  if (liveTimer) {
    liveTimer.textContent = status.isStudyActive ? (status.currentSessionClock || '00:00:00') : '00:00:00';
  }

  if (todayTotal) {
    todayTotal.textContent = `${status.todayFormatted} / ${status.goalFormatted} (${status.progressPercent}%)`;
  }

  if (progressFill) {
    progressFill.style.width = `${status.progressPercent}%`;
  }

  if (syncStatus) {
    syncStatus.textContent = status.lastSyncText || 'In attesa di salvataggio (Ctrl+B in Word)';
  }

  if (status.isStudyActive) {
    startLiveStudyTicker();
  } else {
    if (studyLiveTimerInterval) {
      clearInterval(studyLiveTimerInterval);
      studyLiveTimerInterval = null;
    }
  }
}

const btnToggleStudy = document.getElementById('btnToggleStudySession');
if (btnToggleStudy) {
  btnToggleStudy.addEventListener('click', async () => {
    btnToggleStudy.disabled = true;
    try {
      let newStatus;
      if (currentStudyStatus && currentStudyStatus.isStudyActive) {
        newStatus = await window.eveAPI.stopStudySession();
      } else {
        newStatus = await window.eveAPI.startStudySession();
      }
      renderStudyStatus(newStatus);
    } catch (err) {
      console.error('Error toggling study session:', err);
    } finally {
      btnToggleStudy.disabled = false;
    }
  });
}

const btnTriggerRev = document.getElementById('btnTriggerReview');
if (btnTriggerRev) {
  btnTriggerRev.addEventListener('click', async () => {
    const reviewIcon = document.getElementById('reviewBtnIcon');
    const reviewText = document.getElementById('reviewBtnText');
    setIcon(reviewIcon, 'loader');
    if (reviewText) reviewText.textContent = 'Controllo...';
    btnTriggerRev.disabled = true;

    try {
      const res = await window.eveAPI.triggerStudyReview();
      let msg = res.message || 'Revisione completata!';
      if (res.summary) {
        msg += '\n\nCorrezioni effettuate:\n' + res.summary;
      }
      alert(msg);
    } catch (e) {
      alert('Errore durante la revisione: ' + e.message);
    } finally {
      setIcon(reviewIcon, 'search');
      if (reviewText) reviewText.textContent = 'Controlla';
      btnTriggerRev.disabled = false;
      await refreshStudyCard();
    }
  });
}

const btnOpenDrive = document.getElementById('btnOpenGoogleDoc');
if (btnOpenDrive) {
  btnOpenDrive.addEventListener('click', () => {
    if (window.eveAPI && window.eveAPI.openStudyDrive) {
      window.eveAPI.openStudyDrive();
    }
  });
}

const btnOpenWord = document.getElementById('btnOpenWordDoc');
if (btnOpenWord) {
  btnOpenWord.addEventListener('click', () => {
    if (window.eveAPI && window.eveAPI.openStudyWord) {
      window.eveAPI.openStudyWord();
    }
  });
}

const btnTestGuido = document.getElementById('btnTestGuido');
if (btnTestGuido) {
  btnTestGuido.addEventListener('click', () => {
    if (window.eveAPI && window.eveAPI.showGuido) {
      window.eveAPI.showGuido();
    }
  });
}

const btnBrowseDocEl = document.getElementById('btnBrowseDoc');
if (btnBrowseDocEl) {
  btnBrowseDocEl.addEventListener('click', async () => {
    try {
      if (window.eveAPI && window.eveAPI.browseStudyDoc) {
        const res = await window.eveAPI.browseStudyDoc();
        if (res && !res.canceled) {
          await refreshStudyCard();
        }
      }
    } catch (err) {
      console.error('Errore selezione documento Word:', err);
    }
  });
}

const btnOpenLastDocEl = document.getElementById('btnOpenLastDoc');
if (btnOpenLastDocEl) {
  btnOpenLastDocEl.addEventListener('click', async () => {
    try {
      if (window.eveAPI && window.eveAPI.openLastModifiedDoc) {
        const opened = await window.eveAPI.openLastModifiedDoc();
        if (opened) {
          await refreshStudyCard();
        } else {
          alert('Nessun documento recente trovato. Usa "Sfoglia" per selezionare un file Word.');
        }
      }
    } catch (err) {
      console.error('Errore apertura ultimo documento:', err);
    }
  });
}

if (window.eveAPI && window.eveAPI.onStudyStatusChanged) {
  window.eveAPI.onStudyStatusChanged(async () => {
    await refreshStudyCard();
  });
}

// Global actions for installments
let editingInstallmentId = null;

window.editInstallment = (id) => {
  const item = currentInstallments.find(i => i.id === id);
  if (!item) return;

  editingInstallmentId = id;
  const modalTitle = document.getElementById('installmentModalTitle');
  if (modalTitle) modalTitle.textContent = 'Modifica Rata';
  document.getElementById('newInstProvider').value = item.provider || 'Klarna';
  document.getElementById('newInstDesc').value = item.description || '';
  document.getElementById('newInstAmount').value = item.amount || '';

  // Parse installment numbers (e.g. "2 di 3")
  const parts = (item.installmentNumber || '').match(/(\d+)\s*(?:di|\/)\s*(\d+)/i);
  if (parts) {
    document.getElementById('newInstCurrentNum').value = parts[1];
    document.getElementById('newInstTotalNum').value = parts[2];
  } else {
    document.getElementById('newInstCurrentNum').value = 1;
    document.getElementById('newInstTotalNum').value = 1;
  }

  document.getElementById('newInstDate').value = item.dueDate ? item.dueDate.split('T')[0] : '';
  const dateLabel = document.getElementById('instDateLabel');
  if (dateLabel) dateLabel.textContent = 'Data di scadenza:';

  // In modalità modifica singola, nascondi la generazione automatica
  const autoGroup = document.getElementById('autoGenerateGroup');
  if (autoGroup) autoGroup.style.display = 'none';

  installmentModal.classList.add('active');
};

window.deleteInstallment = async (id) => {
  const updated = await window.eveAPI.deleteInstallment(id);
  renderInstallments(updated);
};

// Play / Stop Voice Button
btnPlayVoice.addEventListener('click', async () => {
  if (isSpeaking) {
    audioPlayer.pause();
    audioPlayer.currentTime = 0;
    if ('speechSynthesis' in window && window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
    }
    setIdleState();
    return;
  }

  if (currentBriefing && currentBriefing.audioData) {
    await playVocalAudio(currentBriefing.audioData, currentBriefing.briefing && currentBriefing.briefing.speechText);
  } else if (currentBriefing && currentBriefing.briefing && currentBriefing.briefing.speechText) {
    btnPlayVoiceText.textContent = 'Carico voce...';
    try {
      const audioUrl = await window.eveAPI.synthesizeSpeech(currentBriefing.briefing.speechText, currentConfig);
      if (audioUrl) {
        currentBriefing.audioData = audioUrl;
        await playVocalAudio(audioUrl, currentBriefing.briefing.speechText);
      } else {
        speakWithBrowserSpeech(currentBriefing.briefing.speechText);
      }
    } catch (e) {
      console.error('Error synthesizing speech on demand:', e);
      speakWithBrowserSpeech(currentBriefing.briefing.speechText);
    }
  }
});

// Refresh Button
btnRefresh.addEventListener('click', async () => {
  btnRefresh.querySelector('.btn-icon').style.animation = 'spin 1s infinite linear';
  await loadApplicationData();
  btnRefresh.querySelector('.btn-icon').style.animation = 'none';
});

// Copy Speech Text & Full Chat Transcript
if (btnCopySpeech) {
  btnCopySpeech.addEventListener('click', () => {
    const transcript = getFullChatTranscript();
    if (transcript) {
      navigator.clipboard.writeText(transcript);
      const oldText = btnCopySpeech.textContent;
      btnCopySpeech.textContent = 'Copiato! ✓';
      setTimeout(() => { btnCopySpeech.textContent = oldText; }, 2000);
    }
  });
}

// Settings Voice Engine Switcher Helpers
const cfgVoiceEngine = document.getElementById('cfgVoiceEngine');
const elevenLabsConfigBox = document.getElementById('elevenLabsConfigBox');
const geminiVoiceConfigBox = document.getElementById('geminiVoiceConfigBox');
const edgeVoiceConfigBox = document.getElementById('edgeVoiceConfigBox');
const cfgElevenLabsVoiceSelect = document.getElementById('cfgElevenLabsVoiceSelect');
const customVoiceIdGroup = document.getElementById('customVoiceIdGroup');

function updateVoiceEngineVisibility(engine) {
  elevenLabsConfigBox.style.display = engine === 'elevenlabs' ? 'flex' : 'none';
  geminiVoiceConfigBox.style.display = engine === 'gemini' ? 'flex' : 'none';
  edgeVoiceConfigBox.style.display = engine === 'edge' ? 'flex' : 'none';
}

if (cfgVoiceEngine) {
  cfgVoiceEngine.addEventListener('change', () => {
    updateVoiceEngineVisibility(cfgVoiceEngine.value);
  });
}

if (cfgElevenLabsVoiceSelect) {
  cfgElevenLabsVoiceSelect.addEventListener('change', () => {
    customVoiceIdGroup.style.display = cfgElevenLabsVoiceSelect.value === 'custom' ? 'flex' : 'none';
  });
}

async function populateMicrophones(targetDeviceId = null) {
  const select = document.getElementById('cfgMicrophoneSelect');
  if (!select) return;

  const currentVal = targetDeviceId || select.value || 'default';
  select.innerHTML = '<option value="default">Microfono predefinito di Windows</option>';

  try {
    if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      let devices = await navigator.mediaDevices.enumerateDevices();
      let audioInputs = devices.filter(d => d.kind === 'audioinput');

      // Se le etichette sono vuote, acquisisci brevemente il microfono per consentire la lettura dei nomi
      if (audioInputs.some(d => !d.label)) {
        try {
          const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          tempStream.getTracks().forEach(t => t.stop());
          devices = await navigator.mediaDevices.enumerateDevices();
          audioInputs = devices.filter(d => d.kind === 'audioinput');
        } catch (e) {}
      }

      audioInputs.forEach((dev, idx) => {
        if (!dev.deviceId) return;
        const opt = document.createElement('option');
        opt.value = dev.deviceId;
        opt.textContent = dev.label || `Microfono ${idx + 1}`;
        opt.dataset.label = dev.label || '';
        select.appendChild(opt);
      });

      if (currentVal && Array.from(select.options).some(o => o.value === currentVal)) {
        select.value = currentVal;
      } else {
        select.value = 'default';
      }
    }
  } catch (err) {
    console.warn('Errore enumerazione microfoni:', err);
  }
}

function renderCaldavCalendarsPreview(calendars) {
  const listEl = document.getElementById('caldavCalendarsList');
  if (!listEl) return;
  const names = Array.isArray(calendars)
    ? calendars.map(c => c.displayName || c.name || c)
    : (calendars && typeof calendars === 'object' ? Object.keys(calendars) : []);
  if (names.length === 0) {
    listEl.textContent = 'Nessun calendario rilevato finora. Inserisci Apple ID + Password app e premi "Rileva i miei Calendari".';
    return;
  }
  listEl.innerHTML = '<strong>Calendari rilevati (' + names.length + '):</strong> ' +
    names.map(name => `<span class="portal-chip" style="margin:2px 4px 2px 0;display:inline-block;">${name}</span>`).join('');
}

// Settings Modal Handlers
btnOpenSettings.addEventListener('click', async () => {
  currentConfig = await window.eveAPI.getConfig();
  const isAutostart = await window.eveAPI.isAutostartEnabled();

  await populateMicrophones(currentConfig.selectedMicrophoneId);

  document.getElementById('cfgUserName').value = currentConfig.userName || '';
  const cfgCity = document.getElementById('cfgUserCity');
  if (cfgCity) cfgCity.value = currentConfig.userCity || '';
  const cfgRole = document.getElementById('cfgUserRole');
  if (cfgRole) cfgRole.value = currentConfig.userRole || '';
  const cfgMascot = document.getElementById('cfgMascotName');
  if (cfgMascot) cfgMascot.value = currentConfig.mascotName || 'Guido';
  const cfgBio = document.getElementById('cfgUserBio');
  if (cfgBio) cfgBio.value = currentConfig.userBio || '';
  const cfgBuffer = document.getElementById('cfgTravelBuffer');
  if (cfgBuffer) cfgBuffer.value = currentConfig.travelBufferMinutes !== undefined ? currentConfig.travelBufferMinutes : 20;
  const cfgEmailKw = document.getElementById('cfgEmailKeywords');
  if (cfgEmailKw) {
    const kws = Array.isArray(currentConfig.priorityEmailKeywords)
      ? currentConfig.priorityEmailKeywords.join(', ')
      : (currentConfig.priorityEmailKeywords || '');
    cfgEmailKw.value = kws;
  }

  document.getElementById('cfgIcloudUrls').value = currentConfig.icloudCalendarUrls || currentConfig.icloudCalendarUrl || '';
  document.getElementById('cfgGeminiKey').value = currentConfig.geminiApiKey || '';

  // iCloud CalDAV 2-way settings
  const caldav = currentConfig.caldavSettings || {};
  discoveredCaldavCalendars = (caldav.calendars && typeof caldav.calendars === 'object' && !Array.isArray(caldav.calendars))
    ? { ...caldav.calendars }
    : {};
  const cfgCaldavEnabled = document.getElementById('cfgCaldavEnabled');
  const caldavFields = document.getElementById('caldavConfigFields');
  if (cfgCaldavEnabled && caldavFields) {
    cfgCaldavEnabled.checked = !!caldav.enabled;
    caldavFields.style.display = caldav.enabled ? 'flex' : 'none';
  }
  const cfgCaldavEmail = document.getElementById('cfgCaldavEmail');
  if (cfgCaldavEmail) cfgCaldavEmail.value = caldav.email || '';
  const cfgCaldavPass = document.getElementById('cfgCaldavPassword');
  if (cfgCaldavPass) cfgCaldavPass.value = caldav.appPassword || '';
  const calStatus = document.getElementById('caldavDiscoverStatus');
  if (calStatus) calStatus.textContent = '';
  renderCaldavCalendarsPreview(discoveredCaldavCalendars);
  const backupMsg = document.getElementById('backupStatusMsg');
  if (backupMsg) backupMsg.textContent = 'Esporta o importa impostazioni e profilo in formato JSON.';

  // Voice Engine settings
  const engine = currentConfig.voiceEngine || 'edge';
  cfgVoiceEngine.value = engine;
  updateVoiceEngineVisibility(engine);

  document.getElementById('cfgElevenLabsKey').value = currentConfig.elevenLabsApiKey || '';
  const elVoiceId = currentConfig.elevenLabsVoiceId || '21m00Tcm4TlvDq8ikWAM';
  const knownVoiceIds = ['21m00Tcm4TlvDq8ikWAM', 'EXAVITQu4vr4xnSDxMaL', 'cgSgspJ2msm6clMCkdW9', 'FGY2WhTYpPnrIDTdsKH5'];
  if (knownVoiceIds.includes(elVoiceId)) {
    cfgElevenLabsVoiceSelect.value = elVoiceId;
    customVoiceIdGroup.style.display = 'none';
  } else {
    cfgElevenLabsVoiceSelect.value = 'custom';
    document.getElementById('cfgElevenLabsCustomId').value = elVoiceId;
    customVoiceIdGroup.style.display = 'flex';
  }

  document.getElementById('cfgGeminiVoiceSelect').value = currentConfig.geminiVoice || 'Aoede';
  document.getElementById('cfgVoiceSelect').value = currentConfig.voice || 'it-IT-IsabellaNeural';

  document.getElementById('cfgStudyHours').value = currentConfig.studyGoalHours || 3;
  document.getElementById('cfgReadingHours').value = currentConfig.readingGoalHours || 1.5;
  document.getElementById('cfgGamingHours').value = currentConfig.gamingGoalHours || 2;
  document.getElementById('cfgAutoSpeak').checked = currentConfig.autoSpeakOnStartup !== false;
  document.getElementById('cfgStartup').checked = isAutostart;
  const cfgWakeWord = document.getElementById('cfgWakeWordEnabled');
  if (cfgWakeWord) cfgWakeWord.checked = currentConfig.wakeWordEnabled !== false;

  // Gmail configuration
  const gmailSettings = currentConfig.gmailSettings || {};
  const cfgGmailEnabled = document.getElementById('cfgGmailEnabled');
  const gmailConfigFields = document.getElementById('gmailConfigFields');
  cfgGmailEnabled.checked = !!gmailSettings.enabled;
  gmailConfigFields.style.display = cfgGmailEnabled.checked ? 'flex' : 'none';
  document.getElementById('cfgGmailEmail').value = gmailSettings.email || '';
  document.getElementById('cfgGmailAppPassword').value = gmailSettings.appPassword || '';
  document.getElementById('gmailTestResult').textContent = '';

  settingsModal.classList.add('active');
});

const cfgGmailEnabled = document.getElementById('cfgGmailEnabled');
if (cfgGmailEnabled) {
  cfgGmailEnabled.addEventListener('change', () => {
    document.getElementById('gmailConfigFields').style.display = cfgGmailEnabled.checked ? 'flex' : 'none';
  });
}

const btnTestGmail = document.getElementById('btnTestGmail');
if (btnTestGmail) {
  btnTestGmail.addEventListener('click', async () => {
    const email = document.getElementById('cfgGmailEmail').value.trim();
    const appPassword = document.getElementById('cfgGmailAppPassword').value.trim();
    const resultSpan = document.getElementById('gmailTestResult');
    resultSpan.style.color = '#00f0ff';
    resultSpan.textContent = 'Connessione in corso...';

    const testRes = await window.eveAPI.testGmailConnection({ email, appPassword });
    if (testRes.success) {
      resultSpan.style.color = '#10b981';
      resultSpan.textContent = '✓ Connesso con successo!';
    } else {
      resultSpan.style.color = '#ff4d6d';
      resultSpan.textContent = '✗ ' + testRes.message;
    }
  });
}

const btnRefreshMics = document.getElementById('btnRefreshMics');
if (btnRefreshMics) {
  btnRefreshMics.addEventListener('click', async () => {
    btnRefreshMics.innerHTML = iconSvg('loader');
    await populateMicrophones();
    btnRefreshMics.innerHTML = iconSvg('refresh') + ' Rileva';
  });
}

btnCloseSettings.addEventListener('click', () => settingsModal.classList.remove('active'));
btnCancelSettings.addEventListener('click', () => settingsModal.classList.remove('active'));

const cfgCaldavEnabledEl = document.getElementById('cfgCaldavEnabled');
if (cfgCaldavEnabledEl) {
  cfgCaldavEnabledEl.addEventListener('change', () => {
    const box = document.getElementById('caldavConfigFields');
    if (box) box.style.display = cfgCaldavEnabledEl.checked ? 'flex' : 'none';
  });
}

const btnDiscoverCalendars = document.getElementById('btnDiscoverCalendars');
if (btnDiscoverCalendars) {
  btnDiscoverCalendars.addEventListener('click', async () => {
    const email = (document.getElementById('cfgCaldavEmail')?.value || '').trim();
    const appPassword = (document.getElementById('cfgCaldavPassword')?.value || '').trim();
    const statusEl = document.getElementById('caldavDiscoverStatus');
    if (statusEl) {
      statusEl.style.color = '#00f0ff';
      statusEl.textContent = 'Ricerca calendari iCloud in corso...';
    }
    const res = await window.eveAPI.discoverIcloudCalendars({ email, appPassword });
    if (res && res.success) {
      discoveredCaldavCalendars = (res.calendars && typeof res.calendars === 'object') ? { ...res.calendars } : {};
      const count = Object.keys(discoveredCaldavCalendars).length;
      renderCaldavCalendarsPreview(discoveredCaldavCalendars);
      if (statusEl) {
        statusEl.style.color = '#10b981';
        statusEl.textContent = `✓ Trovati ${count} calendari!`;
      }
    } else {
      if (statusEl) {
        statusEl.style.color = '#ff4d6d';
        statusEl.textContent = '✗ ' + ((res && (res.error || res.message)) || 'Credenziali non valide o errore di rete.');
      }
    }
  });
}

const btnExportConfig = document.getElementById('btnExportConfig');
if (btnExportConfig) {
  btnExportConfig.addEventListener('click', async () => {
    const res = await window.eveAPI.exportEveConfig();
    const msgEl = document.getElementById('backupStatusMsg');
    if (res && res.success && msgEl) {
      msgEl.style.color = '#10b981';
      msgEl.textContent = '✓ Backup esportato con successo!';
    } else if (res && res.error && msgEl) {
      msgEl.style.color = '#ff4d6d';
      msgEl.textContent = '✗ Errore esportazione: ' + res.error;
    }
  });
}

const btnImportConfig = document.getElementById('btnImportConfig');
if (btnImportConfig) {
  btnImportConfig.addEventListener('click', async () => {
    const res = await window.eveAPI.importEveConfig();
    const msgEl = document.getElementById('backupStatusMsg');
    if (res && res.success) {
      currentConfig = res.config || await window.eveAPI.getConfig();
      settingsModal.classList.remove('active');
      await loadApplicationData();
    } else if (res && res.error && msgEl) {
      msgEl.style.color = '#ff4d6d';
      msgEl.textContent = '✗ Errore importazione: ' + res.error;
    }
  });
}

btnSaveSettings.addEventListener('click', async () => {
  const icloudUrlsVal = document.getElementById('cfgIcloudUrls').value.trim();
  const selectedEngine = cfgVoiceEngine.value;

  let selectedElevenLabsVoice = cfgElevenLabsVoiceSelect.value;
  if (selectedElevenLabsVoice === 'custom') {
    selectedElevenLabsVoice = document.getElementById('cfgElevenLabsCustomId').value.trim() || '21m00Tcm4TlvDq8ikWAM';
  }

  const micSelect = document.getElementById('cfgMicrophoneSelect');
  const selectedMicId = micSelect ? micSelect.value : 'default';
  const selectedMicLabel = (micSelect && micSelect.selectedIndex >= 0 && selectedMicId !== 'default')
    ? (micSelect.options[micSelect.selectedIndex].dataset.label || micSelect.options[micSelect.selectedIndex].text)
    : '';

  const kwRaw = (document.getElementById('cfgEmailKeywords')?.value || '').trim();
  const parsedKeywords = kwRaw ? kwRaw.split(',').map(k => k.trim()).filter(Boolean) : [];
  const existingCaldav = (currentConfig && currentConfig.caldavSettings) || {};

  const updatedConfig = {
    ...currentConfig,
    setupCompleted: true,
    userName: document.getElementById('cfgUserName').value.trim(),
    userCity: (document.getElementById('cfgUserCity')?.value || '').trim() || 'Roma',
    userRole: (document.getElementById('cfgUserRole')?.value || '').trim(),
    userBio: (document.getElementById('cfgUserBio')?.value || '').trim(),
    mascotName: (document.getElementById('cfgMascotName')?.value || '').trim() || 'Guido',
    travelBufferMinutes: Math.max(0, parseInt(document.getElementById('cfgTravelBuffer')?.value, 10) || 0),
    priorityEmailKeywords: parsedKeywords,
    icloudCalendarUrls: icloudUrlsVal,
    icloudCalendarUrl: icloudUrlsVal,
    caldavSettings: {
      ...existingCaldav,
      enabled: !!document.getElementById('cfgCaldavEnabled')?.checked,
      email: (document.getElementById('cfgCaldavEmail')?.value || '').trim(),
      appPassword: (document.getElementById('cfgCaldavPassword')?.value || '').trim(),
      calendars: discoveredCaldavCalendars
    },
    geminiApiKey: document.getElementById('cfgGeminiKey').value.trim(),
    voiceEngine: selectedEngine,
    elevenLabsApiKey: document.getElementById('cfgElevenLabsKey').value.trim(),
    elevenLabsVoiceId: selectedElevenLabsVoice,
    geminiVoice: document.getElementById('cfgGeminiVoiceSelect').value,
    voice: document.getElementById('cfgVoiceSelect').value,
    studyGoalHours: parseFloat(document.getElementById('cfgStudyHours').value) || 3,
    readingGoalHours: parseFloat(document.getElementById('cfgReadingHours').value) || 1.5,
    gamingGoalHours: parseFloat(document.getElementById('cfgGamingHours').value) || 2,
    autoSpeakOnStartup: document.getElementById('cfgAutoSpeak').checked,
    runAtWindowsStartup: document.getElementById('cfgStartup').checked,
    wakeWordEnabled: document.getElementById('cfgWakeWordEnabled') ? document.getElementById('cfgWakeWordEnabled').checked : true,
    selectedMicrophoneId: selectedMicId,
    selectedMicrophoneLabel: selectedMicLabel,
    gmailSettings: {
      enabled: document.getElementById('cfgGmailEnabled').checked,
      email: document.getElementById('cfgGmailEmail').value.trim(),
      appPassword: document.getElementById('cfgGmailAppPassword').value.trim(),
      checkPayments: true
    }
  };

  await window.eveAPI.saveConfig(updatedConfig);
  currentConfig = updatedConfig;
  settingsModal.classList.remove('active');
  await loadApplicationData();
});

// Add/Edit Installment Modal Handlers
btnAddInstallment.addEventListener('click', () => {
  editingInstallmentId = null;
  const modalTitle = document.getElementById('installmentModalTitle');
  if (modalTitle) modalTitle.textContent = 'Aggiungi Scadenza Rata';
  document.getElementById('newInstProvider').value = 'Klarna';
  document.getElementById('newInstDesc').value = '';
  document.getElementById('newInstAmount').value = '';
  document.getElementById('newInstCurrentNum').value = '1';
  document.getElementById('newInstTotalNum').value = '3';
  document.getElementById('newInstDate').value = new Date().toISOString().split('T')[0];
  const dateLabel = document.getElementById('instDateLabel');
  if (dateLabel) dateLabel.textContent = 'Data prima scadenza:';
  const autoGroup = document.getElementById('autoGenerateGroup');
  if (autoGroup) autoGroup.style.display = 'flex';
  const autoCheckbox = document.getElementById('newInstAutoGenerate');
  if (autoCheckbox) {
    autoCheckbox.checked = true;
    autoCheckbox.disabled = false;
  }
  updateAutoGenerateNotice();
  installmentModal.classList.add('active');
});

function updateAutoGenerateNotice() {
  const current = parseInt(document.getElementById('newInstCurrentNum').value) || 1;
  const total = parseInt(document.getElementById('newInstTotalNum').value) || 1;
  const notice = document.getElementById('autoGenerateNotice');
  const checkbox = document.getElementById('newInstAutoGenerate');

  if (!notice || !checkbox) return;

  if (total > current) {
    const remaining = total - current;
    notice.textContent = `Verrà registrata la rata ${current} e create automaticamente altre ${remaining} rate mensili (fino a ${total} di ${total})!`;
    checkbox.disabled = false;
  } else {
    notice.textContent = "Questa è l'ultima rata del piano. Verrà creata una sola rata.";
    checkbox.checked = false;
    checkbox.disabled = true;
  }
}

const curNumInput = document.getElementById('newInstCurrentNum');
const totNumInput = document.getElementById('newInstTotalNum');
if (curNumInput) curNumInput.addEventListener('input', updateAutoGenerateNotice);
if (totNumInput) totNumInput.addEventListener('input', updateAutoGenerateNotice);

btnCloseInstallment.addEventListener('click', () => {
  editingInstallmentId = null;
  installmentModal.classList.remove('active');
});

btnCancelInstallment.addEventListener('click', () => {
  editingInstallmentId = null;
  installmentModal.classList.remove('active');
});

btnSaveInstallment.addEventListener('click', async () => {
  const provider = document.getElementById('newInstProvider').value;
  const description = document.getElementById('newInstDesc').value.trim() || 'Rata generica';
  const amount = document.getElementById('newInstAmount').value.trim() || '0 €';
  const currentNum = parseInt(document.getElementById('newInstCurrentNum').value) || 1;
  const totalNum = parseInt(document.getElementById('newInstTotalNum').value) || 1;
  const dueDate = document.getElementById('newInstDate').value;
  const autoCheckbox = document.getElementById('newInstAutoGenerate');
  const autoGenerate = autoCheckbox ? autoCheckbox.checked : false;

  const item = {
    provider,
    description,
    amount,
    currentNumber: currentNum,
    totalNumber: totalNum,
    installmentNumber: `${currentNum} di ${totalNum}`,
    dueDate: dueDate || new Date().toISOString().split('T')[0],
    autoGenerateRemaining: autoGenerate
  };

  let updated;
  if (editingInstallmentId) {
    updated = await window.eveAPI.updateInstallment(editingInstallmentId, item);
  } else {
    updated = await window.eveAPI.addInstallment(item);
  }
  editingInstallmentId = null;
  renderInstallments(updated);
  installmentModal.classList.remove('active');
});

// ==========================================
// Reminders & Notification Modal Handlers
// ==========================================
let toastTimer = null;

function showNotificationToast(reminder) {
  if (!desktopNotificationToast) return;

  if (toastReminderTitle) toastReminderTitle.textContent = reminder.title || 'Notifica EVE';
  if (toastReminderMessage) toastReminderMessage.textContent = reminder.message || 'È arrivato il momento!';
  if (toastReminderTime) {
    const d = new Date();
    toastReminderTime.textContent = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  }

  desktopNotificationToast.classList.remove('closing');
  desktopNotificationToast.style.display = 'flex';

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    closeNotificationToast();
  }, 16000);
}

function closeNotificationToast() {
  if (!desktopNotificationToast) return;
  desktopNotificationToast.classList.add('closing');
  setTimeout(() => {
    desktopNotificationToast.style.display = 'none';
    desktopNotificationToast.classList.remove('closing');
  }, 300);
}

if (btnCloseNotificationToast) {
  btnCloseNotificationToast.addEventListener('click', closeNotificationToast);
}

if (btnTestReminder) {
  btnTestReminder.addEventListener('click', () => {
    playWakeChime();
    showNotificationToast({
      title: '⚡ Test Notifica EVE',
      message: 'Avvisi e promemoria a schermo attivi e operativi su PC!'
    });
    const uName = (currentConfig && currentConfig.userName) ? `${currentConfig.userName}, ` : '';
    playVocalAudio(null, `${uName}test notifica eseguito con successo! I promemoria a schermo e vocali sono attivi su PC.`);
  });
}

function openReminderModal() {
  if (!reminderModal) return;
  if (reminderTitleInput) reminderTitleInput.value = '';
  if (reminderMinutesInput) reminderMinutesInput.value = '15';
  if (reminderExactTimeInput) reminderExactTimeInput.value = '';
  if (reminderSpeakTextInput) reminderSpeakTextInput.value = '';

  // Reset chips active state
  const chips = reminderModal.querySelectorAll('.quick-chip');
  chips.forEach(c => {
    if (c.dataset.mins === '15') c.classList.add('active');
    else c.classList.remove('active');
  });

  reminderModal.classList.add('active');
  if (reminderTitleInput) reminderTitleInput.focus();
}

function closeReminderModal() {
  if (!reminderModal) return;
  reminderModal.classList.remove('active');
}

if (btnAddReminder) {
  btnAddReminder.addEventListener('click', openReminderModal);
}

if (btnCloseReminderModal) {
  btnCloseReminderModal.addEventListener('click', closeReminderModal);
}

if (btnCancelReminderModal) {
  btnCancelReminderModal.addEventListener('click', closeReminderModal);
}

// Quick chip selection
if (reminderModal) {
  const chips = reminderModal.querySelectorAll('.quick-chip');
  chips.forEach(chip => {
    chip.addEventListener('click', () => {
      chips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      const mins = chip.dataset.mins;
      if (reminderMinutesInput) reminderMinutesInput.value = mins;
      if (reminderExactTimeInput) reminderExactTimeInput.value = '';
    });
  });

  if (reminderExactTimeInput) {
    reminderExactTimeInput.addEventListener('change', () => {
      if (reminderExactTimeInput.value) {
        chips.forEach(c => c.classList.remove('active'));
      }
    });
  }
}

if (btnSaveReminder) {
  btnSaveReminder.addEventListener('click', async () => {
    const title = (reminderTitleInput ? reminderTitleInput.value : '').trim();
    if (!title) {
      if (reminderTitleInput) reminderTitleInput.focus();
      return;
    }

    let triggerTime = null;
    const exactTimeVal = reminderExactTimeInput ? reminderExactTimeInput.value : '';
    if (exactTimeVal) {
      triggerTime = new Date(exactTimeVal).toISOString();
    } else {
      const mins = parseInt(reminderMinutesInput ? reminderMinutesInput.value : '15', 10) || 15;
      triggerTime = new Date(Date.now() + mins * 60000).toISOString();
    }

    const speakText = (reminderSpeakTextInput ? reminderSpeakTextInput.value : '').trim() || title;

    try {
      if (window.eveAPI && window.eveAPI.addReminder) {
        await window.eveAPI.addReminder({
          title,
          message: title,
          triggerTime,
          speakText,
          source: 'manual'
        });
      }
      closeReminderModal();
      await loadReminders();
    } catch (err) {
      console.error('Failed to add reminder:', err);
      alert('Errore nel salvataggio del promemoria: ' + err.message);
    }
  });
}

// ==========================================
// Schedule Modal & Interactive Handlers
// ==========================================
function openScheduleModal(itemToEdit = null) {
  if (!scheduleModal) return;
  if (itemToEdit) {
    if (scheduleModalTitle) {
      scheduleModalTitle.innerHTML = `<span class="btn-icon" data-icon="edit"></span> Modifica Attività`;
    }
    if (scheduleItemId) scheduleItemId.value = itemToEdit.id || '';
    if (scheduleItemTitle) scheduleItemTitle.value = itemToEdit.title || '';
    if (scheduleItemTime) scheduleItemTime.value = itemToEdit.time || '';
    if (scheduleItemCategory) scheduleItemCategory.value = itemToEdit.category || 'study';
    if (scheduleItemDesc) scheduleItemDesc.value = itemToEdit.description || '';
  } else {
    if (scheduleModalTitle) {
      scheduleModalTitle.innerHTML = `<span class="btn-icon" data-icon="clock"></span> Nuova Attività nel Programma`;
    }
    if (scheduleItemId) scheduleItemId.value = '';
    if (scheduleItemTitle) scheduleItemTitle.value = '';
    if (scheduleItemTime) {
      const now = new Date();
      const h = now.getHours();
      scheduleItemTime.value = `${String((h + 1) % 24).padStart(2, '0')}:00 - ${String((h + 2) % 24).padStart(2, '0')}:00`;
    }
    if (scheduleItemCategory) scheduleItemCategory.value = 'study';
    if (scheduleItemDesc) scheduleItemDesc.value = '';
  }

  // Refresh icons inside modal header
  if (scheduleModalTitle) {
    const ico = scheduleModalTitle.querySelector('.btn-icon');
    if (ico && ico.dataset.icon) setIcon(ico, ico.dataset.icon);
  }

  scheduleModal.classList.add('active');
  if (scheduleItemTitle) scheduleItemTitle.focus();
}

function closeScheduleModal() {
  if (!scheduleModal) return;
  scheduleModal.classList.remove('active');
}

if (btnAddScheduleItem) {
  btnAddScheduleItem.addEventListener('click', () => openScheduleModal(null));
}

if (btnCloseScheduleModal) {
  btnCloseScheduleModal.addEventListener('click', closeScheduleModal);
}

if (btnCancelScheduleModal) {
  btnCancelScheduleModal.addEventListener('click', closeScheduleModal);
}

if (btnRegenerateSchedule) {
  btnRegenerateSchedule.addEventListener('click', async () => {
    if (window.eveAPI && window.eveAPI.regenerateSchedule) {
      const list = await window.eveAPI.regenerateSchedule();
      renderSchedule(list);
    }
  });
}

if (btnSaveScheduleItem) {
  btnSaveScheduleItem.addEventListener('click', async () => {
    const title = (scheduleItemTitle ? scheduleItemTitle.value : '').trim();
    const time = (scheduleItemTime ? scheduleItemTime.value : '').trim();
    if (!title || !time) {
      alert('Inserisci sia il titolo che la fascia oraria dell\'attività.');
      return;
    }
    const category = scheduleItemCategory ? scheduleItemCategory.value : 'study';
    const tagMap = {
      study: 'Studio',
      reading: 'Lettura',
      gaming: 'Gaming',
      sport: 'Sport',
      meal: 'Pasto',
      work: 'Lavoro',
      relax: 'Relax',
      custom: 'Attività'
    };
    const tag = tagMap[category] || 'Attività';
    const description = (scheduleItemDesc ? scheduleItemDesc.value : '').trim();
    const id = scheduleItemId ? scheduleItemId.value : '';

    try {
      if (id) {
        await window.eveAPI.updateScheduleItem(id, { title, time, category, tag, description });
      } else {
        await window.eveAPI.addScheduleItem({ title, time, category, tag, description });
      }
      closeScheduleModal();
      await loadSchedule();
    } catch (err) {
      console.error('Failed to save schedule item:', err);
      alert('Errore salvataggio attività: ' + err.message);
    }
  });
}

// ==========================================
// Collapsible Cards Manager (Menù a Tendina)
// ==========================================
function initCollapsibleCards() {
  const STORAGE_KEY = 'eve_collapsed_cards_state';
  let collapsedState = {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) collapsedState = JSON.parse(raw);
  } catch (e) {}

  const allCards = document.querySelectorAll('.main-grid .card');
  allCards.forEach(card => {
    const cardId = card.id || Array.from(card.classList).find(c => c.endsWith('-card')) || 'card';

    // Apply saved state
    if (collapsedState[cardId]) {
      card.classList.add('collapsed');
    }

    const collapseBtn = card.querySelector('.card-collapse-btn');
    if (collapseBtn) {
      collapseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleCard(card, cardId);
      });
    }

    // Also clicking on the card title toggles collapse smoothly
    const cardTitle = card.querySelector('.card-title');
    if (cardTitle) {
      cardTitle.style.cursor = 'pointer';
      cardTitle.addEventListener('click', (e) => {
        toggleCard(card, cardId);
      });
    }
  });

  function toggleCard(card, cardId) {
    const isNowCollapsed = card.classList.toggle('collapsed');
    collapsedState[cardId] = isNowCollapsed;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(collapsedState));
    } catch (e) {}
  }
}



// Markdown simple converter
function formatMarkdown(text) {
  return text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/^- (.*$)/gim, '• $1');
}

// ==========================================
// Interactive Voice & Chat with EVE
// ==========================================
const btnMic = document.getElementById('btnMic');
const micIcon = document.getElementById('micIcon');
const micLabel = document.getElementById('micLabel');
const chatInput = document.getElementById('chatInput');
const btnSendChat = document.getElementById('btnSendChat');
const chatStatusBubble = document.getElementById('chatStatusBubble');
const chatBubbleText = document.getElementById('chatBubbleText');

let mediaRecorder = null;
let audioStream = null;
let recordedAudioChunks = [];
let isRecordingAudio = false;
let silenceCheckInterval = null;
let silenceAudioCtx = null;

function playWakeChime() {
  try {
    const chimeUrl = new URL('audio/chime.wav', window.location.href).href;
    const chime = new Audio(chimeUrl);
    chime.volume = 0.85;
    chime.play().catch(e => {
      console.warn('chime.wav play failed, using WebAudio fallback:', e);
      playWebAudioSciFiChime();
    });
  } catch (e) {
    playWebAudioSciFiChime();
  }
}

function playWebAudioSciFiChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Sci-Fi Arpeggio Notes: C5, E5, G5, C6, E6
    const freqs = [523.25, 659.25, 783.99, 1046.50, 1318.51];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startTime = now + idx * 0.065;
      const duration = 0.45;

      osc.type = idx === freqs.length - 1 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.exponentialRampToValueAtTime(0.22, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(startTime);
      osc.stop(startTime + duration + 0.05);
    });

    setTimeout(() => {
      try { ctx.close(); } catch (e) {}
    }, 1200);
  } catch (err) {
    console.warn('WebAudio chime error:', err);
  }
}

async function startAudioRecording(options = {}) {
  try {
    const audioConstraints = { audio: true };
    if (currentConfig && currentConfig.selectedMicrophoneId && currentConfig.selectedMicrophoneId !== 'default') {
      audioConstraints.audio = { deviceId: { exact: currentConfig.selectedMicrophoneId } };
    }
    audioStream = await navigator.mediaDevices.getUserMedia(audioConstraints);
    recordedAudioChunks = [];

    let mimeType = 'audio/webm';
    if (!MediaRecorder.isTypeSupported('audio/webm')) {
      if (MediaRecorder.isTypeSupported('audio/mp4')) mimeType = 'audio/mp4';
      else if (MediaRecorder.isTypeSupported('audio/ogg')) mimeType = 'audio/ogg';
    }

    mediaRecorder = new MediaRecorder(audioStream, { mimeType });

    mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        recordedAudioChunks.push(event.data);
      }
    };

    mediaRecorder.onstop = async () => {
      if (silenceCheckInterval) {
        clearInterval(silenceCheckInterval);
        silenceCheckInterval = null;
      }
      if (silenceAudioCtx) {
        try { silenceAudioCtx.close(); } catch (e) {}
        silenceAudioCtx = null;
      }

      if (audioStream) {
        audioStream.getTracks().forEach(t => t.stop());
        audioStream = null;
      }

      if (recordedAudioChunks.length === 0) {
        resetMicUI();
        return;
      }

      const audioBlob = new Blob(recordedAudioChunks, { type: mimeType });
      recordedAudioChunks = [];

      btnMic.classList.remove('listening');
      btnMic.classList.remove('recording');
      setIcon(micIcon, 'loader');
      micLabel.textContent = 'Trascrizione...';
      chatStatusBubble.style.display = 'flex';
      chatBubbleText.textContent = 'Trascrivo la tua richiesta con Gemini...';

      const reader = new FileReader();
      reader.onloadend = async () => {
        try {
          const base64Audio = reader.result.split(',')[1];
          const transcribeRes = await window.eveAPI.transcribeAudio(base64Audio, mimeType);

          resetMicUI();

          if (transcribeRes && transcribeRes.success && transcribeRes.text) {
            chatInput.value = transcribeRes.text;
            await sendChatMessage(transcribeRes.text);
          } else {
            const err = (transcribeRes && transcribeRes.error) ? transcribeRes.error : 'Non sono riuscita a comprendere la registrazione. Riprova!';
            chatBubbleText.textContent = err;
          }
        } catch (tErr) {
          console.error('Transcription error:', tErr);
          resetMicUI();
          chatBubbleText.textContent = 'Errore durante la trascrizione audio.';
        }
      };
      reader.readAsDataURL(audioBlob);
    };

    mediaRecorder.start();
    isRecordingAudio = true;
    btnMic.classList.add('listening');
    btnMic.classList.add('recording');
    setIcon(micIcon, 'stop');
    micLabel.textContent = 'In ascolto... (riclicca per inviare)';
    chatStatusBubble.style.display = 'flex';
    if (options && options.isWakeSummon) {
      chatBubbleText.textContent = '✨ Ti ascolto... Dimmi pure cosa desideri!';
    } else {
      chatBubbleText.textContent = '🔴 Ti ascolto... Parla pure e clicca di nuovo il pulsante quando hai finito!';
    }

    // Rilevamento automatico della fine della frase (Silenzio)
    if (options && options.autoStopOnSilence) {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          silenceAudioCtx = new AudioCtx();
          const source = silenceAudioCtx.createMediaStreamSource(audioStream);
          const analyser = silenceAudioCtx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          let userSpoke = false;
          let silenceStart = null;
          const startTime = Date.now();
          const threshold = 14;
          const silenceDuration = 1600; // 1.6s di silenzio dopo aver parlato
          const maxIdleTime = 8500; // 8.5s se l'utente non dice nulla

          silenceCheckInterval = setInterval(() => {
            if (!isRecordingAudio) {
              clearInterval(silenceCheckInterval);
              silenceCheckInterval = null;
              return;
            }
            analyser.getByteFrequencyData(dataArray);
            let total = 0;
            for (let i = 0; i < dataArray.length; i++) total += dataArray[i];
            const avg = total / dataArray.length;

            if (avg > threshold) {
              userSpoke = true;
              silenceStart = null;
            } else if (userSpoke) {
              if (!silenceStart) {
                silenceStart = Date.now();
              } else if (Date.now() - silenceStart > silenceDuration) {
                clearInterval(silenceCheckInterval);
                silenceCheckInterval = null;
                stopAudioRecording();
              }
            } else if (!userSpoke && Date.now() - startTime > maxIdleTime) {
              // Timeout di inattività: l'utente non ha pronunciato comandi
              clearInterval(silenceCheckInterval);
              silenceCheckInterval = null;
              stopAudioRecording({ cancelIfSilent: true });
            }
          }, 150);
        }
      } catch (e) {
        console.warn('Auto silence detector error:', e);
      }
    }
  } catch (err) {
    console.error('Microphone access error:', err);
    resetMicUI();
    alert('Impossibile accedere al microfono: ' + err.message + '\nVerifica i permessi del microfono nelle impostazioni di Windows.');
  }
}

function stopAudioRecording(options = {}) {
  if (silenceCheckInterval) {
    clearInterval(silenceCheckInterval);
    silenceCheckInterval = null;
  }
  if (silenceAudioCtx) {
    try { silenceAudioCtx.close(); } catch (e) {}
    silenceAudioCtx = null;
  }

  if (options && options.cancelIfSilent) {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      isRecordingAudio = false;
      recordedAudioChunks = [];
      mediaRecorder.stop();
      if (audioStream) {
        audioStream.getTracks().forEach(t => t.stop());
        audioStream = null;
      }
    }
    resetMicUI();
    chatBubbleText.textContent = 'Nessun comando vocale rilevato. Dì «Hey Eve» quando vuoi!';
    setTimeout(() => {
      if (!isRecordingAudio) chatStatusBubble.style.display = 'none';
    }, 4000);
    return;
  }

  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    isRecordingAudio = false;
    mediaRecorder.stop();
  } else {
    resetMicUI();
  }
}

function resetMicUI() {
  isRecordingAudio = false;
  btnMic.classList.remove('listening');
  btnMic.classList.remove('recording');
  setIcon(micIcon, 'mic');
  micLabel.textContent = 'Parla a EVE';
}

if (btnMic) {
  btnMic.addEventListener('click', () => {
    if (isRecordingAudio) {
      stopAudioRecording();
    } else {
      startAudioRecording();
    }
  });
}

// Ascolto Wake Word ("Hey Eve" / "Sveglia Eve")
if (window.eveAPI && window.eveAPI.onWakeWordActivated) {
  window.eveAPI.onWakeWordActivated(async (data) => {
    console.log('[EVE] Wake word ricevuta:', data);

    // Se stiamo già riproducendo audio (es. briefing del mattino o risposta precedente), interrompilo
    if (audioPlayer && !audioPlayer.paused) {
      audioPlayer.pause();
      audioPlayer.currentTime = 0;
    }
    if ('speechSynthesis' in window && window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
    }

    // Se già in registrazione, non sovrapporre
    if (isRecordingAudio) return;

    // 1. Suono Chime Futuristico immediato
    playWakeChime();

    // Feedback visivo immediato
    chatStatusBubble.style.display = 'flex';
    chatBubbleText.textContent = '⚡ Eve sveglia! Un momento...';
    btnMic.classList.add('listening');

    // 2. Pronuncia vocale "Dimmi!" e avvio ascolto
    setTimeout(() => {
      playDimmiAndListen();
    }, 350);
  });
}

function playDimmiAndListen() {
  let listeningTriggered = false;
  const startListeningOnce = () => {
    if (listeningTriggered) return;
    listeningTriggered = true;
    startAudioRecording({ autoStopOnSilence: true, isWakeSummon: true });
  };

  try {
    const dimmiUrl = new URL('audio/dimmi.mp3', window.location.href).href;
    const dimmiAudio = new Audio(dimmiUrl);
    dimmiAudio.volume = 1.0;

    dimmiAudio.onended = () => {
      startListeningOnce();
    };

    dimmiAudio.onerror = async () => {
      console.warn('Errore riproduzione dimmi.mp3 locale, provo sintesi vocale di fallback...');
      try {
        const cfg = await window.eveAPI.getConfig();
        const speechRes = await window.eveAPI.synthesizeSpeech('Dimmi!', cfg);
        const dataUrl = (typeof speechRes === 'string') 
          ? speechRes 
          : (speechRes && speechRes.audioData ? `data:${speechRes.mimeType || 'audio/mp3'};base64,${speechRes.audioData}` : null);
        if (dataUrl) {
          const snd = new Audio(dataUrl);
          snd.onended = startListeningOnce;
          snd.onerror = startListeningOnce;
          await snd.play();
          return;
        }
      } catch (err) {
        console.warn('Fallback vocale fallito:', err);
      }
      startListeningOnce();
    };

    dimmiAudio.play().catch(playErr => {
      console.warn('Autoplay bloccato per dimmi.mp3:', playErr);
      dimmiAudio.onerror();
    });
  } catch (e) {
    console.warn('Errore avvio voce Dimmi:', e);
    startListeningOnce();
  }
}

function formatChatReply(text) {
  if (!text) return '';
  let safe = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Markdown links [Title](url)
  safe = safe.replace(/\[([^\]]+)\]\((https?:\/\/[^\s\)]+)\)/g, '<a href="$2" class="chat-link" target="_blank" data-url="$2">$1 ↗</a>');

  // Bold **text**
  safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Raw URLs (not already part of an anchor href)
  safe = safe.replace(/(^|[\s\n])(https?:\/\/[^\s<]+)/g, '$1<a href="$2" class="chat-link" target="_blank" data-url="$2">$2 ↗</a>');

  // Newlines
  safe = safe.replace(/\n/g, '<br>');

  return safe;
}

if (chatBubbleText) {
  chatBubbleText.addEventListener('click', (e) => {
    const link = e.target.closest('.chat-link');
    if (link && link.dataset.url && window.eveAPI && window.eveAPI.openExternalUrl) {
      e.preventDefault();
      window.eveAPI.openExternalUrl(link.dataset.url);
    }
  });
}

// ==============================================================
// Cronologia Conversazione & Riepilogo Vocale
// ==============================================================

function formatMessageTime(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (isNaN(d.getTime())) return '';
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function updateChatHistoryUIState() {
  const items = document.querySelectorAll('#chatHistoryMessages .chat-history-item:not(.eve-typing)');
  const count = items.length;
  const badge = document.getElementById('chatHistoryCountBadge');
  const clearBtn = document.getElementById('btnClearChatHistory');

  if (badge) {
    if (count > 0) {
      badge.textContent = String(count);
      badge.style.display = 'inline-block';
    } else {
      badge.style.display = 'none';
    }
  }

  if (clearBtn) {
    clearBtn.style.display = count > 0 ? 'inline-block' : 'none';
  }
}

function getFullChatTranscript() {
  const parts = [];
  const speechEl = document.getElementById('speechTextDisplay');
  if (speechEl && speechEl.textContent && !speechEl.textContent.includes('Sto raccogliendo i tuoi impegni')) {
    parts.push(`[Eve • Briefing iniziale]\n${speechEl.textContent.trim()}`);
  }

  const historyItems = document.querySelectorAll('#chatHistoryMessages .chat-history-item:not(.eve-typing)');
  historyItems.forEach(item => {
    const sender = item.querySelector('.chat-item-sender')?.textContent?.trim() || 'Messaggio';
    const time = item.querySelector('.chat-item-time')?.textContent?.trim() || '';
    const bubble = item.querySelector('.chat-item-bubble');
    if (bubble) {
      const clone = bubble.cloneNode(true);
      const actions = clone.querySelector('.chat-item-actions');
      if (actions) actions.remove();
      const text = clone.innerText.trim();
      if (text) {
        parts.push(`[${sender}${time ? ' - ' + time : ''}]\n${text}`);
      }
    }
  });

  return parts.join('\n\n');
}

function appendChatMessageToHistory(role, text, timestamp = new Date()) {
  if (!text || typeof text !== 'string') return;
  const cleanText = text.trim();
  if (!cleanText) return;

  const container = document.getElementById('chatHistoryMessages');
  if (!container) return;

  const item = document.createElement('div');
  const isUser = role === 'user';
  item.className = `chat-history-item ${isUser ? 'user-entry' : 'eve-entry'}`;

  const header = document.createElement('div');
  header.className = 'chat-item-header';

  const sender = document.createElement('span');
  sender.className = `chat-item-sender ${isUser ? 'user-sender' : 'eve-sender'}`;
  if (isUser) {
    sender.textContent = 'Tu';
  } else {
    sender.innerHTML = '<span class="chat-dot"></span> Eve';
  }

  const timeSpan = document.createElement('span');
  timeSpan.className = 'chat-item-time';
  timeSpan.textContent = formatMessageTime(timestamp);

  header.appendChild(sender);
  header.appendChild(timeSpan);

  const bubble = document.createElement('div');
  bubble.className = `chat-item-bubble ${isUser ? 'user-bubble' : 'eve-bubble'}`;

  if (isUser) {
    const p = document.createElement('p');
    p.textContent = cleanText;
    bubble.appendChild(p);
  } else {
    bubble.innerHTML = formatChatReply(cleanText);

    // Azione rapida: riascolta la risposta di Eve
    const actions = document.createElement('div');
    actions.className = 'chat-item-actions';

    const replayBtn = document.createElement('button');
    replayBtn.className = 'chat-action-mini-btn';
    replayBtn.innerHTML = '<span class="btn-icon" data-icon="volume"></span> Riascolta';
    replayBtn.title = 'Riascolta questa risposta con la voce di Eve';
    replayBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      playVocalAudio(null, cleanText);
    });

    actions.appendChild(replayBtn);
    bubble.appendChild(actions);
  }

  item.appendChild(header);
  item.appendChild(bubble);

  // Inserisci prima dell'indicatore di digitazione se presente
  const typingEl = document.getElementById('eveTypingIndicator');
  if (typingEl && typingEl.parentNode === container) {
    container.insertBefore(item, typingEl);
  } else {
    container.appendChild(item);
  }

  // Scroll morbido verso l'ultimo messaggio
  const scrollWrapper = document.getElementById('chatHistoryContainer');
  if (scrollWrapper) {
    scrollWrapper.scrollTop = scrollWrapper.scrollHeight;
  }

  updateChatHistoryUIState();
}

function showEveTypingIndicator() {
  const container = document.getElementById('chatHistoryMessages');
  if (!container) return;
  if (document.getElementById('eveTypingIndicator')) return;

  const item = document.createElement('div');
  item.id = 'eveTypingIndicator';
  item.className = 'chat-history-item eve-entry eve-typing';

  const header = document.createElement('div');
  header.className = 'chat-item-header';
  const sender = document.createElement('span');
  sender.className = 'chat-item-sender eve-sender';
  sender.innerHTML = '<span class="chat-dot"></span> Eve';
  header.appendChild(sender);

  const bubble = document.createElement('div');
  bubble.className = 'chat-item-bubble eve-bubble';
  bubble.innerHTML = 'Eve sta elaborando la risposta <span class="typing-pulse-dot"></span><span class="typing-pulse-dot"></span><span class="typing-pulse-dot"></span>';

  item.appendChild(header);
  item.appendChild(bubble);
  container.appendChild(item);

  const scrollWrapper = document.getElementById('chatHistoryContainer');
  if (scrollWrapper) {
    scrollWrapper.scrollTop = scrollWrapper.scrollHeight;
  }
}

function removeEveTypingIndicator() {
  const el = document.getElementById('eveTypingIndicator');
  if (el) el.remove();
}

async function loadConversationHistory() {
  if (!window.eveAPI || !window.eveAPI.getConversationHistory) return;
  try {
    const history = await window.eveAPI.getConversationHistory();
    const container = document.getElementById('chatHistoryMessages');
    if (!container) return;
    container.innerHTML = '';

    if (Array.isArray(history) && history.length > 0) {
      history.forEach(item => {
        if (item && item.text) {
          appendChatMessageToHistory(item.role, item.text, item.timestamp);
        }
      });
    }

    updateChatHistoryUIState();
  } catch (err) {
    console.warn('Errore caricamento cronologia conversazione:', err);
  }
}

// Click delegation per link esterni nel container della cronologia
const chatHistoryContainer = document.getElementById('chatHistoryContainer');
if (chatHistoryContainer) {
  chatHistoryContainer.addEventListener('click', (e) => {
    const link = e.target.closest('.chat-link');
    if (link && link.dataset.url && window.eveAPI && window.eveAPI.openExternalUrl) {
      e.preventDefault();
      window.eveAPI.openExternalUrl(link.dataset.url);
    }
  });
}

// Pulsante Cancella Cronologia
const btnClearChatHistory = document.getElementById('btnClearChatHistory');
if (btnClearChatHistory) {
  btnClearChatHistory.addEventListener('click', async () => {
    if (confirm('Vuoi davvero cancellare la cronologia dei messaggi con Eve?')) {
      if (window.eveAPI && window.eveAPI.clearConversationHistory) {
        await window.eveAPI.clearConversationHistory();
      }
      const container = document.getElementById('chatHistoryMessages');
      if (container) container.innerHTML = '';
      updateChatHistoryUIState();
    }
  });
}

async function sendChatMessage(text) {
  const message = (text || chatInput.value).trim();
  if (!message) return;

  chatInput.value = '';
  chatStatusBubble.style.display = 'flex';
  chatBubbleText.textContent = 'Sto pensando alla risposta...';

  // Se la sezione Riepilogo Vocale è compressa, espandila per mostrare la conversazione
  const cardBriefing = document.getElementById('cardBriefing');
  if (cardBriefing && cardBriefing.classList.contains('collapsed')) {
    cardBriefing.classList.remove('collapsed');
    const collapseBtn = cardBriefing.querySelector('.card-collapse-btn');
    if (collapseBtn) collapseBtn.setAttribute('aria-expanded', 'true');
  }

  // Scrivi la domanda subito nel Riepilogo Vocale
  appendChatMessageToHistory('user', message, new Date());
  showEveTypingIndicator();

  try {
    const response = await window.eveAPI.chatWithEve(message);
    removeEveTypingIndicator();

    if (response && response.success && response.replyText) {
      chatBubbleText.innerHTML = formatChatReply(response.replyText);

      // Scrivi la risposta di Eve nel Riepilogo Vocale
      appendChatMessageToHistory('assistant', response.replyText, new Date());

      // Play vocal response
      if (response.audioData || response.replyText) {
        await playVocalAudio(response.audioData, response.replyText);
      }

      // If an event was created or study was started/stopped, refresh dashboard data
      if (response.calendarRefreshNeeded) {
        await loadApplicationData();
      }
      if (response.scheduleRefreshNeeded) {
        await loadSchedule();
      }
      await loadReminders();
    } else {
      const errMsg = (response && response.error) ? `Errore: ${response.error}` : 'Scusami, non sono riuscita a elaborare la risposta in questo momento.';
      chatBubbleText.textContent = errMsg;
      appendChatMessageToHistory('assistant', errMsg, new Date());
    }
    await refreshStudyCard();
  } catch (err) {
    console.error('Chat error:', err);
    removeEveTypingIndicator();
    chatBubbleText.textContent = 'Si è verificato un errore di connessione.';
    appendChatMessageToHistory('assistant', 'Si è verificato un errore di connessione.', new Date());
  }
}

if (btnSendChat) {
  btnSendChat.addEventListener('click', () => sendChatMessage());
}

if (chatInput) {
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      sendChatMessage();
    }
  });
}

const btnToggleWidget = document.getElementById('btnToggleWidget');
if (btnToggleWidget && window.eveAPI && window.eveAPI.toggleWidget) {
  btnToggleWidget.addEventListener('click', () => {
    window.eveAPI.toggleWidget();
  });
}

// Ricezione notifiche e promemoria a schermo
if (window.eveAPI && window.eveAPI.onReminderTriggered) {
  window.eveAPI.onReminderTriggered((reminder) => {
    playWakeChime();
    showNotificationToast(reminder);
    if (chatStatusBubble && chatBubbleText) {
      chatStatusBubble.style.display = 'flex';
      chatBubbleText.textContent = `🔔 NOTIFICA A SCHERMO: ${reminder.title} - ${reminder.message}`;
    }
    loadReminders();
  });
}

if (window.eveAPI && window.eveAPI.onPlayReminderAudio) {
  window.eveAPI.onPlayReminderAudio(async (audioUrl) => {
    await playVocalAudio(audioUrl, 'Notifica a schermo');
  });
}

// iPhone Modal Handler (Aperto da Impostazioni)
if (btnOpenMobileModal && mobileModal) {
  let localServerUrl = 'http://192.168.1.2:3333';
  let httpsTunnelUrl = null;
  let activeMobileTab = 'tunnel'; // Default to remote tunnel for out-of-home access

  const btnTabLocalWifi = document.getElementById('btnTabLocalWifi');
  const btnTabHttpsTunnel = document.getElementById('btnTabHttpsTunnel');
  const btnCopyMobileLink = document.getElementById('btnCopyMobileLink');
  const mobileModalDesc = document.getElementById('mobileModalDesc');
  const mobileLinkTypeLabel = document.getElementById('mobileLinkTypeLabel');
  const tunnelStatusIndicator = document.getElementById('tunnelStatusIndicator');

  // Listen for background auto-started tunnel from main process
  if (window.eveAPI && window.eveAPI.onMobileTunnelReady) {
    window.eveAPI.onMobileTunnelReady((data) => {
      if (data && data.url) {
        httpsTunnelUrl = data.url;
        if (mobileModal.classList.contains('active')) {
          renderMobileModalView();
        }
      }
    });
  }

  async function updateQrImage(url) {
    if (!url || !mobileQrImg) return;
    try {
      if (window.eveAPI && window.eveAPI.generateQRCode) {
        const dataUri = await window.eveAPI.generateQRCode(url);
        if (dataUri) {
          mobileQrImg.src = dataUri;
          return;
        }
      }
    } catch (err) {
      console.warn('[QR] Local QR generation error:', err);
    }
    mobileQrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=170x170&data=${encodeURIComponent(url)}`;
  }

  function renderMobileModalView() {
    if (activeMobileTab === 'local') {
      if (btnTabLocalWifi) { btnTabLocalWifi.className = 'action-btn primary'; }
      if (btnTabHttpsTunnel) { btnTabHttpsTunnel.className = 'action-btn secondary'; }
      if (mobileModalDesc) {
        mobileModalDesc.textContent = '🏠 Rete locale Wi-Fi di casa: veloce quando PC e iPhone sono agganciati allo stesso modem Wi-Fi.';
      }
      if (mobileLinkTypeLabel) {
        mobileLinkTypeLabel.textContent = 'Indirizzo Wi-Fi Diretto:';
      }
      if (mobileLinkUrl) {
        mobileLinkUrl.textContent = localServerUrl;
        mobileLinkUrl.href = localServerUrl;
      }
      updateQrImage(localServerUrl);
      if (tunnelStatusIndicator) {
        tunnelStatusIndicator.style.display = 'none';
      }
    } else {
      if (btnTabLocalWifi) { btnTabLocalWifi.className = 'action-btn secondary'; }
      if (btnTabHttpsTunnel) { btnTabHttpsTunnel.className = 'action-btn primary'; }
      if (mobileModalDesc) {
        mobileModalDesc.textContent = '🌍 Connessione remota protetta HTTPS: funziona ovunque nel mondo su rete 4G/5G, ufficio o altri Wi-Fi!';
      }
      if (mobileLinkTypeLabel) {
        mobileLinkTypeLabel.textContent = 'Indirizzo Remoto Globale (HTTPS):';
      }
      if (httpsTunnelUrl) {
        if (mobileLinkUrl) {
          mobileLinkUrl.textContent = httpsTunnelUrl;
          mobileLinkUrl.href = httpsTunnelUrl;
        }
        updateQrImage(httpsTunnelUrl);
        if (tunnelStatusIndicator) {
          tunnelStatusIndicator.style.display = 'block';
          const isNgrok = httpsTunnelUrl.includes('ngrok');
          const title = isNgrok ? '● Tunnel ngrok Attivo' : '● Tunnel HTTPS Sicuro Attivo';
          tunnelStatusIndicator.innerHTML = `<span style="color: #34d399; font-weight: 700;">${title}</span> • Pronto per 4G/5G e ovunque`;
        }
      } else {
        if (mobileLinkUrl) {
          mobileLinkUrl.textContent = 'Avvio Tunnel remoto in corso...';
          mobileLinkUrl.href = '#';
        }
        if (tunnelStatusIndicator) {
          tunnelStatusIndicator.style.display = 'block';
          tunnelStatusIndicator.innerHTML = '<span style="color: #d4af37;">⏳ Creazione tunnel sicuro SSL in corso...</span>';
        }
      }
    }
  }

  if (btnTabLocalWifi) {
    btnTabLocalWifi.addEventListener('click', () => {
      activeMobileTab = 'local';
      renderMobileModalView();
    });
  }

  if (btnTabHttpsTunnel) {
    btnTabHttpsTunnel.addEventListener('click', async () => {
      activeMobileTab = 'tunnel';
      renderMobileModalView();
      if (!httpsTunnelUrl && window.eveAPI && window.eveAPI.startMobileTunnel) {
        try {
          const res = await window.eveAPI.startMobileTunnel();
          if (res && res.url) {
            httpsTunnelUrl = res.url;
            renderMobileModalView();
          } else if (typeof res === 'string') {
            httpsTunnelUrl = res;
            renderMobileModalView();
          }
        } catch (tErr) {
          console.warn('Errore avvio tunnel:', tErr);
          if (tunnelStatusIndicator) {
            tunnelStatusIndicator.innerHTML = '<span style="color: #ef4444;">Errore avvio tunnel remoto. Usa la rete Wi-Fi locale.</span>';
          }
        }
      }
    });
  }

  if (btnCopyMobileLink) {
    btnCopyMobileLink.addEventListener('click', async () => {
      const urlToCopy = activeMobileTab === 'tunnel' ? (httpsTunnelUrl || mobileLinkUrl.textContent) : localServerUrl;
      if (!urlToCopy || urlToCopy.startsWith('Avvio')) return;
      try {
        await navigator.clipboard.writeText(urlToCopy);
        const origText = btnCopyMobileLink.textContent;
        btnCopyMobileLink.textContent = '✅ Copiato!';
        setTimeout(() => { btnCopyMobileLink.textContent = origText; }, 2000);
      } catch (e) {
        prompt('Copia indirizzo:', urlToCopy);
      }
    });
  }

  btnOpenMobileModal.addEventListener('click', async () => {
    try {
      if (settingsModal) {
        settingsModal.classList.remove('active');
      }
      activeMobileTab = 'tunnel'; // Prefer global remote tunnel
      renderMobileModalView();
      mobileModal.classList.add('active');

      if (window.eveAPI && window.eveAPI.getMobileServerInfo) {
        const info = await window.eveAPI.getMobileServerInfo();
        if (info && info.url) localServerUrl = info.url;
        if (info && info.tunnelUrl) {
          httpsTunnelUrl = info.tunnelUrl;
          renderMobileModalView();
        } else if (window.eveAPI.startMobileTunnel) {
          // If not started yet, start it now
          window.eveAPI.startMobileTunnel().then(res => {
            if (res && res.url) {
              httpsTunnelUrl = res.url;
              renderMobileModalView();
            }
          }).catch(err => console.warn(err));
        }
      }
    } catch (e) {
      console.warn('Errore apertura mobile modal:', e);
      mobileModal.classList.add('active');
    }
  });

  if (btnCloseMobileModal) {
    btnCloseMobileModal.addEventListener('click', () => mobileModal.classList.remove('active'));
  }
  if (btnDoneMobileModal) {
    btnDoneMobileModal.addEventListener('click', () => mobileModal.classList.remove('active'));
  }
  mobileModal.addEventListener('click', (e) => {
    if (e.target === mobileModal) {
      mobileModal.classList.remove('active');
    }
  });
}

// Periodic background refresh for reminders, countdowns & study progress
setInterval(() => {
  loadReminders();
  refreshStudyCard();
}, 12000);

// ==========================================
// First-Run Onboarding Wizard Logic
// ==========================================
let currentWizardStep = 1;

function setWizardStep(step) {
  currentWizardStep = Math.max(1, Math.min(3, step));
  const subtitles = {
    1: 'Passaggio 1 di 3 — Profilo e Voce',
    2: 'Passaggio 2 di 3 — Intelligenza AI (Opzionale)',
    3: 'Passaggio 3 di 3 — Calendari e Obiettivi'
  };
  const subEl = document.getElementById('wizStepSubtitle');
  if (subEl) subEl.textContent = subtitles[currentWizardStep];

  document.querySelectorAll('.wizard-pane').forEach((pane, idx) => {
    pane.classList.toggle('active', (idx + 1) === currentWizardStep);
  });
  document.querySelectorAll('.wizard-step-dot').forEach((dot) => {
    const s = parseInt(dot.dataset.step, 10);
    dot.classList.toggle('active', s === currentWizardStep);
    dot.classList.toggle('done', s < currentWizardStep);
  });

  const btnPrev = document.getElementById('btnWizPrev');
  const btnNext = document.getElementById('btnWizNext');
  const btnFinish = document.getElementById('btnFinishOnboarding');
  if (btnPrev) btnPrev.style.visibility = currentWizardStep > 1 ? 'visible' : 'hidden';
  if (btnNext) btnNext.style.display = currentWizardStep < 3 ? 'inline-flex' : 'none';
  if (btnFinish) btnFinish.style.display = currentWizardStep === 3 ? 'inline-flex' : 'none';
}

function openOnboardingWizard() {
  const modal = document.getElementById('onboardingModal');
  if (!modal) return;
  if (currentConfig) {
    const n = document.getElementById('wizUserName');
    if (n) n.value = currentConfig.userName || '';
    const c = document.getElementById('wizUserCity');
    if (c) c.value = currentConfig.userCity || 'Roma';
    const r = document.getElementById('wizUserRole');
    if (r) r.value = currentConfig.userRole || '';
    const v = document.getElementById('wizVoiceEngine');
    if (v) v.value = currentConfig.voiceEngine || 'edge';
    const k = document.getElementById('wizGeminiKey');
    if (k) k.value = currentConfig.geminiApiKey || '';
    const u = document.getElementById('wizIcloudUrls');
    if (u) u.value = currentConfig.icloudCalendarUrls || '';
  }
  setWizardStep(1);
  modal.classList.add('active');
}

(function wireOnboardingWizard() {
  const modal = document.getElementById('onboardingModal');
  if (!modal) return;
  const btnPrev = document.getElementById('btnWizPrev');
  const btnNext = document.getElementById('btnWizNext');
  const btnFinish = document.getElementById('btnFinishOnboarding');
  const btnSkip = document.getElementById('btnSkipOnboarding');
  const btnGemini = document.getElementById('btnOpenGeminiStudio');
  const btnImp = document.getElementById('btnImportWizardBackup');

  if (btnPrev) btnPrev.addEventListener('click', () => setWizardStep(currentWizardStep - 1));
  if (btnNext) btnNext.addEventListener('click', () => setWizardStep(currentWizardStep + 1));
  if (btnGemini) {
    btnGemini.addEventListener('click', () => window.eveAPI.openExternalUrl('https://aistudio.google.com/app/apikey'));
  }
  if (btnImp) {
    btnImp.addEventListener('click', async () => {
      const res = await window.eveAPI.importEveConfig();
      if (res && res.success) {
        currentConfig = res.config || await window.eveAPI.getConfig();
        modal.classList.remove('active');
        await loadApplicationData();
      }
    });
  }
  if (btnSkip) {
    btnSkip.addEventListener('click', async () => {
      const updated = { ...(currentConfig || {}), setupCompleted: true };
      await window.eveAPI.saveConfig(updated);
      currentConfig = updated;
      modal.classList.remove('active');
    });
  }
  if (btnFinish) {
    btnFinish.addEventListener('click', async () => {
      const urls = (document.getElementById('wizIcloudUrls')?.value || '').trim();
      const updated = {
        ...(currentConfig || {}),
        setupCompleted: true,
        userName: (document.getElementById('wizUserName')?.value || '').trim(),
        userCity: (document.getElementById('wizUserCity')?.value || '').trim() || 'Roma',
        userRole: (document.getElementById('wizUserRole')?.value || '').trim(),
        voiceEngine: document.getElementById('wizVoiceEngine')?.value || 'edge',
        geminiApiKey: (document.getElementById('wizGeminiKey')?.value || '').trim(),
        icloudCalendarUrls: urls,
        icloudCalendarUrl: urls,
        studyGoalHours: parseFloat(document.getElementById('wizStudyHours')?.value) || 3,
        readingGoalHours: parseFloat(document.getElementById('wizReadingHours')?.value) || 1.5,
        gamingGoalHours: parseFloat(document.getElementById('wizGamingHours')?.value) || 2
      };
      await window.eveAPI.saveConfig(updated);
      currentConfig = updated;
      modal.classList.remove('active');
      await loadApplicationData();
    });
  }
})();

// Refresh study card when window regains focus (e.g. after sleep or returning to EVE)
window.addEventListener('focus', () => {
  refreshStudyCard();
});

