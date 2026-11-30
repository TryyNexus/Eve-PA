/**
 * EVE Online Event Scheduler Service
 * Teaches EVE how to autonomously:
 * 1. Discover future event dates online (matches, fixtures, movie releases, concerts, F1 GPs, exams)
 * 2. Extract structured dates, times, opponent/details, and location
 * 3. Schedule them directly onto Apple iCloud Calendars via CalDAV (batch or single)
 * 4. Provide friendly, clear voice and text feedback
 */

const { GoogleGenAI } = require('@google/genai');
const webSearch = require('./webSearch');
const calendarHelper = require('./calendarHelper');

const MONTHS_IT = {
  'gen': 0, 'gennaio': 0,
  'feb': 1, 'febbraio': 1,
  'mar': 2, 'marzo': 2,
  'apr': 3, 'aprile': 3,
  'mag': 4, 'maggio': 4,
  'giu': 5, 'giugno': 5,
  'lug': 6, 'luglio': 6,
  'ago': 7, 'agosto': 7,
  'set': 8, 'settembre': 8,
  'ott': 9, 'ottobre': 9,
  'nov': 10, 'novembre': 10,
  'dic': 11, 'dicembre': 11
};

class OnlineEventScheduler {
  /**
   * Checks if user is asking about capability to find online data and schedule it
   */
  isOnlineScheduleCapabilityQuestion(msg) {
    const lower = (msg || '').toLowerCase().trim();
    const isExampleOrTeach = /(solo\s+un\s+esempio|per\s+esempio|ad\s+esempio|un\s+esempio|insegna|insegnar|imparare|insegnale|insegnali)/i.test(lower);
    const hasCap = /(puoi|pu[oò]|sai|riesci|potresti|[eè]\s+possibile|in\s+grado\s+di|come\s+posso|far\s+sì|far\s+si|possiamo)/i.test(lower);
    const hasOnline = /(dati\s+online|cercare\s+online|trovare\s+online|dal\s+web|da\s+internet|trovi\s+dati|cerca\s+online|online|navigare)/i.test(lower);
    const hasCalendar = /(calendar|icloud|segni|segnare|aggiungere|mettere|fissare)/i.test(lower);

    // If it mentions "è solo un esempio" or "insegna a farlo", it is definitely a capability question
    if (isExampleOrTeach && (hasCalendar || hasOnline || hasCap)) {
      return true;
    }

    // Generic capability question without specific target team or event (e.g. "una squadra", "degli eventi", "qualcosa")
    const isGeneric = /(una\s+squadra|delle\s+partite|degli\s+eventi|delle\s+date|qualcosa)/i.test(lower) &&
      !/(roma|juve|juventus|milan|inter|napoli|lazio|fiorentina|atalanta|f1|formula|gp)/i.test(lower);

    return hasCap && (hasOnline || hasCalendar) && isGeneric;
  }

  /**
   * Detects if user message is asking to find dates online AND schedule them on iCloud
   */
  isOnlineScheduleRequest(msg) {
    const lower = (msg || '').toLowerCase().trim();

    // If it's pure capability query with "è solo un esempio" or "insegna"
    if (this.isOnlineScheduleCapabilityQuestion(msg)) {
      return true;
    }

    // Must have a calendar / scheduling verb or intent (including clitic pronouns like "segnale", "mettile")
    const hasCalVerb = /(segna|segnami|segnale|segnali|aggiungi|aggiungimi|aggiungile|metti|mettimi|mettile|fissa|fissami|fissale|inserisci|inseriscimi|inseriscile|programma|salva|schedula|al\s+calendario|sul\s+calendario|su\s+icloud|su\s+svago|su\s+universit)/i.test(lower);

    // Must refer to external/online events, matches, releases, concerts, etc.
    const hasExternalEvent = /(partit|campionat|serie\s+a|champions|coppa|gioca|giocano|squadra|roma|juve|juventus|milan|inter|napoli|lazio|fiorentina|atalanta|f1|formula\s+1|gran\s+premi|gp|motogp|concert|tour|album|film|al\s+cinema|uscita|esce|quando\s+esce|festival|appelli|sessione\s+esami)/i.test(lower);

    // Or explicit search + schedule combination
    const hasSearchAndSchedule = /(cerca|trova|guarda\s+online|controlla\s+online|vedi\s+online)/i.test(lower) && hasCalVerb;

    return (hasCalVerb && hasExternalEvent) || hasSearchAndSchedule;
  }

