const { app, BrowserWindow, ipcMain, shell, screen, Notification, powerMonitor, dialog } = require('electron');
const path = require('path');
const storage = require('./src/services/storage');
const speechService = require('./src/services/speech');
const icloudService = require('./src/services/icloud');
const icloudCalDavService = require('./src/services/icloudCalDav');
const gmailService = require('./src/services/gmail');
const paymentsService = require('./src/services/payments');
const aiService = require('./src/services/ai');
const autostartService = require('./src/services/autostart');
const studyDocsService = require('./src/services/studyDocs');
const wakeWordService = require('./src/services/wakeWord');
const notificationService = require('./src/services/notificationService');
const calendarHelper = require('./src/services/calendarHelper');
const mobileServer = require('./src/services/mobileServer');
const webSearch = require('./src/services/webSearch');
const userProfile = require('./src/services/userProfile');
const memoryService = require('./src/services/memory');
const scheduleService = require('./src/services/scheduleService');

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  process.exit(0);
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    } else {
      createWindow();
    }
  });
}

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});

let mainWindow = null;
let guidoWindow = null;
let widgetWindow = null;
let snoozeUntil = 0;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1220,
    height: 820,
    minWidth: 1000,
    minHeight: 680,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0a0b0e',
    icon: path.join(__dirname, 'eve.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.webContents.on('render-process-gone', (event, details) => {
    console.error('Renderer process gone:', details);
  });
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    console.error('Failed to load:', errorCode, errorDescription);
  });

  mainWindow.loadFile(path.join(__dirname, 'src/renderer/index.html'));

  mainWindow.on('closed', () => {
    console.log('mainWindow closed event fired');
    wakeWordService.stop();
    mainWindow = null;
    if (guidoWindow && !guidoWindow.isDestroyed()) {
      guidoWindow.destroy();
      guidoWindow = null;
    }
    if (widgetWindow && !widgetWindow.isDestroyed()) {
      widgetWindow.destroy();
      widgetWindow = null;
    }
    app.quit();
  });
}

function createGuidoWindow() {
  if (guidoWindow && !guidoWindow.isDestroyed()) return guidoWindow;

  try {
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.workAreaSize;

    const winWidth = 330;
    const winHeight = 330;

    guidoWindow = new BrowserWindow({
      width: winWidth,
      height: winHeight,
      x: width - winWidth - 25,
      y: height - winHeight - 25,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    });

    guidoWindow.loadFile(path.join(__dirname, 'src/renderer/guido.html'));

    guidoWindow.on('closed', () => {
      guidoWindow = null;
    });
  } catch (err) {
    console.warn('Failed to create Guido window:', err);
  }

  return guidoWindow;
}

function showGuido(quote) {
  if (Date.now() < snoozeUntil) {
    return;
  }
  if (!guidoWindow || guidoWindow.isDestroyed()) {
    createGuidoWindow();
  }
  if (guidoWindow && !guidoWindow.isDestroyed()) {
    if (quote && guidoWindow.webContents) {
      guidoWindow.webContents.send('guido-quote', quote);
    }
    guidoWindow.showInactive();
  }
}

function hideGuido() {
  if (guidoWindow && !guidoWindow.isDestroyed() && guidoWindow.isVisible()) {
    guidoWindow.hide();
  }
}

function createWidgetWindow() {
  if (widgetWindow && !widgetWindow.isDestroyed()) return widgetWindow;

  try {
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.workAreaSize;

    const winWidth = 320;
    const winHeight = 240;

    widgetWindow = new BrowserWindow({
      width: winWidth,
      height: winHeight,
      x: width - winWidth - 25,
      y: height - winHeight - 35,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      show: true,
      hasShadow: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    });

    widgetWindow.loadFile(path.join(__dirname, 'src/renderer/widget.html'));

    widgetWindow.on('closed', () => {
      widgetWindow = null;
    });
  } catch (err) {
    console.warn('Failed to create widget window:', err);
  }

  return widgetWindow;
}

function showWidget() {
  if (!widgetWindow || widgetWindow.isDestroyed()) {
    createWidgetWindow();
  } else {
    widgetWindow.show();
  }
}

function hideWidget() {
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.hide();
  }
}

function handleWakeActivation({ phrase }) {
  console.log('[EVE] Wake word attivata:', phrase);
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.setAlwaysOnTop(true);
    mainWindow.focus();
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setAlwaysOnTop(false);
      }
    }, 600);
    mainWindow.webContents.send('wake-word-activated', { phrase });
  }
}

