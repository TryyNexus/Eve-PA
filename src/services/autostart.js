const path = require('path');
const fs = require('fs');
const os = require('os');
const { app } = require('electron');

class AutostartService {
  constructor() {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    this.startupFolder = path.join(
      appData,
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'Startup'
    );
    this.vbsPath = path.join(this.startupFolder, 'EVE-Assistant.vbs');
    this.batPath = path.resolve(__dirname, '..', '..', 'Avvia-EVE.bat');
    this.workDir = path.resolve(__dirname, '..', '..');
  }

  isSupported() {
    return process.platform === 'win32' || process.platform === 'darwin';
  }

  isEnabled() {
    if (process.platform === 'win32' && fs.existsSync(this.vbsPath)) {
      return true;
    }
    if (app && typeof app.getLoginItemSettings === 'function') {
      try {
        const settings = app.getLoginItemSettings();
        if (settings && settings.openAtLogin) return true;
      } catch (e) {}
    }
    return false;
  }

  setEnabled(enable) {
    try {
      const isPackaged = Boolean(app && app.isPackaged);

      if (isPackaged) {
        // In packaged builds (.exe / .app), use Electron's native login item API pointing to executable
        if (fs.existsSync(this.vbsPath)) {
          try { fs.unlinkSync(this.vbsPath); } catch (e) {}
        }
        if (app && typeof app.setLoginItemSettings === 'function') {
          app.setLoginItemSettings({
            openAtLogin: Boolean(enable),
            openAsHidden: false,
            name: 'EVE Personal Assistant',
            path: process.execPath
          });
        }
        return this.isEnabled();
      }

      // Development mode on Windows: manage Startup VBS + LoginItem
      if (process.platform === 'win32') {
        if (enable) {
          if (!fs.existsSync(this.startupFolder)) {
            fs.mkdirSync(this.startupFolder, { recursive: true });
          }
          const vbsContent = [
            'Set WshShell = CreateObject("WScript.Shell")',
            `WshShell.CurrentDirectory = "${this.workDir}"`,
            `WshShell.Run "cmd /c ""${this.batPath}""", 0, False`
          ].join('\r\n');
          fs.writeFileSync(this.vbsPath, vbsContent, 'utf8');
        } else if (fs.existsSync(this.vbsPath)) {
          fs.unlinkSync(this.vbsPath);
        }
      }

      if (app && typeof app.setLoginItemSettings === 'function') {
        try {
          app.setLoginItemSettings({
            openAtLogin: Boolean(enable),
            openAsHidden: false,
            name: 'EVE Personal Assistant',
            path: fs.existsSync(this.batPath) ? this.batPath : process.execPath
          });
        } catch (e) {}
      }
      return this.isEnabled();
    } catch (err) {
      console.error('AutostartService setEnabled error:', err);
      return this.isEnabled();
    }
  }
}

module.exports = new AutostartService();
