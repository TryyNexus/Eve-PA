const fs = require('fs');
const path = require('path');
const paths = require('./paths');
const scheduler = require('./scheduler');

function getScheduleFilePath() {
  return path.join(paths.getUserDataDir(), 'eve-schedule.json');
}

class ScheduleService {
  constructor() {
    this.scheduleData = {
      date: '',
      items: []
    };
    this.loadSchedule();
  }

  getTodayDateString(refDate = new Date()) {
    const y = refDate.getFullYear();
    const m = String(refDate.getMonth() + 1).padStart(2, '0');
    const d = String(refDate.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  loadSchedule() {
    try {
      const filePath = getScheduleFilePath();
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.scheduleData = {
            date: parsed.date || '',
            items: Array.isArray(parsed.items) ? parsed.items : []
          };
          return;
        }
      }
    } catch (err) {
      console.warn('[ScheduleService] Errore caricamento scaletta da file:', err.message);
    }
    this.scheduleData = { date: '', items: [] };
  }

  saveSchedule() {
    try {
      const filePath = getScheduleFilePath();
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(filePath, JSON.stringify(this.scheduleData, null, 2), 'utf8');
    } catch (err) {
      console.error('[ScheduleService] Errore salvataggio scaletta su disco:', err.message);
    }
  }

  /**
   * Restituisce la scaletta odierna. Se non esiste ancora per oggi, la genera automaticamente
   * usando lo scheduler locale attorno agli eventi iCloud.
   */
  getTodaySchedule(events = [], config = {}, now = new Date()) {
    const todayStr = this.getTodayDateString(now);

    // Se per oggi esiste già una scaletta con elementi, restituiscila
    if (this.scheduleData.date === todayStr && this.scheduleData.items.length > 0) {
      return this.scheduleData.items;
    }

    // Altrimenti, genera la scaletta iniziale del giorno
    return this.regenerateSchedule(events, config, now);
  }

  /**
   * Ricalcola la scaletta usando lo scheduler locale.
   * Conserva gli elementi aggiunti manualmente dall'utente se desiderato.
   */
  regenerateSchedule(events = [], config = {}, now = new Date()) {
    const todayStr = this.getTodayDateString(now);
    const generated = scheduler.buildSchedule(events, config, now);

    // Manteniamo eventuali attività manuali create dall'utente oggi
    const existingManualItems = (this.scheduleData.date === todayStr)
      ? this.scheduleData.items.filter(it => it.isManual === true)
      : [];

    const mappedGenerated = (generated || []).map((item, idx) => ({
      id: `sch-gen-${Date.now()}-${idx}`,
      time: item.time || '',
      title: item.title || 'Attività',
      tag: item.tag || item.category || 'Generale',
      category: item.category || 'study',
      description: item.description || '',
      completed: false,
      isManual: false
    }));

    const combined = [...mappedGenerated, ...existingManualItems];
    this.sortItemsChronologically(combined);

    this.scheduleData = {
      date: todayStr,
      items: combined
    };
    this.saveSchedule();
    return this.scheduleData.items;
  }

  /**
   * Aggiunge una nuova attività manuale
   */
  addItem({ time, title, tag, category, description }) {
    const todayStr = this.getTodayDateString();
    if (this.scheduleData.date !== todayStr) {
      this.scheduleData.date = todayStr;
      this.scheduleData.items = [];
    }

    const newItem = {
      id: `sch-item-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      time: (time || '').trim(),
      title: (title || '').trim(),
      tag: (tag || category || 'Attività').trim(),
      category: (category || 'custom').toLowerCase().trim(),
      description: (description || '').trim(),
      completed: false,
      isManual: true
    };

    this.scheduleData.items.push(newItem);
    this.sortItemsChronologically(this.scheduleData.items);
    this.saveSchedule();
    return newItem;
  }

  /**
   * Aggiorna un'attività esistente tramite ID
   */
  updateItem(id, updates = {}) {
    const item = this.scheduleData.items.find(it => it.id === id);
    if (!item) return null;

    if (updates.time !== undefined) item.time = updates.time.trim();
    if (updates.title !== undefined) item.title = updates.title.trim();
    if (updates.tag !== undefined) item.tag = updates.tag.trim();
    if (updates.category !== undefined) item.category = updates.category.trim();
    if (updates.description !== undefined) item.description = updates.description.trim();
    if (updates.completed !== undefined) item.completed = !!updates.completed;

    this.sortItemsChronologically(this.scheduleData.items);
    this.saveSchedule();
    return item;
  }

  /**
   * Elimina un'attività tramite ID
   */
  deleteItem(id) {
    const initialLen = this.scheduleData.items.length;
    this.scheduleData.items = this.scheduleData.items.filter(it => it.id !== id);
    if (this.scheduleData.items.length !== initialLen) {
      this.saveSchedule();
      return true;
    }
    return false;
  }

  /**
   * Inverte lo stato di completamento di un'attività
   */
  toggleComplete(id) {
    const item = this.scheduleData.items.find(it => it.id === id);
    if (!item) return null;
    item.completed = !item.completed;
    this.saveSchedule();
    return item;
  }

  /**
   * Cerca e aggiorna un'attività corrispondente a una query (per comandi vocali di EVE)
   */
  updateItemByQuery(query, updates = {}) {
    const item = this.findItemByQuery(query);
    if (!item) return null;
    return this.updateItem(item.id, updates);
  }

  /**
   * Cerca ed elimina un'attività corrispondente a una query
   */
  deleteItemByQuery(query) {
    const item = this.findItemByQuery(query);
    if (!item) return false;
    return this.deleteItem(item.id);
  }

  /**
   * Cerca e imposta lo stato di completamento per query
   */
  setCompletedByQuery(query, completed = true) {
    const item = this.findItemByQuery(query);
    if (!item) return null;
    item.completed = completed;
    this.saveSchedule();
    return item;
  }

  /**
   * Ricerca fuzzy/sottostringa per titolo o tag
   */
  findItemByQuery(query) {
    if (!query) return null;
    const q = query.toLowerCase().trim();
    // 1. Corrispondenza esatta titolo
    let found = this.scheduleData.items.find(it => it.title.toLowerCase() === q);
    if (found) return found;

    // 2. Corrispondenza inclusione titolo
    found = this.scheduleData.items.find(it => it.title.toLowerCase().includes(q));
    if (found) return found;

    // 3. Corrispondenza tag/categoria
    found = this.scheduleData.items.find(it => it.tag.toLowerCase().includes(q) || it.category.toLowerCase().includes(q));
    if (found) return found;

    // 4. Corrispondenza parole chiave comuni
    const keywords = ['studio', 'penale', 'lettura', 'gaming', 'videogiochi', 'pranzo', 'cena', 'allenamento', 'sport', 'pausa'];
    for (const kw of keywords) {
      if (q.includes(kw)) {
        found = this.scheduleData.items.find(it => it.title.toLowerCase().includes(kw) || it.tag.toLowerCase().includes(kw));
        if (found) return found;
      }
    }

    return null;
  }

  /**
   * Ordina gli elementi cronologicamente in base all'orario iniziale (es. "09:30 - 11:00")
   */
  sortItemsChronologically(items) {
    items.sort((a, b) => {
      const getStartMinutes = (timeStr) => {
        if (!timeStr) return 9999;
        const match = timeStr.match(/(\d{1,2}):(\d{2})/);
        if (!match) return 9999;
        return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
      };
      return getStartMinutes(a.time) - getStartMinutes(b.time);
    });
  }
}

module.exports = new ScheduleService();
