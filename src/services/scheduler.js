/**
 * EVE Scheduler
 * Costruisce la scaletta della giornata garantendo che i blocchi generati da EVE
 * (studio, lettura, gaming, pause) NON si sovrappongano MAI tra loro né agli
 * impegni di iCloud. Gli eventi iCloud vengono mantenuti esattamente come sono:
 * se sono già sovrapposti su iCloud, restano sovrapposti (e vengono segnalati).
 */

const DAY_START = 8 * 60;        // 08:00 - inizio pianificazione minimo
const DAY_END = 23 * 60 + 30;    // 23:30 - fine pianificazione
const MIN_BLOCK = 30;            // durata minima di un blocco attività
const SHORT_BREAK = 15;          // pausa tra due sessioni della stessa attività
const SLOT_STEP = 15;            // granularità (arrotondamento) in minuti

function getTravelBufferMinutes() {
  try {
    const storage = require('./storage');
    const cfg = storage.loadConfig();
    const mins = parseInt(cfg.travelBufferMinutes, 10);
    return Number.isFinite(mins) && mins >= 0 ? mins : 20;
  } catch (e) {
    return 20;
  }
}

/**
 * Riconosce se un impegno è fuori casa (richiede tempo di spostamento configurabile)
 */
function isOutdoorEvent(ev) {
  if (!ev) return false;
  const loc = (ev.location || '').toLowerCase().trim();
  const title = (ev.title || '').toLowerCase().trim();
  const desc = (ev.description || '').toLowerCase().trim();
  const fullText = `${title} ${loc} ${desc}`;

  // Se esplicitamente a casa o online/PC, non è fuori casa
  const homeOrOnlineSignals = [
    'a casa', 'da casa', 'pc', 'scrivania', 'online', 'zoom', 'teams', 'meet',
    'webinar', 'remoto', 'discord', 'chiamata', 'call'
  ];
  if (homeOrOnlineSignals.some(s => loc.includes(s) || (loc === '' && title.includes(s)))) {
    return false;
  }

  // Se ha un luogo specificato non-domestico, è fuori casa
  if (loc && loc !== '' && !loc.includes('casa')) {
    return true;
  }

  // Segnali di impegni tipicamente fuori casa nel titolo/descrizione
  const outdoorKeywords = [
    'lezione', 'università', 'aula', 'dipartimento', 'corsa', 'palestra',
    'lavoro', 'ufficio', 'visita', 'medico', 'dentista', 'cena', 'pranzo',
    'aperitivo', 'compleanno', 'festa', 'concerto', 'teatro', 'cinema',
    'gruppo', 'appuntamento', 'treno', 'volo',
    'viaggio', 'commissione', 'fuori', 'partita'
  ];

  return outdoorKeywords.some(k => fullText.includes(k));
}

const ACTIVITIES = {
  study: {
    tag: 'Studio',
    title: 'Sessione di Studio',
    description: 'Concentrazione piena: affronta prima gli argomenti più impegnativi.',
    maxChunk: 90,
    window: [9 * 60, 18 * 60],
    direction: 'earliest'
  },
  reading: {
    tag: 'Lettura',
    title: 'Momento Lettura (Libri / Fumetti)',
    description: 'Rilassati con le tue letture preferite.',
    maxChunk: 90,
    window: [15 * 60, 21 * 60 + 30],
    direction: 'earliest'
  },
  gaming: {
    tag: 'Gaming',
    title: 'Sessione Videogiochi',
    description: 'Svago meritato dopo gli obiettivi della giornata!',
    maxChunk: 120,
    window: [20 * 60, DAY_END],
    direction: 'latest'
  }
};

const MEALS = [
  { title: 'Pausa Pranzo', description: 'Stacca dagli schermi e ricarica le energie.', preferred: [13 * 60, 12 * 60 + 30, 13 * 60 + 30, 14 * 60, 12 * 60, 14 * 60 + 30] },
  { title: 'Cena', description: 'Pausa cena lontano dalla scrivania.', preferred: [20 * 60, 19 * 60 + 30, 20 * 60 + 30, 19 * 60, 21 * 60] }
];

// ---------- Utility ----------

function pad(n) {
  return String(n).padStart(2, '0');
}

