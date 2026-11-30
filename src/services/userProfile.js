/**
 * EVE User Profile Service
 * Builds user context dynamically from user settings (eve-config.json),
 * optional local markdown profile (%APPDATA%\eve\user-profile.md), and dynamic memory.
 */

const fs = require('fs');
const path = require('path');
const paths = require('./paths');
const storage = require('./storage');
const memoryService = require('./memory');

class UserProfileService {
  getProfilePath() {
    return path.join(paths.getUserDataDir(), 'user-profile.md');
  }

  getRawMarkdown() {
    try {
      const p = this.getProfilePath();
      if (fs.existsSync(p)) {
        return fs.readFileSync(p, 'utf8');
      }
    } catch (e) {
      console.warn('[UserProfile] Errore lettura markdown profilo:', e.message);
    }
    return '';
  }

  /**
   * Generates a concise, personalized profile summary to inject into AI system prompts
   */
  getProfilePromptText() {
    const cfg = storage.loadConfig();
    const userName = (cfg.userName || 'Utente').trim();
    const city = (cfg.userCity || 'Roma').trim();
    const country = (cfg.userCountry || 'Italia').trim();
    const role = (cfg.userRole || '').trim();
    const bio = (cfg.userBio || '').trim();
    const buffer = parseInt(cfg.travelBufferMinutes, 10);
    const travelMin = isNaN(buffer) ? 20 : buffer;
    const emailKeywords = (cfg.priorityEmailKeywords || '').trim();
    const mascot = (cfg.mascotName || 'Guido').trim();
    const raw = this.getRawMarkdown();
    const learned = memoryService.getLearnedContextPrompt();

    if (raw && raw.length > 150) {
      return `
PROFILO PERSONALE DI ${userName.toUpperCase()} (MEMORIA & CONTESTO):
${raw.slice(0, 3200)}
- Regola Spostamenti (Tabella Giornaliera): Nei ${travelMin} minuti precedenti a qualsiasi impegno fuori casa, EVE non deve inserire attività (studio, lettura, ecc.).
${learned}
`;
    }

    const lines = [
      `PROFILO PERSONALE DI ${userName.toUpperCase()} (IMPOSTAZIONI & MEMORIA):`,
      `- Nome: ${userName}`,
      `- Località principale (usata anche per il meteo predefinito): ${city}, ${country}`,
      role ? `- Occupazione / Studi: ${role}` : null,
      bio ? `- Note personali e abitudini: ${bio}` : null,
      `- Obiettivi giornalieri configurati: Studio ${cfg.studyGoalHours || 0}h, Lettura ${cfg.readingGoalHours || 0}h, Svago/Gaming ${cfg.gamingGoalHours || 0}h`,
      `- Mascotte di studio: ${mascot}`,
      emailKeywords ? `- Priorità Email configurate: ${emailKeywords}` : null,
      `- Regola Spostamenti (Tabella Giornaliera): Nei ${travelMin} minuti precedenti a qualsiasi impegno fuori casa, EVE non deve MAI pianificare attività (studio, lettura, ecc.).`,
      `- Word italiano: la scorciatoia per Salvare è Ctrl+B (non Ctrl+S che applica il sottolineato).`,
      learned
    ].filter(Boolean);

    return '\n' + lines.join('\n') + '\n';
  }

  /**
   * Detects if user message is asking about their profile, background, or identity
   */
  isProfileQuestion(msg) {
    const lower = (msg || '').toLowerCase().trim();
    if (!lower) return false;

    const asksWhoAmI = /(chi\s+sono|come\s+mi\s+chiamo|il\s+mio\s+nome|parlami\s+di\s+me|cosa\s+sai\s+su\s+di\s+me|cosa\s+sai\s+di\s+me|ti\s+ricordi\s+di\s+me|ti\s+ricordi\s+chi\s+sono|conosci\s+il\s+mio\s+profilo)/i.test(lower);
    const asksHobbies = /(i\s+miei\s+hobby|cosa\s+faccio\s+nel\s+tempo\s+libero|le\s+mie\s+passioni|quali\s+sono\s+i\s+miei\s+interessi)/i.test(lower);
    const asksStudies = /(cosa\s+studio|che\s+universit[aà]\s+faccio|i\s+miei\s+esami|che\s+giorni\s+ho\s+lezione)/i.test(lower);
    const asksWork = /(dove\s+lavoro|che\s+lavoro\s+faccio|i\s+miei\s+turni|il\s+mio\s+lavoro)/i.test(lower);
    const asksCityEmail = /(dove\s+vivo|di\s+dove\s+sono|la\s+mia\s+citt[aà]|la\s+mia\s+email)/i.test(lower);

    return asksWhoAmI || asksHobbies || asksStudies || asksWork || asksCityEmail;
  }

