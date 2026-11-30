/**
 * Calendar Helper for EVE
 * Provides comprehensive Italian calendar intelligence:
 * - Italian national holidays & Easter calculation
 * - Weekend (Sabato + Domenica) detection
 * - Working days / Weekdays (Giorni feriali: Lunedì - Venerdì escluse festività)
 * - Natural Italian temporal query parser (domani, dopodomani, questo weekend, feriali, festivi, giorni specifici)
 * - Multi-day event grouping and natural language speech synthesis
 */

class CalendarHelper {
  constructor() {
    this.DAYS_IT = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
    this.MONTHS_IT = [
      'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
      'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'
    ];
  }

  /**
   * Computes Easter Sunday for any Gregorian year using Meeus/Jones algorithm
   */
  getEasterSunday(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(year, month - 1, day);
  }

  /**
   * Returns a dictionary of Italian National Holidays for a given year
   * Key: "YYYY-MM-DD", Value: Holiday Name
   */
  getItalianHolidays(year) {
    const pad = n => String(n).padStart(2, '0');
    const holidays = new Map();

    // Fixed Italian holidays
    holidays.set(`${year}-01-01`, 'Capodanno');
    holidays.set(`${year}-01-06`, 'Epifania');
    holidays.set(`${year}-04-25`, 'Festa della Liberazione');
    holidays.set(`${year}-05-01`, 'Festa del Lavoro');
    holidays.set(`${year}-06-02`, 'Festa della Repubblica');
    holidays.set(`${year}-08-15`, 'Ferragosto (Assunzione di Maria)');
    holidays.set(`${year}-11-01`, 'Tutti i Santi (Ognissanti)');
    holidays.set(`${year}-12-08`, 'Immacolata Concezione');
    holidays.set(`${year}-12-25`, 'Natale');
    holidays.set(`${year}-12-26`, 'Santo Stefano');

    // Mobile Easter holidays
    const easter = this.getEasterSunday(year);
    const easterStr = `${year}-${pad(easter.getMonth() + 1)}-${pad(easter.getDate())}`;
    holidays.set(easterStr, 'Pasqua');

    const easterMonday = new Date(easter.getTime() + 24 * 60 * 60 * 1000);
    const easterMondayStr = `${year}-${pad(easterMonday.getMonth() + 1)}-${pad(easterMonday.getDate())}`;
    holidays.set(easterMondayStr, "Lunedì dell'Angelo (Pasquetta)");

    return holidays;
  }

