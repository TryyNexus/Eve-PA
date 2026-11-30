const ical = require('node-ical');

class ICloudService {
  /**
   * Fetches and parses events for today from one or more iCloud calendar URLs
   * @param {string|string[]} calendarUrls - Single URL, multi-line string, or array of URLs
   */
  async getTodayEvents(calendarUrls) {
    const today = new Date();
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0);
    const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59);
    return this.getEventsForRange(calendarUrls, startOfDay, endOfDay);
  }

  /**
   * Fetches and parses events for the upcoming days (default 45 days)
   */
  async getUpcomingEvents(calendarUrls, daysAhead = 45) {
    const today = new Date();
    const startRange = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0);
    const endRange = new Date(today.getFullYear(), today.getMonth(), today.getDate() + daysAhead, 23, 59, 59);
    return this.getEventsForRange(calendarUrls, startRange, endRange);
  }

  /**
   * Fetches and parses events within any specified [startRange, endRange] date interval
   */
  async getEventsForRange(calendarUrls, startRange, endRange) {
    const urls = this.extractUrls(calendarUrls);

    if (urls.length === 0) {
      return this.getSampleEvents();
    }

    try {
      const results = await Promise.allSettled(urls.map(u => this.fetchEventsFromSingleUrl(u, startRange, endRange)));
      const allEvents = [];
      const seenIds = new Set();

      for (const res of results) {
        if (res.status === 'fulfilled' && Array.isArray(res.value)) {
          for (const ev of res.value) {
            const uniqueKey = ev.id || `${ev.title}-${ev.start}`;
            if (!seenIds.has(uniqueKey)) {
              seenIds.add(uniqueKey);
              allEvents.push(ev);
            }
          }
        } else if (res.status === 'rejected') {
          console.warn('[iCloud] Errore parsing feed calendario:', res.reason);
        }
      }

      // Sort all combined events chronologically by start date
      allEvents.sort((a, b) => new Date(a.start) - new Date(b.start));
      return allEvents;
    } catch (error) {
      console.error('[iCloud] Errore caricamento eventi per intervallo:', error);
      return [];
    }
  }

  extractUrls(input) {
    if (!input) return [];
    if (Array.isArray(input)) {
      return input.map(u => (typeof u === 'string' ? u.trim() : '')).filter(u => u.length > 0);
    }
    if (typeof input === 'string') {
      return input
        .split(/[\r\n,]+/)
        .map(u => u.trim())
        .filter(u => u.startsWith('http') || u.startsWith('webcal'));
    }
    return [];
  }

  async fetchEventsFromSingleUrl(calendarUrl, startRange = null, endRange = null) {
    // Normalize webcal:// to https://
    let url = calendarUrl.trim();
    if (url.startsWith('webcal://')) {
      url = 'https://' + url.slice('webcal://'.length);
    }

    const events = await ical.async.fromURL(url);
    const now = new Date();

    const rangeStart = startRange ? new Date(startRange) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const rangeEnd = endRange ? new Date(endRange) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

    const pad = n => String(n).padStart(2, '0');
    const timeFormatter = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' });
    const matchedEvents = [];

    for (const k in events) {
      if (!Object.prototype.hasOwnProperty.call(events, k)) continue;
      const ev = events[k];

      if (ev.type === 'VEVENT') {
        const baseStart = new Date(ev.start);
        const baseEnd = ev.end ? new Date(ev.end) : new Date(baseStart.getTime() + 60 * 60 * 1000);
        const duration = Math.max(0, baseEnd.getTime() - baseStart.getTime());
        const isAllDay = ev.datetype === 'date';

        // 1. Single (non-recurring) event check
        if (!ev.rrule) {
          const overlaps = (baseStart <= rangeEnd && baseEnd >= rangeStart);
          if (overlaps) {
            const dateStr = `${baseStart.getFullYear()}-${pad(baseStart.getMonth() + 1)}-${pad(baseStart.getDate())}`;
            matchedEvents.push({
              id: ev.uid || k,
              title: ev.summary || 'Impegno senza titolo',
              description: ev.description || '',
              location: ev.location || '',
              start: baseStart.toISOString(),
              end: baseEnd.toISOString(),
              dateStr,
              timeFormatted: isAllDay ? 'Tutto il giorno' : `${timeFormatter.format(baseStart)} - ${timeFormatter.format(baseEnd)}`,
              isAllDay
            });
          }
        } else {
          // 2. Recurring event with RRULE expansion
          try {
            const occurrences = ev.rrule.between(rangeStart, rangeEnd, true);
            for (const occDate of occurrences) {
              const occStart = new Date(occDate);
              const occEnd = new Date(occStart.getTime() + duration);
              const dateStr = `${occStart.getFullYear()}-${pad(occStart.getMonth() + 1)}-${pad(occStart.getDate())}`;

              matchedEvents.push({
                id: `${ev.uid || k}-${dateStr}`,
                title: ev.summary || 'Impegno senza titolo',
                description: ev.description || '',
                location: ev.location || '',
                start: occStart.toISOString(),
                end: occEnd.toISOString(),
                dateStr,
                timeFormatted: isAllDay ? 'Tutto il giorno' : `${timeFormatter.format(occStart)} - ${timeFormatter.format(occEnd)}`,
                isAllDay
              });
            }
          } catch (rruleErr) {
            // Fallback for simple recurrence
            if (baseStart <= rangeEnd && baseEnd >= rangeStart) {
              const dateStr = `${baseStart.getFullYear()}-${pad(baseStart.getMonth() + 1)}-${pad(baseStart.getDate())}`;
              matchedEvents.push({
                id: ev.uid || k,
                title: ev.summary || 'Impegno senza titolo',
                description: ev.description || '',
                location: ev.location || '',
                start: baseStart.toISOString(),
                end: baseEnd.toISOString(),
                dateStr,
                timeFormatted: isAllDay ? 'Tutto il giorno' : `${timeFormatter.format(baseStart)} - ${timeFormatter.format(baseEnd)}`,
                isAllDay
              });
            }
          }
        }
      }
    }

    return matchedEvents;
  }

  getSampleEvents() {
    return [
      {
        id: 'sample-1',
        title: 'Lezione / Sessione di Studio Online',
        timeFormatted: '10:00 - 12:00',
        start: new Date(new Date().setHours(10, 0, 0)).toISOString(),
        end: new Date(new Date().setHours(12, 0, 0)).toISOString(),
        location: 'Scrivania PC',
        isAllDay: false
      },
      {
        id: 'sample-2',
        title: 'Appuntamento / Commissione pomeridiana',
        timeFormatted: '16:30 - 17:30',
        start: new Date(new Date().setHours(16, 30, 0)).toISOString(),
        end: new Date(new Date().setHours(17, 30, 0)).toISOString(),
        location: 'Centro',
        isAllDay: false
      }
    ];
  }
}

module.exports = new ICloudService();