  isWordShortcutQuestion(msg) {
    const lower = (msg || '').toLowerCase().trim();
    return /(come\s+si\s+salva\s+su\s+word|tasto\s+per\s+salvare\s+su\s+word|scorciatoia\s+salva|ctrl\+b|ctrl\+s|salvare\s+in\s+word)/i.test(lower);
  }

  /**
   * Generates a personalized response for profile questions based strictly on current user data
   */
  answerProfileQuestion(msg, userName = '') {
    const cfg = storage.loadConfig();
    const name = (userName || cfg.userName || 'Utente').trim();
    const city = (cfg.userCity || 'Roma').trim();
    const role = (cfg.userRole || '').trim();
    const bio = (cfg.userBio || '').trim();
    const email = (cfg.gmailSettings && cfg.gmailSettings.email) ? cfg.gmailSettings.email : '';
    const lower = (msg || '').toLowerCase().trim();

    if (this.isWordShortcutQuestion(msg)) {
      return `Ricorda ${name}: su Microsoft Word in italiano, la scorciatoia per **Salvare** è **Ctrl + B**! (Ctrl + S applica invece la formattazione sottolineata).`;
    }

    if (/(dove\s+vivo|di\s+dove\s+sono|la\s+mia\s+citt[aà])/i.test(lower)) {
      return `La tua località impostata è **${city}**, ${name}! Puoi cambiarla in qualsiasi momento dalle Impostazioni di EVE.`;
    }

    if (/(la\s+mia\s+email)/i.test(lower)) {
      return email
        ? `La tua email collegata è **${email}**.`
        : `Non hai ancora collegato un indirizzo Gmail nelle Impostazioni di EVE.`;
    }

    const facts = memoryService.getAllFacts();
    let factsSection = '';
    if (facts && facts.length > 0) {
      factsSection = `\n\n🧠 **Cose che ho appreso e memorizzato dalle nostre chat**:\n` +
        facts.slice(0, 8).map(f => `• [${f.category}]: ${f.fact}`).join('\n');
    }

    const lines = [
      `Ecco tutto ciò che ho memorizzato sul tuo profilo, **${name}**:\n`,
      `👤 **Nome**: ${name}`,
      `📍 **Città**: ${city} (${cfg.userCountry || 'Italia'})`,
      role ? `🎓 **Studi / Attività**: ${role}` : null,
      email ? `✉️ **Email**: ${email}` : null,
      bio ? `📝 **Note personali**: ${bio}` : null,
      `⏱️ **Buffer spostamenti**: ${cfg.travelBufferMinutes ?? 20} minuti prima degli impegni fuori casa`
    ].filter(Boolean);

    return lines.join('\n') + factsSection + `\n\nPuoi personalizzare questi dettagli dalle **Impostazioni** oppure chiedermi di ricordare nuovi fatti in chat!`;
  }
  getProfileData() {
    const cfg = storage.loadConfig();
    return {
      fullName: cfg.userName || '',
      city: cfg.userCity || 'Roma',
      country: cfg.userCountry || 'Italia',
      role: cfg.userRole || '',
      bio: cfg.userBio || '',
      mascotName: cfg.mascotName || 'Guido'
    };
  }

  saveRawMarkdown(markdown) {
    try {
      const p = this.getProfilePath();
      fs.writeFileSync(p, String(markdown || ''), 'utf8');
      return true;
    } catch (e) {
      return false;
    }
  }
}

module.exports = new UserProfileService();
