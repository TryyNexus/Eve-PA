const fs = require('fs');
const path = require('path');
const https = require('https');

const BIN_DIR = path.join(__dirname, '..', 'bin');
const TARGET = path.join(BIN_DIR, 'cloudflared.exe');
const DOWNLOAD_URL = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe';

if (process.platform !== 'win32') {
  console.log('[fetch-cloudflared] Non-Windows platform detected, skipping cloudflared.exe download.');
  process.exit(0);
}

if (fs.existsSync(TARGET) && fs.statSync(TARGET).size > 1024 * 1024) {
  console.log('[fetch-cloudflared] bin/cloudflared.exe already present.');
  process.exit(0);
}

fs.mkdirSync(BIN_DIR, { recursive: true });

function download(url, dest, redirects = 0) {
  if (redirects > 8) {
    console.error('[fetch-cloudflared] Too many redirects.');
    process.exit(1);
  }
  console.log(`[fetch-cloudflared] Downloading from ${url}...`);
  https.get(url, { headers: { 'User-Agent': 'EVE-Assistant-Build' } }, (res) => {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.resume();
      return download(res.headers.location, dest, redirects + 1);
    }
    if (res.statusCode !== 200) {
      console.error(`[fetch-cloudflared] HTTP ${res.statusCode}`);
      process.exit(1);
    }
    const tmp = `${dest}.tmp`;
    const file = fs.createWriteStream(tmp);
    res.pipe(file);
    file.on('finish', () => {
      file.close(() => {
        fs.renameSync(tmp, dest);
        console.log('[fetch-cloudflared] Saved bin/cloudflared.exe successfully.');
      });
    });
  }).on('error', (err) => {
    console.error('[fetch-cloudflared] Download error:', err.message);
    process.exit(1);
  });
}

download(DOWNLOAD_URL, TARGET);
