const { spawn } = require('child_process');
const fs = require('fs');
const paths = require('./paths');

const SCRIPT_PATH = paths.getBundledPath('scripts', 'wake_listener.ps1');

class WakeWordService {
  constructor() {
    this.process = null;
    this.onWakeCallback = null;
    this.deviceName = '';
    this.isRunning = false;
    this.lastTriggerTime = 0;
    this.restartTimeout = null;
  }

  start(onWake, deviceName = '') {
    if (this.isRunning && this.process) {
      if (this.deviceName === deviceName) return;
      this.stop();
    }
    this.onWakeCallback = onWake;
    this.deviceName = deviceName || '';
    this.isRunning = true;
    this._spawnProcess();
  }

  _spawnProcess() {
    if (!this.isRunning) return;
    if (!fs.existsSync(SCRIPT_PATH)) {
      console.warn('[WakeWord] Script non trovato in:', SCRIPT_PATH);
      return;
    }

    try {
      console.log(`[WakeWord] Avvio ascoltatore continuo in background (Dispositivo target: ${this.deviceName || 'predefinito'})...`);
      const args = [
        '-NoProfile',
        '-ExecutionPolicy', 'Bypass',
        '-File', SCRIPT_PATH
      ];
      if (this.deviceName && this.deviceName.trim()) {
        args.push('-DeviceName', this.deviceName.trim());
      }

      this.process = spawn('powershell.exe', args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });

      this.process.stdout.on('data', (data) => {
        const text = data.toString();
        const lines = text.split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed === 'LISTENING_READY') {
            console.log('[WakeWord] Ascoltatore vocale pronto e attivo.');
          } else if (trimmed.startsWith('BOUND_DEVICE|')) {
            console.log('[WakeWord] Microfono hardware agganciato con successo:', trimmed.split('|')[1]);
          } else if (trimmed.startsWith('WAKE_DETECTED|')) {
            const parts = trimmed.split('|');
            const phrase = parts[1] || 'Eve';
            const conf = parseFloat(parts[2] || '1');
            this._handleDetection(phrase, conf);
          }
        }
      });

      this.process.stderr.on('data', (data) => {
        console.warn('[WakeWord PS Warning]:', data.toString().trim());
      });

      this.process.on('exit', (code) => {
        console.log('[WakeWord] Processo PowerShell terminato con codice:', code);
        this.process = null;
        if (this.isRunning) {
          this.restartTimeout = setTimeout(() => {
            this._spawnProcess();
          }, 3500);
        }
      });
    } catch (err) {
      console.error('[WakeWord] Errore avvio processo:', err);
    }
  }

  _handleDetection(phrase, conf) {
    const now = Date.now();
    // Debounce: ignora attivazioni multiple ravvicinate entro 3 secondi
    if (now - this.lastTriggerTime < 3000) return;
    this.lastTriggerTime = now;

    console.log(`[WakeWord] Parola chiave rilevata: "${phrase}" (confidenza: ${conf})`);
    if (typeof this.onWakeCallback === 'function') {
      try {
        this.onWakeCallback({ phrase, conf });
      } catch (e) {
        console.error('[WakeWord] Errore nel callback di attivazione:', e);
      }
    }
  }

  stop() {
    this.isRunning = false;
    if (this.restartTimeout) {
      clearTimeout(this.restartTimeout);
      this.restartTimeout = null;
    }
    if (this.process) {
      try {
        this.process.kill();
      } catch (e) {}
      this.process = null;
    }
    console.log('[WakeWord] Ascoltatore vocale arrestato.');
  }
}

module.exports = new WakeWordService();
