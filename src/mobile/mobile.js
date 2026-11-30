// ============================================================
// EVE MOBILE CLIENT CONTROLLER (iOS PWA)
// Color Palette: Nero (#0a0b0e), Rosso (#e02438), Oro (#d4af37)
// Full PC Parity: Live Chat History, Daily Schedule, Study Reset
// ============================================================

const state = {
  activeTab: 'tabHome',
  events: { today: [], upcoming: [] },
  agendaFilter: 'today',
  briefing: null,
  schedule: [],
  conversationHistory: [],
  studyStatus: { isStudyActive: false, currentSessionClock: '00:00:00', todayFormatted: '0m', progressPercent: 0 },
  reminders: [],
  installments: [],
  isRecording: false,
  mediaRecorder: null,
  audioChunks: [],
  lastAudioUrl: null,
  serverUrl: ''
};

// DOM References - Header & Navigation
const connectionDot = document.getElementById('connectionDot');
const headerDate = document.getElementById('headerDate');
const btnRefresh = document.getElementById('btnRefresh');
const btnSettings = document.getElementById('btnSettings');

// DOM References - Home Tab
const welcomeTitle = document.getElementById('welcomeTitle');
const welcomeSubtitle = document.getElementById('welcomeSubtitle');
const studyPill = document.getElementById('studyPill');
const studyPillText = document.getElementById('studyPillText');

const mobileOrb = document.getElementById('mobileOrb');
const orbIcon = document.getElementById('orbIcon');
const orbHint = document.getElementById('orbHint');
const waveVisualizer = document.getElementById('waveVisualizer');
const chatInput = document.getElementById('chatInput');
const btnSendChat = document.getElementById('btnSendChat');

// Chat History Elements
const cardChatHistory = document.getElementById('cardChatHistory');
const chatHistoryContainer = document.getElementById('chatHistoryContainer');
const chatHistoryMessages = document.getElementById('chatHistoryMessages');
const chatCountBadge = document.getElementById('chatCountBadge');
const btnCopyChat = document.getElementById('btnCopyChat');
const btnClearChat = document.getElementById('btnClearChat');
const briefingText = document.getElementById('briefingText');
const briefingTime = document.getElementById('briefingTime');

// Daily Schedule Elements
const cardSchedule = document.getElementById('cardSchedule');
const scheduleTimeline = document.getElementById('scheduleTimeline');
const scheduleCountBadge = document.getElementById('scheduleCountBadge');
const btnAddScheduleItem = document.getElementById('btnAddScheduleItem');
const btnRegenerateSchedule = document.getElementById('btnRegenerateSchedule');

const scheduleModal = document.getElementById('scheduleModal');
const scheduleModalTitle = document.getElementById('scheduleModalTitle');
const btnCloseScheduleModal = document.getElementById('btnCloseScheduleModal');
const btnSaveScheduleItem = document.getElementById('btnSaveScheduleItem');
const scheduleItemId = document.getElementById('scheduleItemId');
const inputScheduleTitle = document.getElementById('inputScheduleTitle');
const inputScheduleTime = document.getElementById('inputScheduleTime');
const inputScheduleCategory = document.getElementById('inputScheduleCategory');
const inputScheduleDesc = document.getElementById('inputScheduleDesc');

// Agenda Elements
const agendaList = document.getElementById('agendaList');
const agendaCountBadge = document.getElementById('agendaCountBadge');

// Study Tab Elements
const studyHeroStatusText = document.getElementById('studyHeroStatusText');
const studyHeroIndicator = document.getElementById('studyHeroIndicator');
const studyBigClock = document.getElementById('studyBigClock');
const studyProgressFill = document.getElementById('studyProgressFill');
const btnStudyStart = document.getElementById('btnStudyStart');
const btnStudyStop = document.getElementById('btnStudyStop');
const btnStudyReset = document.getElementById('btnStudyReset');
const btnStudyReview = document.getElementById('btnStudyReview');
const statTodayTime = document.getElementById('statTodayTime');
const statGoal = document.getElementById('statGoal');
const statProgress = document.getElementById('statProgress');
const btnOpenDriveDoc = document.getElementById('btnOpenDriveDoc');

// Reminders & Notifications Elements
const remindersList = document.getElementById('remindersList');
const btnOpenAddReminder = document.getElementById('btnOpenAddReminder');
const addReminderModal = document.getElementById('addReminderModal');
const btnCloseReminderModal = document.getElementById('btnCloseReminderModal');
const btnSaveReminder = document.getElementById('btnSaveReminder');
const inputReminderTitle = document.getElementById('inputReminderTitle');
const inputReminderMinutes = document.getElementById('inputReminderMinutes');

const iosNotificationBanner = document.getElementById('iosNotificationBanner');
const notifStatusBadge = document.getElementById('notifStatusBadge');
const notifStatusText = document.getElementById('notifStatusText');
const notifBannerDesc = document.getElementById('notifBannerDesc');
const btnTestNotification = document.getElementById('btnTestNotification');
const btnEnableIos = document.getElementById('btnEnableIosNotifications');

const notificationToast = document.getElementById('notificationToast');
const toastTitle = document.getElementById('toastTitle');
const toastDesc = document.getElementById('toastDesc');
const btnCloseToast = document.getElementById('btnCloseToast');

const iosNotificationModal = document.getElementById('iosNotificationModal');
const btnCloseNotificationModal = document.getElementById('btnCloseNotificationModal');
const iosModalTitle = document.getElementById('iosModalTitle');
const iosModalBody = document.getElementById('iosModalBody');

// Installments Elements
const installmentsList = document.getElementById('installmentsList');
const rateBadge = document.getElementById('rateBadge');

// Settings Modal
const settingsModal = document.getElementById('settingsModal');
const btnCloseSettings = document.getElementById('btnCloseSettings');
const btnSaveSettings = document.getElementById('btnSaveSettings');
const inputServerUrl = document.getElementById('inputServerUrl');
const inputUserName = document.getElementById('inputUserName');

// Audio Element
const audioPlayer = document.getElementById('audioPlayer');

// ============================================================
// INITIALIZATION
// ============================================================
window.addEventListener('DOMContentLoaded', async () => {
  initServiceWorker();
  initServerUrl();
  updateHeaderDate();
  setupTabNavigation();
  initCollapsibleCards();
  setupEventListeners();
  checkNotificationPermission();

  await loadAllData();

  // Periodic poll every 5s
  setInterval(() => {
    pollStatus();
    checkLocalReminders();
  }, 5000);
});

function initServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(() => {
      console.log('[EVE Mobile] Service Worker registrato con successo.');
    }).catch(err => {
      console.warn('[EVE Mobile] Errore Service Worker:', err);
    });
  }
}

function isPrivateHost(urlStr) {
  if (!urlStr) return false;
  try {
    const u = new URL(urlStr, window.location.origin);
    const host = u.hostname;
    return host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.') || host.startsWith('10.') || /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host);
  } catch (e) {
    return false;
  }
}

function initServerUrl() {
  const currentOrigin = window.location.origin;
  const saved = localStorage.getItem('eve_server_url');

  // Se l'app viene aperta via tunnel pubblico HTTPS (es. trycloudflare.com o ngrok)
  if (window.location.protocol === 'https:' && !currentOrigin.includes('localhost')) {
    state.serverUrl = currentOrigin;
    localStorage.setItem('eve_server_url', currentOrigin);
  } else if (saved && saved.startsWith('http')) {
    state.serverUrl = saved.replace(/\/$/, '');
  } else if (currentOrigin && currentOrigin.startsWith('http')) {
    state.serverUrl = currentOrigin;
  } else {
    state.serverUrl = '';
  }

  if (inputServerUrl) inputServerUrl.value = state.serverUrl;
  const savedUser = localStorage.getItem('eve_user_name') || 'Utente';
  if (inputUserName) inputUserName.value = savedUser;
  if (welcomeTitle) welcomeTitle.textContent = savedUser === 'Utente' ? 'Benvenuto' : savedUser;
}

