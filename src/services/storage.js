const fs = require('fs');
const path = require('path');
const paths = require('./paths');

function getConfigPath() {
  return path.join(paths.getUserDataDir(), 'eve-config.json');
}

const DEFAULT_CONFIG = {
  setupCompleted: false,
  userName: '',
  userCity: 'Roma',
  userCountry: 'Italia',
  userRole: '',
  userBio: '',
  travelBufferMinutes: 20,
  priorityEmailKeywords: 'Vinted, eBay, Amazon',
  mascotName: 'Guido',
  mascotSubtitle: 'TUTOR DI STUDIO',
  geminiApiKey: '',
  icloudCalendarUrl: '',
  icloudCalendarUrls: '',
  voiceEngine: 'edge', // 'edge' | 'elevenlabs' | 'gemini'
  voice: 'it-IT-IsabellaNeural',
  elevenLabsApiKey: '',
  elevenLabsVoiceId: '21m00Tcm4TlvDq8ikWAM',
  geminiVoice: 'Aoede',
  autoSpeakOnStartup: true,
  runAtWindowsStartup: false,
  wakeWordEnabled: true,
  studyGoalHours: 3,
  readingGoalHours: 1.5,
  gamingGoalHours: 2,
  installments: [],
  caldavSettings: {
    enabled: false,
    email: '',
    appPassword: '',
    calendars: {},
    knownLocations: {}
  },
  gmailSettings: {
    enabled: false,
    email: '',
    appPassword: '',
    checkPayments: true
  },
  studySessions: {},
  currentSession: {
    isActive: false,
    startTime: null
  }
};

function loadConfig() {
  try {
    const configPath = getConfigPath();
    if (fs.existsSync(configPath)) {
      const data = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(data);
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        caldavSettings: {
          ...DEFAULT_CONFIG.caldavSettings,
          ...(parsed.caldavSettings || {})
        },
        gmailSettings: {
          ...DEFAULT_CONFIG.gmailSettings,
          ...(parsed.gmailSettings || {})
        }
      };
    }
  } catch (err) {
    console.error('Error loading config:', err);
  }
  return {
    ...DEFAULT_CONFIG,
    caldavSettings: { ...DEFAULT_CONFIG.caldavSettings },
    gmailSettings: { ...DEFAULT_CONFIG.gmailSettings }
  };
}

function saveConfig(config) {
  try {
    const configPath = getConfigPath();
    const dir = path.dirname(configPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Error saving config:', err);
    return false;
  }
}

module.exports = {
  loadConfig,
  saveConfig,
  getConfigPath,
  DEFAULT_CONFIG
};
