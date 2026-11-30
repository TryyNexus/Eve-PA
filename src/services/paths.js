const fs = require('fs');
const path = require('path');
const os = require('os');
const { app } = require('electron');

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
  return dirPath;
}

/**
 * Returns the persistent user data directory (e.g. %APPDATA%\eve on Windows,
 * ~/Library/Application Support/eve on macOS, ~/.config/eve on Linux).
 */
function getUserDataDir() {
  if (app && typeof app.getPath === 'function') {
    try {
      return ensureDir(app.getPath('userData'));
    } catch (e) {}
  }
  const base = process.env.APPDATA ||
    (process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Application Support')
      : path.join(os.homedir(), '.config'));
  return ensureDir(path.join(base, 'eve'));
}

/**
 * Returns the local workspace folder for Word review backups, temp extraction,
 * caches, and sync logs.
 */
function getWorkspaceDir() {
  return ensureDir(path.join(getUserDataDir(), 'workspace'));
}

/**
 * Resolves a bundled asset/script/binary inside the app root, automatically
 * mapping `app.asar` to `app.asar.unpacked` when packaged with electron-builder.
 */
function getBundledPath(...segments) {
  let resolved = path.join(__dirname, '..', '..', ...segments);
  if (resolved.includes('app.asar') && !resolved.includes('app.asar.unpacked')) {
    const unpacked = resolved.replace('app.asar', 'app.asar.unpacked');
    if (fs.existsSync(unpacked)) {
      return unpacked;
    }
  }
  return resolved;
}

module.exports = {
  getUserDataDir,
  getWorkspaceDir,
  getBundledPath,
  ensureDir
};