function getServerUrl() {
  return state.serverUrl || window.location.origin;
}

function updateHeaderDate() {
  const now = new Date();
  const options = { weekday: 'short', day: 'numeric', month: 'short' };
  if (headerDate) headerDate.textContent = new Intl.DateTimeFormat('it-IT', options).format(now);
  if (briefingTime) briefingTime.textContent = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' }).format(now);

  const hour = now.getHours();
  if (welcomeSubtitle) {
    if (hour >= 5 && hour < 12) welcomeSubtitle.textContent = 'BUONGIORNO';
    else if (hour >= 12 && hour < 18) welcomeSubtitle.textContent = 'BUON POMERIGGIO';
    else welcomeSubtitle.textContent = 'BUONASERA';
  }
}

function setupTabNavigation() {
  const navItems = document.querySelectorAll('.nav-item');
  const tabPanes = document.querySelectorAll('.tab-pane');

  navItems.forEach(item => {
    item.addEventListener('click', () => {
      const targetTab = item.getAttribute('data-tab');
      if (targetTab === state.activeTab) return;

      if (navigator.vibrate) navigator.vibrate(8);

      navItems.forEach(n => n.classList.remove('active'));
      tabPanes.forEach(p => p.classList.remove('active'));

      item.classList.add('active');
      const targetPane = document.getElementById(targetTab);
      if (targetPane) targetPane.classList.add('active');

      state.activeTab = targetTab;
    });
  });
}

// ============================================================
// COLLAPSIBLE CARDS ("A TENDINA") CON PERSISTENZA
// ============================================================
function initCollapsibleCards() {
  const cards = document.querySelectorAll('.card');
  cards.forEach(card => {
    const btn = card.querySelector('.card-collapse-btn');
    if (!btn) return;

    const cardId = card.id;
    if (cardId) {
      const savedState = localStorage.getItem(`eve_card_collapsed_${cardId}`);
      if (savedState === 'true') {
        card.classList.add('collapsed');
      }
    }

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      card.classList.toggle('collapsed');
      if (cardId) {
        localStorage.setItem(`eve_card_collapsed_${cardId}`, card.classList.contains('collapsed'));
      }
      if (navigator.vibrate) navigator.vibrate(5);
    });
  });
}

