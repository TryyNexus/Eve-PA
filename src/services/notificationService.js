const fs = require('fs');
const path = require('path');
const paths = require('./paths');

function getRemindersFilePath() {
  return path.join(paths.getUserDataDir(), 'eve-reminders.json');
}

class NotificationService {
  constructor() {
    this.reminders = [];
    this.checkInterval = null;
    this.onTriggerCallback = null;
    this.loadReminders();
  }

  loadReminders() {
    try {
      const filePath = getRemindersFilePath();
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        this.reminders = JSON.parse(raw);
        if (!Array.isArray(this.reminders)) this.reminders = [];
      } else {
        this.reminders = [];
      }
    } catch (err) {
      console.warn('[Notifications] Errore caricamento promemoria da disco:', err);
      this.reminders = [];
    }
  }

  saveReminders() {
    try {
      const filePath = getRemindersFilePath();
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(filePath, JSON.stringify(this.reminders, null, 2), 'utf8');
    } catch (err) {
      console.error('[Notifications] Errore salvataggio promemoria su disco:', err);
    }
  }

  /**
   * Adds a new screen notification / reminder
   */
  addReminder({ title, message, triggerTime, source = 'manual', relatedEvent = null, speakText = '' }) {
    const triggerDate = new Date(triggerTime);
    if (isNaN(triggerDate.getTime())) {
      throw new Error(`Data di notifica non valida: ${triggerTime}`);
    }

    const id = `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const reminder = {
      id,
      title: title || 'Promemoria EVE',
      message: message || title || 'È il momento!',
      triggerTime: triggerDate.toISOString(),
      source,
      relatedEvent,
      speakText: speakText || message || title,
      fired: false,
      createdAt: new Date().toISOString()
    };

    this.reminders.push(reminder);
    this.saveReminders();
    console.log(`[Notifications] Nuovo promemoria programmato per ${reminder.triggerTime}: "${reminder.title}"`);
    return reminder;
  }

  /**
   * Returns all pending (unfired) reminders sorted chronologically
   */
  getPendingReminders() {
    const now = Date.now();
    return this.reminders
      .filter(r => !r.fired && new Date(r.triggerTime).getTime() >= now - 60000)
      .sort((a, b) => new Date(a.triggerTime) - new Date(b.triggerTime));
  }

  /**
   * Deletes a reminder by ID or summary
   */
  deleteReminder(idOrQuery) {
    const initialLen = this.reminders.length;
    const clean = (idOrQuery || '').toLowerCase().trim();

    this.reminders = this.reminders.filter(r => {
      if (r.id === idOrQuery) return false;
      if (clean && r.title.toLowerCase().includes(clean)) return false;
      return true;
    });

    const deleted = this.reminders.length < initialLen;
    if (deleted) this.saveReminders();
    return deleted;
  }

  clearAll() {
    this.reminders = [];
    this.saveReminders();
  }

  /**
   * Starts the internal periodic timer to trigger notifications
   */
  startScheduler(onTrigger) {
    this.onTriggerCallback = onTrigger;
    if (this.checkInterval) clearInterval(this.checkInterval);

    this.checkInterval = setInterval(() => {
      this.checkAndTriggerPending();
    }, 10000); // Check every 10 seconds

    // Initial check
    this.checkAndTriggerPending();
  }

  stopScheduler() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
  }

  checkAndTriggerPending() {
    const now = Date.now();
    let hasChanges = false;

    for (const r of this.reminders) {
      if (!r.fired) {
        const triggerMs = new Date(r.triggerTime).getTime();
        // Trigger if due (with 3-minute grace window in case app was sleeping/minimized)
        if (triggerMs <= now && (now - triggerMs) <= 3 * 60 * 1000) {
          r.fired = true;
          hasChanges = true;
          console.log(`[Notifications] NOTIFICA ATTIVATA: "${r.title}" - ${r.message}`);

          if (typeof this.onTriggerCallback === 'function') {
            try {
              this.onTriggerCallback(r);
            } catch (cbErr) {
              console.error('[Notifications] Errore nel callback di notifica:', cbErr);
            }
          }
        } else if (triggerMs < now - 3 * 60 * 1000) {
          // Expired reminder while app was completely closed
          r.fired = true;
          hasChanges = true;
        }
      }
    }

    if (hasChanges) {
      this.saveReminders();
    }
  }
}

module.exports = new NotificationService();