function handleReminderTrigger(reminder) {
  console.log('[EVE] Promemoria attivato:', reminder);

  // 1. Notifica nativa di Windows via Electron
  try {
    if (Notification && Notification.isSupported()) {
      const notif = new Notification({
        title: reminder.title || 'Promemoria EVE',
        body: reminder.message || 'È il momento!',
        icon: path.join(__dirname, 'src/renderer/assets/icon.png'),
        silent: false
      });
      notif.on('click', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
      });
      notif.show();
    }
  } catch (nErr) {
    console.warn('[EVE] Errore notifica nativa Windows:', nErr.message);
  }

  // 2. Invio evento al Desktop Widget (Floating Orb)
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.show();
    widgetWindow.webContents.send('reminder-triggered', reminder);
  }

  // 3. Invio evento alla finestra Principale
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send('reminder-triggered', reminder);
  }

  // 4. Riproduzione audio vocale
  try {
    const cfg = storage.loadConfig();
    const textToSpeak = reminder.speakText || `Promemoria: ${reminder.message || reminder.title}`;
    speechService.synthesize(textToSpeak, cfg).then(audioRes => {
      let audioUrl = null;
      if (typeof audioRes === 'string' && audioRes.startsWith('data:')) {
        audioUrl = audioRes;
      } else if (audioRes && audioRes.audioData) {
        audioUrl = `data:${audioRes.mimeType || 'audio/mp3'};base64,${audioRes.audioData}`;
      }
      if (audioUrl) {
        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
          mainWindow.webContents.send('play-reminder-audio', audioUrl);
        } else if (widgetWindow && !widgetWindow.isDestroyed()) {
          widgetWindow.webContents.send('play-reminder-audio', audioUrl);
        }
      }
    }).catch(err => {
      console.warn('[EVE] Errore sintesi audio promemoria:', err.message);
    });
  } catch (e) {}
}

function startWakeWordIfEnabled() {
  const cfg = storage.loadConfig();
  if (cfg.wakeWordEnabled !== false) {
    const devName = cfg.selectedMicrophoneLabel || '';
    wakeWordService.start(handleWakeActivation, devName);
  } else {
    wakeWordService.stop();
  }
}

app.whenReady().then(() => {
  createWindow();
  createGuidoWindow();
  createWidgetWindow();

  startWakeWordIfEnabled();

  // Avvio dello scheduler delle notifiche a schermo
  notificationService.startScheduler((reminder) => {
    handleReminderTrigger(reminder);
  });

  // Avvio del server per EVE Mobile (PWA iOS iPhone)
  try {
    mobileServer.start(3333);
    // Avvia automaticamente il tunnel sicuro HTTPS per consentire la connessione fuori casa (4G/5G)
    mobileServer.startTunnel().then((tUrl) => {
      console.log(`[EVE] 🌐 Tunnel remoto pubblico attivo per iPhone: ${tUrl}`);
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
        mainWindow.webContents.send('mobile-tunnel-ready', { url: tUrl });
      }
    }).catch((err) => {
      console.warn('[EVE] Avviso avvio tunnel remoto:', err.message);
    });
  } catch (mErr) {
    console.warn('[EVE] Errore avvio mobileServer:', mErr.message);
  }

  studyDocsService.initFileWatcher();
  studyDocsService.setGuidoCallbacks({
    onInactivity: () => {
      showGuido();
    },
    onSave: () => {
      hideGuido();
    }
  });

  // Controllo e reset studio all'apertura se dopo le 00:01
  try {
    const didReset = studyDocsService.checkAndPerformDailyReset();
    if (didReset && mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
      mainWindow.webContents.send('study-status-changed');
    }
  } catch (err) {
    console.error('[EVE Study] Errore check reset studio all\'avvio:', err);
  }

  // Avvio programmazione timer reset per le 00:01
  scheduleMidnightStudyReset();

  // Controllo al risveglio da standby / sospensione
  if (powerMonitor) {
    powerMonitor.on('resume', () => {
      console.log('[EVE Study] Sistema ripreso da sospensione: controllo reset studio...');
      try {
        const didReset = studyDocsService.checkAndPerformDailyReset();
        if (didReset && mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
          mainWindow.webContents.send('study-status-changed');
        }
      } catch (err) {
        console.error('[EVE Study] Errore reset studio su resume:', err);
      }
      scheduleMidnightStudyReset();
    });
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

let midnightStudyResetTimer = null;

function scheduleMidnightStudyReset() {
  if (midnightStudyResetTimer) {
    clearTimeout(midnightStudyResetTimer);
    midnightStudyResetTimer = null;
  }

  const now = new Date();
  const next0001 = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 1, 0, 0);
  if (now.getTime() >= next0001.getTime()) {
    next0001.setDate(next0001.getDate() + 1);
  }

  const msUntil0001 = Math.max(1000, next0001.getTime() - now.getTime());
  console.log(`[EVE Study] Prossimo reset studio programmato tra ${(msUntil0001 / 1000 / 60).toFixed(1)} minuti (alle 00:01 del ${next0001.toLocaleDateString()})`);

  midnightStudyResetTimer = setTimeout(() => {
    console.log('[EVE Study] Esecuzione reset studio automatico delle 00:01...');
    try {
      studyDocsService.resetDailyStudySession(true);
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
        mainWindow.webContents.send('study-status-changed');
      }
    } catch (err) {
      console.error('[EVE Study] Errore durante reset studio alle 00:01:', err);
    }
    // Ripianifica per il giorno successivo
    scheduleMidnightStudyReset();
  }, msUntil0001);
}

