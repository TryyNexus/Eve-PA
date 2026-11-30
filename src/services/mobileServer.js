const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const storage = require('./storage');
const paths = require('./paths');
const aiService = require('./ai');
const icloudService = require('./icloud');
const icloudCalDavService = require('./icloudCalDav');
const speechService = require('./speech');
const studyDocsService = require('./studyDocs');
const notificationService = require('./notificationService');
const paymentsService = require('./payments');
const gmailService = require('./gmail');
const calendarHelper = require('./calendarHelper');
const webSearch = require('./webSearch');
const userProfile = require('./userProfile');
const memoryService = require('./memory');
const scheduleService = require('./scheduleService');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

let localtunnel = null;
try {
  localtunnel = require('localtunnel');
} catch (e) {
  console.warn('[MobileServer] localtunnel non disponibile:', e.message);
}

class MobileServer {
  constructor() {
    this.server = null;
    this.port = 3333;
    this.isRunning = false;
    this.staticDir = path.join(__dirname, '../mobile');
    this.tunnel = null;
    this.tunnelUrl = null;
    this.tunnelType = null; // 'cloudflare' | 'localtunnel'
    this.tunnelProcess = null;
    this.isTunnelStarting = false;
    this._tunnelStartingPromise = null;
  }

  startCloudflareTunnel(cfBinaryPath) {
    return new Promise((resolve, reject) => {
      const { spawn, execSync } = require('child_process');

      try {
        if (this.tunnelProcess && this.tunnelProcess.pid) {
          execSync(`taskkill /pid ${this.tunnelProcess.pid} /T /F`, { stdio: 'ignore' });
        }
      } catch (e) {}

      const proc = spawn(cfBinaryPath, ['tunnel', '--url', `http://localhost:${this.port}`]);
      this.tunnelProcess = proc;

      let resolved = false;
      const timeout = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          try { execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: 'ignore' }); } catch (e) {}
          reject(new Error('Timeout avvio Cloudflare Tunnel (18s)'));
        }
      }, 18000);

      const checkOutput = (data) => {
        const text = data.toString();
        const m = text.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/);
        if (m && !resolved) {
          resolved = true;
          clearTimeout(timeout);
          resolve(m[0]);
        }
      };

      proc.stdout.on('data', checkOutput);
      proc.stderr.on('data', checkOutput);

      proc.on('error', (err) => {
        if (!resolved) {
          resolved = true;
          clearTimeout(timeout);
          reject(err);
        }
      });

      proc.on('close', (code) => {
        console.log(`[MobileServer] Processo Cloudflare Tunnel chiuso (code ${code}).`);
        if (this.tunnelType === 'cloudflare') {
          this.tunnelUrl = null;
          this.tunnelType = null;
          this.tunnelProcess = null;
        }
        if (!resolved) {
          resolved = true;
          clearTimeout(timeout);
          reject(new Error(`Cloudflare tunnel terminato con codice ${code}`));
        }
      });
    });
  }

  startNgrokTunnel(ngrokBinaryPath) {
    return new Promise((resolve, reject) => {
      const { spawn, execSync } = require('child_process');

      try {
        if (this.tunnelProcess && this.tunnelProcess.pid) {
          execSync(`taskkill /pid ${this.tunnelProcess.pid} /T /F`, { stdio: 'ignore' });
        }
      } catch (e) {}

      const proc = spawn(ngrokBinaryPath, ['http', `${this.port}`, '--log=stdout']);
      this.tunnelProcess = proc;

      let resolved = false;
      const timeout = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          try { execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: 'ignore' }); } catch (e) {}
          reject(new Error('Timeout avvio ngrok (15s)'));
        }
      }, 15000);

      const checkOutput = (data) => {
        const text = data.toString();
        // Cerca URL tipo https://xxx.ngrok-free.dev o https://xxx.ngrok-free.app o https://xxx.ngrok.io
        const m = text.match(/https:\/\/[a-zA-Z0-9-]+\.(ngrok-free\.dev|ngrok-free\.app|ngrok\.io|ngrok\.app)/);
        if (m && !resolved) {
          resolved = true;
          clearTimeout(timeout);
          resolve(m[0]);
        }
      };

      proc.stdout.on('data', checkOutput);
      proc.stderr.on('data', checkOutput);

      proc.on('error', (err) => {
        if (!resolved) {
          resolved = true;
          clearTimeout(timeout);
          reject(err);
        }
      });

      proc.on('close', (code) => {
        console.log(`[MobileServer] Processo ngrok chiuso (code ${code}).`);
        if (this.tunnelType === 'ngrok') {
          this.tunnelUrl = null;
          this.tunnelType = null;
          this.tunnelProcess = null;
        }
        if (!resolved) {
          resolved = true;
          clearTimeout(timeout);
          reject(new Error(`ngrok terminato con codice ${code}`));
        }
      });
    });
  }

  async startTunnel() {
    if (this.tunnelUrl) return this.tunnelUrl;
    if (this.isTunnelStarting && this._tunnelStartingPromise) {
      return this._tunnelStartingPromise;
    }

    this.isTunnelStarting = true;
    this._tunnelStartingPromise = (async () => {
      // 1. ngrok Tunnel (opzionale, se presente in bin/)
      const ngrokBinaryPath = paths.getBundledPath('bin', 'ngrok.exe');
      if (fs.existsSync(ngrokBinaryPath)) {
        try {
          console.log('[MobileServer] Avvio tunnel ngrok...');
          const ngrokUrl = await this.startNgrokTunnel(ngrokBinaryPath);
          if (ngrokUrl) {
            this.tunnelUrl = ngrokUrl;
            this.tunnelType = 'ngrok';
            console.log(`[MobileServer] 🌐 ngrok Tunnel attivo: ${this.tunnelUrl}`);
            this.writePhoneLinkFile(this.tunnelUrl);
            this.isTunnelStarting = false;
            this._tunnelStartingPromise = null;
            return this.tunnelUrl;
          }
        } catch (ngrokErr) {
          console.warn('[MobileServer] ngrok tunnel fallito, provo fallback Cloudflare:', ngrokErr.message);
        }
      }

      // 2. Fallback Cloudflare Quick Tunnel
      const cfBinaryPath = paths.getBundledPath('bin', 'cloudflared.exe');
      if (fs.existsSync(cfBinaryPath)) {
        try {
          console.log('[MobileServer] Avvio fallback Cloudflare Quick Tunnel...');
          const cfUrl = await this.startCloudflareTunnel(cfBinaryPath);
          if (cfUrl) {
            this.tunnelUrl = cfUrl;
            this.tunnelType = 'cloudflare';
            console.log(`[MobileServer] 🌐 Cloudflare Tunnel HTTPS pubblico attivo: ${this.tunnelUrl}`);
            this.writePhoneLinkFile(this.tunnelUrl);
            this.isTunnelStarting = false;
            this._tunnelStartingPromise = null;
            return this.tunnelUrl;
          }
        } catch (cfErr) {
          console.warn('[MobileServer] Cloudflare Tunnel fallito, provo fallback localtunnel:', cfErr.message);
        }
      }

      // 2. Fallback Localtunnel
      if (localtunnel) {
        try {
          console.log('[MobileServer] Avvio fallback Localtunnel...');
          this.tunnel = await localtunnel({ port: this.port });
          this.tunnelUrl = this.tunnel.url;
          this.tunnelType = 'localtunnel';
          console.log(`[MobileServer] Localtunnel pubblico attivo: ${this.tunnelUrl}`);
          this.writePhoneLinkFile(this.tunnelUrl);

          this.tunnel.on('close', () => {
            this.tunnel = null;
            this.tunnelUrl = null;
            this.tunnelType = null;
          });
          this.tunnel.on('error', (err) => {
            console.warn('[MobileServer] Errore localtunnel:', err);
          });
          this.isTunnelStarting = false;
          this._tunnelStartingPromise = null;
          return this.tunnelUrl;
        } catch (err) {
          console.warn('[MobileServer] Errore fallback localtunnel:', err.message);
        }
      }

      this.isTunnelStarting = false;
      this._tunnelStartingPromise = null;
      throw new Error('Nessun fornitore di tunnel HTTPS disponibile.');
    })();

    return this._tunnelStartingPromise;
  }

  stopTunnel() {
    if (this.tunnelProcess && this.tunnelProcess.pid) {
      try {
        const { execSync } = require('child_process');
        execSync(`taskkill /pid ${this.tunnelProcess.pid} /T /F`, { stdio: 'ignore' });
      } catch (e) {
        try { this.tunnelProcess.kill(); } catch (kErr) {}
      }
      this.tunnelProcess = null;
    }
    if (this.tunnel) {
      try { this.tunnel.close(); } catch (e) {}
      this.tunnel = null;
    }
    this.tunnelUrl = null;
    this.tunnelType = null;
    this.isTunnelStarting = false;
    this._tunnelStartingPromise = null;
    console.log('[MobileServer] Tunnel HTTPS chiuso.');
  }

  writePhoneLinkFile(publicUrl) {
    if (!publicUrl) return;
    try {
      const infoFile = path.join(paths.getUserDataDir(), 'LINK_TELEFONO.txt');
      const content = `=====================================================
EVE - LINK ACCESSO SMARTPHONE (4G / 5G / Wi-Fi)
=====================================================

Link da aprire sul tuo smartphone:
${publicUrl}

Questo link funziona ovunque (anche fuori casa).
- Su iPhone (Safari): Condividi -> "Aggiungi a schermata Home"
- Su Android (Chrome): Menu (3 puntini) -> "Installa app" o "Aggiungi a schermata Home"

Ultimo avvio: ${new Date().toLocaleString('it-IT')}
=====================================================
`;
      fs.writeFileSync(infoFile, content, 'utf8');
      console.log(`[MobileServer] 📄 File LINK_TELEFONO.txt aggiornato con successo: ${infoFile}`);
    } catch (err) {
      console.warn('[MobileServer] Impossibile scrivere LINK_TELEFONO.txt:', err.message);
    }
  }

  start(port = 3333) {
    if (this.isRunning) return;
    this.port = port;

    this.server = http.createServer(async (req, res) => {
      // Enable CORS for mobile browsers
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const pathname = urlObj.pathname;

      try {
        if (pathname.startsWith('/api/')) {
          await this.handleApi(req, res, pathname, urlObj);
        } else {
          this.handleStatic(req, res, pathname);
        }
      } catch (err) {
        console.error('[MobileServer] Error handling request:', err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message || 'Internal Server Error' }));
      }
    });

    this.server.listen(this.port, '0.0.0.0', () => {
      this.isRunning = true;
      const localIp = getLocalIpAddress();
      console.log(`[MobileServer] EVE Mobile Server attivo su: http://${localIp}:${this.port}`);
      console.log(`[MobileServer] Accessibile anche in locale su: http://localhost:${this.port}`);
    });

    this.server.on('error', (err) => {
      console.error('[MobileServer] Errore avvio server:', err.message);
    });
  }

  stop() {
    this.stopTunnel();
    if (this.server && this.isRunning) {
      this.server.close();
      this.isRunning = false;
      console.log('[MobileServer] Server fermato.');
    }
  }

  getServerUrl() {
    const ip = getLocalIpAddress();
    return `http://${ip}:${this.port}`;
  }

  handleStatic(req, res, pathname) {
    let cleanPath = pathname;
    if (cleanPath === '/' || cleanPath === '') {
      cleanPath = '/index.html';
    }

    const filePath = path.join(this.staticDir, cleanPath);
    // Security check against directory traversal
    if (!filePath.startsWith(this.staticDir)) {
      res.writeHead(403);
      res.end('Access Denied');
      return;
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime });
      fs.createReadStream(filePath).pipe(res);
    } else {
      // Fallback for SPA routing: serve index.html
      const indexPath = path.join(this.staticDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        fs.createReadStream(indexPath).pipe(res);
      } else {
        res.writeHead(404);
        res.end('Not Found');
      }
    }
  }

  async parseBody(req) {
    return new Promise((resolve, reject) => {
      let body = '';
      req.on('data', chunk => {
        body += chunk;
        if (body.length > 25 * 1024 * 1024) { // 25MB max
          reject(new Error('Payload too large'));
        }
      });
      req.on('end', () => {
        if (!body) return resolve({});
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          resolve({});
        }
      });
      req.on('error', reject);
    });
  }

  async handleApi(req, res, pathname, urlObj) {
    const sendJson = (data, code = 200) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    };

    const config = storage.loadConfig();

    // 1. GET /api/status
    if (pathname === '/api/status' && req.method === 'GET') {
      const studyStatus = await studyDocsService.getStatus();
      const pendingReminders = notificationService.getPendingReminders();
      return sendJson({
        online: true,
        userName: config.userName || 'Utente',
        mascotName: config.mascotName || 'Guido',
        localIp: getLocalIpAddress(),
        port: this.port,
        studyActive: studyStatus.isStudyActive,
        studySessionClock: studyStatus.currentSessionClock,
        studyTodayFormatted: studyStatus.todayFormatted,
        pendingRemindersCount: pendingReminders.length,
        tunnelActive: !!this.tunnelUrl,
        tunnelUrl: this.tunnelUrl,
        tunnelType: this.tunnelType || 'local',
        now: new Date().toISOString()
      });
    }

    // 2. GET /api/server-info
    if (pathname === '/api/server-info' && req.method === 'GET') {
      const ip = getLocalIpAddress();
      return sendJson({
        localIp: ip,
        port: this.port,
        url: `http://${ip}:${this.port}`,
        name: 'EVE Mobile PWA'
      });
    }

    // 2b. GET /api/profile
    if (pathname === '/api/profile' && req.method === 'GET') {
      return sendJson({
        success: true,
        profile: typeof userProfile.getProfileData === 'function' ? userProfile.getProfileData() : (userProfile.profileData || {}),
        rawMarkdown: userProfile.getRawMarkdown()
      });
    }

    // 3. GET /api/briefing
    if (pathname === '/api/briefing' && req.method === 'GET') {
      const [events, upcomingEvents, emails, studyStatus] = await Promise.all([
        icloudService.getTodayEvents(config.icloudCalendarUrls || config.icloudCalendarUrl),
        icloudService.getUpcomingEvents(config.icloudCalendarUrls || config.icloudCalendarUrl, 45),
        gmailService.getImportantEmails(config.gmailSettings),
        studyDocsService.getStatus()
      ]);

      const processedInstallments = paymentsService.processInstallments(config.installments || []);

      const briefing = await aiService.generateDailyBriefing({
        config,
        events,
        installments: processedInstallments,
        emails,
        studyStatus
      });

      let audioData = null;
      if (briefing && briefing.speechText) {
        try {
          audioData = await speechService.synthesize(briefing.speechText, config);
        } catch (e) {}
      }

      return sendJson({
        success: true,
        userName: config.userName || 'Utente',
        events,
        upcomingEvents,
        installments: processedInstallments,
        studyStatus,
        briefing,
        audioData
      });
    }

    // 4. GET /api/events
    if (pathname === '/api/events' && req.method === 'GET') {
      const [todayEvents, upcomingEvents] = await Promise.all([
        icloudService.getTodayEvents(config.icloudCalendarUrls || config.icloudCalendarUrl),
        icloudService.getUpcomingEvents(config.icloudCalendarUrls || config.icloudCalendarUrl, 45)
      ]);
      return sendJson({
        today: todayEvents,
        upcoming: upcomingEvents
      });
    }

    // 5. POST /api/chat
    if (pathname === '/api/chat' && req.method === 'POST') {
      const body = await this.parseBody(req);
      const userMessage = (body.message || '').trim();
      if (!userMessage) {
        return sendJson({ success: false, error: 'Messaggio vuoto' }, 400);
      }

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

      if (typeof chatResult === 'string') {
        replyText = chatResult;
      } else if (chatResult && typeof chatResult === 'object') {
        replyText = chatResult.replyText || '';
        action = chatResult.action || 'NONE';
        actionData = chatResult.actionData || null;
      }

      // Execute side-effects
      if (action === 'SET_NOTIFICATION' && actionData) {
        try {
          notificationService.addReminder({
            title: actionData.title,
            message: actionData.message,
            triggerTime: actionData.triggerTime,
            source: actionData.source || 'manual',
            relatedEvent: actionData.relatedEvent,
            speakText: actionData.speakText
          });
        } catch (e) {
          console.error('[MobileServer] Errore aggiunta notifica:', e);
        }
      } else if (action === 'LIST_NOTIFICATIONS') {
        const pending = notificationService.getPendingReminders();
        if (pending.length === 0) {
          replyText = `Non hai nessuna notifica o promemoria attivo al momento, ${config.userName || 'Utente'}.`;
        } else {
          const list = pending.map(p => {
            const d = new Date(p.triggerTime);
            return `• ${calendarHelper.formatItalianDate(d)} ore ${calendarHelper.formatTime(d)}: "${p.title}"`;
          }).join('\n');
          replyText = `Hai ${pending.length} ${pending.length === 1 ? 'notifica' : 'notifiche'} a schermo in programma:\n${list}`;
        }
      } else if (action === 'DELETE_NOTIFICATION' && actionData) {
        const deleted = notificationService.deleteReminder(actionData.query);
        replyText = deleted
          ? `Ho cancellato la notifica per "${actionData.query}".`
          : `Non ho trovato notifiche corrispondenti a "${actionData.query}".`;
      } else if (action === 'CLEAR_ALL_NOTIFICATIONS') {
        notificationService.clearAll();
        replyText = 'Ho cancellato tutte le notifiche programmate.';
      } else if (action === 'ADD_CALENDAR_EVENT' && actionData) {
        try {
          await icloudCalDavService.createEvent(actionData);
        } catch (e) {
          replyText = `Errore inserimento calendario: ${e.message}`;
        }
      } else if (action === 'ADD_CALENDAR_EVENTS_BATCH' && actionData) {
        try {
          const eventsList = Array.isArray(actionData.events) ? actionData.events : [actionData];
          await icloudCalDavService.createEventsBatch(eventsList);
        } catch (e) {
          replyText = `Errore inserimento calendari: ${e.message}`;
        }
      } else if (action === 'DELETE_CALENDAR_EVENT' && actionData) {
        try {
          const delRes = await icloudCalDavService.deleteEvent(actionData);
          if (delRes && delRes.message) replyText = delRes.message;
        } catch (e) {
          replyText = `Errore eliminazione calendario: ${e.message}`;
        }
      } else if (action === 'UPDATE_CALENDAR_LOCATION' && actionData) {
        try {
          const upRes = await icloudCalDavService.updateEventLocation({
            calendarName: actionData.calendarName,
            summary: actionData.summary,
            date: actionData.date,
            newLocation: actionData.location,
            title: actionData.title,
            lat: actionData.lat,
            lon: actionData.lon
          });
          if (upRes && upRes.message) replyText = upRes.message;
        } catch (e) {
          replyText = `Errore aggiornamento luogo calendario: ${e.message}`;
        }
      } else if (action === 'START_STUDY') {
        studyDocsService.startStudySession();
      } else if (action === 'STOP_STUDY') {
        studyDocsService.stopStudySession();
      } else if (action === 'RESET_STUDY') {
        studyDocsService.resetDailyStudySession(true);
      } else if (action === 'ADD_SCHEDULE_ITEM' && actionData) {
        scheduleService.addItem(actionData);
      } else if (action === 'UPDATE_SCHEDULE_ITEM' && actionData) {
        scheduleService.updateItemByQuery(actionData.query || actionData.title, actionData);
      } else if (action === 'DELETE_SCHEDULE_ITEM' && actionData) {
        scheduleService.deleteItemByQuery(actionData.query || actionData.title);
      } else if (action === 'COMPLETE_SCHEDULE_ITEM' && actionData) {
        scheduleService.setCompletedByQuery(actionData.query || actionData.title, true);
      } else if (action === 'REGENERATE_SCHEDULE') {
        const events = await icloudService.getTodayEvents(config.icloudCalendarUrls || config.icloudCalendarUrl);
        scheduleService.regenerateSchedule(events, config, new Date());
      }

      let audioData = null;
      try {
        if (replyText) {
          audioData = await speechService.synthesize(replyText, config);
        }
      } catch (e) {}

      return sendJson({
        success: true,
        replyText,
        action,
        actionData,
        audioData
      });
    }

    // 6. POST /api/voice-chat
    if (pathname === '/api/voice-chat' && req.method === 'POST') {
      const body = await this.parseBody(req);
      const { base64Audio, mimeType = 'audio/mp4' } = body;
      if (!base64Audio) {
        return sendJson({ success: false, error: 'Audio mancante' }, 400);
      }

      // Transcribe via Gemini
      const transcribeRes = await aiService.transcribeAudio({
        base64Audio,
        mimeType,
        config
      });

      if (!transcribeRes || !transcribeRes.success || !transcribeRes.text) {
        return sendJson({
          success: false,
          error: transcribeRes && transcribeRes.error ? transcribeRes.error : 'Non ho compreso le parole pronunciate.'
        });
      }

      const transcribedText = transcribeRes.text;

      // Now run chat
      const [eventsToday, upcomingEvents, emails, studyStatus] = await Promise.all([
        icloudService.getTodayEvents(config.icloudCalendarUrls || config.icloudCalendarUrl),
        icloudService.getUpcomingEvents(config.icloudCalendarUrls || config.icloudCalendarUrl, 45),
        gmailService.getImportantEmails(config.gmailSettings),
        studyDocsService.getStatus()
      ]);
      const processedInstallments = paymentsService.processInstallments(config.installments || []);

      const chatResult = await aiService.chatWithEve({
        userMessage: transcribedText,
        config,
        context: {
          events: eventsToday,
          upcomingEvents,
          installments: processedInstallments,
          emails,
          studyStatus
        }
      });

      let replyText = (typeof chatResult === 'string') ? chatResult : (chatResult && chatResult.replyText ? chatResult.replyText : '');
      const action = (chatResult && chatResult.action) ? chatResult.action : 'NONE';
      const actionData = (chatResult && chatResult.actionData) ? chatResult.actionData : null;

      // Handle actions
      if (action === 'SET_NOTIFICATION' && actionData) {
        notificationService.addReminder(actionData);
      } else if (action === 'ADD_CALENDAR_EVENT' && actionData) {
        try {
          await icloudCalDavService.createEvent(actionData);
        } catch (e) {
          replyText = `Errore inserimento calendario: ${e.message}`;
        }
      } else if (action === 'ADD_CALENDAR_EVENTS_BATCH' && actionData) {
        try {
          const eventsList = Array.isArray(actionData.events) ? actionData.events : [actionData];
          await icloudCalDavService.createEventsBatch(eventsList);
        } catch (e) {
          replyText = `Errore inserimento calendari: ${e.message}`;
        }
      } else if (action === 'DELETE_CALENDAR_EVENT' && actionData) {
        try {
          const delRes = await icloudCalDavService.deleteEvent(actionData);
          if (delRes && delRes.message) replyText = delRes.message;
        } catch (e) {
          replyText = `Errore eliminazione calendario: ${e.message}`;
        }
      } else if (action === 'START_STUDY') {
        studyDocsService.startStudySession();
      } else if (action === 'STOP_STUDY') {
        studyDocsService.stopStudySession();
      } else if (action === 'RESET_STUDY') {
        studyDocsService.resetDailyStudySession(true);
      }

      let audioData = null;
      try {
        if (replyText) {
          audioData = await speechService.synthesize(replyText, config);
        }
      } catch (e) {}

      return sendJson({
        success: true,
        transcribedText,
        replyText,
        action,
        actionData,
        audioData
      });
    }

    // 6b. Web Browsing, News & Weather Endpoints
    if (pathname === '/api/news' && req.method === 'GET') {
      const category = urlObj.searchParams.get('category') || 'topnews';
      const news = await webSearch.getLiveNews(category);
      return sendJson(news);
    }

    if (pathname === '/api/weather' && req.method === 'GET') {
      const city = urlObj.searchParams.get('city') || 'Roma';
      const weather = await webSearch.getLiveWeather(city);
      return sendJson(weather);
    }

    if (pathname === '/api/search' && req.method === 'GET') {
      const q = urlObj.searchParams.get('q') || '';
      const results = await webSearch.search(q);
      return sendJson(results);
    }

    // 7. Study Endpoints
    if (pathname === '/api/study/status' && req.method === 'GET') {
      const status = await studyDocsService.getStatus();
      return sendJson(status);
    }

    if (pathname === '/api/study/start' && req.method === 'POST') {
      const resStudy = studyDocsService.startStudySession();
      return sendJson({ success: true, ...resStudy });
    }

    if (pathname === '/api/study/stop' && req.method === 'POST') {
      const resStudy = studyDocsService.stopStudySession();
      return sendJson({ success: true, ...resStudy });
    }

    if (pathname === '/api/study/reset' && req.method === 'POST') {
      studyDocsService.resetDailyStudySession(true);
      const resStudy = await studyDocsService.getStatus();
      return sendJson({ success: true, ...resStudy });
    }

    // 8. Reminders Endpoints
    if (pathname === '/api/reminders' && req.method === 'GET') {
      const list = notificationService.getPendingReminders();
      return sendJson(list);
    }

    if (pathname === '/api/reminders' && req.method === 'POST') {
      const body = await this.parseBody(req);
      const reminder = notificationService.addReminder(body);
      return sendJson({ success: true, reminder });
    }

    if (pathname.startsWith('/api/reminders/') && req.method === 'DELETE') {
      const id = pathname.replace('/api/reminders/', '');
      const deleted = notificationService.deleteReminder(id);
      return sendJson({ success: deleted });
    }

    // 8b. Schedule Endpoints (Programma della giornata)
    if (pathname === '/api/schedule' && req.method === 'GET') {
      const events = await icloudService.getTodayEvents(config.icloudCalendarUrls || config.icloudCalendarUrl);
      const items = scheduleService.getTodaySchedule(events, config, new Date());
      return sendJson({ success: true, schedule: items });
    }

    if (pathname === '/api/schedule' && req.method === 'POST') {
      const body = await this.parseBody(req);
      const item = scheduleService.addItem(body);
      return sendJson({ success: true, item, schedule: scheduleService.scheduleData.items });
    }

    if (pathname === '/api/schedule/regenerate' && req.method === 'POST') {
      const events = await icloudService.getTodayEvents(config.icloudCalendarUrls || config.icloudCalendarUrl);
      const items = scheduleService.regenerateSchedule(events, config, new Date());
      return sendJson({ success: true, schedule: items });
    }

    if (pathname.startsWith('/api/schedule/') && req.method === 'PUT') {
      const id = pathname.replace('/api/schedule/', '');
      const body = await this.parseBody(req);
      if (body.toggle) {
        const item = scheduleService.toggleComplete(id);
        return sendJson({ success: true, item, schedule: scheduleService.scheduleData.items });
      }
      const item = scheduleService.updateItem(id, body);
      return sendJson({ success: true, item, schedule: scheduleService.scheduleData.items });
    }

    if (pathname.startsWith('/api/schedule/') && req.method === 'DELETE') {
      const id = pathname.replace('/api/schedule/', '');
      const deleted = scheduleService.deleteItem(id);
      return sendJson({ success: deleted, schedule: scheduleService.scheduleData.items });
    }

    // 8c. Conversation History Endpoints
    if (pathname === '/api/conversation' && req.method === 'GET') {
      const history = memoryService.getRecentHistory(100);
      return sendJson({ success: true, history });
    }

    if (pathname === '/api/conversation' && req.method === 'DELETE') {
      memoryService.clearHistory();
      return sendJson({ success: true });
    }

    // 8d. Study Review Endpoint
    if (pathname === '/api/study/review' && req.method === 'POST') {
      const body = await this.parseBody(req).catch(() => ({}));
      const resRev = await studyDocsService.triggerReview(body);
      return sendJson(resRev);
    }

    // 9. Tunnel Endpoints (for iOS Secure Push Notification)
    if (pathname === '/api/tunnel' && req.method === 'GET') {
      return sendJson({
        active: !!this.tunnelUrl,
        tunnelUrl: this.tunnelUrl,
        localUrl: `http://${getLocalIpAddress()}:${this.port}`
      });
    }

    if (pathname === '/api/tunnel/start' && req.method === 'POST') {
      try {
        const url = await this.startTunnel();
        return sendJson({ success: true, active: !!url, tunnelUrl: url });
      } catch (err) {
        return sendJson({ success: false, error: err.message }, 500);
      }
    }

    if (pathname === '/api/tunnel/stop' && req.method === 'POST') {
      this.stopTunnel();
      return sendJson({ success: true, active: false });
    }

    // 10. Direct TTS Synthesizer for Phone Notifications
    if (pathname === '/api/speak' && req.method === 'POST') {
      const body = await this.parseBody(req);
      const text = body.text || '';
      if (!text) return sendJson({ success: false, error: 'Testo vuoto' }, 400);

      try {
        const audioRes = await speechService.synthesize(text, config);
        let audioUrl = null;
        if (typeof audioRes === 'string' && audioRes.startsWith('data:')) {
          audioUrl = audioRes;
        } else if (audioRes && audioRes.audioData) {
          audioUrl = `data:${audioRes.mimeType || 'audio/mp3'};base64,${audioRes.audioData}`;
        }
        return sendJson({ success: true, audioUrl });
      } catch (err) {
        return sendJson({ success: false, error: err.message });
      }
    }

    // 11. Memory Endpoints
    if (pathname === '/api/memory' && req.method === 'GET') {
      return sendJson({
        success: true,
        facts: memoryService.getAllFacts()
      });
    }

    if (pathname === '/api/memory/clear' && req.method === 'POST') {
      memoryService.clearAllFacts();
      return sendJson({ success: true, message: 'Memoria svuotata con successo' });
    }

    if (pathname.startsWith('/api/memory/') && req.method === 'DELETE') {
      const id = pathname.replace('/api/memory/', '');
      const deleted = memoryService.deleteFact(id);
      return sendJson({ success: deleted });
    }

    // Default 404 for unknown api
    return sendJson({ error: 'Endpoint API non trovato' }, 404);
  }
}

module.exports = new MobileServer();