function fmt(min) {
  const m = Math.max(0, Math.min(24 * 60, Math.round(min)));
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

function roundUp(min, step = SLOT_STEP) {
  return Math.ceil(min / step) * step;
}

/** Converte una data ISO in minuti dall'inizio di "oggi" (ora locale), limitati a [0, 1440] */
function toDayMinutes(iso, dayStart) {
  const d = new Date(iso);
  const diff = (d.getTime() - dayStart.getTime()) / 60000;
  return Math.max(0, Math.min(24 * 60, diff));
}

/** Unisce intervalli sovrapposti/adiacenti -> usato SOLO per calcolare il tempo libero */
function mergeIntervals(intervals) {
  const sorted = intervals.filter(i => i[1] > i[0]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const cur of sorted) {
    const last = out[out.length - 1];
    if (last && cur[0] <= last[1]) {
      last[1] = Math.max(last[1], cur[1]);
    } else {
      out.push([cur[0], cur[1]]);
    }
  }
  return out;
}

/** Calcola i buchi liberi in [from, to] dati gli intervalli occupati */
function computeFreeGaps(busy, from, to) {
  const gaps = [];
  let cursor = from;
  for (const [s, e] of mergeIntervals(busy)) {
    if (e <= cursor) continue;
    if (s >= to) break;
    if (s > cursor) gaps.push([cursor, Math.min(s, to)]);
    cursor = Math.max(cursor, e);
  }
  if (cursor < to) gaps.push([cursor, to]);
  return gaps.filter(g => g[1] - g[0] > 0);
}

/** Rimuove l'intervallo [s, e] dalla lista dei buchi liberi */
function reserve(free, s, e) {
  const out = [];
  for (const [gs, ge] of free) {
    if (e <= gs || s >= ge) {
      out.push([gs, ge]);
      continue;
    }
    if (s > gs) out.push([gs, s]);
    if (e < ge) out.push([e, ge]);
  }
  return out.filter(g => g[1] - g[0] > 0);
}

function isFree(free, s, e) {
  return free.some(([gs, ge]) => s >= gs && e <= ge);
}

// ---------- Scheduler ----------

class SchedulerService {
  /**
   * @param {Array} events - eventi iCloud di oggi (con start/end ISO, isAllDay)
   * @param {Object} config - obiettivi orari dell'utente
   * @param {Date} now
   * @returns {Array} blocchi ordinati: { time, start, end, category, title, description, tag }
   */
  buildSchedule(events = [], config = {}, now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const nowMin = (now.getTime() - today.getTime()) / 60000;
    const planStart = Math.max(DAY_START, roundUp(nowMin));

    const blocks = [];

    // 1) Eventi iCloud: mantenuti ESATTAMENTE come sono
    const timedEvents = [];
    for (const ev of events) {
      if (!ev || ev.id === 'error-notice') continue;

      if (ev.isAllDay || !ev.start) {
        blocks.push({
          time: 'Tutto il giorno',
          start: -1,
          end: -1,
          category: 'calendar',
          title: ev.title,
          description: ev.location ? `Luogo: ${ev.location}` : 'Evento di tutto il giorno da iCloud',
          tag: 'iCloud'
        });
        continue;
      }

      const s = toDayMinutes(ev.start, today);
      const e = ev.end ? toDayMinutes(ev.end, today) : s + 60;
      timedEvents.push({ ev, s, e: Math.max(e, s + 1) });
    }

    // Segnala gli eventi già sovrapposti su iCloud e aggiunge i blocchi di spostamento per eventi fuori casa
    const busyIntervals = [];

    for (const a of timedEvents) {
      const overlaps = timedEvents.some(b => b !== a && a.s < b.e && b.s < a.e);
      const isOutdoor = isOutdoorEvent(a.ev);
      const baseDesc = a.ev.location ? `Luogo: ${a.ev.location}` : 'Impegno sincronizzato da iCloud';
      
      blocks.push({
        time: `${fmt(a.s)} - ${fmt(a.e)}`,
        start: a.s,
        end: a.e,
        category: 'calendar',
        title: a.ev.title,
        description: overlaps ? `${baseDesc} • ⚠️ Già sovrapposto ad un altro evento su iCloud` : baseDesc,
        tag: 'iCloud',
        overlapsOnICloud: overlaps
      });

      // Se è un impegno fuori casa, calcola il blocco di spostamento prima dell'evento
      const travelBuffer = getTravelBufferMinutes();
      if (isOutdoor && travelBuffer > 0 && a.s > 0) {
        const travelStart = Math.max(0, a.s - travelBuffer);
        const travelEnd = a.s;
        
        // Verifica se c'è spazio o se è già coperto da un altro evento prima
        const hasPrevEventOverlap = timedEvents.some(other => other !== a && other.s < travelEnd && other.e > travelStart);
        
        if (!hasPrevEventOverlap && travelEnd > travelStart) {
          blocks.push({
            time: `${fmt(travelStart)} - ${fmt(travelEnd)}`,
            start: travelStart,
            end: travelEnd,
            category: 'travel',
            title: `Spostamento per "${a.ev.title}"`,
            description: `Tempo medio di tragitto (20 min) per raggiungere il luogo: ${a.ev.location || a.ev.title}. Nessuna attività programmata.`,
            tag: 'Spostamento'
          });
          busyIntervals.push([travelStart, a.e]);
        } else {
          busyIntervals.push([a.s, a.e]);
        }
      } else {
        busyIntervals.push([a.s, a.e]);
      }
    }

    // 2) Tempo libero = finestra pianificabile meno TUTTI gli eventi iCloud E i tempi di spostamento (20 min)
    let free = computeFreeGaps(busyIntervals, planStart, DAY_END);

    // 3) Pasti (solo se ancora nel futuro e se c'è spazio libero)
    for (const meal of MEALS) {
      let placed = false;
      for (const duration of [60, 45, 30]) {
        for (const start of meal.preferred) {
          if (start < planStart) continue;
          if (isFree(free, start, start + duration)) {
            blocks.push(this._block('break', start, start + duration, meal.title, meal.description, 'Pausa'));
            free = reserve(free, start, start + duration);
            placed = true;
            break;
          }
        }
        if (placed) break;
      }
    }

    // 4) Attività: studio -> gaming (serale) -> lettura
    const goals = {
      study: Math.round((parseFloat(config.studyGoalHours) || 0) * 60),
      gaming: Math.round((parseFloat(config.gamingGoalHours) || 0) * 60),
      reading: Math.round((parseFloat(config.readingGoalHours) || 0) * 60)
    };

    for (const key of ['study', 'gaming', 'reading']) {
      const result = this._allocate(key, goals[key], free);
      free = result.free;
      blocks.push(...result.blocks);
    }

    // 5) Ordina: eventi tutto il giorno in cima, poi per orario di inizio
    blocks.sort((a, b) => (a.start - b.start) || (a.end - b.end));
    return blocks;
  }

  _block(category, s, e, title, description, tag) {
    return { time: `${fmt(s)} - ${fmt(e)}`, start: s, end: e, category, title, description, tag };
  }

  /**
   * Alloca un'attività nei buchi liberi, prima nella finestra preferita, poi ovunque.
   */
  _allocate(key, targetMin, free) {
    const act = ACTIVITIES[key];
    const blocks = [];
    let remaining = targetMin;
    let sessions = 0;

    const passes = [act.window, [0, 24 * 60]];

    for (const [ws, we] of passes) {
      while (remaining >= MIN_BLOCK) {
        // Candidati: porzioni di buchi liberi dentro la finestra corrente
        const candidates = free
          .map(([gs, ge]) => [Math.max(gs, ws), Math.min(ge, we)])
          .filter(([s, e]) => e - s >= MIN_BLOCK);

        if (candidates.length === 0) break;

        const gap = act.direction === 'latest'
          ? candidates[candidates.length - 1]
          : candidates[0];

        const gapLen = gap[1] - gap[0];
        const chunk = Math.min(remaining, act.maxChunk, gapLen);
        if (chunk < MIN_BLOCK) break;

        const s = act.direction === 'latest' ? gap[1] - chunk : gap[0];
        const e = s + chunk;

        sessions += 1;
        const title = sessions > 1 ? `${act.title} (parte ${sessions})` : act.title;
        blocks.push(this._block(key, s, e, title, act.description, act.tag));
        free = reserve(free, s, e);
        remaining -= chunk;

        // Breve pausa tra una sessione e la successiva della stessa attività
        if (remaining >= MIN_BLOCK) {
          const bs = act.direction === 'latest' ? s - SHORT_BREAK : e;
          const be = bs + SHORT_BREAK;
          if (isFree(free, bs, be)) {
            free = reserve(free, bs, be);
          }
        }
      }
    }

    if (remaining >= MIN_BLOCK && blocks.length > 0) {
      const last = blocks[blocks.length - 1];
      last.description += ` (Tempo ridotto di ${Math.round(remaining)} min per mancanza di spazio libero oggi.)`;
    }

    return { blocks, free };
  }

  /**
   * Verifica di sicurezza: true se nessun blocco generato da EVE si sovrappone
   * ad altri blocchi (gli eventi iCloud tra loro sono esclusi dal controllo).
   */
  hasGeneratedOverlaps(schedule) {
    const timed = schedule.filter(b => b.start >= 0);
    for (let i = 0; i < timed.length; i++) {
      for (let j = i + 1; j < timed.length; j++) {
        const a = timed[i];
        const b = timed[j];
        if (a.category === 'calendar' && b.category === 'calendar') continue;
        if (a.start < b.end && b.start < a.end) return true;
      }
    }
    return false;
  }
}

module.exports = new SchedulerService();
