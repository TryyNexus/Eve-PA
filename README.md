# EVE — Assistente Personale AI (Desktop & Mobile)

EVE è un'applicazione desktop **local-first** basata su Electron con Companion Web App per smartphone, pensata per organizzare la tua giornata, gestire calendari iCloud, revisionare documenti Word con l'intelligenza artificiale e assisterti a voce.

> **100% Privacy Locale:** tutte le configurazioni, chiavi API, memorie e credenziali personali sono salvate esclusivamente nella directory dati dell'utente (`%APPDATA%\eve` su Windows, `~/Library/Application Support/eve` su macOS) e non vengono mai inviate a server di terze parti diversi dai provider API che scegli di configurare.

---

## Funzionalità Principali

- **Wizard di Configurazione Iniziale**: configurazione guidata in 3 passaggi al primo avvio (nome, città, voce, Google Gemini API Key opzionale, calendari e obiettivi).
- **Briefing & Time-Blocking Automatico**: genera una scaletta equilibrata attorno ai tuoi impegni reali, tenendo conto del buffer di spostamento configurabile.
- **Sincronizzazione iCloud 2-Vie (CalDAV) + Webcal**: rileva automaticamente i tuoi calendari Apple iCloud e permette di creare, aggiornare o eliminare eventi parlando con EVE.
- **Studio, Tutor Mascotte & Revisione AI Word (`.docx`)**:
  - Cronometro di sessione giornaliero e mascotte desktop flottante personalizzabile.
  - Revisione ortografica, stilistica e impaginazione editoriale automatica su file `.docx` con backup locale di sicurezza e sincronizzazione Google Drive opzionale (via CLI `gdrive`).
- **Voce Neurale Naturale & Comandi "Hey Eve"**: supporto a Microsoft Edge Neural TTS (gratuito), Google Gemini AI Voice ed ElevenLabs.
- **Monitoraggio Gmail & Rate**: filtra automaticamente notifiche di pagamenti (Klarna, Scalapay, PayPal) ed email prioritarie secondo le tue parole chiave.
- **Mobile PWA + Tunnel HTTPS**: accedi a EVE da smartphone iOS/Android tramite QR Code sulla rete locale oppure ovunque tramite Cloudflare Quick Tunnel.
- **Backup JSON Portabile**: esporta e importa impostazioni e profilo direttamente dalle Impostazioni.

---

## Installazione Rapida (Utenti)

### Da Installer (Windows / macOS)
1. Vai nella sezione **[Releases](../../releases)** del repository e scarica `EVE Setup X.X.X.exe` (Windows) oppure `.dmg` (macOS).
2. Avvia l'installer e completa la procedura guidata al primo lancio di EVE.

---

## Avvio da Codice Sorgente (Sviluppatori)

### Prerequisiti
- [Node.js](https://nodejs.org/) 20+
- npm

### Comandi

```bash
# 1. Installa le dipendenze
npm install

# 2. (Opzionale su Windows) Scarica cloudflared.exe per i tunnel mobili HTTPS
npm run fetch-bin

# 3. Avvia EVE in modalità sviluppo
npm start
```

### Creare l'Installer Windows (`.exe`)

```bash
npm run dist:win
```

Su Windows senza certificato di firma codice:

```cmd
set CSC_IDENTITY_AUTO_DISCOVERY=false && npm run dist:win
```

L'installer sarà generato in `dist/EVE Setup 1.0.0.exe`.

---

## Pubblicare su GitHub Pages & Rilasci Automatici

1. Crea un repository pubblico su GitHub e fai push di questo progetto.
2. Attiva **GitHub Pages** su `Settings -> Pages -> Source: Deploy from a branch -> main / docs` per pubblicare la pagina di download in [docs/index.html](docs/index.html).
3. Per generare automaticamente gli installer Windows e macOS e allegarli a una Release, crea un tag versione (es. `v1.0.0`) e fai push del tag:

```bash
git tag v1.0.0
git push origin v1.0.0
```

Il workflow [.github/workflows/release.yml](.github/workflows/release.yml) compilerà gli artefatti e creerà la GitHub Release automaticamente.