  /**
   * Evaluates if a given date is a holiday in Italy
   */
  isHoliday(date) {
    const d = new Date(date);
    const year = d.getFullYear();
    const pad = n => String(n).padStart(2, '0');
    const key = `${year}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

    const holidays = this.getItalianHolidays(year);
    const isNationalHoliday = holidays.has(key);
    const isSunday = d.getDay() === 0;

    let holidayName = '';
    if (isNationalHoliday) {
      holidayName = holidays.get(key);
    } else if (isSunday) {
      holidayName = 'Domenica';
    }

    return {
      isHoliday: isNationalHoliday || isSunday,
      isNationalHoliday,
      isSunday,
      name: holidayName
    };
  }

  /**
   * Checks if date is a weekend day (Sabato o Domenica)
   */
  isWeekend(date) {
    const day = new Date(date).getDay();
    return day === 0 || day === 6; // 0 = Domenica, 6 = Sabato
  }

  /**
   * Checks if date is a regular working day (Giorno Feriale)
   * Monday to Friday AND not an Italian national holiday
   */
  isWorkingDay(date) {
    const d = new Date(date);
    const day = d.getDay();
    if (day === 0 || day === 6) return false; // Sabato e Domenica non sono feriali

    const holidayInfo = this.isHoliday(d);
    return !holidayInfo.isNationalHoliday;
  }

  /**
   * Returns human-readable day type description (e.g. "Giorno feriale", "Fine settimana", "Festivo (Pasquetta)")
   */
  getDayTypeDescription(date) {
    const d = new Date(date);
    const holidayInfo = this.isHoliday(d);

    if (holidayInfo.isNationalHoliday) {
      return `Festivo (${holidayInfo.name})`;
    }
    if (holidayInfo.isSunday) {
      return 'Domenica (Festivo)';
    }
    if (d.getDay() === 6) {
      return 'Sabato (Weekend / Prefestivo)';
    }
    return 'Giorno feriale';
  }

  /**
   * Natural Language Temporal Parser for Italian queries
   * Identifies date range targets from user messages like:
   * "domani", "questo weekend", "i feriali", "festivi", "venerdì", "il 12 ottobre", etc.
   */
  parseTimeframe(queryText, now = new Date()) {
    const text = (queryText || '').toLowerCase().trim();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    const curDate = now.getDate();
    const curDay = now.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat

    const startOf = d => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
    const endOf = d => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);

    // 1. Dopodomani
    if (text.includes('dopodomani')) {
      const target = new Date(curYear, curMonth, curDate + 2);
      return {
        type: 'day_after_tomorrow',
        startDate: startOf(target),
        endDate: endOf(target),
        label: `dopodomani (${this.formatItalianDate(target)})`,
        dayType: this.getDayTypeDescription(target)
      };
    }

    // 2. Domani
    if (text.includes('domani')) {
      const target = new Date(curYear, curMonth, curDate + 1);
      return {
        type: 'tomorrow',
        startDate: startOf(target),
        endDate: endOf(target),
        label: `domani (${this.formatItalianDate(target)})`,
        dayType: this.getDayTypeDescription(target)
      };
    }

    // 3. Weekend / Fine settimana
    if (text.includes('weekend') || text.includes('fine settimana') || text.includes('week-end')) {
      const isNext = text.includes('prossim') || text.includes('ventur');
      // Calculate next Saturday
      let daysUntilSat = (6 - curDay + 7) % 7;
      if (curDay === 6 && !isNext) {
        daysUntilSat = 0; // It's Saturday today!
      } else if (curDay === 0 && !isNext) {
        // It's Sunday today! Include today or next?
        daysUntilSat = -1; // Sunday is the 2nd day of current weekend
      } else if (isNext) {
        daysUntilSat = ((6 - curDay + 7) % 7) || 7;
      }

      let satDate = new Date(curYear, curMonth, curDate + daysUntilSat);
      let sunDate = new Date(satDate.getFullYear(), satDate.getMonth(), satDate.getDate() + 1);

      if (curDay === 0 && !isNext) {
        // Today is Sunday: weekend spans Saturday (yesterday) to today
        satDate = new Date(curYear, curMonth, curDate - 1);
        sunDate = new Date(curYear, curMonth, curDate);
      }

      return {
        type: 'weekend',
        startDate: startOf(satDate),
        endDate: endOf(sunDate),
        label: `questo weekend (${this.formatItalianDate(satDate)} e ${this.formatItalianDate(sunDate)})`,
        dayType: 'Fine settimana (Sabato e Domenica)'
      };
    }

    // 4. Giorni Feriali / In settimana
    if (text.includes('ferial') || text.includes('in settimana') || text.includes('lavorativ') || text.includes('giorni di lavoro')) {
      // Se oggi è Sabato (6) o Domenica (0), i feriali a cui l'utente pensa sono quelli della settimana entrante
      let diffToMonday = 0;
      if (curDay === 6) diffToMonday = 2; // Sabato -> Lunedì prossimo
      else if (curDay === 0) diffToMonday = 1; // Domenica -> Lunedì prossimo
      else diffToMonday = (1 - curDay); // Lunedì della settimana in corso

      if (text.includes('prossim')) {
        diffToMonday += 7;
      }

      const monday = new Date(curYear, curMonth, curDate + diffToMonday);
      const friday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 4);

      return {
        type: 'weekdays',
        startDate: startOf(monday),
        endDate: endOf(friday),
        label: `i giorni feriali (da ${this.formatItalianDate(monday)} a ${this.formatItalianDate(friday)})`,
        dayType: 'Giorni feriali (Lunedì - Venerdì)'
      };
    }

    // 5. Giorni Festivi / Festività
    if (text.includes('festiv') || text.includes('feste') || text.includes('festa')) {
      const holidaysAhead = [];
      const checkEnd = new Date(curYear, curMonth, curDate + 45); // next 45 days

      for (let d = new Date(now); d <= checkEnd; d.setDate(d.getDate() + 1)) {
        const info = this.isHoliday(d);
        if (info.isHoliday) {
          holidaysAhead.push({
            date: new Date(d),
            name: info.name
          });
        }
      }

      return {
        type: 'holidays',
        startDate: startOf(now),
        endDate: endOf(checkEnd),
        label: 'i prossimi giorni festivi',
        dayType: 'Giorni festivi e domeniche',
        holidaysList: holidaysAhead
      };
    }

    // 6. Giorno specifico della settimana (es. "venerdì", "lunedì prossimo")
    const weekDaysMap = {
      'domenica': 0,
      'lunedì': 1, 'lunedi': 1,
      'martedì': 2, 'martedi': 2,
      'mercoledì': 3, 'mercoledi': 3,
      'giovedì': 4, 'giovedi': 4,
      'venerdì': 5, 'venerdi': 5,
      'sabato': 6
    };

    for (const [dayStr, dayNum] of Object.entries(weekDaysMap)) {
      if (text.includes(dayStr)) {
        const isNext = text.includes('prossim') || text.includes('dopo');
        let diff = (dayNum - curDay + 7) % 7;
        if (diff === 0 && isNext) diff = 7;
        else if (diff === 0 && !text.includes('oggi')) diff = 7; // if user says "mercoledì" on Wednesday, typically means next Wednesday unless "oggi"

        const target = new Date(curYear, curMonth, curDate + diff);
        return {
          type: 'specific_weekday',
          startDate: startOf(target),
          endDate: endOf(target),
          label: `${this.DAYS_IT[dayNum]} (${this.formatItalianDate(target)})`,
          dayType: this.getDayTypeDescription(target)
        };
      }
    }

    // 7. Prossima settimana intera
    if (text.includes('prossima settimana')) {
      const diffToNextMonday = curDay === 0 ? 1 : (8 - curDay);
      const nextMon = new Date(curYear, curMonth, curDate + diffToNextMonday);
      const nextSun = new Date(nextMon.getFullYear(), nextMon.getMonth(), nextMon.getDate() + 6);
      return {
        type: 'next_week',
        startDate: startOf(nextMon),
        endDate: endOf(nextSun),
        label: `la prossima settimana (da ${this.formatItalianDate(nextMon)} a ${this.formatItalianDate(nextSun)})`,
        dayType: 'Settimana completa'
      };
    }

    // 8. Default: Oggi
    const today = new Date(curYear, curMonth, curDate);
    return {
      type: 'today',
      startDate: startOf(today),
      endDate: endOf(today),
      label: `oggi (${this.formatItalianDate(today)})`,
      dayType: this.getDayTypeDescription(today)
    };
  }

  /**
   * Filters events that overlap with a specific date range [startDate, endDate]
   */
  filterEvents(events, startDate, endDate) {
    if (!Array.isArray(events)) return [];
    const startMs = startDate.getTime();
    const endMs = endDate.getTime();

    return events.filter(ev => {
      const evStart = new Date(ev.start).getTime();
      const evEnd = ev.end ? new Date(ev.end).getTime() : evStart + 60 * 60 * 1000;
      return evStart <= endMs && evEnd >= startMs;
    });
  }

  /**
   * Groups a list of events by calendar date YYYY-MM-DD
   */
  groupEventsByDate(events) {
    const groups = new Map();
    const pad = n => String(n).padStart(2, '0');

    for (const ev of events) {
      const d = new Date(ev.start);
      const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      if (!groups.has(key)) {
        groups.set(key, {
          date: d,
          dateKey: key,
          dayName: this.DAYS_IT[d.getDay()],
          dayType: this.getDayTypeDescription(d),
          events: []
        });
      }
      groups.get(key).events.push(ev);
    }

    return Array.from(groups.values()).sort((a, b) => a.date - b.date);
  }

  formatItalianDate(d) {
    const day = this.DAYS_IT[d.getDay()];
    const dateNum = d.getDate();
    const month = this.MONTHS_IT[d.getMonth()];
    return `${day} ${dateNum} ${month}`;
  }

  /**
   * Builds an intelligent, rich Italian conversational response for calendar queries
   */
  generateConversationalReply(events, timeframe, userName = 'Utente') {
    const filteredEvents = this.filterEvents(events, timeframe.startDate, timeframe.endDate);
    const dayGroups = this.groupEventsByDate(filteredEvents);

    // No events case
    if (filteredEvents.length === 0) {
      if (timeframe.type === 'weekend') {
        return `Ho controllato il tuo calendario per ${timeframe.label}: non hai nessun impegno segnato per il fine settimana! Puoi goderti due giorni di completo relax, videogiochi e lettura.`;
      }
      if (timeframe.type === 'weekdays') {
        return `Ho controllato ${timeframe.label}: non hai alcun impegno fisso segnato nei giorni feriali. È il momento ideale per pianificare lo studio e dedicarti ai tuoi progetti!`;
      }
      if (timeframe.type === 'holidays') {
        return `Nei prossimi giorni festivi non hai impegni calendarizzati su iCloud. Tutto libero per riposare!`;
      }
      return `Ho controllato il tuo calendario per ${timeframe.label} (${timeframe.dayType}): non hai nessun impegno in programma, la giornata è completamente libera!`;
    }

    // Specific day (domani, dopodomani, o giorno specifico)
    if (['today', 'tomorrow', 'day_after_tomorrow', 'specific_weekday'].includes(timeframe.type)) {
      const dayInfo = dayGroups[0] || { events: filteredEvents, dayType: timeframe.dayType };
      const count = dayInfo.events.length;
      const countStr = count === 1 ? "1 impegno" : `${count} impegni`;

      const eventsList = dayInfo.events.map(e => {
        const time = e.isAllDay ? 'Tutto il giorno' : (e.timeFormatted ? e.timeFormatted.split(' - ')[0] : 'Orario stabilito');
        const loc = e.location ? ` a ${e.location}` : '';
        return `• Ore ${time}: "${e.title}"${loc}`;
      }).join('\n');

      return `Per ${timeframe.label} (${timeframe.dayType}) hai in programma ${countStr}:\n${eventsList}`;
    }

    // Multiple days (Weekend o Feriali)
    let reply = `Ecco i tuoi impegni per ${timeframe.label}:\n`;
    for (const group of dayGroups) {
      reply += `\n📅 **${this.formatItalianDate(group.date)}** (${group.dayType}):\n`;
      for (const ev of group.events) {
        const time = ev.isAllDay ? 'Tutto il giorno' : (ev.timeFormatted || 'Orario fissato');
        const loc = ev.location ? ` [${ev.location}]` : '';
        reply += `  • ${time}: ${ev.title}${loc}\n`;
      }
    }

    if (timeframe.type === 'weekend') {
      reply += `\nTi auguro un piacevole fine settimana ${userName}!`;
    } else if (timeframe.type === 'weekdays') {
      reply += `\nBuon lavoro e buono studio per la settimana!`;
    }

    return reply.trim();
  }

  formatTime(date) {
    const d = new Date(date);
    const h = String(d.getHours()).padStart(2, '0');
    const m = String(d.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }

  /**
   * Parses natural Italian queries to schedule on-screen notifications / reminders.
   * Can derive timings from iCloud calendar events without modifying them.
   */
  parseNotificationIntent(userMessage, upcomingEvents = [], now = new Date()) {
    const text = (userMessage || '').toLowerCase().trim();

    // 1. Check for Query / List intent
    const isListQuery = (
      /(quali|che|mostra|mostrami|elenca|leggimi|trova)\s+(?:le\s+|i\s+)?(?:notifiche|promemori[ae])/i.test(text) ||
      /(?:ho|ci\s+sono)\s+(?:delle\s+|dei\s+)?(?:notifiche|promemori[ae])\s+(?:attiv[ie]|in\s+programma|schedulat[ie]|impostat[ie])/i.test(text) ||
      /(?:notifiche|promemori[ae])\s+(?:attiv[ie]|programmat[ie]|in\s+attesa)/i.test(text)
    );
    if (isListQuery && !/(?:imposta|crea|mandami|inviami|metti|avvisami|ricordami|cancella|elimina)/i.test(text)) {
      return { type: 'LIST_NOTIFICATIONS' };
    }

    // 2. Check for Delete / Clear intent
    const isClearAll = /(?:cancella|elimin[ae]|rimuovi|toglimi|togli|annulla)\s+(?:tutte\s+le\s+notifiche|tutti\s+i\s+promemoria)/i.test(text);
    if (isClearAll) {
      return { type: 'CLEAR_ALL_NOTIFICATIONS' };
    }

    const singleDelMatch = text.match(/(?:cancella|elimin[ae]|rimuovi|toglimi|togli|annulla)\s+(?:la\s+notifica|il\s+promemoria|l['\s]avviso)\s*(?:di|del|della|dello|per|su)?\s*(.+)?/i);
    if (singleDelMatch) {
      let query = (singleDelMatch[1] || '').trim();
      query = query.replace(/^(?:di|del|della|dello|dei|degli|per|su|la|il|lo|l['\s]|le|i)\s+/gi, '');
      query = query.replace(/(?:a\s+schermo|sullo\s+schermo)/gi, '').trim();
      return {
        type: 'DELETE_NOTIFICATION',
        query: query || ''
      };
    }

    // 3. Check for Notification Set intent
    const hasNotifTrigger = (
      /(?:notifica|notificami|mandami\s+una\s+notifica|inviami\s+una\s+notifica|metti\s+una\s+notifica|imposta\s+una\s+notifica|fai\s+una\s+notifica)/i.test(text) ||
      /(?:avvisami|avvertimi|dammi\s+un\s+avviso|fammi\s+un\s+avviso)/i.test(text) ||
      /(?:ricordami|ricordati\s+di\s+avvisarmi|mettimi\s+un\s+promemoria|imposta\s+un\s+promemoria|crea\s+un\s+promemoria)/i.test(text)
    );

    // If text does not indicate a notification or reminder request, return null
    if (!hasNotifTrigger) {
      return null;
    }

    // A) Check calendar-derived offset ("prima di [evento]")
    // E.g.: "avvisami 30 minuti prima della partita NFL di domani"
    // "ricordami 1 ora prima della lezione di penale di ripassare gli appunti"
    // "avvisami mezz'ora prima di Cinnamon Roll Day"
    // "avvisami quando inizia la partita"
    const primaMatch = text.match(/(?:(.+?)\s+)?prima\s+(?:di|del|della|dello|dei|degli|d'|che\s+inizi)\s*(.+)/i);
    const quandoIniziaMatch = text.match(/(?:quando\s+inizia|all['\s]inizio\s+di)\s*(.+)/i);

    if (primaMatch || quandoIniziaMatch) {
      let offsetMinutes = 15; // default 15 min
      let targetEventRaw = '';

      if (quandoIniziaMatch) {
        offsetMinutes = 0;
        targetEventRaw = quandoIniziaMatch[1];
      } else {
        const offsetPhrase = (primaMatch[1] || '').toLowerCase().trim();
        targetEventRaw = primaMatch[2] || '';

        if (/mezz['\s]?ora/i.test(offsetPhrase)) {
          offsetMinutes = 30;
        } else if (/un['\s]ora|1\s*ora|1\s*h\b/i.test(offsetPhrase)) {
          offsetMinutes = 60;
        } else if (/due\s+ore|2\s*ore|2\s*h\b/i.test(offsetPhrase)) {
          offsetMinutes = 120;
        } else if (/giorno/i.test(offsetPhrase)) {
          offsetMinutes = 1440;
        } else {
          const hourMatch = offsetPhrase.match(/(\d+)\s*(?:ore|ora|h\b)/i);
          const minMatch = offsetPhrase.match(/(\d+)\s*(?:minut[ie]|min\b)/i);
          if (hourMatch) {
            offsetMinutes = parseInt(hourMatch[1]) * 60;
          } else if (minMatch) {
            offsetMinutes = parseInt(minMatch[1]);
          }
        }
      }

      // Clean target event words
      const cleanedTarget = targetEventRaw
        .replace(/(?:di\s+domani|domani|stasera|oggi|prossim[oa]|in\s+programma|sul\s+calendario|su\s+icloud)/gi, '')
        .replace(/[:\.\,\;\"\']+$/g, '')
        .trim();

      // Search in upcoming events
      let matchedEvent = null;
      let extraAction = '';

      if (Array.isArray(upcomingEvents) && upcomingEvents.length > 0) {
        // Try to separate event title keywords from any secondary action (e.g. "lezione di penale di ripassare gli appunti")
        const actionMatch = cleanedTarget.match(/(.+?)\s+(?:di|per|a)\s+((?:fare|ripassare|preparare|andare|portare|studiare|chiamare|controllare|comprare).+)/i);
        const eventSearchPart = actionMatch ? actionMatch[1].trim() : cleanedTarget;
        if (actionMatch) {
          extraAction = actionMatch[2].trim();
        }

        const searchWords = eventSearchPart.split(/\s+/).filter(w => w.length >= 3);
        // 1. Full substring match
        matchedEvent = upcomingEvents.find(e => (e.title || '').toLowerCase().includes(eventSearchPart));
        // 2. Any significant keyword match
        if (!matchedEvent && searchWords.length > 0) {
          matchedEvent = upcomingEvents.find(e => {
            const titleLow = (e.title || '').toLowerCase();
            return searchWords.some(w => titleLow.includes(w));
          });
        }
      }

      if (matchedEvent) {
        const eventStart = new Date(matchedEvent.start);
        const triggerTime = new Date(eventStart.getTime() - offsetMinutes * 60 * 1000);

        let offsetDesc = `${offsetMinutes} minuti prima di`;
        if (offsetMinutes === 0) offsetDesc = 'all\'inizio di';
        else if (offsetMinutes === 30) offsetDesc = 'mezz\'ora prima di';
        else if (offsetMinutes === 60) offsetDesc = '1 ora prima di';
        else if (offsetMinutes === 120) offsetDesc = '2 ore prima di';
        else if (offsetMinutes === 1440) offsetDesc = '1 giorno prima di';

        const title = `Promemoria: ${matchedEvent.title}`;
        let message = '';
        if (offsetMinutes === 0) {
          message = `Sta per iniziare "${matchedEvent.title}"!`;
        } else if (offsetMinutes >= 60 && offsetMinutes % 60 === 0) {
          const hours = offsetMinutes / 60;
          message = `Tra ${hours} ${hours === 1 ? 'ora' : 'ore'} inizia "${matchedEvent.title}" (${matchedEvent.timeFormatted || ''})`;
        } else {
          message = `Tra ${offsetMinutes} minuti inizia "${matchedEvent.title}" (${matchedEvent.timeFormatted || ''})`;
        }

        if (extraAction) {
          message += `: ricordati di ${extraAction}!`;
        }

        const timeStr = this.formatTime(triggerTime);
        const dateStr = this.formatItalianDate(triggerTime);

        return {
          type: 'SET_NOTIFICATION',
          title,
          message,
          triggerTime: triggerTime.toISOString(),
          source: 'calendar_derived',
          relatedEvent: {
            title: matchedEvent.title,
            start: matchedEvent.start
          },
          speakText: message,
          feedbackText: `Ho impostato una notifica a schermo per ${dateStr} alle ore ${timeStr} (${offsetDesc} "${matchedEvent.title}"). Il tuo calendario iCloud non è stato modificato!`
        };
      } else {
        return {
          type: 'EVENT_NOT_FOUND',
          targetQuery: cleanedTarget,
          replyText: `Ho cercato tra i tuoi impegni su iCloud ma non ho trovato nessun evento corrispondente a "${cleanedTarget}". Puoi indicarmi l'orario a cui vuoi la notifica, oppure il nome esatto dell'evento!`
        };
      }
    }

    // B) Relative delay: "tra 20 minuti", "tra 2 ore", "fra mezz'ora"
    let delayMs = null;
    let delayDesc = '';

    const relMinMatch = text.match(/(?:tra|fra|in)\s+(\d+)\s*(?:minut[ie]|min\b)/i);
    const relMezzora = text.match(/(?:tra|fra|in)\s+mezz['\s]?ora/i);
    const relUnora = text.match(/(?:tra|fra|in)\s+(?:un['\s]ora|1\s*ora|1\s*h\b)/i);
    const relOreMatch = text.match(/(?:tra|fra|in)\s+(\d+)\s*(?:ore|h\b)/i);
    const relSecMatch = text.match(/(?:tra|fra|in)\s+(\d+)\s*(?:second[ie]|sec\b)/i);

    if (relMinMatch) {
      const m = parseInt(relMinMatch[1]);
      delayMs = m * 60 * 1000;
      delayDesc = `tra ${m} ${m === 1 ? 'minuto' : 'minuti'}`;
    } else if (relMezzora) {
      delayMs = 30 * 60 * 1000;
      delayDesc = 'tra mezz\'ora';
    } else if (relUnora) {
      delayMs = 60 * 60 * 1000;
      delayDesc = 'tra un\'ora';
    } else if (relOreMatch) {
      const h = parseInt(relOreMatch[1]);
      delayMs = h * 60 * 60 * 1000;
      delayDesc = `tra ${h} ${h === 1 ? 'ora' : 'ore'}`;
    } else if (relSecMatch) {
      const s = parseInt(relSecMatch[1]);
      delayMs = s * 1000;
      delayDesc = `tra ${s} secondi`;
    }

    let targetDate = new Date(now);

    if (delayMs !== null) {
      targetDate = new Date(now.getTime() + delayMs);
    } else {
      // C) Specific time: "alle 18:30", "domani alle 9", etc.
      let targetHour = null;
      let targetMin = 0;

      const timeMatch = text.match(/(?:alle|ore|h)\s+(\d{1,2})(?:[:\.](\d{2}))?/i);
      if (timeMatch) {
        targetHour = parseInt(timeMatch[1]);
        targetMin = timeMatch[2] ? parseInt(timeMatch[2]) : 0;
        if (/e mezz[ao]/i.test(text) && targetMin === 0) targetMin = 30;
        if (/e un quarto/i.test(text) && targetMin === 0) targetMin = 15;
        if (/(?:stasera|di sera|del pomeriggio|pm)/i.test(text) && targetHour < 12) targetHour += 12;
      }

      if (text.includes('dopodomani')) {
        targetDate.setDate(targetDate.getDate() + 2);
      } else if (text.includes('domani') || text.includes('domattina')) {
        targetDate.setDate(targetDate.getDate() + 1);
      }

      if (targetHour !== null) {
        targetDate.setHours(targetHour, targetMin, 0, 0);
        // If the calculated time has already passed today, assume tomorrow
        if (targetDate.getTime() <= now.getTime()) {
          targetDate.setDate(targetDate.getDate() + 1);
        }
        delayDesc = `alle ${this.formatTime(targetDate)}`;
      } else {
        // Default to 15 minutes if no time specified
        delayMs = 15 * 60 * 1000;
        targetDate = new Date(now.getTime() + delayMs);
        delayDesc = 'tra 15 minuti';
      }
    }

    // Extract what to remind: clean title / message
    let reminderText = text
      .replace(/^(?:ciao\s+)?(?:eve[,\s]+)?(?:puoi\s+)?(?:per\s+favore\s+)?(?:vorrei\s+)?/i, '')
      .replace(/(?:mandami\s+una\s+notifica|inviami\s+una\s+notifica|metti\s+una\s+notifica|imposta\s+una\s+notifica|fai\s+una\s+notifica|notificami)/gi, '')
      .replace(/(?:avvisami|avvertimi|dammi\s+un\s+avviso|fammi\s+un\s+avviso)/gi, '')
      .replace(/(?:ricordami|ricordati\s+di\s+avvisarmi|mettimi\s+un\s+promemoria|imposta\s+un\s+promemoria|crea\s+un\s+promemoria)/gi, '')
      .replace(/(?:tra|fra|in)\s+\d+\s*(?:minut[ie]|min|ore|second[ie]|sec|h)\b/gi, '')
      .replace(/(?:tra|fra|in)\s+mezz['\s]?ora/gi, '')
      .replace(/(?:tra|fra|in)\s+un['\s]ora/gi, '')
      .replace(/(?:alle|ore|h)\s+\d{1,2}(?:[:\.]\d{2})?(?:\s+(?:di sera|del pomeriggio|di mattina))?/gi, '')
      .replace(/e mezz[ao]|e un quarto/gi, '')
      .replace(/\b(?:domani|dopodomani|stasera|oggi|domattina)\b/gi, '')
      .replace(/(?:a\s+schermo|sullo\s+schermo)/gi, '')
      .replace(/^(?:di\s+|che\s+|a\s+|per\s+|:\s*)+/gi, '')
      .replace(/[:\.\,\;\"\']+$/g, '')
      .trim();

    // Additional loop in case multiple leading words remained
    while (/^(?:di\s+|che\s+|a\s+|per\s+|da\s+|il\s+|la\s+|lo\s+|i\s+|gli\s+|le\s+|un\s+|una\s+|uno\s+)/i.test(reminderText)) {
      reminderText = reminderText.replace(/^(?:di\s+|che\s+|a\s+|per\s+|da\s+|il\s+|la\s+|lo\s+|i\s+|gli\s+|le\s+|un\s+|una\s+|uno\s+)/i, '').trim();
    }

    if (!reminderText || reminderText.length < 2) {
      reminderText = 'Promemoria personale';
    }

    reminderText = reminderText.charAt(0).toUpperCase() + reminderText.slice(1);
    const title = reminderText;
    const message = `Promemoria: ${reminderText}`;

    return {
      type: 'SET_NOTIFICATION',
      title,
      message,
      triggerTime: targetDate.toISOString(),
      source: 'manual',
      relatedEvent: null,
      speakText: `È ora di ${reminderText}`,
      feedbackText: `Certamente! Ho impostato una notifica a schermo per ${delayDesc} (${this.formatTime(targetDate)}) per ricordarti di "${reminderText}". Il tuo calendario iCloud non è stato modificato!`
    };
  }
}

module.exports = new CalendarHelper();