// ============================================================
// EVENT LISTENERS SETUP
// ============================================================
function setupEventListeners() {
  // Refresh button
  if (btnRefresh) {
    btnRefresh.addEventListener('click', async () => {
      btnRefresh.style.transform = 'rotate(360deg)';
      setTimeout(() => { btnRefresh.style.transform = 'none'; }, 500);
      await loadAllData();
      showFloatingToast('🔄 EVE Aggiornata', 'Tutti i dati sincronizzati con successo dal PC.');
    });
  }

  // Settings Modal
  if (btnSettings) btnSettings.addEventListener('click', () => settingsModal.showModal());
  if (btnCloseSettings) btnCloseSettings.addEventListener('click', () => settingsModal.close());
  
  const btnUseCurrentOrigin = document.getElementById('btnUseCurrentOrigin');
  if (btnUseCurrentOrigin) {
    btnUseCurrentOrigin.addEventListener('click', () => {
      if (inputServerUrl) inputServerUrl.value = window.location.origin;
    });
  }

  const btnClearSavedUrl = document.getElementById('btnClearSavedUrl');
  if (btnClearSavedUrl) {
    btnClearSavedUrl.addEventListener('click', () => {
      localStorage.removeItem('eve_server_url');
      if (inputServerUrl) inputServerUrl.value = window.location.origin;
      state.serverUrl = window.location.origin;
      showFloatingToast('🔄 Host Ripristinato', 'Ora punta automaticamente a ' + window.location.origin);
    });
  }

  if (btnSaveSettings) {
    btnSaveSettings.addEventListener('click', () => {
      const newUrl = inputServerUrl.value.trim().replace(/\/$/, '');
      const newName = inputUserName.value.trim() || 'Utente';
      localStorage.setItem('eve_server_url', newUrl);
      localStorage.setItem('eve_user_name', newName);
      state.serverUrl = newUrl;
      if (welcomeTitle) welcomeTitle.textContent = newName === 'Utente' ? 'Benvenuto' : newName;
      settingsModal.close();
      loadAllData();
    });
  }

  // Orb Click: Voice Recording
  if (mobileOrb) {
    mobileOrb.addEventListener('click', () => {
      unlockAudio();
      if (state.isRecording) {
        stopVoiceRecording();
      } else {
        startVoiceRecording();
      }
    });
  }

  // Text Chat
  if (btnSendChat) btnSendChat.addEventListener('click', sendTextMessage);
  if (chatInput) {
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendTextMessage();
    });
  }

  // Quick Action Chips
  document.querySelectorAll('.chip-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const query = btn.getAttribute('data-query');
      if (query && chatInput) {
        chatInput.value = query;
        sendTextMessage();
      }
    });
  });

  // Chat Copy & Clear
  if (btnCopyChat) btnCopyChat.addEventListener('click', copyChatTranscript);
  if (btnClearChat) btnClearChat.addEventListener('click', clearChatHistory);

  // Daily Schedule Actions
  if (btnAddScheduleItem) btnAddScheduleItem.addEventListener('click', () => openScheduleModal());
  if (btnRegenerateSchedule) btnRegenerateSchedule.addEventListener('click', regenerateSchedule);
  if (btnCloseScheduleModal) btnCloseScheduleModal.addEventListener('click', () => scheduleModal.close());
  if (btnSaveScheduleItem) btnSaveScheduleItem.addEventListener('click', saveScheduleModal);

  // Agenda Filter Tabs
  document.querySelectorAll('.filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      state.agendaFilter = tab.getAttribute('data-filter');
      renderAgenda();
    });
  });

  // Study Buttons
  if (btnStudyStart) {
    btnStudyStart.addEventListener('click', async () => {
      try {
        btnStudyStart.disabled = true;
        await fetch(`${getServerUrl()}/api/study/start`, { method: 'POST' });
        await pollStudy();
        btnStudyStart.disabled = false;
      } catch (e) {
        btnStudyStart.disabled = false;
      }
    });
  }

  if (btnStudyStop) {
    btnStudyStop.addEventListener('click', async () => {
      try {
        btnStudyStop.disabled = true;
        await fetch(`${getServerUrl()}/api/study/stop`, { method: 'POST' });
        await pollStudy();
        btnStudyStop.disabled = false;
      } catch (e) {
        btnStudyStop.disabled = false;
      }
    });
  }

  if (btnStudyReset) {
    btnStudyReset.addEventListener('click', async () => {
      if (!confirm('Vuoi davvero azzerare la sessione di studio di oggi allo 0%?')) return;
      try {
        btnStudyReset.disabled = true;
        await fetch(`${getServerUrl()}/api/study/reset`, { method: 'POST' });
        await pollStudy();
        showFloatingToast('🔄 Studio Azzerato', 'Il contatore del tempo di oggi è stato riportato a 0m (0%).');
        btnStudyReset.disabled = false;
      } catch (e) {
        btnStudyReset.disabled = false;
        alert('Errore azzeramento studio: ' + e.message);
      }
    });
  }

  if (btnStudyReview) {
    btnStudyReview.addEventListener('click', async () => {
      try {
        btnStudyReview.disabled = true;
        btnStudyReview.textContent = '⏳ Revisione AI in corso...';
        const res = await fetch(`${getServerUrl()}/api/study/review`, { method: 'POST' });
        const data = await res.json();
        btnStudyReview.disabled = false;
        btnStudyReview.innerHTML = '<span>🔍 Revisione AI del Documento</span><span>⚡</span>';
        if (data.success && data.summary) {
          appendChatMessage('assistant', `📚 **Revisione Documento Studio:**\n${data.summary}`);
          showFloatingToast('📚 Revisione Completata', 'Il riassunto è stato inserito nella cronologia chat.');
        } else {
          showFloatingToast('Documento Studio', data.message || 'Revisione completata.');
        }
      } catch (e) {
        btnStudyReview.disabled = false;
        btnStudyReview.innerHTML = '<span>🔍 Revisione AI del Documento</span><span>⚡</span>';
        alert('Errore revisione: ' + e.message);
      }
    });
  }

  if (btnOpenDriveDoc) {
    btnOpenDriveDoc.addEventListener('click', () => {
      window.open('https://docs.google.com/document/d/1Bf2g6XfT_K0oY9V5vQ5tZ8eQ1h5K3d4L6m7N8p9R0s/edit', '_blank');
    });
  }

  // Reminders Modal
  if (btnOpenAddReminder) btnOpenAddReminder.addEventListener('click', () => addReminderModal.showModal());
  if (btnCloseReminderModal) btnCloseReminderModal.addEventListener('click', () => addReminderModal.close());
  if (btnSaveReminder) {
    btnSaveReminder.addEventListener('click', async () => {
      const title = inputReminderTitle.value.trim();
      const minutes = parseInt(inputReminderMinutes.value) || 15;
      if (!title) return;

      const triggerTime = new Date(Date.now() + minutes * 60 * 1000).toISOString();
      try {
        await fetch(`${getServerUrl()}/api/reminders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            message: `Promemoria: ${title}`,
            triggerTime,
            source: 'mobile'
          })
        });
        addReminderModal.close();
        inputReminderTitle.value = '';
        await loadReminders();
        showFloatingToast('🔔 Promemoria Impostato', `Ti avviserò tra ${minutes} minuti.`);
      } catch (e) {
        alert('Errore creazione notifica: ' + e.message);
      }
    });
  }

  // Notification Action Listeners
  if (btnEnableIos) {
    btnEnableIos.addEventListener('click', async () => {
      unlockAudio();
      const env = getNotificationEnvironment();
      if (env.isStandalone && env.isSecure && env.permission !== 'granted' && env.permission !== 'denied') {
        await requestNativeNotificationPermission();
      } else {
        openNotificationGuideModal();
      }
    });
  }

  if (btnTestNotification) btnTestNotification.addEventListener('click', testNotificationNow);
  if (btnCloseNotificationModal) btnCloseNotificationModal.addEventListener('click', () => iosNotificationModal.close());
  if (btnCloseToast) btnCloseToast.addEventListener('click', () => { if (notificationToast) notificationToast.style.display = 'none'; });
}

// ============================================================
// AUDIO & SOUND ENGINE
// ============================================================
let audioCtx = null;
let audioUnlocked = false;
let preloadedChime = null;

function getAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) audioCtx = new AudioContextClass();
  }
  return audioCtx;
}

function unlockAudio() {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') ctx.resume();
    if (!audioUnlocked) {
      audioUnlocked = true;
      if (ctx) {
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
      }
      if (!preloadedChime) {
        preloadedChime = new Audio('chime.wav');
        preloadedChime.preload = 'auto';
        preloadedChime.volume = 0.95;
      }
    }
  } catch (e) {}
}

['click', 'touchstart', 'touchend', 'keydown'].forEach(evt => {
  document.addEventListener(evt, () => unlockAudio(), { passive: true });
});

function playWakeChime() {
  unlockAudio();
  try {
    if (!preloadedChime) {
      preloadedChime = new Audio('chime.wav');
      preloadedChime.volume = 0.95;
    }
    preloadedChime.currentTime = 0;
    const playPromise = preloadedChime.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => playSynthChime());
    }
  } catch (e) {
    playSynthChime();
  }
}

function playSynthChime() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();

    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(880, now);
    gain1.gain.setValueAtTime(0.3, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.35);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1318.5, now + 0.08);
    gain2.gain.setValueAtTime(0.01, now);
    gain2.gain.setValueAtTime(0.35, now + 0.08);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.08);
    osc2.stop(now + 0.65);
  } catch (e) {}
}

let toastTimeout = null;
function showFloatingToast(title, desc, duration = 6000) {
  if (!notificationToast) return;
  if (toastTitle) toastTitle.textContent = title;
  if (toastDesc) toastDesc.textContent = desc;

  notificationToast.style.display = 'flex';
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    notificationToast.style.display = 'none';
  }, duration);
}

// Unlimited length speech synthesis
async function speakReminderText(text) {
  if (!text) return;
  try {
    const res = await fetch(`${getServerUrl()}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    const data = await res.json();
    if (data.success && data.audioUrl) {
      if (audioPlayer) {
        audioPlayer.src = data.audioUrl;
        audioPlayer.play().catch(e => console.warn(e));
      }
    }
  } catch (err) {
    console.warn('[EVE Mobile] Errore sintesi vocale:', err);
  }
}

// ============================================================
// DATA LOADING ORCHESTRATION
// ============================================================
async function loadAllData() {
  if (connectionDot) connectionDot.className = 'status-dot';
  try {
    await Promise.all([
      pollStatus(),
      loadBriefing(),
      loadConversationHistory(),
      loadSchedule(),
      loadEvents(),
      loadReminders()
    ]);
    if (connectionDot) connectionDot.className = 'status-dot online';
  } catch (err) {
    console.warn('[EVE Mobile] Errore sincronizzazione:', err);
    if (connectionDot) connectionDot.className = 'status-dot';
  }
}

async function pollStatus() {
  try {
    const res = await fetch(`${getServerUrl()}/api/status`, {
      headers: { 'bypass-tunnel-reminder': 'true' }
    });
    if (!res.ok) throw new Error('Status error');
    const data = await res.json();

    if (connectionDot) {
      connectionDot.className = 'status-dot online';
      if (data.tunnelActive) {
        connectionDot.title = `Connesso a EVE (Remoto: ${data.tunnelType || 'Cloudflare'})`;
      } else {
        connectionDot.title = 'Connesso a EVE (Wi-Fi Locale)';
      }
    }
    if (data.userName && welcomeTitle) welcomeTitle.textContent = data.userName;

    const serverUrlHint = document.getElementById('serverUrlHint');
    if (serverUrlHint) {
      if (data.tunnelActive && data.tunnelUrl) {
        serverUrlHint.textContent = `Tunnel globale attivo: ${data.tunnelUrl}`;
      } else {
        serverUrlHint.textContent = 'Connesso sulla rete locale del PC.';
      }
    }

    if (data && data.userName) {
      localStorage.setItem('eve_user_name', data.userName);
      if (welcomeTitle) welcomeTitle.textContent = data.userName;
      if (inputUserName && !inputUserName.value) inputUserName.value = data.userName;
    }

    if (studyPill && studyPillText) {
      if (data.studyActive) {
        studyPill.classList.add('active');
        studyPillText.textContent = `Studio: In corso (${data.studySessionClock || ''})`;
      } else {
        studyPill.classList.remove('active');
        studyPillText.textContent = `Studio: Inattivo (Oggi: ${data.studyTodayFormatted || '0m'})`;
      }
    }

    await pollStudy();
  } catch (e) {
    if (connectionDot) {
      connectionDot.className = 'status-dot';
      connectionDot.title = 'Non connesso a EVE';
    }
  }
}

async function loadBriefing() {
  try {
    const res = await fetch(`${getServerUrl()}/api/briefing`);
    if (!res.ok) return;
    const data = await res.json();
    state.briefing = data;

    if (briefingText) {
      if (data.briefing && data.briefing.writtenSummary) {
        briefingText.textContent = data.briefing.writtenSummary.replace(/\*\*/g, '');
      } else {
        briefingText.textContent = 'Nessun briefing disponibile per oggi.';
      }
    }

    if (data.installments) {
      state.installments = data.installments;
      renderInstallments();
    }
  } catch (e) {
    if (briefingText) briefingText.textContent = 'Impossibile connettersi al server di EVE.';
  }
}

// ============================================================
// CONVERSATION HISTORY STREAM (PARITY WITH PC)
// ============================================================
function formatMobileChatReply(text) {
  if (!text) return '';
  let safe = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  safe = safe.replace(/\[([^\]]+)\]\((https?:\/\/[^\s\)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:#d4af37;text-decoration:underline;font-weight:600;">$1 ↗</a>');
  safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  safe = safe.replace(/(^|[\s\n])(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer" style="color:#d4af37;text-decoration:underline;">$2 ↗</a>');
  safe = safe.replace(/\n/g, '<br>');
  return safe;
}

async function loadConversationHistory() {
  try {
    const res = await fetch(`${getServerUrl()}/api/conversation`);
    if (!res.ok) return;
    const data = await res.json();
    if (data.success && Array.isArray(data.history)) {
      state.conversationHistory = data.history;
      renderConversationHistory();
    }
  } catch (e) {
    console.warn('[EVE Mobile] Errore caricamento conversazione:', e);
  }
}

function renderConversationHistory() {
  if (!chatHistoryMessages) return;
  const history = state.conversationHistory || [];

  if (chatCountBadge) {
    if (history.length > 0) {
      chatCountBadge.textContent = history.length;
      chatCountBadge.style.display = 'inline-block';
      if (btnClearChat) btnClearChat.style.display = 'inline-block';
    } else {
      chatCountBadge.style.display = 'none';
      if (btnClearChat) btnClearChat.style.display = 'none';
    }
  }

  chatHistoryMessages.innerHTML = history.map((msg, index) => {
    const isUser = msg.role === 'user';
    const senderName = isUser ? 'Tu' : 'Eve';
    const senderClass = isUser ? 'user-sender' : 'eve-sender';
    const bubbleClass = isUser ? 'user-bubble' : 'eve-bubble';
    const timeFormatted = msg.timestamp ? new Date(msg.timestamp).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : '';

    return `
      <div class="chat-msg-item ${isUser ? 'user-item' : 'eve-item'}" data-index="${index}">
        <div class="chat-msg-header">
          <span class="chat-sender ${senderClass}">
            <span class="chat-dot"></span> ${senderName}
          </span>
          <span class="chat-msg-time">${timeFormatted}</span>
        </div>
        <div class="chat-bubble ${bubbleClass}">
          ${formatMobileChatReply(msg.text)}
        </div>
        ${!isUser ? `
          <div class="chat-msg-actions">
            <button class="btn-audio-mini" onclick="replayChatTurnAudio(${index})" title="Ascolta a voce">
              🔊 Riascolta
            </button>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  scrollToBottomChat();
}

function scrollToBottomChat() {
  if (chatHistoryContainer) {
    chatHistoryContainer.scrollTop = chatHistoryContainer.scrollHeight;
  }
}

function appendChatMessage(role, text, audioData = null) {
  const isUser = role === 'user';
  const now = new Date();
  const timeFormatted = now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });

  const newEntry = {
    role,
    text,
    timestamp: now.getTime(),
    audioData
  };
  state.conversationHistory.push(newEntry);

  const index = state.conversationHistory.length - 1;
  const isUserSender = isUser ? 'user-sender' : 'eve-sender';
  const bubbleClass = isUser ? 'user-bubble' : 'eve-bubble';

  const itemHtml = document.createElement('div');
  itemHtml.className = `chat-msg-item ${isUser ? 'user-item' : 'eve-item'}`;
  itemHtml.dataset.index = index;
  itemHtml.innerHTML = `
    <div class="chat-msg-header">
      <span class="chat-sender ${isUserSender}">
        <span class="chat-dot"></span> ${isUser ? 'Tu' : 'Eve'}
      </span>
      <span class="chat-msg-time">${timeFormatted}</span>
    </div>
    <div class="chat-bubble ${bubbleClass}">
      ${formatMobileChatReply(text)}
    </div>
    ${!isUser ? `
      <div class="chat-msg-actions">
        <button class="btn-audio-mini" onclick="replayChatTurnAudio(${index})" title="Ascolta a voce">
          🔊 Riascolta
        </button>
      </div>
    ` : ''}
  `;

  if (chatHistoryMessages) {
    chatHistoryMessages.appendChild(itemHtml);
  }

  if (chatCountBadge) {
    chatCountBadge.textContent = state.conversationHistory.length;
    chatCountBadge.style.display = 'inline-block';
    if (btnClearChat) btnClearChat.style.display = 'inline-block';
  }

  scrollToBottomChat();
}

function showChatTypingIndicator() {
  removeChatTypingIndicator();
  if (!chatHistoryMessages) return;

  const typing = document.createElement('div');
  typing.id = 'chatTypingIndicator';
  typing.className = 'chat-msg-item eve-item';
  typing.innerHTML = `
    <div class="chat-msg-header">
      <span class="chat-sender eve-sender"><span class="chat-dot"></span> Eve</span>
    </div>
    <div class="chat-bubble eve-bubble typing-bubble">
      <div class="typing-dot"></div>
      <div class="typing-dot"></div>
      <div class="typing-dot"></div>
    </div>
  `;
  chatHistoryMessages.appendChild(typing);
  scrollToBottomChat();
}

function removeChatTypingIndicator() {
  const el = document.getElementById('chatTypingIndicator');
  if (el) el.remove();
}

window.replayChatTurnAudio = async function(index) {
  const turn = state.conversationHistory[index];
  if (!turn) return;

  unlockAudio();
  if (turn.audioData) {
    state.lastAudioUrl = turn.audioData;
    if (audioPlayer) {
      audioPlayer.src = turn.audioData;
      audioPlayer.play().catch(e => console.warn(e));
    }
  } else if (turn.text) {
    await speakReminderText(turn.text);
  }
};

async function copyChatTranscript() {
  const history = state.conversationHistory || [];
  if (history.length === 0) {
    showFloatingToast('💬 Nessun Messaggio', 'La cronologia è vuota al momento.');
    return;
  }

  const activeUserName = localStorage.getItem('eve_user_name') || 'Utente';
  const lines = history.map(m => {
    const sender = m.role === 'user' ? activeUserName : 'EVE';
    const time = m.timestamp ? ` [${new Date(m.timestamp).toLocaleTimeString('it-IT')}]` : '';
    return `${sender}${time}:\n${m.text}\n`;
  });

  const fullText = `=== CRONOLOGIA CONVERSAZIONE EVE ===\n\n${lines.join('\n')}`;
  try {
    await navigator.clipboard.writeText(fullText);
    showFloatingToast('📋 Copiato!', 'Trascrizione della chat copiata negli appunti.');
  } catch (e) {
    // Fallback prompt
    prompt('Copia manualmente:', fullText);
  }
}

async function clearChatHistory() {
  if (!confirm('Vuoi cancellare tutta la cronologia della conversazione con EVE?')) return;
  try {
    await fetch(`${getServerUrl()}/api/conversation`, { method: 'DELETE' });
    state.conversationHistory = [];
    if (chatHistoryMessages) chatHistoryMessages.innerHTML = '';
    if (chatCountBadge) chatCountBadge.style.display = 'none';
    if (btnClearChat) btnClearChat.style.display = 'none';
    showFloatingToast('🗑️ Cronologia Cancellata', 'Tutti i messaggi sono stati rimossi.');
  } catch (e) {
    alert('Errore cancellazione cronologia: ' + e.message);
  }
}

// ============================================================
// DAILY SCHEDULE (PROGRAMMA DELLA GIORNATA)
// ============================================================
async function loadSchedule() {
  try {
    const res = await fetch(`${getServerUrl()}/api/schedule`);
    if (!res.ok) return;
    const data = await res.json();
    if (data.success && Array.isArray(data.schedule)) {
      state.schedule = data.schedule;
      renderSchedule();
    }
  } catch (e) {
    console.warn('[EVE Mobile] Errore caricamento scaletta:', e);
  }
}

function renderSchedule() {
  if (!scheduleTimeline) return;
  const list = state.schedule || [];

  if (scheduleCountBadge) scheduleCountBadge.textContent = list.length;

  if (list.length === 0) {
    scheduleTimeline.innerHTML = `<div class="empty-state">Nessuna attività programmata per oggi. Tocca "+ Attività" o "⚡ Ricalcola".</div>`;
    return;
  }

  scheduleTimeline.innerHTML = list.map(item => {
    const isCompleted = !!item.completed;
    const catLabel = item.category || 'attività';
    return `
      <div class="timeline-item ${isCompleted ? 'completed' : ''}" data-id="${item.id}">
        <button class="timeline-check-btn ${isCompleted ? 'checked' : ''}" onclick="toggleScheduleItem('${item.id}')" title="Segna completato">
          ${isCompleted ? '✓' : ''}
        </button>
        <div class="timeline-item-body">
          <div class="timeline-item-header">
            <span class="timeline-time-badge">${item.time || 'Orario flessibile'}</span>
            <span class="timeline-tag">${catLabel}</span>
          </div>
          <div class="timeline-title">${item.title}</div>
          ${item.description ? `<div class="timeline-desc">${item.description}</div>` : ''}
        </div>
        <div class="timeline-actions">
          <button class="timeline-mini-btn" onclick="editScheduleItem('${item.id}')" title="Modifica">✏️</button>
          <button class="timeline-mini-btn" onclick="deleteScheduleItem('${item.id}')" title="Elimina">🗑️</button>
        </div>
      </div>
    `;
  }).join('');
}

window.toggleScheduleItem = async function(id) {
  try {
    const res = await fetch(`${getServerUrl()}/api/schedule/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toggle: true })
    });
    const data = await res.json();
    if (data.success) {
      if (Array.isArray(data.schedule)) state.schedule = data.schedule;
      renderSchedule();
      if (navigator.vibrate) navigator.vibrate(10);
    }
  } catch (e) {
    console.warn('Errore toggle schedule:', e);
  }
};

window.editScheduleItem = function(id) {
  const item = (state.schedule || []).find(i => i.id === id);
  if (!item) return;
  openScheduleModal(item);
};

window.deleteScheduleItem = async function(id) {
  if (!confirm('Eliminare questa attività dal programma?')) return;
  try {
    const res = await fetch(`${getServerUrl()}/api/schedule/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      if (Array.isArray(data.schedule)) state.schedule = data.schedule;
      else await loadSchedule();
      renderSchedule();
      showFloatingToast('🗑️ Attività Rimossa', 'Attività eliminata dalla scaletta.');
    }
  } catch (e) {
    alert('Errore eliminazione: ' + e.message);
  }
};

function openScheduleModal(item = null) {
  if (!scheduleModal) return;
  if (item) {
    if (scheduleModalTitle) scheduleModalTitle.textContent = '✏️ Modifica Attività';
    if (scheduleItemId) scheduleItemId.value = item.id;
    if (inputScheduleTitle) inputScheduleTitle.value = item.title || '';
    if (inputScheduleTime) inputScheduleTime.value = item.time || '';
    if (inputScheduleCategory) inputScheduleCategory.value = item.category || 'personal';
    if (inputScheduleDesc) inputScheduleDesc.value = item.description || '';
  } else {
    if (scheduleModalTitle) scheduleModalTitle.textContent = '📋 Nuova Attività';
    if (scheduleItemId) scheduleItemId.value = '';
    if (inputScheduleTitle) inputScheduleTitle.value = '';
    if (inputScheduleTime) inputScheduleTime.value = '';
    if (inputScheduleCategory) inputScheduleCategory.value = 'study';
    if (inputScheduleDesc) inputScheduleDesc.value = '';
  }
  scheduleModal.showModal();
}

async function saveScheduleModal() {
  const id = scheduleItemId ? scheduleItemId.value : '';
  const title = inputScheduleTitle ? inputScheduleTitle.value.trim() : '';
  const time = inputScheduleTime ? inputScheduleTime.value.trim() : '';
  const category = inputScheduleCategory ? inputScheduleCategory.value : 'personal';
  const description = inputScheduleDesc ? inputScheduleDesc.value.trim() : '';

  if (!title) {
    alert('Inserisci un titolo per l\'attività.');
    return;
  }

  const payload = { title, time, category, description };

  try {
    let res;
    if (id) {
      res = await fetch(`${getServerUrl()}/api/schedule/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } else {
      res = await fetch(`${getServerUrl()}/api/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }
    const data = await res.json();
    if (data.success) {
      if (Array.isArray(data.schedule)) state.schedule = data.schedule;
      else await loadSchedule();
      renderSchedule();
      if (scheduleModal) scheduleModal.close();
      showFloatingToast('📋 Scaletta Aggiornata', id ? 'Attività modificata.' : 'Nuova attività aggiunta.');
    }
  } catch (e) {
    alert('Errore salvataggio attività: ' + e.message);
  }
}

async function regenerateSchedule() {
  if (btnRegenerateSchedule) {
    btnRegenerateSchedule.disabled = true;
    btnRegenerateSchedule.textContent = '⚡ Calcolo...';
  }
  try {
    const res = await fetch(`${getServerUrl()}/api/schedule/regenerate`, { method: 'POST' });
    const data = await res.json();
    if (data.success && Array.isArray(data.schedule)) {
      state.schedule = data.schedule;
      renderSchedule();
      showFloatingToast('⚡ Scaletta Ricalcolata', 'La giornata è stata riorganizzata attorno ai tuoi impegni iCloud.');
    }
  } catch (e) {
    alert('Errore ricalcolo: ' + e.message);
  } finally {
    if (btnRegenerateSchedule) {
      btnRegenerateSchedule.disabled = false;
      btnRegenerateSchedule.textContent = '⚡ Ricalcola';
    }
  }
}

// ============================================================
// CHAT & SPEECH MESSAGING INTERACTION
// ============================================================
async function sendTextMessage() {
  const msg = chatInput.value.trim();
  if (!msg) return;

  chatInput.value = '';
  appendChatMessage('user', msg);
  showChatTypingIndicator();

  mobileOrb.classList.add('thinking');
  orbIcon.textContent = '⏳';
  orbHint.textContent = `Elaborazione richiesta...`;

  try {
    const res = await fetch(`${getServerUrl()}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: msg })
    });
    const data = await res.json();

    removeChatTypingIndicator();
    mobileOrb.classList.remove('thinking');
    orbIcon.textContent = '🎙️';
    orbHint.textContent = `Tocca l'Orb per parlare a voce con EVE`;

    if (data.success && data.replyText) {
      appendChatMessage('assistant', data.replyText, data.audioData);

      if (data.audioData) {
        state.lastAudioUrl = data.audioData;
        audioPlayer.src = data.audioData;
        audioPlayer.play().catch(e => console.warn('Autoplay audio:', e));
      }

      if (data.action === 'OPEN_URL' && data.actionData && data.actionData.url) {
        window.open(data.actionData.url, '_blank');
      }

      // Refresh data if an action took place
      if (['SET_NOTIFICATION', 'DELETE_NOTIFICATION', 'START_STUDY', 'STOP_STUDY', 'RESET_STUDY', 'ADD_CALENDAR_EVENT', 'ADD_SCHEDULE_ITEM', 'UPDATE_SCHEDULE_ITEM', 'DELETE_SCHEDULE_ITEM', 'COMPLETE_SCHEDULE_ITEM', 'REGENERATE_SCHEDULE'].includes(data.action)) {
        setTimeout(loadAllData, 1000);
      }
    } else {
      appendChatMessage('assistant', data.error || 'Non sono riuscita a rispondere in questo momento.');
    }
  } catch (err) {
    removeChatTypingIndicator();
    mobileOrb.classList.remove('thinking');
    orbIcon.textContent = '🎙️';
    orbHint.textContent = `Tocca l'Orb per parlare a voce con EVE`;
    appendChatMessage('assistant', '⚠️ Errore di connessione con il PC di EVE.');
  }
}

// ============================================================
// VOICE RECORDING ON IPHONE (iOS Safari MediaRecorder)
// ============================================================
async function startVoiceRecording() {
  try {
    playWakeChime();

    let mimeType = 'audio/mp4';
    if (!MediaRecorder.isTypeSupported('audio/mp4')) {
      if (MediaRecorder.isTypeSupported('audio/webm')) mimeType = 'audio/webm';
      else if (MediaRecorder.isTypeSupported('audio/aac')) mimeType = 'audio/aac';
      else mimeType = '';
    }

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.audioChunks = [];

    const options = mimeType ? { mimeType } : {};
    state.mediaRecorder = new MediaRecorder(stream, options);

    state.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) state.audioChunks.push(e.data);
    };

    state.mediaRecorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());

      if (state.audioChunks.length === 0) {
        resetOrbUI();
        return;
      }

      const audioBlob = new Blob(state.audioChunks, { type: mimeType || 'audio/mp4' });
      state.audioChunks = [];

      mobileOrb.classList.remove('listening');
      mobileOrb.classList.add('thinking');
      orbIcon.textContent = '⏳';
      orbHint.textContent = 'Trascrivo la tua voce con Gemini...';
      if (waveVisualizer) waveVisualizer.style.display = 'none';

      showChatTypingIndicator();

      const reader = new FileReader();
      reader.onloadend = async () => {
        try {
          const base64Audio = reader.result.split(',')[1];
          const res = await fetch(`${getServerUrl()}/api/voice-chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ base64Audio, mimeType: mimeType || 'audio/mp4' })
          });
          const data = await res.json();

          removeChatTypingIndicator();
          resetOrbUI();

          if (data.success && data.replyText) {
            if (data.transcribedText) {
              appendChatMessage('user', data.transcribedText);
            }
            appendChatMessage('assistant', data.replyText, data.audioData);

            if (data.audioData) {
              state.lastAudioUrl = data.audioData;
              audioPlayer.src = data.audioData;
              audioPlayer.play().catch(e => console.warn(e));
            }

            if (data.action === 'OPEN_URL' && data.actionData && data.actionData.url) {
              window.open(data.actionData.url, '_blank');
            }

            if (data.action && data.action !== 'NONE') {
              setTimeout(loadAllData, 1000);
            }
          } else {
            appendChatMessage('assistant', data.error || 'Non ho compreso il messaggio audio.');
          }
        } catch (err) {
          removeChatTypingIndicator();
          resetOrbUI();
          appendChatMessage('assistant', '⚠️ Errore di elaborazione audio con EVE.');
        }
      };
      reader.readAsDataURL(audioBlob);
    };

    state.mediaRecorder.start();
    state.isRecording = true;

    mobileOrb.classList.add('listening');
    orbIcon.textContent = '⏹️';
    orbHint.textContent = 'In ascolto... Tocca l\'Orb quando hai finito';
    if (waveVisualizer) waveVisualizer.style.display = 'flex';

  } catch (err) {
    alert('Errore microfono: concedi i permessi audio su Safari!');
    resetOrbUI();
  }
}

function stopVoiceRecording() {
  if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
    state.isRecording = false;
    state.mediaRecorder.stop();
  } else {
    resetOrbUI();
  }
}

function resetOrbUI() {
  state.isRecording = false;
  if (mobileOrb) mobileOrb.classList.remove('listening', 'thinking');
  if (orbIcon) orbIcon.textContent = '🎙️';
  if (orbHint) orbHint.textContent = 'Tocca l\'Orb per parlare a voce con EVE';
  if (waveVisualizer) waveVisualizer.style.display = 'none';
}

// ============================================================
// AGENDA (iCloud Events)
// ============================================================
async function loadEvents() {
  try {
    const res = await fetch(`${getServerUrl()}/api/events`);
    if (!res.ok) return;
    const data = await res.json();
    state.events = data;
    renderAgenda();
  } catch (e) {
    if (agendaList) agendaList.innerHTML = `<div class="empty-state">Errore caricamento eventi iCloud.</div>`;
  }
}

function renderAgenda() {
  if (!agendaList) return;
  const filter = state.agendaFilter;
  let list = [];

  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().split('T')[0];

  const allEvents = [...(state.events.today || []), ...(state.events.upcoming || [])];
  const uniqueEvents = Array.from(new Map(allEvents.map(e => [`${e.start}-${e.title}`, e])).values());

  if (filter === 'today') {
    list = uniqueEvents.filter(e => (e.dateStr === todayStr || (e.start && e.start.startsWith(todayStr))));
  } else if (filter === 'tomorrow') {
    list = uniqueEvents.filter(e => (e.dateStr === tomorrowStr || (e.start && e.start.startsWith(tomorrowStr))));
  } else if (filter === 'weekend') {
    list = uniqueEvents.filter(e => {
      const d = new Date(e.start);
      return d.getDay() === 0 || d.getDay() === 6;
    });
  } else {
    list = uniqueEvents;
  }

  if (agendaCountBadge) agendaCountBadge.textContent = `${list.length} impegni`;

  if (list.length === 0) {
    agendaList.innerHTML = `<div class="empty-state">Nessun impegno segnato per questo periodo! 🎉 Tutto libero.</div>`;
    return;
  }

  agendaList.innerHTML = list.map(ev => {
    const d = new Date(ev.start);
    const dayName = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
    const timeFormatted = ev.isAllDay ? 'Tutto il giorno' : (ev.timeFormatted || 'Orario stabilito');
    return `
      <div class="event-card">
        <div class="event-card-header">
          <span class="event-date-badge">${dayName}</span>
          <span class="badge">${timeFormatted}</span>
        </div>
        <div class="event-title">${ev.title}</div>
        ${ev.location ? `<div class="event-meta">📍 ${ev.location}</div>` : ''}
      </div>
    `;
  }).join('');
}

// ============================================================
// STUDIO & DOCUMENTI
// ============================================================
async function pollStudy() {
  try {
    const res = await fetch(`${getServerUrl()}/api/study/status`);
    if (!res.ok) return;
    const data = await res.json();
    state.studyStatus = data;

    if (studyHeroIndicator && studyHeroStatusText && studyBigClock) {
      if (data.isStudyActive) {
        studyHeroIndicator.classList.add('active');
        studyHeroStatusText.textContent = 'Sessione in Corso';
        studyBigClock.textContent = data.currentSessionClock || '00:00:00';
        if (btnStudyStart) btnStudyStart.style.display = 'none';
        if (btnStudyStop) btnStudyStop.style.display = 'inline-block';
      } else {
        studyHeroIndicator.classList.remove('active');
        studyHeroStatusText.textContent = 'Inattivo';
        studyBigClock.textContent = '00:00:00';
        if (btnStudyStart) btnStudyStart.style.display = 'inline-block';
        if (btnStudyStop) btnStudyStop.style.display = 'none';
      }
    }

    if (studyProgressFill) {
      const pct = Math.min(100, Math.max(0, data.progressPercent || 0));
      studyProgressFill.style.width = `${pct}%`;
    }

    if (statTodayTime) statTodayTime.textContent = data.todayFormatted || '0m';
    if (statGoal) statGoal.textContent = `${data.dailyGoalHours || 3}h`;
    if (statProgress) statProgress.textContent = `${data.progressPercent || 0}%`;
  } catch (e) {}
}

// ============================================================
// NOTIFICHE & PROMEMORIA (IPHONE ENGINE)
// ============================================================
const firedReminderIds = new Set();

function getNotificationEnvironment() {
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = ('standalone' in window.navigator && window.navigator.standalone) || window.matchMedia('(display-mode: standalone)').matches;
  const isSecure = window.isSecureContext || window.location.protocol === 'https:';
  const hasNotification = 'Notification' in window;
  const permission = hasNotification ? Notification.permission : 'unsupported';

  return { isIos, isStandalone, isSecure, hasNotification, permission };
}

function checkNotificationPermission() {
  const env = getNotificationEnvironment();

  if (env.permission === 'granted') {
    if (notifStatusBadge) {
      notifStatusBadge.className = 'notif-status-badge';
      if (notifStatusText) notifStatusText.textContent = 'Notifiche iOS Native Attive 🟢';
    }
    if (notifBannerDesc) {
      notifBannerDesc.textContent = 'I tuoi promemoria suoneranno con banner iOS anche a schermo spento!';
    }
    if (btnEnableIos) {
      btnEnableIos.textContent = 'Stato: Attivo ✅';
    }
  } else if (env.isStandalone && env.isSecure) {
    if (notifStatusBadge) {
      notifStatusBadge.className = 'notif-status-badge warning';
      if (notifStatusText) notifStatusText.textContent = 'Tocca per Consentire 🔔';
    }
    if (notifBannerDesc) {
      notifBannerDesc.textContent = 'Sei nell\'App EVE! Tocca per autorizzare le notifiche iOS su questo iPhone.';
    }
    if (btnEnableIos) {
      btnEnableIos.textContent = 'Attiva iOS 🔔';
    }
  } else {
    if (notifStatusBadge) {
      notifStatusBadge.className = 'notif-status-badge';
      if (notifStatusText) notifStatusText.textContent = 'Avvisi In-App Attivi 🟢';
    }
    if (notifBannerDesc) {
      notifBannerDesc.textContent = 'Suoni Chime, vibrazione e avvisi a schermo sono già attivi. Tocca Guida per i banner a schermo spento.';
    }
    if (btnEnableIos) {
      btnEnableIos.textContent = 'Guida iOS 🔔';
    }
  }
}

async function loadReminders() {
  try {
    const res = await fetch(`${getServerUrl()}/api/reminders`);
    if (!res.ok) return;
    const list = await res.json();
    state.reminders = list;

    if (!remindersList) return;

    if (list.length === 0) {
      remindersList.innerHTML = `<div class="empty-state">Nessuna notifica in programma.</div>`;
      return;
    }

    remindersList.innerHTML = list.map(r => {
      const d = new Date(r.triggerTime);
      const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const dateStr = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
      return `
        <div class="reminder-card">
          <div class="reminder-card-header">
            <span class="event-date-badge">🔔 Ore ${timeStr} (${dateStr})</span>
            <button class="del-mini-btn" onclick="deleteReminder('${r.id}')" title="Elimina">🗑️</button>
          </div>
          <div class="reminder-title">${r.title}</div>
          <div class="reminder-meta">${r.message}</div>
        </div>
      `;
    }).join('');
  } catch (e) {
    if (remindersList) remindersList.innerHTML = `<div class="empty-state">Errore caricamento promemoria.</div>`;
  }
}

window.deleteReminder = async function(id) {
  try {
    await fetch(`${getServerUrl()}/api/reminders/${id}`, { method: 'DELETE' });
    await loadReminders();
    showFloatingToast('🗑️ Promemoria Cancellato', 'Notifica rimossa con successo.');
  } catch (e) {
    console.warn('Errore cancellazione reminder:', e);
  }
};

function checkLocalReminders() {
  const now = Date.now();
  for (const r of (state.reminders || [])) {
    if (!r.fired && !firedReminderIds.has(r.id)) {
      const triggerMs = new Date(r.triggerTime).getTime();
      if (triggerMs <= now && (now - triggerMs) <= 3 * 60 * 1000) {
        firedReminderIds.add(r.id);
        triggerPhoneNotification(r);
      }
    }
  }
}

function triggerPhoneNotification(reminder) {
  playWakeChime();

  if ('Notification' in window && Notification.permission === 'granted') {
    if (navigator.serviceWorker && navigator.serviceWorker.ready) {
      navigator.serviceWorker.ready.then(reg => {
        reg.showNotification(reminder.title || 'Promemoria EVE', {
          body: reminder.message || 'È il momento!',
          icon: 'apple-touch-icon.png',
          badge: 'apple-touch-icon.png',
          vibrate: [200, 100, 200]
        });
      });
    } else {
      try {
        new Notification(reminder.title || 'Promemoria EVE', {
          body: reminder.message || 'È il momento!',
          icon: 'apple-touch-icon.png'
        });
      } catch (e) {}
    }
  }

  if (navigator.vibrate) {
    try { navigator.vibrate([200, 100, 200]); } catch (e) {}
  }

  showFloatingToast(
    reminder.title || 'Promemoria EVE',
    reminder.message || 'È il momento!'
  );

  if (mobileOrb) {
    mobileOrb.classList.add('thinking');
    if (orbIcon) orbIcon.textContent = '🔔';
    setTimeout(() => {
      if (!state.isRecording) {
        mobileOrb.classList.remove('thinking');
        if (orbIcon) orbIcon.textContent = '🎙️';
      }
    }, 6000);
  }

  const uName = localStorage.getItem('eve_user_name');
  const prefix = uName && uName !== 'Utente' ? `${uName}, ` : '';
  const textToSpeak = reminder.speakText || `${prefix}promemoria: ${reminder.message || reminder.title}`;
  speakReminderText(textToSpeak);
}

function testNotificationNow() {
  unlockAudio();
  playWakeChime();

  if (navigator.vibrate) {
    try { navigator.vibrate([200, 100, 200, 100, 300]); } catch (e) {}
  }

  showFloatingToast(
    '🔔 EVE • Test Notifica Riuscito!',
    'Audio chime, vibrazione e avvisi sincronizzati con successo sul tuo iPhone!'
  );

  if (mobileOrb) {
    mobileOrb.classList.add('thinking');
    if (orbIcon) orbIcon.textContent = '🔔';
    setTimeout(() => {
      if (!state.isRecording) {
        mobileOrb.classList.remove('thinking');
        if (orbIcon) orbIcon.textContent = '🎙️';
      }
    }, 5000);
  }

  if ('Notification' in window && Notification.permission === 'granted') {
    if (navigator.serviceWorker && navigator.serviceWorker.ready) {
      navigator.serviceWorker.ready.then(reg => {
        reg.showNotification('EVE • Test Notifica iOS 🔔', {
          body: 'Notifiche iOS autorizzate e funzionanti su questo iPhone!',
          icon: 'apple-touch-icon.png',
          badge: 'apple-touch-icon.png'
        });
      });
    }
  }

  const uName = localStorage.getItem('eve_user_name');
  const prefix = uName && uName !== 'Utente' ? `${uName}, ` : '';
  speakReminderText(`${prefix}test notifica eseguito con successo! I tuoi promemoria funzionano.`);
}

function openNotificationGuideModal() {
  if (!iosNotificationModal) return;

  unlockAudio();
  const env = getNotificationEnvironment();

  let title = '🔔 Notifiche EVE su iPhone';
  let bodyHtml = '';

  if (env.permission === 'granted') {
    title = '✅ Notifiche iOS Attive';
    bodyHtml = `
      <div class="ios-notice-box" style="border-color: var(--c-gold); color: #fff;">
        <strong>🎉 Ottimo lavoro!</strong><br>
        Le notifiche native di iOS sono state concesse con successo per EVE. Riceverai avvisi visivi e sonori su questo dispositivo.
      </div>
      <div class="modal-actions-row">
        <button class="btn-primary" id="btnModalTestNotif" type="button" style="margin: 0;">⚡ Fai una prova adesso</button>
        <button class="modal-btn-sub" id="btnModalCloseGuide" type="button">Chiudi</button>
      </div>
    `;
  } else if (env.permission === 'denied') {
    title = '⚠️ Notifiche Bloccate nelle Impostazioni';
    bodyHtml = `
      <p style="font-size: 13.5px; color: var(--c-red); line-height: 1.45; margin-bottom: 12px;">
        Il permesso per le notifiche è stato precedentemente negato su Safari o nell'App.
      </p>
      <div class="ios-notice-box">
        <strong>Come riattivarle su iPhone:</strong><br>
        1. Apri le <strong>Impostazioni</strong> del tuo iPhone ⚙️<br>
        2. Scorri in basso fino a <strong>Safari</strong> (o <strong>EVE</strong>)<br>
        3. Tocca <strong>Notifiche</strong> e attiva <strong>"Consenti Notifiche"</strong>
      </div>
      <div class="modal-actions-row">
        <button class="btn-primary" id="btnModalTestNotif" type="button" style="margin: 0;">⚡ Prova Avviso Audio</button>
        <button class="modal-btn-sub" id="btnModalCloseGuide" type="button">Chiudi</button>
      </div>
    `;
  } else if (!env.isStandalone) {
    title = '📲 Come Ricevere Notifiche su iPhone';
    bodyHtml = `
      <p style="font-size: 13px; color: var(--text-muted); line-height: 1.4; margin-bottom: 12px;">
        Apple richiede di aggiungere l'app alla <strong>Schermata Home</strong> per abilitare i banner di sistema.
      </p>
      <div class="ios-guide-box">
        <div class="ios-step">
          <span class="ios-step-num">1</span>
          <div class="ios-step-text">In basso al centro su Safari, tocca il tasto <strong>Condividi</strong> (icona quadrato con freccia in alto 📤).</div>
        </div>
        <div class="ios-step">
          <span class="ios-step-num">2</span>
          <div class="ios-step-text">Scorri il menu e tocca <strong>"Aggiungi alla schermata Home"</strong> ➕.</div>
        </div>
        <div class="ios-step">
          <span class="ios-step-num">3</span>
          <div class="ios-step-text">Tocca <strong>Aggiungi</strong> in alto a destra, poi apri EVE dalla <strong>nuova icona</strong> creata!</div>
        </div>
      </div>
      <div class="modal-actions-row">
        <button class="btn-primary" id="btnModalTestNotif" type="button" style="margin: 0;">⚡ Prova Notifica Adesso</button>
        <button class="modal-btn-sub" id="btnModalCloseGuide" type="button">Ho capito</button>
      </div>
    `;
  } else {
    title = '🔔 Attivazione Notifiche iOS';
    bodyHtml = `
      <p style="font-size: 13px; color: var(--text-muted); line-height: 1.4; margin-bottom: 12px;">
        Tocca il pulsante qui sotto per autorizzare le notifiche di sistema iOS.
      </p>
      <div class="modal-actions-row">
        <button class="btn-primary" id="btnModalRequestPerm" type="button" style="margin: 0;">Consenti Notifiche iOS 🔔</button>
        <button class="modal-btn-sub" id="btnModalCloseGuide" type="button">Annulla</button>
      </div>
    `;
  }

  if (iosModalTitle) iosModalTitle.textContent = title;
  if (iosModalBody) iosModalBody.innerHTML = bodyHtml;

  const btnModalClose = document.getElementById('btnModalCloseGuide');
  if (btnModalClose) btnModalClose.addEventListener('click', () => iosNotificationModal.close());

  const btnModalTest = document.getElementById('btnModalTestNotif');
  if (btnModalTest) btnModalTest.addEventListener('click', testNotificationNow);

  const btnModalRequest = document.getElementById('btnModalRequestPerm');
  if (btnModalRequest) {
    btnModalRequest.addEventListener('click', async () => {
      await requestNativeNotificationPermission();
    });
  }

  iosNotificationModal.showModal();
}

async function requestNativeNotificationPermission() {
  unlockAudio();
  playWakeChime();

  const env = getNotificationEnvironment();
  if (!env.hasNotification) {
    openNotificationGuideModal();
    return;
  }

  try {
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      checkNotificationPermission();
      showFloatingToast('✅ Notifiche iOS Attivate!', 'Riceverai gli avvisi anche su questo iPhone.');
      if (iosNotificationModal && iosNotificationModal.open) iosNotificationModal.close();
    } else {
      openNotificationGuideModal();
    }
  } catch (err) {
    openNotificationGuideModal();
  }
}

// ============================================================
// RATE E SPESE (IDENTIFICATIVE BRAND BADGES)
// ============================================================
function renderInstallments() {
  if (!installmentsList) return;
  const list = state.installments || [];
  if (rateBadge) rateBadge.textContent = `${list.length} attive`;

  if (list.length === 0) {
    installmentsList.innerHTML = `<div class="empty-state">Nessuna rata attiva in archivio.</div>`;
    return;
  }

  installmentsList.innerHTML = list.map(inst => {
    const providerLower = (inst.provider || '').toLowerCase();
    let providerClass = 'provider-altro';
    if (providerLower.includes('klarna')) providerClass = 'provider-klarna';
    else if (providerLower.includes('scalapay')) providerClass = 'provider-scalapay';
    else if (providerLower.includes('paypal')) providerClass = 'provider-paypal';

    return `
      <div class="installment-card">
        <div class="installment-top">
          <span class="inst-provider-badge ${providerClass}">${inst.provider}</span>
          <span class="installment-amount">${inst.amount}</span>
        </div>
        <div class="installment-desc">${inst.description || 'Acquisto'} (${inst.installmentNumber || ''})</div>
        <div class="installment-due ${inst.urgency === 'urgent' ? 'urgent' : ''}">
          Scadenza: ${inst.statusText || inst.dueDate}
        </div>
      </div>
    `;
  }).join('');
}