  /**
   * Extract search query and appropriate target iCloud calendar
   */
  extractSubjectAndCalendar(msg) {
    const lower = (msg || '').toLowerCase().trim();

    // Detect target calendar
    let targetCalendar = 'Svago'; // Default for sports, matches, movies, concerts
    if (/(universit|esami|appelli|lezion|corso|prof|studio)/i.test(lower)) {
      targetCalendar = 'Università';
    } else if (/(lavor|ufficio|turno)/i.test(lower)) {
      targetCalendar = 'Lavoro';
    } else if (/(chies|mess)/i.test(lower)) {
      targetCalendar = 'Chiesa';
    } else if (/(cas|bollett)/i.test(lower)) {
      targetCalendar = 'Casa';
    } else if (/(sul\s+calendario\s+default|su\s+calendario)/i.test(lower)) {
      targetCalendar = 'Calendario';
    }

    // Clean search subject
    let subject = msg
      .replace(/^(?:ciao\s+)?(?:eve[,\s]+)?(?:puoi\s+)?(?:per\s+favore\s+)?/i, '')
      .replace(/^(?:cerca|trova|guarda|controlla|vedi)(?:\s+(?:online|su\s+internet|sul\s+web))?\s*/i, '')
      .replace(/(?:e\s+)?(?:segna\w*|segnami|segnale|segnali|aggiung\w*|aggiungile|mett\w*|mettile|fiss\w*|fissale|inserisc\w*|inseriscile|programm\w*)\s*(?:le|queste|questi|i|il|la|gli)?\s*(?:cose|date|eventi)?\s*(?:al|sul|nel)?\s*(?:mio\s+)?(?:calendario\s*(?:icloud)?)?(?:\s+di\s+[a-zàèéìòù&]+)?/gi, '')
      .replace(/(?:su|nel|sul)\s+(?:mio\s+)?(?:calendario|icloud)?(?:\s+(?:di\s+)?(?:svago|universit[aà]|lavoro|chiesa|casa|calendario))?/gi, '')
      .replace(/[:\s\-\,\;\"\']+$/g, '')
      .replace(/^[:\s\-\,\;\"\']+/g, '')
      .trim();

    // Detect specific sports teams
    let team = null;
    const teamMatch = lower.match(/\b(roma|juventus|juve|milan|inter|napoli|lazio|fiorentina|atalanta|torino|bologna)\b/i);
    if (teamMatch) {
      team = teamMatch[1].charAt(0).toUpperCase() + teamMatch[1].slice(1).toLowerCase();
      if (team === 'Juve') team = 'Juventus';
    }

    const currentYear = new Date().getFullYear();
    const currentMonth = Object.keys(MONTHS_IT)[new Date().getMonth()];

    const queries = [];
    if (team) {
      queries.push(`prossima partita ${team} data ora ${currentMonth} ${currentYear}`);
      queries.push(`calendario ${team} ${currentYear} serie a date partite`);
    } else if (/(f1|formula\s*1|gran\s+premio|gp)/i.test(lower)) {
      queries.push(`prossimo gran premio F1 ${currentYear} data orario circuito`);
      queries.push(`calendario formula 1 ${currentYear} date gare orari`);
    } else if (/(film|cinema|uscita|esce)/i.test(lower)) {
      queries.push(`uscita cinema data film ${subject} ${currentYear}`);
    } else if (/(concert|tour)/i.test(lower)) {
      queries.push(`date concerti ${subject} ${currentYear} tour italia`);
    } else {
      queries.push(`${subject} date orari ${currentYear}`);
    }

    return {
      subject: team ? `Partite della ${team}` : subject,
      team,
      queries,
      targetCalendar
    };
  }

  /**
   * Search web and extract future events (using Gemini if available, or local smart extractor)
   */
  async findAndScheduleEvents({ userMessage, config = {}, refDate = new Date() }) {
    const userName = config.userName || 'Utente';

    // 0. Capability question explanation
    if (this.isOnlineScheduleCapabilityQuestion(userMessage)) {
      return {
        success: true,
        action: 'NONE',
        replyText: `Sì, certamente ${userName}! Ho imparato e integrato questa capacità: posso cercare online le date e gli orari di qualsiasi evento futuro — come le partite di una squadra (ad es. Roma, Juventus, Inter, Milan), i Gran Premi di Formula 1, i concerti dei tuoi artisti preferiti, le uscite al cinema o gli appelli universitari — ed estrarre le date per segnarle direttamente sui tuoi calendari iCloud (come Svago o Università), sincronizzandole all'istante anche sul tuo iPhone!\n\nPuoi mettermi subito alla prova dicendomi ad esempio:\n• "Cerca le prossime partite della Roma e segnale sul calendario"\n• "Trova le date del campionato di Formula 1 e aggiungile su Svago"\n• "Cerca quando esce il nuovo film di Nolan e segnamelo"\n\nDimmi pure quale squadra o evento vuoi che cerchi per te!`
      };
    }

    const { subject, team, queries, targetCalendar } = this.extractSubjectAndCalendar(userMessage);
    console.log(`[OnlineEventScheduler] Subject: "${subject}", Queries:`, queries);

    // Collect search snippets
    let allSnippets = [];
    for (const q of queries) {
      const res = await webSearch.search(q, { limit: 5 });
      if (res && res.results && res.results.length > 0) {
        allSnippets.push(...res.results);
      }
      if (allSnippets.length >= 6) break;
    }

    const snippetsText = allSnippets.map((r, i) => `[${i + 1}] ${r.title}\n${r.snippet}\nLink: ${r.url}`).join('\n\n');

    // 1. If Gemini is available, use Gemini for intelligent reasoning and structuring
    if (config.geminiApiKey && config.geminiApiKey.trim()) {
      try {
        const ai = new GoogleGenAI({ apiKey: config.geminiApiKey.trim() });
        const nowIso = refDate.toISOString();
        const italianToday = refDate.toLocaleDateString('it-IT', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

        const geminiPrompt = `
Sei EVE, l'assistente personale AI di ${userName}.
Oggi è ${italianToday} (${nowIso}).

L'utente ti ha chiesto: "${userMessage}".
Vuole trovare eventi o date online e segnarli sul suo calendario iCloud (calendario: "${targetCalendar}").

ECCO I RISULTATI DELLA RICERCA WEB IN TEMPO REALE:
${snippetsText}

COMPITO:
1. Identifica le date e gli eventi FUTURI menzionati nei risultati web (rispetto alla data di oggi ${nowIso}).
   - IGNORA eventi, partite o date già passate!
   - Estrai da 1 a 4 eventi futuri più imminenti.
2. Per ciascun evento crea un oggetto:
   - "summary": titolo pulito e chiaro (es. "Partita: Como - Roma (Serie A)", "GP Austin F1", "Uscita Cinema: Dune 3", "Concerto Vasco Rossi")
   - "startDate": data e ora in formato ISO (es. "2026-10-11T20:45:00")
   - "endDate": data e ora in formato ISO (2 ore dopo startDate)
   - "calendarName": "${targetCalendar}"
   - "location": stadio, città o cinema se specificato
   - "description": "Trovato online da EVE per ${userName}"
3. "replyText": Spiega a ${userName} con voce calorosa ed empatica quali date hai trovato online e conferma che le hai inserite sul suo calendario iCloud!

Rispondi ESCLUSIVAMENTE in JSON valido:
{
  "events": [
    {
      "summary": "...",
      "startDate": "...",
      "endDate": "...",
      "calendarName": "${targetCalendar}",
      "location": "...",
      "description": "..."
    }
  ],
  "replyText": "..."
}
`;

        const resp = await ai.models.generateContent({
          model: 'gemini-3.5-flash',
          contents: geminiPrompt,
          config: { responseMimeType: 'application/json' }
        });

        const text = typeof resp.text === 'function' ? resp.text() : resp.text;
        const parsed = JSON.parse(text);

        if (parsed && Array.isArray(parsed.events) && parsed.events.length > 0) {
          return {
            success: true,
            action: parsed.events.length === 1 ? 'ADD_CALENDAR_EVENT' : 'ADD_CALENDAR_EVENTS_BATCH',
            actionData: {
              calendarName: targetCalendar,
              events: parsed.events,
              summary: parsed.events[0].summary,
              startDate: parsed.events[0].startDate,
              endDate: parsed.events[0].endDate,
              location: parsed.events[0].location || ''
            },
            replyText: parsed.replyText || `Ho trovato ${parsed.events.length} eventi online e li ho segnati sul tuo calendario ${targetCalendar} su iCloud!`
          };
        }
      } catch (gemErr) {
        console.warn('[OnlineEventScheduler] Gemini parsing error, fallback to local semantic extractor:', gemErr.message);
      }
    }

    // 2. Local semantic extractor fallback (Bulletproof)
    let localEvents = this.extractLocalEventsFromSnippets(snippetsText, targetCalendar, refDate, team || subject);

    // If snippets didn't contain dates, try reading the top search result pages
    if (localEvents.length === 0 && allSnippets.length > 0) {
      for (const s of allSnippets.slice(0, 3)) {
        if (s.url && !s.url.includes('bing.com/ck')) {
          try {
            const page = await webSearch.fetchPage(s.url);
            if (page && page.success && page.content) {
              const fromPage = this.extractLocalEventsFromSnippets(page.content, targetCalendar, refDate, team || subject);
              if (fromPage.length > 0) {
                localEvents.push(...fromPage);
                break;
              }
            }
          } catch (e) {}
        }
      }
    }

    if (localEvents.length > 0) {
      const first = localEvents[0];
      const d = new Date(first.startDate);
      const dateStr = calendarHelper.formatItalianDate(d);
      const timeStr = calendarHelper.formatTime(d);

      let replyText = '';
      if (localEvents.length === 1) {
        replyText = `Ho cercato online per te e ho trovato la data: "${first.summary}" per ${dateStr} alle ${timeStr}. L'ho segnata subito sul tuo calendario ${targetCalendar} su iCloud!`;
      } else {
        const listStr = localEvents.map(e => {
          const ed = new Date(e.startDate);
          return `• ${calendarHelper.formatItalianDate(ed)} alle ${calendarHelper.formatTime(ed)}: ${e.summary}`;
        }).join('\n');
        replyText = `Ho cercato online le prossime date per te e ne ho trovate ${localEvents.length}:\n${listStr}\n\nLe ho segnate tutte sul tuo calendario ${targetCalendar} su iCloud!`;
      }

      return {
        success: true,
        action: localEvents.length === 1 ? 'ADD_CALENDAR_EVENT' : 'ADD_CALENDAR_EVENTS_BATCH',
        actionData: {
          calendarName: targetCalendar,
          events: localEvents,
          summary: first.summary,
          startDate: first.startDate,
          endDate: first.endDate,
          location: first.location || ''
        },
        replyText
      };
    }

    // 3. Fallback: if search found results but couldn't parse exact date numbers
    const top = allSnippets[0] || {};
    return {
      success: true,
      action: 'NONE',
      replyText: `Ho cercato online per "${subject}", ecco cosa ho trovato:\n\n${top.snippet || top.title || ''}\n\nSe vuoi che segni una data specifica, dimmi pure giorno e orario!`
    };
  }

  /**
   * Local regex-based extractor for dates, times and match opponents
   */
  extractLocalEventsFromSnippets(text, calendarName = 'Svago', refDate = new Date(), teamOrSubject = 'Roma') {
    const events = [];
    const refTime = refDate.getTime();

    // 1. Matches / fixtures pattern: "11.10.2026: Como - Roma" or "11/10/2026 ore 20:45 Como vs Roma"
    const dmyRegex = /(\d{1,2})[\.\/\-](\d{1,2})[\.\/\-](\d{4})(?:[\s,]+(?:ore|alle)?\s*(\d{1,2})[:\.](\d{2}))?[:\s\-]+([^,\.\n\(\)]+)/gi;
    let m;
    while ((m = dmyRegex.exec(text)) !== null && events.length < 4) {
      const day = parseInt(m[1]);
      const month = parseInt(m[2]) - 1;
      const year = parseInt(m[3]);
      const hour = m[4] ? parseInt(m[4]) : 20;
      const minute = m[5] ? parseInt(m[5]) : 45;
      let rawTitle = m[6]
        .replace(/per il campionato.*/i, '')
        .replace(/per la serie.*/i, '')
        .replace(/ed è finita.*/i, '')
        .trim();

      const startDate = new Date(year, month, day, hour, minute, 0);
      if (startDate.getTime() >= refTime - 12 * 3600 * 1000) {
        if (rawTitle.length > 2 && !rawTitle.toLowerCase().startsWith('pagina')) {
          let summary = rawTitle;
          if ((summary.includes('-') || summary.includes('vs')) && !summary.toLowerCase().startsWith('partita')) {
            summary = `Partita: ${summary}`;
          }
          const endDate = new Date(startDate.getTime() + 2 * 3600 * 1000);
          events.push({
            summary,
            startDate: startDate.toISOString(),
            endDate: endDate.toISOString(),
            calendarName,
            location: ''
          });
        }
      }
    }

    // 2. Textual Italian date: "11 ottobre 2026 ... Como - Roma"
    const textDateRegex = /(\d{1,2})\s+(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)(?:\s+(\d{4}))?(?:[\s,]+(?:ore|alle)?\s*(\d{1,2})[:\.](\d{2}))?[:\s\-]+([^,\.\n\(\)]+)/gi;
    while ((m = textDateRegex.exec(text)) !== null && events.length < 4) {
      const day = parseInt(m[1]);
      const month = MONTHS_IT[m[2].toLowerCase()];
      const year = m[3] ? parseInt(m[3]) : refDate.getFullYear();
      const hour = m[4] ? parseInt(m[4]) : 20;
      const minute = m[5] ? parseInt(m[5]) : 45;
      let rawTitle = m[6]
        .replace(/per il campionato.*/i, '')
        .replace(/per la serie.*/i, '')
        .trim();

      const startDate = new Date(year, month, day, hour, minute, 0);
      if (startDate.getTime() >= refTime - 12 * 3600 * 1000) {
        if (rawTitle.length > 2 && !events.some(e => e.summary.toLowerCase().includes(rawTitle.toLowerCase()))) {
          let summary = rawTitle;
          if ((summary.includes('-') || summary.includes('vs')) && !summary.toLowerCase().startsWith('partita')) {
            summary = `Partita: ${summary}`;
          }
          const endDate = new Date(startDate.getTime() + 2 * 3600 * 1000);
          events.push({
            summary,
            startDate: startDate.toISOString(),
            endDate: endDate.toISOString(),
            calendarName,
            location: ''
          });
        }
      }
    }

    // 3. Pattern: "[Title / GP / Event] ... [Date]" e.g. "Gran Premio degli Stati Uniti: 18 ottobre 2026" or "GP Austin: 18 ottobre 2026"
    const titleDateRegex = /(Gran Premio[^\n\.\,\:\(\)]+|GP[^\n\.\,\:\(\)]+|Concerto[^\n\.\,\:\(\)]+|Partita[^\n\.\,\:\(\)]+)[:\s\-]+(?:il\s+|in\s+data\s+)?(\d{1,2})\s+(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)(?:\s+(\d{4}))?(?:[\s,]+(?:ore|alle)?\s*(\d{1,2})[:\.](\d{2}))?/gi;
    while ((m = titleDateRegex.exec(text)) !== null && events.length < 4) {
      let rawTitle = m[1].trim();
      const day = parseInt(m[2]);
      const month = MONTHS_IT[m[3].toLowerCase()];
      const year = m[4] ? parseInt(m[4]) : refDate.getFullYear();
      const hour = m[5] ? parseInt(m[5]) : 15;
      const minute = m[6] ? parseInt(m[6]) : 0;

      const startDate = new Date(year, month, day, hour, minute, 0);
      if (startDate.getTime() >= refTime - 12 * 3600 * 1000) {
        if (rawTitle.length > 2 && !events.some(e => e.summary.toLowerCase().includes(rawTitle.toLowerCase()))) {
          const endDate = new Date(startDate.getTime() + 2 * 3600 * 1000);
          events.push({
            summary: rawTitle,
            startDate: startDate.toISOString(),
            endDate: endDate.toISOString(),
            calendarName,
            location: ''
          });
        }
      }
    }

    return events;
  }
}

module.exports = new OnlineEventScheduler();