app.on('before-quit', () => {
  if (midnightStudyResetTimer) {
    clearTimeout(midnightStudyResetTimer);
    midnightStudyResetTimer = null;
  }
  wakeWordService.stop();
  notificationService.stopScheduler();
  mobileServer.stop();
});

app.on('window-all-closed', () => {
  console.log('window-all-closed fired');
  wakeWordService.stop();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC Handlers
ipcMain.handle('get-config', () => {
  return storage.loadConfig();
});

ipcMain.handle('save-config', (event, newConfig) => {
  const success = storage.saveConfig(newConfig);
  if (success && typeof newConfig.runAtWindowsStartup === 'boolean') {
    autostartService.setEnabled(newConfig.runAtWindowsStartup);
  }
  startWakeWordIfEnabled();

  // Rigenera dimmi.mp3 in background per rispecchiare la nuova voce selezionata
  try {
    speechService.synthesize('Dimmi!', newConfig).then(res => {
      if (typeof res === 'string' && res.includes('base64,')) {
        const base64 = res.split('base64,')[1];
        const audioPath = path.join(__dirname, 'src/renderer/audio/dimmi.mp3');
        fs.writeFileSync(audioPath, Buffer.from(base64, 'base64'));
        console.log('[EVE] dimmi.mp3 sincronizzato con la nuova voce.');
      }
    }).catch(e => console.warn('[EVE] Rigenerazione dimmi.mp3 ignorata:', e.message));
  } catch (e) {}

  return success;
});

ipcMain.handle('refresh-briefing', async () => {
  try {
    const config = storage.loadConfig();
    
    // Fetch parallel data sources
    const [events, emails, studyStatus] = await Promise.all([
      icloudService.getTodayEvents(config.icloudCalendarUrls || config.icloudCalendarUrl),
      gmailService.getImportantEmails(config.gmailSettings),
      studyDocsService.getStatus()
    ]);

    const processedInstallments = paymentsService.processInstallments(config.installments || []);
    
    // Generate AI Briefing
    const briefing = await aiService.generateDailyBriefing({
      config,
      events,
      installments: processedInstallments,
      emails,
      studyStatus
    });

    // Generate speech audio
    let audioData = null;
    if (briefing && briefing.speechText) {
      try {
        audioData = await speechService.synthesize(briefing.speechText, config);
      } catch (err) {
        console.error('Speech synthesis error in refresh-briefing:', err);
      }
    }

    return {
      success: true,
      config,
      events,
      installments: processedInstallments,
      emails,
      studyStatus,
      briefing,
      audioData
    };
  } catch (error) {
    console.error('Failed to generate briefing:', error);
    return {
      success: false,
      error: error.message
    };
  }
});

ipcMain.handle('synthesize-speech', async (event, { text, config }) => {
  const effectiveConfig = config || storage.loadConfig();
  return await speechService.synthesize(text, effectiveConfig);
});

ipcMain.handle('get-preset-voices', () => {
  return speechService.getPresetVoices();
});

ipcMain.handle('get-voices', async () => {
  return await speechService.getAvailableVoices();
});

ipcMain.handle('toggle-autostart', (event, enable) => {
  return autostartService.setEnabled(enable);
});

ipcMain.handle('is-autostart-enabled', () => {
  return autostartService.isEnabled();
});

function addMonthsClamped(dateStr, months) {
  const parts = dateStr.split('-').map(Number);
  const year = parts[0], month = parts[1], day = parts[2];
  const target = new Date(year, month - 1 + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  const clampedDay = Math.min(day, lastDay);
  target.setDate(clampedDay);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

ipcMain.handle('add-installment', (event, item) => {
  const config = storage.loadConfig();
  if (!config.installments) config.installments = [];

  const currentNum = parseInt(item.currentNumber) || 1;
  const totalNum = parseInt(item.totalNumber) || 1;
  const autoGenerate = !!item.autoGenerateRemaining && totalNum > currentNum;

  if (autoGenerate) {
    const baseDueDate = item.dueDate || new Date().toISOString().split('T')[0];
    const baseTimestamp = Date.now();

    for (let num = currentNum; num <= totalNum; num++) {
      const offsetMonths = num - currentNum;
      const targetDueDate = addMonthsClamped(baseDueDate, offsetMonths);

      config.installments.push({
        id: 'inst-' + baseTimestamp + '-' + num,
        provider: item.provider,
        description: item.description,
        amount: item.amount,
        installmentNumber: num + ' di ' + totalNum,
        dueDate: targetDueDate,
        status: 'upcoming'
      });
    }
  } else {
    config.installments.push({
      id: 'inst-' + Date.now(),
      provider: item.provider,
      description: item.description,
      amount: item.amount,
      installmentNumber: item.installmentNumber || (currentNum + ' di ' + totalNum),
      dueDate: item.dueDate || new Date().toISOString().split('T')[0],
      status: 'upcoming'
    });
  }

  storage.saveConfig(config);
  return paymentsService.processInstallments(config.installments);
});

ipcMain.handle('delete-installment', (event, id) => {
  const config = storage.loadConfig();
  if (!config.installments) config.installments = [];
  config.installments = config.installments.filter(i => i.id !== id);
  storage.saveConfig(config);
  return paymentsService.processInstallments(config.installments);
});

ipcMain.handle('update-installment', (event, { id, item }) => {
  const config = storage.loadConfig();
  if (!config.installments) config.installments = [];
  config.installments = config.installments.map(inst =>
    inst.id === id
      ? {
          id: inst.id,
          provider: item.provider,
          description: item.description,
          amount: item.amount,
          installmentNumber: item.installmentNumber,
          dueDate: item.dueDate,
          status: inst.status || 'upcoming'
        }
      : inst
  );
  storage.saveConfig(config);
  return paymentsService.processInstallments(config.installments);
});

ipcMain.handle('chat-with-eve', async (event, userMessage) => {
  try {
    const config = storage.loadConfig();
    const [eventsToday, upcomingEvents, emails, studyStatus] = await Promise.all([
      icloudService.getTodayEvents(config.icloudCalendarUrls || config.icloudCalendarUrl),
      icloudService.getUpcomingEvents(config.icloudCalendarUrls || config.icloudCalendarUrl, 45),
      gmailService.getImportantEmails(config.gmailSettings),
      studyDocsService.getStatus()
    ]);
    const processedInstallments = paymentsService.processInstallments(config.installments || []);

    const chatResult = await aiService.chatWithEve({
      userMessage,
      config,
      context: { 
        events: eventsToday, 
        upcomingEvents, 
        installments: processedInstallments, 
        emails, 
        studyStatus 
      }
    });

    let replyText = '';
    let action = 'NONE';
    let actionData = null;
    let calendarRefreshNeeded = false;
    let scheduleRefreshNeeded = false;

    if (typeof chatResult === 'string') {
      replyText = chatResult;
    } else if (chatResult && typeof chatResult === 'object') {
      replyText = chatResult.replyText || '';
      action = chatResult.action || 'NONE';
      actionData = chatResult.actionData || null;
    }

    // Execute real side-effects
    if (action === 'ADD_CALENDAR_EVENT' && actionData) {
      try {
        console.log(`[EVE] Creating CalDAV event on iCloud: "${actionData.summary}" on "${actionData.calendarName}"`);
        const calRes = await icloudCalDavService.createEvent(actionData);
        calendarRefreshNeeded = true;
        console.log('[EVE] CalDAV event created successfully:', calRes);
      } catch (calErr) {
        console.error('[EVE] Failed to create CalDAV event:', calErr);
        replyText = `Ho provato a segnare l'evento sul calendario ${actionData.calendarName || 'iCloud'}, ma si è verificato un errore di connessione: ${calErr.message}`;
      }
    } else if (action === 'ADD_CALENDAR_EVENTS_BATCH' && actionData) {
      try {
        const eventsList = Array.isArray(actionData.events) ? actionData.events : [actionData];
        console.log(`[EVE] Creating ${eventsList.length} CalDAV events batch on iCloud...`);
        const batchRes = await icloudCalDavService.createEventsBatch(eventsList);
        calendarRefreshNeeded = true;
        console.log('[EVE] CalDAV batch events created successfully:', batchRes);
      } catch (calErr) {
        console.error('[EVE] Failed to create CalDAV batch events:', calErr);
        replyText = `Ho provato a segnare gli eventi sul calendario iCloud, ma si è verificato un errore: ${calErr.message}`;
      }
    } else if (action === 'DELETE_CALENDAR_EVENT' && actionData) {
      try {
        console.log(`[EVE] Deleting CalDAV event on iCloud: "${actionData.summary}" on "${actionData.calendarName || 'any'}"`);
        const delRes = await icloudCalDavService.deleteEvent({
          calendarName: actionData.calendarName,
          summary: actionData.summary,
          date: actionData.date
        });
        if (delRes.success) {
          calendarRefreshNeeded = true;
          replyText = delRes.message || `Ho eliminato l'impegno "${actionData.summary}" dal tuo calendario iCloud!`;
          console.log('[EVE] CalDAV event deleted successfully:', delRes);
        } else {
          replyText = delRes.message || `Non ho trovato nessun impegno corrispondente a "${actionData.summary}" sui tuoi calendari iCloud.`;
          console.log('[EVE] CalDAV event not found to delete:', delRes);
        }
      } catch (delErr) {
        console.error('[EVE] Failed to delete CalDAV event:', delErr);
        replyText = `Ho provato a cancellare l'impegno dal calendario, ma si è verificato un errore: ${delErr.message}`;
      }
    } else if (action === 'UPDATE_CALENDAR_LOCATION' && actionData) {
      try {
        console.log(`[EVE] Updating CalDAV event location on iCloud: "${actionData.summary}" -> "${actionData.location}"`);
        const upRes = await icloudCalDavService.updateEventLocation({
          calendarName: actionData.calendarName,
          summary: actionData.summary,
          date: actionData.date,
          newLocation: actionData.location,
          title: actionData.title,
          lat: actionData.lat,
          lon: actionData.lon
        });
        if (upRes.success) {
          calendarRefreshNeeded = true;
          replyText = upRes.message || `Ho aggiornato il luogo di "${actionData.summary}" su iCloud e impostato il punto su Mappe!`;
          console.log('[EVE] CalDAV location updated successfully:', upRes);
        } else {
          replyText = upRes.message || `Non ho trovato nessun impegno corrispondente a "${actionData.summary}" sui tuoi calendari iCloud.`;
        }
      } catch (upErr) {
        console.error('[EVE] Failed to update CalDAV location:', upErr);
        replyText = `Ho provato ad aggiornare il luogo dell'evento su iCloud, ma si è verificato un errore: ${upErr.message}`;
      }
    } else if (action === 'START_STUDY') {
      studyDocsService.startStudySession();
    } else if (action === 'STOP_STUDY') {
      studyDocsService.stopStudySession();
    } else if (action === 'RESET_STUDY') {
      studyDocsService.resetDailyStudySession(true);
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
        mainWindow.webContents.send('study-status-changed');
      }
    } else if (action === 'CHECK_DOC') {
      studyDocsService.triggerReview();
    } else if (action === 'OPEN_LAST_DOC') {
      studyDocsService.openLastModifiedDoc();
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
        mainWindow.webContents.send('study-status-changed');
      }
    } else if (action === 'SHOW_GUIDO') {
      showGuido();
    } else if (action === 'ADD_SCHEDULE_ITEM' && actionData) {
      try {
        scheduleService.addItem(actionData);
        scheduleRefreshNeeded = true;
      } catch (sErr) {
        console.error('[EVE] Errore aggiunta attività scaletta:', sErr);
      }
    } else if (action === 'UPDATE_SCHEDULE_ITEM' && actionData) {
      try {
        scheduleService.updateItemByQuery(actionData.query || actionData.title, actionData);
        scheduleRefreshNeeded = true;
      } catch (sErr) {
        console.error('[EVE] Errore modifica attività scaletta:', sErr);
      }
    } else if (action === 'DELETE_SCHEDULE_ITEM' && actionData) {
      try {
        scheduleService.deleteItemByQuery(actionData.query || actionData.title);
        scheduleRefreshNeeded = true;
      } catch (sErr) {
        console.error('[EVE] Errore rimozione attività scaletta:', sErr);
      }
    } else if (action === 'COMPLETE_SCHEDULE_ITEM' && actionData) {
      try {
        scheduleService.setCompletedByQuery(actionData.query || actionData.title, true);
        scheduleRefreshNeeded = true;
      } catch (sErr) {
        console.error('[EVE] Errore completamento attività scaletta:', sErr);
      }
    } else if (action === 'REGENERATE_SCHEDULE') {
      try {
        scheduleService.regenerateSchedule(eventsToday, config, new Date());
        scheduleRefreshNeeded = true;
      } catch (sErr) {
        console.error('[EVE] Errore rigenerazione scaletta:', sErr);
      }
    } else if (action === 'SET_NOTIFICATION' && actionData) {
      try {
        const newReminder = notificationService.addReminder({
          title: actionData.title,
          message: actionData.message,
          triggerTime: actionData.triggerTime,
          source: actionData.source || 'manual',
          relatedEvent: actionData.relatedEvent,
          speakText: actionData.speakText
        });
        console.log('[EVE] Promemoria a schermo programmato con successo:', newReminder);
      } catch (notifErr) {
        console.error('[EVE] Errore salvataggio promemoria:', notifErr);
      }
    } else if (action === 'LIST_NOTIFICATIONS') {
      const pending = notificationService.getPendingReminders();
      if (pending.length === 0) {
        replyText = `Non hai nessuna notifica o promemoria a schermo attivo al momento, ${config.userName || 'Utente'}.`;
      } else {
        const list = pending.map(p => {
          const d = new Date(p.triggerTime);
          const timeStr = calendarHelper.formatTime(d);
          const dateStr = calendarHelper.formatItalianDate(d);
          return `• ${dateStr} ore ${timeStr}: "${p.title}"`;
        }).join('\n');
        replyText = `Hai ${pending.length} ${pending.length === 1 ? 'notifica' : 'notifiche'} a schermo in programma:\n${list}`;
      }
    } else if (action === 'DELETE_NOTIFICATION' && actionData) {
      const deleted = notificationService.deleteReminder(actionData.query);
      if (deleted) {
        replyText = `Ho cancellato la notifica a schermo "${actionData.query}".`;
      } else {
        replyText = `Non ho trovato nessuna notifica a schermo corrispondente a "${actionData.query}".`;
      }
    } else if (action === 'CLEAR_ALL_NOTIFICATIONS') {
      notificationService.clearAll();
      replyText = 'Ho cancellato tutte le notifiche a schermo in programma.';
    } else if (action === 'OPEN_URL' && actionData && actionData.url) {
      try {
        console.log(`[EVE] Apertura URL esterno: ${actionData.url}`);
        shell.openExternal(actionData.url);
      } catch (openErr) {
        console.error('[EVE] Errore apertura URL esterno:', openErr);
      }
    }

    let audioData = null;
    try {
      if (replyText) {
        audioData = await speechService.synthesize(replyText, config);
      }
    } catch (sErr) {
      console.warn('Chat speech synthesis error:', sErr);
    }

    return {
      success: true,
      replyText,
      action,
      calendarRefreshNeeded,
      scheduleRefreshNeeded,
      audioData
    };
  } catch (err) {
    console.error('Chat with EVE error:', err);
    return { success: false, error: err.message };
  }
});

// Direct iCloud CalDAV Handlers
ipcMain.handle('add-calendar-event', async (event, eventData) => {
  try {
    const res = await icloudCalDavService.createEvent(eventData);
    return { success: true, event: res };
  } catch (err) {
    console.error('Failed to create calendar event:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('delete-calendar-event', async (event, eventData) => {
  try {
    const res = await icloudCalDavService.deleteEvent(eventData);
    return res;
  } catch (err) {
    console.error('Failed to delete calendar event:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('get-available-calendars', () => {
  return icloudCalDavService.getAvailableCalendars();
});

ipcMain.handle('discover-icloud-calendars', async (event, creds) => {
  try {
    return await icloudCalDavService.discoverCalendars(creds || {});
  } catch (err) {
    return { success: false, error: err.message || 'Errore rilevamento calendari iCloud' };
  }
});

ipcMain.handle('export-eve-config', async () => {
  try {
    const parentWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const { canceled, filePath } = await dialog.showSaveDialog(parentWin, {
      title: 'Esporta Backup Configurazione EVE',
      defaultPath: `eve-backup-${new Date().toISOString().split('T')[0]}.json`,
      filters: [{ name: 'Backup JSON EVE', extensions: ['json'] }]
    });
    if (canceled || !filePath) return { canceled: true };
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      config: storage.loadConfig(),
      userProfileMarkdown: userProfile.getRawMarkdown() || ''
    };
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
    return { canceled: false, success: true, filePath };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('import-eve-config', async () => {
  try {
    const parentWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const { canceled, filePaths } = await dialog.showOpenDialog(parentWin, {
      title: 'Importa Backup Configurazione EVE',
      properties: ['openFile'],
      filters: [{ name: 'Backup JSON EVE', extensions: ['json'] }]
    });
    if (canceled || !filePaths || filePaths.length === 0) return { canceled: true };
    const raw = fs.readFileSync(filePaths[0], 'utf8');
    const parsed = JSON.parse(raw);
    const incomingCfg = parsed.config || parsed;
    if (!incomingCfg || typeof incomingCfg !== 'object') {
      return { success: false, error: 'File di backup non valido.' };
    }
    const merged = { ...storage.loadConfig(), ...incomingCfg, setupCompleted: true };
    storage.saveConfig(merged);
    if (typeof parsed.userProfileMarkdown === 'string' && parsed.userProfileMarkdown.trim() && typeof userProfile.saveRawMarkdown === 'function') {
      userProfile.saveRawMarkdown(parsed.userProfileMarkdown);
    }
    return { canceled: false, success: true, config: storage.loadConfig() };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('get-user-profile', () => {
  return {
    profile: typeof userProfile.getProfileData === 'function' ? userProfile.getProfileData() : (userProfile.profileData || {}),
    rawMarkdown: userProfile.getRawMarkdown()
  };
});

ipcMain.handle('transcribe-audio', async (event, { base64Audio, mimeType }) => {
  try {
    const config = storage.loadConfig();
    return await aiService.transcribeAudio({ base64Audio, mimeType, config });
  } catch (err) {
    console.error('transcribe-audio error:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('test-gmail-connection', async (event, gmailConfig) => {
  return await gmailService.testConnection(gmailConfig);
});

// Study & Google Drive Handlers
ipcMain.handle('get-study-status', async () => {
  return await studyDocsService.getStatus();
});

ipcMain.handle('start-study-session', async () => {
  return await studyDocsService.startStudySession();
});

ipcMain.handle('stop-study-session', async () => {
  return await studyDocsService.stopStudySession();
});

ipcMain.handle('reset-study-session', async () => {
  studyDocsService.resetDailyStudySession(true);
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send('study-status-changed');
  }
  return await studyDocsService.getStatus();
});

ipcMain.handle('trigger-study-review', async (event, options) => {
  return await studyDocsService.triggerReview(options);
});

ipcMain.handle('open-study-drive', async () => {
  const status = await studyDocsService.getStatus();
  if (status && status.googleDocUrl) {
    shell.openExternal(status.googleDocUrl);
  } else {
    shell.openExternal('https://drive.google.com');
  }
  return true;
});

ipcMain.handle('open-study-word', (event, customPath) => {
  return studyDocsService.openStudyWordDoc(customPath);
});

ipcMain.handle('open-last-modified-doc', () => {
  return studyDocsService.openLastModifiedDoc();
});

ipcMain.handle('select-study-doc', (event, filePath) => {
  return studyDocsService.selectCustomWordDoc(filePath);
});

ipcMain.handle('browse-study-doc', async () => {
  const parentWin = (mainWindow && !mainWindow.isDestroyed()) ? mainWindow : null;
  const result = await dialog.showOpenDialog(parentWin, {
    title: 'Seleziona Documento Word da Modificare e Sincronizzare',
    properties: ['openFile'],
    filters: [
      { name: 'Documenti Word (*.docx)', extensions: ['docx'] }
    ]
  });

  if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
    return { canceled: true };
  }

  const selectedPath = result.filePaths[0];
  const res = studyDocsService.selectCustomWordDoc(selectedPath);
  studyDocsService.openStudyWordDoc(selectedPath);
  return { canceled: false, ...res };
});

ipcMain.handle('resume-study-guido', () => {
  hideGuido();
  studyDocsService.startStudySession();
  studyDocsService.openStudyWordDoc();
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send('study-status-changed');
  }
  return true;
});

ipcMain.on('window-action', (event, action) => {
  if (action === 'show-main') {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
    return;
  }
  if (!mainWindow) return;
  if (action === 'minimize') mainWindow.minimize();
  if (action === 'maximize') {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
  if (action && action.startsWith('open-url-')) {
    const url = action.slice('open-url-'.length);
    shell.openExternal(url);
    return;
  }
  if (action === 'close') mainWindow.close();
});

// Guido IPC Events
ipcMain.on('show-guido', (event, quote) => {
  showGuido(quote);
});

ipcMain.on('hide-guido', () => {
  hideGuido();
});

ipcMain.on('snooze-guido', () => {
  snoozeUntil = Date.now() + 15 * 60 * 1000;
  hideGuido();
});

// Widget IPC Events
ipcMain.on('show-widget', () => {
  showWidget();
});

ipcMain.on('hide-widget', () => {
  hideWidget();
});

ipcMain.on('toggle-widget', () => {
  if (widgetWindow && !widgetWindow.isDestroyed() && widgetWindow.isVisible()) {
    hideWidget();
  } else {
    showWidget();
  }
});

// Reminders & Notifications IPC Handlers
ipcMain.handle('get-pending-reminders', () => {
  return notificationService.getPendingReminders();
});

ipcMain.handle('add-reminder', (event, reminderData) => {
  return notificationService.addReminder(reminderData);
});

ipcMain.handle('delete-reminder', (event, id) => {
  return notificationService.deleteReminder(id);
});

ipcMain.handle('clear-all-reminders', () => {
  notificationService.clearAll();
  return true;
});

// Daily Schedule (Scaletta della Giornata) IPC Handlers
ipcMain.handle('get-schedule', async () => {
  const config = storage.loadConfig();
  const events = await icloudService.getTodayEvents(config.icloudCalendarUrls || config.icloudCalendarUrl);
  return scheduleService.getTodaySchedule(events, config, new Date());
});

ipcMain.handle('add-schedule-item', (event, item) => {
  return scheduleService.addItem(item);
});

ipcMain.handle('update-schedule-item', (event, { id, updates }) => {
  return scheduleService.updateItem(id, updates);
});

ipcMain.handle('delete-schedule-item', (event, id) => {
  return scheduleService.deleteItem(id);
});

ipcMain.handle('toggle-schedule-item', (event, id) => {
  return scheduleService.toggleComplete(id);
});

ipcMain.handle('regenerate-schedule', async () => {
  const config = storage.loadConfig();
  const events = await icloudService.getTodayEvents(config.icloudCalendarUrls || config.icloudCalendarUrl);
  return scheduleService.regenerateSchedule(events, config, new Date());
});

ipcMain.handle('get-mobile-server-info', () => {
  return {
    url: mobileServer.getServerUrl(),
    port: mobileServer.port,
    isRunning: mobileServer.isRunning,
    tunnelUrl: mobileServer.tunnelUrl
  };
});

ipcMain.handle('start-mobile-tunnel', async () => {
  try {
    const url = await mobileServer.startTunnel();
    return { success: true, url };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('stop-mobile-tunnel', () => {
  mobileServer.stopTunnel();
  return { success: true };
});

ipcMain.handle('generate-qr-code', async (e, text) => {
  try {
    const QRCode = require('qrcode');
    return await QRCode.toDataURL(text, {
      width: 240,
      margin: 1,
      color: {
        dark: '#050b14',
        light: '#ffffff'
      }
    });
  } catch (err) {
    console.error('Error generating QR code:', err);
    return null;
  }
});

// Web Browsing & Online Search IPC Handlers
ipcMain.handle('open-external-url', async (event, url) => {
  if (!url) return { success: false, error: 'URL mancante' };
  try {
    await shell.openExternal(url);
    return { success: true };
  } catch (err) {
    console.error('[EVE] Errore shell.openExternal:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('web-search', async (event, query) => {
  return await webSearch.search(query);
});

ipcMain.handle('fetch-web-page', async (event, url) => {
  return await webSearch.fetchPage(url);
});

ipcMain.handle('get-live-news', async (event, category) => {
  return await webSearch.getLiveNews(category);
});

ipcMain.handle('get-live-weather', async (event, city) => {
  return await webSearch.getLiveWeather(city);
});

// Memory & Dynamic Learning IPC Handlers
ipcMain.handle('get-memory', () => {
  return memoryService.getAllFacts();
});

ipcMain.handle('clear-memory', () => {
  return memoryService.clearAllFacts();
});

ipcMain.handle('delete-memory-fact', (event, id) => {
  return memoryService.deleteFact(id);
});

ipcMain.handle('get-conversation-history', () => {
  return memoryService.getRecentHistory(100);
});

ipcMain.handle('clear-conversation-history', () => {
  return memoryService.clearHistory();
});

