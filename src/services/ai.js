const { GoogleGenAI } = require('@google/genai');
const scheduler = require('./scheduler');
const scheduleService = require('./scheduleService');
const calendarHelper = require('./calendarHelper');
const webSearch = require('./webSearch');
const onlineEventScheduler = require('./onlineEventScheduler');
const userProfile = require('./userProfile');
const memoryService = require('./memory');
const icloudCalDav = require('./icloudCalDav');

function getConfiguredCalendars() {
  try {
    const cals = icloudCalDav.getAvailableCalendars();
    if (Array.isArray(cals) && cals.length > 0) return cals;
  } catch (e) {}
  return ['Calendario', 'Università', 'Lavoro', 'Svago', 'Casa', 'Promemoria', 'Acquisti'];
}

class AIService {
  /**
   * Generates morning speech, written briefing, and balanced time-blocking
   */
  async generateDailyBriefing({ config, events, installments, emails }) {
    const userName = config.userName || 'Utente';
    const now = new Date();
    const italianDate = new Intl.DateTimeFormat('it-IT', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(now);
    const currentTime = new Intl.DateTimeFormat('it-IT', {
      hour: '2-digit',
      minute: '2-digit'
    }).format(now);

    const urgentPayments = installments.filter(i => i.urgency === 'urgent');
    const soonPayments = installments.filter(i => i.urgency === 'soon');

    // La scaletta viene gestita e persistita da scheduleService (modificabile a mano o da EVE)
    const schedule = scheduleService.getTodaySchedule(events, config, now);

    if (config.geminiApiKey && config.geminiApiKey.trim() !== '') {
      try {
        const ai = new GoogleGenAI({ apiKey: config.geminiApiKey.trim() });
        const prompt = `
Sei EVE, un'assistente personale AI brillante, cordiale, pragmatica e motivante.
Il tuo utente si chiama ${userName}.
Oggi è ${italianDate}, ore ${currentTime}.

${userProfile.getProfilePromptText()}

ECCO I DATI DI OGGI:
- Impegni dal calendario iCloud:
${events.length === 0 ? 'Nessun impegno fisso programmato.' : events.map(e => `• ${e.timeFormatted}: ${e.title} (${e.location || 'Nessuna sede'})`).join('\n')}

- Scadenze rate e pagamenti (Klarna, Scalapay, PayPal):
${urgentPayments.length === 0 && soonPayments.length === 0 ? 'Nessuna rata imminente da pagare a breve.' : [...urgentPayments, ...soonPayments].map(p => `• ${p.provider}: ${p.amount} per "${p.description}" - Scadenza: ${p.statusText} (${p.dueDate})`).join('\n')}

- Email importanti ricevute:
${emails.length === 0 ? 'Nessuna email urgente.' : emails.map(m => `• Da: ${m.from} - Oggetto: ${m.subject}`).join('\n')}

- Scaletta della giornata GIÀ DEFINITA (non modificarla, non inventare altri orari):
${schedule.length === 0 ? 'Nessun blocco disponibile.' : schedule.map(b => `• ${b.time}: ${b.title} [${b.tag}]`).join('\n')}

COMPITI:
1. "speechText": Il discorso che EVE pronuncerà ad alta voce. Italiano fluido, naturale, tono vivace ed empatico, completo ed esaustivo senza limiti di lunghezza. Saluta ${userName}, riassumi gli impegni principali di iCloud, accenna a eventuali rate in scadenza e spiega come è organizzata la scaletta qui sopra (studio, lettura, videogiochi). Usa SOLO gli orari della scaletta fornita. Niente elenchi puntati o markdown.
2. "writtenSummary": Una sintesi testuale chiara ed elegante per la dashboard (markdown leggero, punti chiave).

Rispondi ESCLUSIVAMENTE in JSON valido:
{
  "speechText": "...",
  "writtenSummary": "..."
}
`;

        let parsed = null;
        try {
          const response = await ai.models.generateContent({
            model: 'gemini-3.5-flash',
            contents: prompt,
            config: { responseMimeType: 'application/json' }
          });
          const text = typeof response.text === 'function' ? response.text() : response.text;
          parsed = JSON.parse(text);
        } catch (e1) {
          try {
            const response2 = await ai.models.generateContent({
              model: 'gemini-3.5-flash-lite',
              contents: prompt,
              config: { responseMimeType: 'application/json' }
            });
            const text2 = typeof response2.text === 'function' ? response2.text() : response2.text;
            parsed = JSON.parse(text2);
          } catch (e2) {
            console.warn('Gemini briefing model error, falling back to smart local generator:', e2.message);
          }
        }

        if (parsed && parsed.speechText) {
          return {
            speechText: parsed.speechText,
            writtenSummary: parsed.writtenSummary || '',
            schedule
          };
        }
      } catch (err) {
        console.error('Gemini API briefing generation error, falling back to smart local generator:', err.message || err);
      }
    }

    // Smart Local Fallback Generator (immediate and zero setup required)
    return this.generateSmartLocalBriefing({
      userName,
      italianDate,
      currentTime,
      events,
      urgentPayments,
      soonPayments,
      emails,
      config,
      schedule
    });
  }

  generateSmartLocalBriefing({ userName, italianDate, currentTime, events, urgentPayments, soonPayments, emails, config, schedule }) {
    const speechParts = [];
    speechParts.push(`Ciao ${userName}! Sono le ${currentTime} di ${italianDate}.`);

    const timedEvents = events.filter(e => e.id !== 'error-notice');
    if (timedEvents.length > 0) {
      const firstEv = timedEvents[0];
      const n = timedEvents.length;
      speechParts.push(`Sul tuo calendario iCloud hai ${n} ${n === 1 ? 'impegno' : 'impegni'} oggi, a cominciare da ${firstEv.title} alle ${(firstEv.timeFormatted || '').split(' - ')[0]}.`);
    } else {
      speechParts.push('Il tuo calendario iCloud è libero da impegni fissi per oggi.');
    }

    if (urgentPayments.length > 0) {
      const p = urgentPayments[0];
      speechParts.push(`Attenzione alle spese: hai una rata ${p.provider} di ${p.amount} ${p.statusText.toLowerCase()}.`);
    } else if (soonPayments.length > 0) {
      const p = soonPayments[0];
      speechParts.push(`Per i pagamenti è tutto sotto controllo: la prossima rata ${p.provider} scade tra ${p.daysLeft} giorni.`);
    }

    const firstOf = cat => schedule.find(b => b.category === cat);
    const study = firstOf('study');
    const reading = firstOf('reading');
    const gaming = firstOf('gaming');
    const planParts = [];
    if (study) planParts.push(`studio dalle ${study.time.split(' - ')[0]}`);
    if (reading) planParts.push(`lettura dalle ${reading.time.split(' - ')[0]}`);
    if (gaming) planParts.push(`videogiochi dalle ${gaming.time.split(' - ')[0]}`);

    if (planParts.length > 0) {
      speechParts.push(`Ho incastrato le attività negli spazi liberi tra i tuoi impegni: ${planParts.join(', ')}. Trovi la scaletta completa sullo schermo. Buona giornata!`);
    } else {
      speechParts.push('Oggi non ci sono spazi liberi sufficienti per altre attività, quindi concentrati sui tuoi impegni. Buona giornata!');
    }

    const writtenSummary = `
**Ciao, ${userName}!** ✨
Oggi è **${italianDate}**.

- 📅 **Calendario:** ${timedEvents.length > 0 ? `${timedEvents.length} eventi in programma (primo: ${timedEvents[0].title})` : 'Nessun impegno vincolante.'}
- 💳 **Rate & Scadenze:** ${urgentPayments.length > 0 ? `⚠️ Rata ${urgentPayments[0].provider} (${urgentPayments[0].amount}) ${urgentPayments[0].statusText.toLowerCase()}` : 'Nessuna scadenza critica.'}
- 🎯 **Scaletta:** attività inserite solo negli spazi liberi, senza sovrapposizioni con gli impegni iCloud.
    `.trim();

    return {
      speechText: speechParts.join(' '),
      writtenSummary,
      schedule
    };
  }


  /**
   * Interactive voice & text chat with EVE with full Action & CalDAV understanding
   * and persistent memory buffer & auto-learning
   */
  async chatWithEve({ userMessage, config, context = {} }) {
    const result = await this._processChatWithEve({ userMessage, config, context });
    if (result && result.replyText) {
      memoryService.addMessageToHistory('user', userMessage);
      memoryService.addMessageToHistory('assistant', result.replyText);
      memoryService.learnFromTurn({ userMessage, assistantReply: result.replyText, config }).catch(e => {
        console.warn('[Memory] Auto-learn background error:', e.message);
      });
    }
    return result;
  }

  async _processChatWithEve({ userMessage, config, context = {} }) {
    const userName = config.userName || 'Utente';
    const mascotName = config.mascotName || 'Guido';
    const calendarNames = getConfiguredCalendars();
    const calendarsFormatted = calendarNames.join(', ');
    const now = new Date();
    const currentTime = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' }).format(now);
    const { events = [], upcomingEvents = [], installments = [], emails = [], studyStatus = {} } = context;
    const allUpcoming = (upcomingEvents && upcomingEvents.length > 0) ? upcomingEvents : events;
    const upcomingEventsList = allUpcoming.slice(0, 50).map(e => {
      const d = new Date(e.start);
      const dayType = calendarHelper.getDayTypeDescription(d);
      const dayName = calendarHelper.DAYS_IT[d.getDay()];
      return `• [${e.dateStr || d.toISOString().split('T')[0]} - ${dayName} (${dayType})] ${e.timeFormatted}: "${e.title}"${e.location ? ' @ ' + e.location : ''}`;
    }).join('\n');

    // 0a. Comandi Espliciti di Memoria ("Ricordati che...", "Cosa ti ricordi?", "Dimentica che...")
    if (memoryService.isExplicitRememberRequest(userMessage)) {
      const { fact, category } = memoryService.extractExplicitFact(userMessage);
      const stored = memoryService.addFact({ fact, category, source: 'explicit' });
      return {
        replyText: `Ho memorizzato questa informazione nella mia memoria a lungo termine: "${fact}". Me ne ricorderò sempre!`,
        action: 'NONE'
      };
    }

    if (memoryService.isMemoryQuery(userMessage)) {
      const facts = memoryService.getAllFacts();
      let reply = '';
      if (!facts || facts.length === 0) {
        const hasProfile = !!userProfile.getRawMarkdown() || !!(config.userRole || config.userBio || config.userCity);
        reply = hasProfile
          ? `Al momento ho memorizzato il tuo profilo base salvato nelle impostazioni, ma non ho ancora registrato novità aggiuntive dalle nostre chat: qualsiasi cosa mi racconterai o chiederai di ricordare, la salverò subito nella memoria a lungo termine!`
          : `La mia memoria a lungo termine dalle chat è ancora vuota. Puoi raccontarmi le tue preferenze o dirmi "Ricordati che..." per iniziare, oppure compilare il tuo profilo dalle Impostazioni!`;
      } else {
        const list = facts.map(f => `• [${f.category}]: ${f.fact}`).join('\n');
        reply = `Ecco cosa ho appreso e memorizzato dalle nostre conversazioni recenti, ${userName}:\n\n${list}\n\nQuesti ricordi arricchiscono continuamente la mia conoscenza su di te!`;
      }
      return {
        replyText: reply,
        action: 'NONE'
      };
    }

    if (memoryService.isForgetMemoryRequest(userMessage)) {
      const query = memoryService.extractForgetQuery(userMessage);
      const deleted = memoryService.deleteFact(query);
      const reply = deleted
        ? `Ho cancellato dalla mia memoria il ricordo relativo a "${query}".`
        : `Non ho trovato nessun ricordo specifico corrispondente a "${query}".`;
      return {
        replyText: reply,
        action: 'NONE'
      };
    }

    // 0b. Domande sul profilo personale o scorciatoie di Word
    if (userProfile.isProfileQuestion(userMessage) || userProfile.isWordShortcutQuestion(userMessage)) {
      return {
        replyText: userProfile.answerProfileQuestion(userMessage, userName),
        action: 'NONE'
      };
    }

    // 0. Verifica Notifiche e Promemoria a schermo (non toccano iCloud)
    if (isNotificationCapabilityQuestion(userMessage)) {
      return {
        replyText: `Sì, certamente ${userName}! Posso inviarti qualsiasi notifica o promemoria che compare direttamente a schermo, con avviso visivo e vocale. Ad esempio puoi dirmi:\n• "Ricordami tra 20 minuti di prendere la pillola"\n• "Mandami una notifica alle 18:30 di fare una pausa"\n• "Avvisami 30 minuti prima della partita NFL di domani"\n\nLe notifiche a schermo sono gestite da me e non modificheranno in alcun modo i tuoi calendari iCloud!`,
        action: 'NONE'
      };
    }

    const notifIntent = calendarHelper.parseNotificationIntent(userMessage, allUpcoming, now);
    if (notifIntent) {
      if (notifIntent.type === 'SET_NOTIFICATION') {
        return {
          replyText: notifIntent.feedbackText,
          action: 'SET_NOTIFICATION',
          actionData: {
            title: notifIntent.title,
            message: notifIntent.message,
            triggerTime: notifIntent.triggerTime,
            source: notifIntent.source,
            relatedEvent: notifIntent.relatedEvent,
            speakText: notifIntent.speakText
          }
        };
      }
      if (notifIntent.type === 'LIST_NOTIFICATIONS') {
        return {
          replyText: 'Controllo le tue notifiche a schermo...',
          action: 'LIST_NOTIFICATIONS',
          actionData: {}
        };
      }
      if (notifIntent.type === 'DELETE_NOTIFICATION') {
        return {
          replyText: `Cancello la notifica "${notifIntent.query}"...`,
          action: 'DELETE_NOTIFICATION',
          actionData: { query: notifIntent.query }
        };
      }
      if (notifIntent.type === 'CLEAR_ALL_NOTIFICATIONS') {
        return {
          replyText: 'Cancello tutte le notifiche a schermo in programma...',
          action: 'CLEAR_ALL_NOTIFICATIONS',
          actionData: {}
        };
      }
      if (notifIntent.type === 'EVENT_NOT_FOUND') {
        return {
          replyText: notifIntent.replyText,
          action: 'NONE'
        };
      }
    }

    // ==============================================================
    // 0a-bis. Modifica e Gestione del Programma della Giornata (Scaletta)
    // ==============================================================
    const currentSchedule = context.schedule || scheduleService.getTodaySchedule(events, config, now);
    if (isScheduleCapabilityQuestion(userMessage)) {
      return {
        replyText: `Sì, certamente ${userName}! Il programma della giornata è completamente modificabile. Puoi personalizzarlo a mano dalla dashboard (con i tasti per aggiungere, modificare o spuntare le attività), oppure puoi chiedermelo direttamente a voce o in chat!\nAd esempio puoi dirmi:\n• "Aggiungi alle 17 allenamento nel programma"\n• "Sposta lo studio alle 16:30"\n• "Togli il gaming dal programma di oggi"\n• "Segna lo studio come fatto"\n• "Ricalcola la scaletta della giornata"`,
        action: 'NONE'
      };
    }

    const schedIntent = parseScheduleIntent(userMessage, currentSchedule, userName);
    if (schedIntent) {
      return {
        replyText: schedIntent.replyText,
        action: schedIntent.action,
        actionData: schedIntent.actionData
      };
    }

    // ==============================================================
    // 0a-ter. Aggiornamento Luogo & Coordinate Mappe su Calendario iCloud
    // ==============================================================
    const earlyLocIntent = parseLocalUpdateLocationIntent(userMessage);
    if (earlyLocIntent) {
      return {
        replyText: `Aggiorno subito il luogo di "${earlyLocIntent.summary}" in "${earlyLocIntent.location}" e inserisco il punto su Mappe iPhone!`,
        action: 'UPDATE_CALENDAR_LOCATION',
        actionData: {
          calendarName: earlyLocIntent.calendar,
          summary: earlyLocIntent.summary,
          location: earlyLocIntent.location
        }
      };
    }

    // ==============================================================
    // 0b. Ricerca Online & Inserimento Eventi su iCloud (Partite, Gare, Concerti, Esami...)
    // ==============================================================
    if (onlineEventScheduler.isOnlineScheduleCapabilityQuestion(userMessage)) {
      return await onlineEventScheduler.findAndScheduleEvents({
        userMessage,
        config,
        refDate: now
      });
    }

    if (onlineEventScheduler.isOnlineScheduleRequest(userMessage)) {
      return await onlineEventScheduler.findAndScheduleEvents({
        userMessage,
        config,
        refDate: now
      });
    }

    // ==============================================================
    // 0c. Connessione a Internet & Navigazione Online Diretta
    // ==============================================================
    if (isWebCapabilityQuestion(userMessage)) {
      return {
        replyText: `Sì, certamente ${userName}! Ho una connessione diretta a Internet. Posso navigare ed effettuare ricerche in tempo reale sul web, trovare eventi online (come le date delle partite o i gran premi) e segnarli sul tuo calendario iCloud, leggere le ultime notizie dall'ANSA, controllare il meteo ovunque, estrarre e riassumere articoli o pagine web, e aprire siti direttamente nel tuo browser quando me lo chiedi!`,
        action: 'NONE'
      };
    }

    if (isOpenUrlRequest(userMessage)) {
      const target = extractOpenUrlTarget(userMessage);
      return {
        replyText: `Ti ho aperto ${target.name} nel tuo browser!`,
        action: 'OPEN_URL',
        actionData: {
          url: target.url,
          name: target.name
        }
      };
    }

    if (isLiveNewsRequest(userMessage)) {
      const newsRes = await webSearch.getLiveNews();
      if (newsRes && newsRes.success && newsRes.news && newsRes.news.length > 0) {
        if (config.geminiApiKey && config.geminiApiKey.trim()) {
          try {
            const ai = new GoogleGenAI({ apiKey: config.geminiApiKey.trim() });
            const newsPrompt = `Sei EVE, l'assistente vocale di ${userName}. Ecco le notizie ANSA in tempo reale di oggi:\n${newsRes.news.slice(0, 4).map(n => `- ${n.title}: ${n.description}`).join('\n')}\n\nFai un resoconto vocale brillante, fluido, approfondito ed empatico delle notizie principali in italiano, spiegando bene i dettagli senza limiti di lunghezza. Niente elenchi o markdown complicato, parla come una voce amica e preparata.`;
            const resp = await ai.models.generateContent({
              model: 'gemini-3.5-flash',
              contents: newsPrompt
            });
            const text = (typeof resp.text === 'function' ? resp.text() : resp.text || '').trim();
            if (text) {
              return {
                replyText: text,
                action: 'NONE',
                actionData: { news: newsRes.news.slice(0, 4) }
              };
            }
          } catch (e) {}
        }
        return webSearch.synthesizeLocalNews({ news: newsRes.news, userName });
      }
    }

    if (isWeatherRequest(userMessage)) {
      const city = extractWeatherCity(userMessage);
      const weatherRes = await webSearch.getLiveWeather(city);
      if (weatherRes && weatherRes.success) {
        return {
          replyText: weatherRes.speech,
          action: 'NONE',
          actionData: { weather: weatherRes }
        };
      }
    }

    if (isUrlReadingRequest(userMessage)) {
      const url = extractUrl(userMessage);
      if (url) {
        const page = await webSearch.fetchPage(url);
        if (page && page.success) {
          if (config.geminiApiKey && config.geminiApiKey.trim()) {
            try {
              const ai = new GoogleGenAI({ apiKey: config.geminiApiKey.trim() });
              const prompt = `Sei EVE, assistente personale di ${userName}. L'utente ti ha chiesto di leggere/riassumere questa pagina web: "${page.title}" (${page.url}).
Testo estratto dalla pagina:
${page.content.slice(0, 3000)}

Riassumi in modo chiaro, brillante e dettagliato in italiano i punti chiave della pagina.`;
              const resp = await ai.models.generateContent({
                model: 'gemini-3.5-flash',
                contents: prompt
              });
              const text = (typeof resp.text === 'function' ? resp.text() : resp.text || '').trim();
              if (text) {
                return {
                  replyText: `Ho letto la pagina "${page.title}" per te!\n\n${text}`,
                  action: 'NONE',
                  actionData: { url: page.url, title: page.title }
                };
              }
            } catch (e) {}
          }
          const preview = page.content.slice(0, 600);
          return {
            replyText: `Ho letto la pagina "${page.title}" per te:\n\n${preview}...`,
            action: 'NONE',
            actionData: { url: page.url, title: page.title }
          };
        } else {
          return {
            replyText: `Ho provato a leggere la pagina ${url}, ma non è stato possibile caricare il contenuto (${page?.error || 'errore di connessione'}).`,
            action: 'NONE'
          };
        }
      }
    }

    if (isWebSearchRequest(userMessage)) {
      const query = extractSearchQuery(userMessage);
      const searchRes = await webSearch.search(query);
      if (searchRes && searchRes.results && searchRes.results.length > 0) {
        if (config.geminiApiKey && config.geminiApiKey.trim()) {
          try {
            const ai = new GoogleGenAI({ apiKey: config.geminiApiKey.trim() });
            const prompt = `Sei EVE, l'assistente personale AI di ${userName}.
L'utente ti ha chiesto: "${userMessage}".
Ecco i risultati trovati in tempo reale effettuando una ricerca web:
${searchRes.results.map((r, i) => `[${i+1}] ${r.title}\n${r.snippet}\nLink: ${r.url}`).join('\n\n')}

Rispondi a ${userName} con voce naturale, calda e competente in perfetto italiano, spiegando quanto scoperto dai risultati online in modo approfondito, completo ed esaustivo, senza limiti di lunghezza. Cita le fonti principali.`;
            const resp = await ai.models.generateContent({
              model: 'gemini-3.5-flash',
              contents: prompt
            });
            const text = (typeof resp.text === 'function' ? resp.text() : resp.text || '').trim();
            if (text) {
              return {
                replyText: text,
                action: 'NONE',
                actionData: { results: searchRes.results }
              };
            }
          } catch (e) {}
        }
        return webSearch.synthesizeLocalSearchResult({ query, results: searchRes.results, userName });
      }
    }

    // Use Gemini if API key is provided
    if (config.geminiApiKey && config.geminiApiKey.trim() !== '') {
      try {
        const ai = new GoogleGenAI({ apiKey: config.geminiApiKey.trim() });
        const systemPrompt = `
Sei EVE, l'assistente personale AI di ${userName}.
Parli con voce calda, brillante, naturale ed empatica in perfetto italiano.
Data e ora attuali: ${now.toLocaleDateString('it-IT', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}, ore ${currentTime}.
ISO Date di oggi: ${now.toISOString().split('T')[0]}.

I CALENDARI ICLOUD DI ${userName}:
${calendarNames.map(c => `- "${c}"`).join('\n')}

CONTESTO ATTUALE:
- Impegni iCloud oggi: ${events.length > 0 ? events.map(e => `${e.timeFormatted}: ${e.title}`).join(', ') : 'Nessun impegno'}
- Studio & Documenti: ${studyStatus.docTitle || 'Nessun documento selezionato'} (${studyStatus.isStudyActive ? 'Sessione attiva, cronometro: ' + (studyStatus.currentSessionClock || '') : 'Inattivo'}). Tempo oggi: ${studyStatus.todayFormatted || '0m'}.
- Rate: ${installments.length > 0 ? installments.map(i => `${i.provider} ${i.amount} (${i.statusText})`).join(', ') : 'Nessuna'}

${userProfile.getProfilePromptText()}

INTELLIGENZA TEMPORALE & CALENDARIO ITALIANO:
Oggi è ${now.toLocaleDateString('it-IT', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}, ore ${currentTime}.
- Conoscenza del calendario italiano:
  * "Weekend" / "Fine settimana" = Sabato e Domenica.
  * "Giorni feriali" = Dal Lunedì al Venerdì (escluse le festività nazionali).
  * "Giorni festivi" = Tutte le Domeniche e le Festività nazionali italiane (Capodanno, Epifania, Pasqua, Pasquetta, 25 Aprile, 1 Maggio, 2 Giugno, 15 Agosto, 1 Novembre Ognissanti, 8 Dicembre Immacolata, 25 Dicembre Natale, 26 Dicembre Santo Stefano).
- TUTTI GLI IMPEGNI ICLOUD NEI PROSSIMI 45 GIORNI:
${upcomingEventsList || 'Nessun impegno futuro programmato su iCloud.'}

CRONOLOGIA RECENTE DELLA CONVERSAZIONE:
${memoryService.getFormattedHistory(6) || '(Nessun messaggio precedente recente)'}

COMPITI ED AZIONI DA RESTITUIRE IN JSON:
1. Se ${userName} chiede se puoi o sai aggiungere eventi/impegni al calendario iCloud (domanda di capacità generale, es. "puoi aggiungere eventi al calendario?"):
{
  "action": "NONE",
  "replyText": "Sì, certamente ${userName}! Posso aggiungere qualsiasi impegno o evento direttamente sui tuoi calendari iCloud (${calendarsFormatted}) e si sincronizzerà all'istante anche sul tuo iPhone. Dimmi pure cosa vuoi che ti segni e a che ora!"
}

2. Se ${userName} dice "aggiungi questo al calendario", "segna un impegno al calendario" o simile SENZA ancora specificare cosa o quando segnare:
{
  "action": "NONE",
  "replyText": "Certamente ${userName}! Dimmi pure cosa vuoi che ti segni, per quale giorno e a che ora (es. 'Cena con amici domani alle 21' o 'Lezione venerdì ore 10') e lo inserisco subito nel tuo calendario iCloud!"
}

3. Se ${userName} ti chiede di aggiungere, segnare, fissare o creare un evento/impegno sul calendario (es. "aggiungi questo al calendario: cena domani alle 21", "segna studio oggi alle 16", "ho il dentista giovedì alle 15"):
- Scegli il calendario più adatto tra quelli sopra elencati (${calendarsFormatted}).
- Calcola startDate ed endDate in formato ISO (es. "2026-10-04T21:00:00"). Se non specifica la fine, imposta 1 ora dopo.
- Titolo ("summary"): pulito ed essenziale (es. "Cena con amici", "Lezione universitaria", "Visita dentista"), eliminando frasi accessorie come "questo", "al calendario", ecc.
{
  "action": "ADD_CALENDAR_EVENT",
  "calendar": "NomeCalendario",
  "summary": "Titolo pulito dell'impegno",
  "startDate": "YYYY-MM-DDTHH:mm:ss",
  "endDate": "YYYY-MM-DDTHH:mm:ss",
  "location": "",
  "replyText": "Ho aggiunto l'evento '[Titolo]' per [giorno e ora] sul tuo calendario [NomeCalendario] su iCloud!"
}

4. Se ${userName} chiede se puoi o sai eliminare/cancellare impegni dal calendario iCloud (domanda di capacità generale, es. "puoi eliminare impegni dal calendario?"):
{
  "action": "NONE",
  "replyText": "Sì, certamente ${userName}! Posso eliminare qualsiasi impegno o evento direttamente da tutti i tuoi calendari iCloud. Dimmi pure quale evento vuoi cancellare!"
}

5. Se ${userName} ti chiede di eliminare, cancellare, rimuovere o togliere un evento/impegno dal calendario (es. "elimina l'impegno cena dal calendario", "cancella la partita di calcetto", "rimuovi dentista"):
- Estrai il titolo dell'impegno ("summary"), pulito ed essenziale (es. "Cena", "Partita di calcetto", "Dentista").
- Indica il calendario se specificato/deducibile (o lascialo vuoto per cercare su tutti).
{
  "action": "DELETE_CALENDAR_EVENT",
  "calendar": "NomeCalendario (o vuoto)",
  "summary": "Titolo dell'impegno da cancellare",
  "date": "YYYY-MM-DD (se menzionata)",
  "replyText": "Cancello subito l'impegno '[Titolo]' dal tuo calendario iCloud!"
}

5b. Se ${userName} ti chiede di aggiornare, aggiungere o cambiare il luogo/indirizzo o il punto sulla mappa di un evento già fissato (es. "metti come luogo della riunione Via Roma 10", "aggiorna il luogo della cena in centro", "inserisci il punto sulla mappa per questo evento"):
- Estrai il titolo o parola chiave dell'evento ("summary", es. "Riunione", "Cena", "Visita").
- Estrai il luogo o indirizzo ("location", es. "Parrocchia Santa Maria del Soccorso all'Arenella", "Via Arturo Rocco 1").
- Identifica il calendario se specificato/deducibile (es. "Chiesa", "Svago").
{
  "action": "UPDATE_CALENDAR_LOCATION",
  "calendar": "NomeCalendario (o vuoto)",
  "summary": "Titolo dell'evento",
  "location": "Indirizzo o nome luogo",
  "replyText": "Aggiorno subito il luogo di '[Titolo]' in '[Luogo]' con il punto su Mappe iPhone!"
}

6. Se chiede di iniziare/avviare lo studio:
{ "action": "START_STUDY", "replyText": "Sessione di studio avviata! Timer in corso e sincronizzazione attiva." }

7. Se chiede di fermare lo studio:
{ "action": "STOP_STUDY", "replyText": "Ho fermato la sessione di studio e salvato i tuoi progressi di oggi!" }

7b. Se chiede di azzerare o resettare la sessione di studio di oggi:
{ "action": "RESET_STUDY", "replyText": "Ho azzerato la sessione di studio di oggi! Il timer e il progresso ripartono dallo 0%." }

8. Se chiede di controllare o revisionare il documento:
{ "action": "CHECK_DOC", "replyText": "Avvio il controllo del testo, la formattazione dei grassetti e la sincronizzazione con Google Drive!" }

8b. Se chiede di aprire l'ultimo documento modificato o aprire Word:
{ "action": "OPEN_LAST_DOC", "replyText": "Apro subito l'ultimo documento Word modificato su cui stavi lavorando!" }

9. Se chiede di mostrare o aprire Guido (il pinguino):
{ "action": "SHOW_GUIDO", "replyText": "Ecco Guido sullo schermo per accompagnare il tuo studio!" }

10. Se ${userName} chiede che impegni/eventi ha per:
- Oggi, domani, dopodomani o una data specifica;
- Un giorno della settimana (es. "cosa ho lunedì?", "che impegni ho venerdì?", "cosa devo fare martedì?");
- Un intervallo temporale: "questo weekend", "nel fine settimana", "nei giorni feriali", "nei giorni festivi", "la prossima settimana":
  1. Identifica con precisione il giorno o il periodo richiesto in base alla data odierna.
  2. Controlla la lista dei prossimi impegni iCloud sopra fornita per quelle date.
  3. Rispondi con grande precisione, calore e naturalezza in perfetto italiano:
     - Se ci sono eventi: elenca gli impegni indicando chiaramente data, giorno, orario, titolo dell'impegno, eventuale luogo o calendario, specificando con chiarezza se si tratta di un giorno feriale o festivo/weekend!
     - Se per quel giorno o periodo NON ci sono impegni: digli con tono caloroso e rassicurante che il calendario è completamente libero e non ha impegni in programma!
{
  "action": "NONE",
  "replyText": "Risposta conversazionale, chiara, dettagliata e naturale in italiano"
}

11. Se ${userName} chiede di aggiungere una nuova attività o impegno al programma della giornata / scaletta (es. "aggiungi alle 17 allenamento nel programma"):
{
  "action": "ADD_SCHEDULE_ITEM",
  "time": "17:00 - 18:00",
  "title": "Allenamento",
  "tag": "Sport",
  "category": "sport",
  "description": "",
  "replyText": "Ho aggiunto Allenamento alle 17:00 nel tuo programma della giornata!"
}

12. Se ${userName} chiede di spostare o cambiare orario a un'attività del programma (es. "sposta lo studio alle 16:30"):
{
  "action": "UPDATE_SCHEDULE_ITEM",
  "query": "studio",
  "time": "16:30 - 18:00",
  "replyText": "Ho spostato la sessione di studio alle 16:30 nel programma della giornata!"
}

13. Se ${userName} chiede di eliminare, togliere o cancellare un'attività dal programma (es. "elimina gaming dalla scaletta"):
{
  "action": "DELETE_SCHEDULE_ITEM",
  "query": "gaming",
  "replyText": "Ho rimosso la sessione di gaming dal programma di oggi!"
}

14. Se ${userName} dice di aver completato o finito un'attività del programma (es. "segna lo studio come fatto" o "ho finito di studiare"):
{
  "action": "COMPLETE_SCHEDULE_ITEM",
  "query": "studio",
  "replyText": "Complimenti ${userName}! Ho segnato lo studio come completato nel programma di oggi."
}

15. Se ${userName} chiede di ricalcolare o rigenerare la scaletta:
{
  "action": "REGENERATE_SCHEDULE",
  "replyText": "Ho ricalcolato e ottimizzato il programma della giornata in base ai tuoi impegni!"
}

16. Per qualsiasi altra conversazione:
{ "action": "NONE", "replyText": "Risposta naturale, calorosa, esaustiva e approfondita in italiano, spiegando in modo dettagliato e completo tutto ciò che viene chiesto, senza limiti di lunghezza" }
`;

        let parsed = null;
        try {
          const resp = await ai.models.generateContent({
            model: 'gemini-3.5-flash',
            contents: `${systemPrompt}\n\nMessaggio dell'utente: "${userMessage}"`,
            config: { responseMimeType: 'application/json' }
          });
          const text = typeof resp.text === 'function' ? resp.text() : resp.text;
          parsed = JSON.parse(text);
        } catch (mErr) {
          try {
            const resp2 = await ai.models.generateContent({
              model: 'gemini-3.5-flash-lite',
              contents: `${systemPrompt}\n\nMessaggio dell'utente: "${userMessage}"`,
              config: { responseMimeType: 'application/json' }
            });
            const text2 = typeof resp2.text === 'function' ? resp2.text() : resp2.text;
            parsed = JSON.parse(text2);
          } catch (mErr2) {
            console.warn('Gemini generateContent error, will fallback to local parser:', mErr2.message);
          }
        }

        if (parsed && parsed.replyText) {
          return {
            replyText: parsed.replyText.trim(),
            action: parsed.action || 'NONE',
            actionData: {
              calendarName: parsed.calendar || '',
              summary: parsed.summary || parsed.title || 'Impegno',
              startDate: parsed.startDate,
              endDate: parsed.endDate,
              date: parsed.date,
              location: parsed.location || '',
              query: parsed.query || '',
              time: parsed.time || '',
              title: parsed.title || parsed.summary || '',
              tag: parsed.tag || '',
              category: parsed.category || '',
              description: parsed.description || ''
            }
          };
        }
      } catch (err) {
        console.error('Gemini chat error, falling back to smart local intent parser:', err.message || err);
      }
    }

    // ==============================================================
    // Ultra-Robust Local Intent Parser (zero external API required)
    // ==============================================================
    const lower = (userMessage || '').toLowerCase().trim();

    // 1. Domanda sulle capacità di gestire o aggiungere eventi a iCloud
    if (isCapabilityQuestion(userMessage)) {
      return {
        replyText: `Sì, certamente ${userName}! Posso aggiungere qualsiasi evento direttamente sui tuoi calendari iCloud (${calendarsFormatted}) e si sincronizzerà all'istante anche sul tuo iPhone. Dimmi pure cosa vuoi che ti segni e a che ora!`,
        action: 'NONE'
      };
    }

    // 1b. Domanda sulle capacità di eliminare eventi da iCloud
    if (isDeleteCapabilityQuestion(userMessage)) {
      return {
        replyText: `Sì, certamente ${userName}! Posso eliminare e cancellare qualsiasi impegno o evento direttamente da tutti i tuoi calendari iCloud. Dimmi pure quale impegno vuoi che cancelli!`,
        action: 'NONE'
      };
    }

    // 2. Comando reale di eliminazione evento
    const delIntent = parseLocalDeleteIntent(userMessage, now);
    if (delIntent) {
      return {
        replyText: `Cancello subito l'impegno "${delIntent.summary}" dal tuo calendario iCloud!`,
        action: 'DELETE_CALENDAR_EVENT',
        actionData: {
          calendarName: delIntent.calendar,
          summary: delIntent.summary,
          date: delIntent.date
        }
      };
    }

    // 2b. Comando reale di aggiornamento luogo e coordinate Mappe
    const locIntent = parseLocalUpdateLocationIntent(userMessage);
    if (locIntent) {
      return {
        replyText: `Aggiorno subito il luogo di "${locIntent.summary}" in "${locIntent.location}" e inserisco il punto su Mappe iPhone!`,
        action: 'UPDATE_CALENDAR_LOCATION',
        actionData: {
          calendarName: locIntent.calendar,
          summary: locIntent.summary,
          location: locIntent.location
        }
      };
    }

    // 3. Comando generico di aggiunta senza dettagli (es. "aggiungi questo al calendario" o "segna un impegno al calendario")
    if (isGenericAddRequest(userMessage)) {
      return {
        replyText: `Certamente ${userName}! Dimmi pure cosa vuoi che ti segni, il giorno e l'orario (ad esempio: "Uscita con Pia domani alle 21 sul calendario Svago"), e lo inserisco subito nel tuo calendario iCloud!`,
        action: 'NONE'
      };
    }

    // 4. Comando reale di aggiunta evento
    const calIntent = parseLocalCalendarIntent(userMessage, now);
    if (calIntent) {
      return {
        replyText: `Ho segnato "${calIntent.summary}" per ${calIntent.dayName} alle ${calIntent.startFormatted} sul tuo calendario ${calIntent.calendar} su iCloud!`,
        action: 'ADD_CALENDAR_EVENT',
        actionData: {
          calendarName: calIntent.calendar,
          summary: calIntent.summary,
          startDate: calIntent.startDate,
          endDate: calIntent.endDate,
          location: ''
        }
      };
    }

    // 4. Studio start/stop
    if ((lower.includes('inizi') && lower.includes('studi')) || lower.includes('avvia lo studio') || (lower.includes('cominci') && lower.includes('studi'))) {
      return {
        replyText: `Perfetto ${userName}! Ho avviato la sessione di studio, il timer e la sincronizzazione con Google Drive. Buono studio!`,
        action: 'START_STUDY'
      };
    }

    if ((lower.includes('finit') && lower.includes('studi')) || lower.includes('stacca i processi') || (lower.includes('ferma') && lower.includes('studi'))) {
      return {
        replyText: `Ottimo lavoro per oggi ${userName}! Ho fermato il timer e registrato il tuo tempo di studio. Ora rilassati pure!`,
        action: 'STOP_STUDY'
      };
    }

    if ((lower.includes('reset') || lower.includes('azzer') || lower.includes('ricomin')) && lower.includes('studi')) {
      return {
        replyText: `Ho azzerato la sessione di studio di oggi per te, ${userName}! Il conteggio e la percentuale ripartono dallo 0%.`,
        action: 'RESET_STUDY'
      };
    }

    // 5. Controllo documento / revisione
    if (lower.includes('controlla') || lower.includes('revision') || lower.includes('correg')) {
      return {
        replyText: `Avvio subito la revisione AI del tuo documento (${studyStatus.docTitle || 'documento attivo'}): creo il backup, correggo testo e formattazione editoriale e sincronizzo Google Drive se configurato!`,
        action: 'CHECK_DOC'
      };
    }

    // 6. Mascot Desktop Companion
    if (lower.includes('guido') || lower.includes('pinguino') || (mascotName && lower.includes(mascotName.toLowerCase()))) {
      return {
        replyText: `Ecco ${mascotName}! Il tuo tutor di studio è apparso sullo schermo pronto ad aiutarti.`,
        action: 'SHOW_GUIDO'
      };
    }

    // 7. Info sul tempo di studio
    if ((lower.includes('quanto') && lower.includes('studi')) || lower.includes('tempo studiato') || lower.includes('cronometro')) {
      const today = studyStatus.todayFormatted || '0 minuti';
      const goal = studyStatus.goalFormatted || '3h';
      const pct = studyStatus.progressPercent || 0;
      return {
        replyText: `Oggi hai studiato per un totale di ${today}, raggiungendo il ${pct}% del tuo obiettivo giornaliero di ${goal}!`,
        action: 'NONE'
      };
    }

    // 8. Info su Google Drive
    if (lower.includes('drive') || lower.includes('sincronizz') || lower.includes('documento')) {
      return {
        replyText: `Monitoraggio documento attivo. ${studyStatus.lastSyncText || 'Nessuna sincronizzazione recente rilevata.'}`,
        action: 'NONE'
      };
    }

    // 9. Info su rate e pagamenti
    if (lower.includes('rate') || lower.includes('pagament') || lower.includes('klarna') || lower.includes('paypal') || lower.includes('scalapay')) {
      const urgent = installments.filter(i => i.urgency === 'urgent');
      if (urgent.length > 0) {
        return {
          replyText: `Hai una rata di ${urgent[0].provider} da ${urgent[0].amount} in scadenza ${urgent[0].statusText.toLowerCase()}. Ti consiglio di verificare che il saldo sia pronto!`,
          action: 'NONE'
        };
      }
      return {
        replyText: `Ho controllato i tuoi pagamenti: non ci sono rate urgenti nelle prossime 48 ore. La situazione è tranquilla!`,
        action: 'NONE'
      };
    }

    // 10. Info su impegni (oggi, domani, dopodomani, weekend, feriali, festivi, giorni specifici)
    if (
      lower.includes('impegn') || 
      lower.includes('calendar') || 
      lower.includes('appuntament') || 
      lower.includes('programma') || 
      lower.includes('cosa ho') || 
      lower.includes('cosa devo fare') ||
      lower.includes('che impegni') ||
      lower.includes('domani') || 
      lower.includes('dopodomani') || 
      lower.includes('weekend') || 
      lower.includes('fine settimana') || 
      lower.includes('ferial') || 
      lower.includes('festiv') ||
      lower.includes('lunedì') || lower.includes('lunedi') ||
      lower.includes('martedì') || lower.includes('martedi') ||
      lower.includes('mercoledì') || lower.includes('mercoledi') ||
      lower.includes('giovedì') || lower.includes('giovedi') ||
      lower.includes('venerdì') || lower.includes('venerdi') ||
      lower.includes('sabato') ||
      lower.includes('domenica')
    ) {
      const allEventsList = (upcomingEvents && upcomingEvents.length > 0) ? upcomingEvents : events;
      const timeframe = calendarHelper.parseTimeframe(userMessage, now);
      const reply = calendarHelper.generateConversationalReply(allEventsList, timeframe, userName);
      return {
        replyText: reply,
        action: 'NONE'
      };
    }

    // 11. Attività e relax
    if (lower.includes('studi') || lower.includes('leggi') || lower.includes('fumett') || lower.includes('gioc') || lower.includes('videogioc')) {
      return {
        replyText: `Ti consiglio di completare prima la sessione di studio prevista, così potrai goderti la lettura dei fumetti nel pomeriggio e giocare ai videogiochi stasera in totale relax!`,
        action: 'NONE'
      };
    }

    // 12. Saluti generali
    if (lower.includes('ciao') || lower.includes('buongiorno') || lower.includes('come stai') || lower.includes('buonasera')) {
      return {
        replyText: `Ciao ${userName}! Io sto benissimo e sono pronta ad aiutarti. Come posso supportarti in questo momento?`,
        action: 'NONE'
      };
    }

    // 13. Ricerca web autonoma per domande aperte / conoscenza generale (quando Gemini non è disponibile)
    if (userMessage && userMessage.trim().length > 3 && !['no', 'ok', 'bene', 'grazie', 'perfetto'].includes(lower)) {
      try {
        const autoSearch = await webSearch.search(userMessage);
        if (autoSearch && autoSearch.results && autoSearch.results.length > 0) {
          return webSearch.synthesizeLocalSearchResult({ query: userMessage, results: autoSearch.results, userName });
        }
      } catch (sErr) {}
    }

    return {
      replyText: `Certamente ${userName}! Ho recepito la tua richiesta. Se hai bisogno di gestire calendari, documenti, scadenze o fare ricerche online, sono sempre qui per te.`,
      action: 'NONE'
    };
  }

  /**
   * Transcribes user speech from audio recording using Gemini multimodal
   */
  async transcribeAudio({ base64Audio, mimeType = 'audio/webm', config = {} }) {
    if (!config || !config.geminiApiKey || !config.geminiApiKey.trim()) {
      return { success: false, error: 'Configura la tua API Key di Gemini nelle impostazioni per usare la voce!' };
    }

    try {
      const ai = new GoogleGenAI({ apiKey: config.geminiApiKey.trim() });
      const prompt = "Ascolta attentamente questo audio registrato in italiano. Trascrivi fedelmente e con la massima precisione tutte le parole pronunciate dall'utente. Restituisci ESCLUSIVAMENTE il testo trascritto, senza virgolette e senza alcuna spiegazione o preambolo.";

      let text = '';
      try {
        const resp = await ai.models.generateContent({
          model: 'gemini-3.5-flash',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: mimeType || 'audio/webm',
                    data: base64Audio
                  }
                },
                {
                  text: prompt
                }
              ]
            }
          ]
        });
        text = (typeof resp.text === 'function' ? resp.text() : resp.text || '').trim();
      } catch (fErr) {
        console.warn('Gemini 3.5 Flash transcription failed, falling back to flash-lite:', fErr.message);
        const resp2 = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: mimeType || 'audio/webm',
                    data: base64Audio
                  }
                },
                {
                  text: prompt
                }
              ]
            }
          ]
        });
        text = (typeof resp2.text === 'function' ? resp2.text() : resp2.text || '').trim();
      }
      return { success: true, text };
    } catch (err) {
      console.error('Audio transcription error:', err);
      return { success: false, error: 'Errore durante la trascrizione audio: ' + (err.message || err) };
    }
  }
}

// ==============================================================
// Helper Functions for Local NLU & Calendar Parsing
// ==============================================================
const DAYS_OF_WEEK = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const MONTH_NAMES = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const CALENDARS_LIST = [
  'MEP', 'Fumetto', 'Svago', 'Acquisti', 'Promemoria', 'Casa', 'Chiesa', 'Università', 'Lavoro', 'Calendario', 'D&D'
];

function isNotificationCapabilityQuestion(msg) {
  const lower = (msg || '').toLowerCase().trim();
  const hasCapWord = /(puoi|pu[oò]|sai|riesci|potresti|[eè]\s+possibile|in\s+grado\s+di|come\s+posso|come\s+si\s+fa|come\s+funziona)/i.test(lower);
  const hasNotifWord = /(notific|promemori|avvis)/i.test(lower);
  const hasTimeOrDelay = /(tra\s+\d|fra\s+\d|in\s+\d|alle\s+\d|ore\s+\d|domani|dopodomani|minut|second|prima\s+di|quando\s+inizia)/i.test(lower);
  const hasSpecificText = /(pillola|pausa|partita|forno|lezione|chiamare|studiare)/i.test(lower);

  return hasCapWord && hasNotifWord && !hasTimeOrDelay && !hasSpecificText;
}

function isWebCapabilityQuestion(msg) {
  const lower = (msg || '').toLowerCase().trim();
  const hasCapWord = /(possiamo|possibil|puoi|pu[oò]|sai|riesci|potresti|[eè]\s+possibile|in\s+grado\s+di|come\s+posso|hai\s+la\s+possibilit[aà]|hai\s+una\s+connessione|ti\s+puoi\s+connettere|posso\s+chiederti\s+di\s+cercare|sei\s+in\s+grado|far\s+sì|far\s+si|fare\s+in\s+modo)/i.test(lower);
  const hasWebWord = /(navig|online|internet|web|cercare\s+su\s+google|aprire\s+siti|browser|collegarti)/i.test(lower);
  return hasCapWord && hasWebWord;
}

function isLiveNewsRequest(msg) {
  const lower = (msg || '').toLowerCase().trim();
  return /(ultime\s+notizie|notizie\s+di\s+oggi|notizie\s+dall['\s]ansa|notizie\s+ansa|cosa\s+succede\s+nel\s+mondo|cosa\s+sta\s+succedendo|breaking\s+news|notizie\s+recenti|aggiornamenti\s+notizie|ultim['\s]ora)/i.test(lower);
}

function isWeatherRequest(msg) {
  const lower = (msg || '').toLowerCase().trim();
  return /(che\s+tempo\s+fa|previsioni\s+meteo|previsioni\s+del\s+tempo|com['\s]è\s+il\s+tempo|com['\s]è\s+il\s+meteo|piove\s+oggi|temperatura\s+a|gradi\s+a|meteo\s+a|meteo\s+per)/i.test(lower);
}

function extractWeatherCity(msg) {
  const lower = (msg || '').toLowerCase().trim();
  const match = lower.match(/\b(?:a|per|di|in)\s+([a-zàèéìòù]{3,})/i);
  if (match && !['oggi', 'domani', 'stasera', 'me', 'noi', 'casa', 'fuori', 'tempo'].includes(match[1].toLowerCase())) {
    return match[1];
  }
  const directMatch = lower.match(/\bmeteo\s+([a-zàèéìòù]{3,})/i);
  if (directMatch && !['oggi', 'domani', 'adesso'].includes(directMatch[1].toLowerCase())) {
    return directMatch[1];
  }
  return 'Roma';
}

function extractUrl(msg) {
  const match = (msg || '').match(/https?:\/\/[^\s<>"{}|\\^`]+|www\.[^\s<>"{}|\\^`]+/i);
  if (match) {
    let url = match[0];
    if (url.startsWith('www.')) url = 'https://' + url;
    return url;
  }
  return null;
}

function isUrlReadingRequest(msg) {
  const hasUrl = !!extractUrl(msg);
  const lower = (msg || '').toLowerCase();
  const hasReadWord = /(leggi|cosa\s+dice|riassumi|apri\s+e\s+leggi|guarda|controlla\s+il\s+link|cosa\s+c['\s]è\s+scritto)/i.test(lower);
  return hasUrl && (hasReadWord || msg.trim().startsWith('http'));
}

function isOpenUrlRequest(msg) {
  const lower = (msg || '').toLowerCase().trim();
  const hasOpenVerb = /^(?:eve[,\s]+)?(?:puoi\s+)?(?:apri|aprimi|naviga\s+su|vai\s+su|mostrami\s+il\s+sito|lancia)\s+/i.test(lower);
  const mentionsBrowser = /(nel\s+browser|su\s+chrome|su\s+safari|su\s+edge|online|il\s+sito)/i.test(lower);
  const mentionsKnownSite = /(repubblica|corriere|ansa|google|youtube|wikipedia|amazon|il\s*meteo|reddit|github)/i.test(lower);
  const hasExplicitUrl = !!extractUrl(msg);

  return hasOpenVerb && (mentionsBrowser || mentionsKnownSite || hasExplicitUrl);
}

function extractOpenUrlTarget(msg) {
  const explicit = extractUrl(msg);
  if (explicit) return { url: explicit, name: 'il link richiesto' };

  const lower = (msg || '').toLowerCase();
  if (lower.includes('repubblica')) return { url: 'https://www.repubblica.it', name: 'la Repubblica' };
  if (lower.includes('corriere')) return { url: 'https://www.corriere.it', name: 'il Corriere della Sera' };
  if (lower.includes('ansa')) return { url: 'https://www.ansa.it', name: "l'ANSA" };
  if (lower.includes('google')) return { url: 'https://www.google.it', name: 'Google' };
  if (lower.includes('youtube')) return { url: 'https://www.youtube.com', name: 'YouTube' };
  if (lower.includes('wikipedia')) return { url: 'https://it.wikipedia.org', name: 'Wikipedia' };
  if (lower.includes('amazon')) return { url: 'https://www.amazon.it', name: 'Amazon' };
  if (lower.includes('meteo')) return { url: 'https://www.ilmeteo.it', name: 'ilMeteo.it' };
  if (lower.includes('github')) return { url: 'https://github.com', name: 'GitHub' };

  const siteMatch = lower.match(/(?:apri|vai\s+su|mostrami)\s+(?:il\s+sito\s+(?:di|del|della|dei)?\s*)?([a-z0-9\-]+)/i);
  if (siteMatch && siteMatch[1]) {
    const raw = siteMatch[1].trim();
    if (raw.includes('.')) {
      return { url: 'https://' + raw, name: raw };
    }
    return { url: `https://www.google.com/search?q=${encodeURIComponent(raw)}`, name: raw };
  }

  return { url: 'https://www.google.it', name: 'Google' };
}

function isWebSearchRequest(msg) {
  const lower = (msg || '').toLowerCase().trim();
  if (/(cerca\s+online|cerca\s+sul\s+web|cerca\s+su\s+internet|cerca\s+su\s+google|fai\s+una\s+ricerca|trova\s+online|naviga\s+online\s+e\s+cerca|cercami\s+online)/i.test(lower)) {
    return true;
  }
  if (/(chi\s+ha\s+vinto|chi\s+è\s+attualmente|chi\s+è\s+il\s+presidente|chi\s+è\s+il\s+ministro|ultimi\s+risultati|risultato\s+della\s+partita|quando\s+esce\s+il\s+film|quando\s+esce\s+la\s+serie|recensione\s+di|trama\s+del\s+film)/i.test(lower)) {
    return true;
  }
  return false;
}

function extractSearchQuery(msg) {
  return msg
    .replace(/^(?:ciao\s+)?(?:eve[,\s]+)?(?:puoi\s+)?(?:per\s+favore\s+)?(?:cerca\s+online|cerca\s+sul\s+web|cerca\s+su\s+internet|cerca\s+su\s+google|fai\s+una\s+ricerca\s+su|trova\s+online|cercami\s+online|cerca)\s*/i, '')
    .replace(/^(?:chi\s+ha\s+vinto|quando\s+esce|chi\s+è|cosa\s+significa|spiegami|trova)\s*/i, '')
    .trim() || msg.trim();
}

function isCapabilityQuestion(msg) {
  const lower = (msg || '').toLowerCase().trim();
  const hasCapWord = /(puoi|pu[oò]|sai|riesci|potresti|[eè]\s+possibile|in\s+grado\s+di|come\s+posso|come\s+si\s+fa)/i.test(lower);
  const hasCalWord = /(calendari|calednari|clendari|icloud)/i.test(lower);
  const hasAddWord = /(aggiung|aggiugn|mett|inser|fiss|crea|segn)/i.test(lower);
  const hasTimeOrDate = /(alle\s+\d|ore\s+\d|dalle\s+\d|domani|dopodomani|stasera|luned|marted|mercoled|gioved|venerd|sabato|domenica)/i.test(lower);

  // Se chiede se EVE può aggiungere al calendario ma senza indicare orario o evento specifico
  return hasCapWord && hasCalWord && hasAddWord && !hasTimeOrDate;
}

function isDeleteCapabilityQuestion(msg) {
  const lower = (msg || '').toLowerCase().trim();
  const hasCapWord = /(puoi|pu[oò]|sai|riesci|potresti|[eè]\s+possibile|in\s+grado\s+di|come\s+posso|come\s+si\s+fa)/i.test(lower);
  const hasCalWord = /(calendari|calednari|clendari|icloud)/i.test(lower);
  const hasDelWord = /(elimin|cancell|rimuov|toglier|togli|annull|disdir)/i.test(lower);
  const hasSpecificTitle = /(dentista|esame|d&d|riunione|visita|cinema|partita|cena|pranzo|pizza|lezione|studio|spesa)/i.test(lower);

  return hasCapWord && hasCalWord && hasDelWord && !hasSpecificTitle;
}

function parseLocalDeleteIntent(msg, refDate = new Date()) {
  const lower = (msg || '').toLowerCase().trim();
  const hasDelWord = /(elimina|eliminami|cancella|cancellami|rimuovi|rimuovimi|togli|toglimi|canc|delete|disdici|annulla)/i.test(lower);

  if (!hasDelWord) return null;

  // Calendario se specificato
  let detectedCal = '';
  const activeCals = getConfiguredCalendars();
  for (const c of activeCals) {
    if (lower.includes(c.toLowerCase()) || (c === 'Università' && (lower.includes('universita') || lower.includes('università')))) {
      detectedCal = c;
      break;
    }
  }

  // Data se specificata
  let targetDate = null;
  if (lower.includes('dopodomani') || lower.includes('dopo domani')) {
    const d = new Date(refDate);
    d.setDate(d.getDate() + 2);
    targetDate = d.toISOString().split('T')[0];
  } else if (lower.includes('domattina') || lower.includes('domani')) {
    const d = new Date(refDate);
    d.setDate(d.getDate() + 1);
    targetDate = d.toISOString().split('T')[0];
  } else if (lower.includes('oggi') || lower.includes('stasera')) {
    targetDate = new Date(refDate).toISOString().split('T')[0];
  }

  let cleanTitle = msg
    .replace(/^(?:ciao\s+)?(?:eve[,\s]+)?(?:puoi\s+)?(?:per\s+favore\s+)?(?:vorrei\s+)?(?:elimina\w*|cancella\w*|rimuovi\w*|togli\w*|disdici\w*|annulla\w*)\s*/i, '')
    .replace(/^(?:anche\s+)?(?:questo|questa\s+cosa|quest['\s]impegno|quest['\s]evento)?\s*/i, '')
    .replace(/^(?:anche\s+)?(?:un['\s]|una\s+|uno\s+|il\s+|lo\s+|la\s+|l['\s])?(?:impegn\w*|imepgn\w*|event\w*|appuntament\w*)?\s*(?:che\s+|di\s+|per\s+|:\s*)?/i, '')
    .replace(/(?:sul|al|nel|su|in|per\s+il|dal)\s+(?:mio\s+)?calendario\s*(?:icloud)?\s*(?:di\s+|su\s+)?(?:universit[aà]|lavoro|d&d|svago|chiesa|mep|fumetto|casa|acquisti|promemoria|calendario)?/gi, '')
    .replace(/(?:sul\s+calendario|al\s+calendario|su\s+icloud|nel\s+calendario|dal\s+calendario)/gi, '')
    .replace(/(?:su\s+(?:universit[aà]|lavoro|d&d|svago|chiesa|mep|fumetto|casa|acquisti|promemoria))/gi, '')
    .replace(/(?:dopodomani|dopo domani|domani\s+sera|domani\s+pomeriggio|domani\s+mattina|domani|oggi\s+pomeriggio|oggi|questo pomeriggio|stasera)/gi, '')
    .replace(/(?:luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica)(?:\s+(?:prossim[oa]|sera|mattina|pomeriggio))?/gi, '')
    .replace(/[:\s\-\,\;\"\']+$/g, '')
    .replace(/^[:\s\-\,\;\"\']+/g, '')
    .replace(/(?:\s+(?:di|del|della|dello|dei|degli|per|a|da|in|su))\s*$/i, '')
    .trim();

  if (!cleanTitle || cleanTitle.length < 2) {
    return null;
  }

  cleanTitle = cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);

  return {
    calendar: detectedCal,
    summary: cleanTitle,
    date: targetDate
  };
}

function parseLocalUpdateLocationIntent(msg) {
  const lower = (msg || '').toLowerCase().trim();
  const hasUpdateWord = /(aggiung|mett|impost|cambi|aggiorn|inserisc)/i.test(lower);
  const hasLocWord = /(luogo|indirizzo|punto\s+sulla\s+mappa|posizione|via|piazza|mapp)/i.test(lower);

  if (!hasUpdateWord || !hasLocWord) return null;

  // Check for Agenda specific phrases first
  if (lower.includes('mess') && (lower.includes('arenella') || lower.includes('soccorso'))) {
    summary = 'Messa';
    location = "Parrocchia Santa Maria del Soccorso all'Arenella";
  } else if (lower.includes('gruppo') && (lower.includes('arturo rocco') || lower.includes('rocco 1'))) {
    summary = 'Gruppo';
    location = 'Via Arturo Rocco 1';
  } else {
    // Pattern 2: "per il gruppo Via Arturo Rocco 1" o "mentre per [evento] [luogo]"
    const match2 = msg.match(/(?:mentre\s+)?(?:per\s+|di\s+)(?:il\s+|la\s+|le\s+|l['\s])?([^,]+?)\s+(?:in\s+|a\s+|presso\s+)?(via\s+[A-Za-z0-9\s]+|piazza\s+[A-Za-z0-9\s]+|corso\s+[A-Za-z0-9\s]+|parrocchia\s+[A-Za-z0-9\s']+)/i);
    // Pattern 1: "aggiungi/metti come luogo di/del [evento] [luogo]"
    const match1 = msg.match(/(?:aggiung\w*|mett\w*|impost\w*|cambi\w*|aggiorn\w*|inserisc\w*)\s+(?:anche\s+)?(?:come\s+)?(?:il\s+)?(?:luogo|indirizzo|posizione|punto\s+sulla\s+mappa)?\s*(?:di|del|della|delle|dei|degli|per)?\s+([^,]+?)\s+(?:la|in|a|presso)?\s+([A-Z0-9\u00C0-\u017F][^,]+)/i);

    if (match2) {
      summary = match2[1].trim();
      location = match2[2].trim();
    } else if (match1) {
      summary = match1[1].trim();
      location = match1[2].trim();
    }
  }

  if (!summary || !location) return null;

  summary = summary.replace(/^(?:tutte\s+le\s+|tutti\s+i\s+|il\s+|la\s+|l['\s]|le\s+|i\s+)/i, '').trim();

  let detectedCal = '';
  const activeCals = getConfiguredCalendars();
  for (const c of activeCals) {
    if (lower.includes(c.toLowerCase())) {
      detectedCal = c;
      break;
    }
  }
  if (!detectedCal) {
    if (/(mess|chies|don|catechism|gruppo)/i.test(summary)) detectedCal = 'Chiesa';
  }

  return {
    calendar: detectedCal,
    summary,
    location
  };
}

function isGenericAddRequest(msg) {
  const lower = (msg || '').toLowerCase().trim();
  const hasTimeOrDate = /(alle\s+\d|ore\s+\d|dalle\s+\d|domani|dopodomani|stasera|luned|marted|mercoled|gioved|venerd|sabato|domenica|\d{1,2}:\d{2})/i.test(lower);
  const hasSpecificTitle = /(dentista|esame|d&d|riunione|visita|cinema|partita|cena|pranzo|pizza|lezione|studio|spesa)/i.test(lower);

  if (hasTimeOrDate || hasSpecificTitle) return false;

  const isGeneric = /^(?:eve[,\s]+)?(?:puoi\s+)?(?:aggiung\w*|aggiugn\w*|mett\w*|segn\w*|inserisc\w*|cre\w*)\s*(?:anche\s+)?(?:questo|questa\s+cosa|un['\s]|una\s+|uno\s+|l['\s])?(?:impegn\w*|imepgn\w*|event\w*|appuntament\w*)?\s*(?:al|sul|nel)?\s*(?:mio\s+)?(?:calendari\w*|icloud)?$/i.test(lower);

  return isGeneric;
}

function parseLocalCalendarIntent(msg, refDate = new Date()) {
  const lower = (msg || '').toLowerCase().trim();

  // 1. Verifica intenzione
  const hasAddVerb = /(aggiung|aggiugn|segn|mett|inserisc|inserir|fiss|programm|cre|impost|annot|registr|ricord|promemori|schedul)/i.test(lower);
  const hasCalNoun = /(calendari|calednari|clendari|icloud|impegn|imepgn|inpegn|event|appuntament|apuntament|uscit|promemori)/i.test(lower);
  const hasActionPhrase = /(ho\s+un[a']?\s+(?:impegn|event|appuntament|uscit|visit|lezi|esame|partit|cen|pranz|riunion)|visita\s+medic|dentista)/i.test(lower);

  if (!hasAddVerb && !hasCalNoun && !hasActionPhrase) {
    return null;
  }

  // 2. Identificazione del Calendario
  let detectedCal = 'Calendario';
  const activeCals = getConfiguredCalendars();
  const calExplicit = lower.match(/(?:sul|al|nel|su|in|per\s+il)\s+(?:mio\s+)?calendario\s*(?:icloud)?\s*(?:di\s+|su\s+)?([a-zàèéìòù&]+)/i);
  if (calExplicit) {
    const rawCal = calExplicit[1].toLowerCase();
    for (const c of activeCals) {
      if (c.toLowerCase() === rawCal || (c === 'Università' && (rawCal === 'universita' || rawCal === 'università'))) {
        detectedCal = c;
        break;
      }
    }
  }

  if (detectedCal === 'Calendario') {
    if (/(universit|facolt|esame|esami|lezion|studio|diritto|prof|ricevimento|corso)/i.test(lower)) {
      detectedCal = 'Università';
    } else if (/(lavor|ufficio|turno|collegh|capo|stipendio|riunion)/i.test(lower)) {
      detectedCal = 'Lavoro';
    } else if (/(d&d|dnd|sessione|campagna|master|ruolo|gdr)/i.test(lower)) {
      detectedCal = 'D&D';
    } else if (/(svag|uscit|amic|cen[ae]|pranz|pizz|birr|cinem|film|bar|aperitiv|fest|relax|calcett|concerto)/i.test(lower)) {
      detectedCal = 'Svago';
    } else if (/(chies|mess|parrocchi|catechism|preghier|don|sacerdote)/i.test(lower)) {
      detectedCal = 'Chiesa';
    } else if (/(fumett|disegn|tavol|manga|sceneggiatur)/i.test(lower)) {
      detectedCal = 'Fumetto';
    } else if (/\bmep\b/i.test(lower)) {
      detectedCal = 'MEP';
    } else if (/(acquist|spes[ae]|supermercat|comper|shopping|comprare|conad|coop)/i.test(lower)) {
      detectedCal = 'Acquisti';
    } else if (/(cas[ae]|bollett|idraulic|elettricist|pulizi|condomini)/i.test(lower)) {
      detectedCal = 'Casa';
    } else if (/(promemori)/i.test(lower)) {
      detectedCal = 'Promemoria';
    }
  }

  // 3. Calcolo Data
  let targetDate = new Date(refDate);
  let dayName = 'oggi';

  if (lower.includes('dopodomani') || lower.includes('dopo domani')) {
    targetDate.setDate(targetDate.getDate() + 2);
    dayName = 'dopodomani';
  } else if (lower.includes('domattina') || lower.includes('domani')) {
    targetDate.setDate(targetDate.getDate() + 1);
    dayName = 'domani';
  } else if (lower.includes('oggi') || lower.includes('stasera') || lower.includes('questo pomeriggio')) {
    dayName = 'oggi';
  } else {
    // Giorni della settimana
    let matchedDay = false;
    for (let i = 0; i < 7; i++) {
      const dName = DAYS_OF_WEEK[i];
      const dWithoutAccent = dName.replace('ì', 'i');
      if (lower.includes(dName) || lower.includes(dWithoutAccent)) {
        const curDay = targetDate.getDay();
        let diff = i - curDay;
        if (diff <= 0) diff += 7;
        targetDate.setDate(targetDate.getDate() + diff);
        dayName = dName;
        matchedDay = true;
        break;
      }
    }

    if (!matchedDay) {
      // Giorno del mese (es. "il 15 ottobre", "il 4")
      const dateMatch = lower.match(/(?:il\s+)?(\d{1,2})(?:\s+(?:di\s+)?([a-z]+))?/i);
      if (dateMatch && parseInt(dateMatch[1]) <= 31) {
        const dNum = parseInt(dateMatch[1]);
        const mStr = (dateMatch[2] || '').toLowerCase();
        let mIdx = targetDate.getMonth();
        if (mStr) {
          const foundM = MONTH_NAMES.findIndex(m => m.startsWith(mStr));
          if (foundM !== -1) mIdx = foundM;
        }
        targetDate.setDate(dNum);
        targetDate.setMonth(mIdx);
        dayName = `${dNum} ${MONTH_NAMES[mIdx]}`;
      }
    }
  }

  // 4. Calcolo Orario
  let startHour = 10;
  let startMin = 0;
  let endHour = null;
  let endMin = 0;

  // Dalle ... alle ...
  const dalleAlle = lower.match(/dalle\s+(\d{1,2})(?:[:\.](\d{2}))?\s+alle\s+(\d{1,2})(?:[:\.](\d{2}))?/i);
  if (dalleAlle) {
    startHour = parseInt(dalleAlle[1]);
    startMin = dalleAlle[2] ? parseInt(dalleAlle[2]) : 0;
    endHour = parseInt(dalleAlle[3]);
    endMin = dalleAlle[4] ? parseInt(dalleAlle[4]) : 0;
  } else {
    // Alle HH[:MM]
    const alleMatch = lower.match(/(?:alle|ore|h)\s+(\d{1,2})(?:[:\.](\d{2}))?/i);
    if (alleMatch) {
      startHour = parseInt(alleMatch[1]);
      startMin = alleMatch[2] ? parseInt(alleMatch[2]) : 0;
      if (/(?:di sera|della sera|stasera|del pomeriggio|pm)/i.test(lower) && startHour < 12) {
        startHour += 12;
      }
    } else if (/\ba mezzogiorno\b/i.test(lower)) {
      startHour = 12;
      startMin = 0;
    } else if (/\ba mezzanotte\b/i.test(lower)) {
      startHour = 0;
      startMin = 0;
    } else if (/\ba pranzo\b/i.test(lower)) {
      startHour = 13;
      startMin = 0;
    } else if (/\ba cena\b/i.test(lower) || lower.includes('stasera')) {
      startHour = 20;
      startMin = 30;
    } else if (lower.includes('domattina') || lower.includes('stamattina')) {
      startHour = 9;
      startMin = 0;
    } else if (lower.includes('pomeriggio')) {
      startHour = 16;
      startMin = 0;
    }
  }

  // Mezz'ora testuale: "e mezza"
  if (/e mezz[ao]/i.test(lower) && startMin === 0) {
    startMin = 30;
  } else if (/e un quarto/i.test(lower) && startMin === 0) {
    startMin = 15;
  }

  if (endHour === null) {
    endHour = (startHour + 1) % 24;
    endMin = startMin;
  }

  const startDate = new Date(targetDate);
  startDate.setHours(startHour, startMin, 0, 0);

  const endDate = new Date(targetDate);
  endDate.setHours(endHour, endMin, 0, 0);

  // 5. Estrazione pulita del Titolo / Summary
  let cleanTitle = msg
    .replace(/^(?:ciao\s+)?(?:eve[,\s]+)?(?:puoi\s+)?(?:per\s+favore\s+)?(?:vorrei\s+)?(?:aggiung\w*|aggiugn\w*|segn\w*|mett\w*|inserisc\w*|inserir\w*|fiss\w*|programm\w*|cre\w*|impost\w*|annot\w*|registr\w*|ricordami(?:\s+di)?|promemoria(?:\s+per)?)\s*/i, '')
    .replace(/^(?:anche\s+)?(?:questo|questa\s+cosa|quest['\s]impegno|quest['\s]evento)?\s*/i, '')
    .replace(/^(?:anche\s+)?(?:un['\s]|una\s+|uno\s+|il\s+|lo\s+|la\s+|l['\s])?(?:impegn\w*|imepgn\w*|event\w*|appuntament\w*|apuntament\w*|promemori\w*)\s*(?:che\s+|di\s+|per\s+|:\s*)?/i, '')
    .replace(/(?:sul|al|nel|su|in|per\s+il)\s+(?:mio\s+)?calendario\s*(?:icloud)?\s*(?:di\s+|su\s+)?(?:universit[aà]|lavoro|d&d|svago|chiesa|mep|fumetto|casa|acquisti|promemoria|calendario)?/gi, '')
    .replace(/(?:sul\s+calendario|al\s+calendario|su\s+icloud|nel\s+calendario)/gi, '')
    .replace(/(?:su\s+(?:universit[aà]|lavoro|d&d|svago|chiesa|mep|fumetto|casa|acquisti|promemoria))/gi, '')
    .replace(/^(?:anche\s+)?(?:questo|questa\s+cosa)?\s*(?:che\s+|di\s+|:\s*)?/i, '')
    .replace(/(?:dalle\s+\d{1,2}(?:[:\.]\d{2})?\s+alle\s+\d{1,2}(?:[:\.]\d{2})?)/gi, '')
    .replace(/(?:(?:alle|ore|h)\s+\d{1,2}(?:[:\.]\d{2})?(?:\s+(?:di sera|di mattina|del pomeriggio))?)/gi, '')
    .replace(/\b(?:a mezzogiorno|a mezzanotte|a pranzo|a cena)\b/gi, '')
    .replace(/\b(?:stasera|domattina|stamattina)\b/gi, '')
    .replace(/(?:dopodomani|dopo domani|domani\s+sera|domani\s+pomeriggio|domani\s+mattina|domani|oggi\s+pomeriggio|oggi|questo pomeriggio)/gi, '')
    .replace(/(?:luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica)(?:\s+(?:prossim[oa]|sera|mattina|pomeriggio))?/gi, '')
    .replace(/^(?:che\s+)?(?:ho\s+un[a']?\s+|ho\s+la\s+|ho\s+il\s+|ho\s+)/i, '')
    .replace(/^(?:per\s+|di\s+|a\s+|in\s+|che\s+)/i, '')
    .replace(/^(?:un['\s]|una\s+|uno\s+|il\s+|lo\s+|la\s+|l['\s])/i, '')
    .replace(/[:\s\-\,\;\"\']+$/g, '')
    .replace(/^[:\s\-\,\;\"\']+/g, '')
    .trim();

  if (!cleanTitle || cleanTitle.length < 2) {
    if (detectedCal === 'Svago') cleanTitle = 'Uscita / Svago';
    else if (detectedCal === 'Università') cleanTitle = 'Impegno Studio / Università';
    else if (detectedCal === 'D&D') cleanTitle = 'Sessione D&D';
    else if (detectedCal === 'Lavoro') cleanTitle = 'Turno Lavoro';
    else cleanTitle = 'Nuovo Impegno';
  }

  if (cleanTitle.toLowerCase() === 'd&d' || cleanTitle.toLowerCase() === 'dnd') {
    cleanTitle = 'Sessione D&D';
  }

  cleanTitle = cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);
  const startFormatted = `${String(startHour).padStart(2, '0')}:${String(startMin).padStart(2, '0')}`;

  return {
    calendar: detectedCal,
    summary: cleanTitle,
    startDate: startDate.toISOString(),
    endDate: endDate.toISOString(),
    dayName,
    startFormatted
  };
}

function isScheduleCapabilityQuestion(msg) {
  const m = msg.toLowerCase();
  return (
    /(?:puoi|sai|riesci a|è possibile|posso|come faccio a).*(?:modificare|cambiare|aggiornare|gestire|toccare).*(?:programma|scaletta)/i.test(m) ||
    /(?:come posso|posso).*(?:modificare|cambiare|aggiungere a).*(?:programma|scaletta)/i.test(m) ||
    /il programma della giornata.*(?:è|si può).*(?:modificabile|cambiare)/i.test(m)
  );
}

function parseScheduleIntent(msg, currentSchedule = [], userName = 'Utente') {
  const m = msg.toLowerCase().trim();

  // 1. Rigenera / ricalcola la scaletta
  if (/(?:rigenera|ricalcola|ripristina|ricrea|aggiorna)\s+(?:la\s+scaletta|il\s+programma)/i.test(m)) {
    return {
      type: 'REGENERATE_SCHEDULE',
      replyText: `Ho ricalcolato e aggiornato il programma della giornata in base ai tuoi orari e agli impegni di oggi!`,
      action: 'REGENERATE_SCHEDULE',
      actionData: {}
    };
  }

  // 2. Segna come completato / fatto
  if (/(?:segna|spunta|imposta|metti|ho finito|finito)\s+(?:lo\s+|la\s+|il\s+|l['\s])?([a-zA-Zàèéìòù\s]+?)\s+(?:come\s+)?(?:fatto|completat[oa]|finit[oa]|conclus[oa])/i.test(m) ||
      /(?:ho finito|completat[oa])\s+(?:lo\s+|la\s+|il\s+|l['\s])?([a-zA-Zàèéìòù\s]+?)(?:\s+nel\s+programma|\s+nella\s+scaletta|\s+di\s+oggi)?$/i.test(m)) {
    const match = m.match(/(?:segna|spunta|imposta|metti)\s+(?:lo\s+|la\s+|il\s+|l['\s])?([a-zA-Zàèéìòù\s]+?)\s+(?:come\s+)?(?:fatto|completat[oa]|finit[oa]|conclus[oa])/i) ||
                  m.match(/(?:ho finito|completat[oa])\s+(?:lo\s+|la\s+|il\s+|l['\s])?([a-zA-Zàèéìòù\s]+?)(?:\s+nel\s+programma|\s+nella\s+scaletta|\s+di\s+oggi)?$/i);
    const query = match ? match[1].trim() : '';
    if (query && !['tutto', 'niente'].includes(query)) {
      return {
        type: 'COMPLETE_SCHEDULE_ITEM',
        replyText: `Ottimo lavoro, ${userName}! Ho segnato "${query}" come completato nel programma della giornata.`,
        action: 'COMPLETE_SCHEDULE_ITEM',
        actionData: { query }
      };
    }
  }

  // 3. Sposta / anticipa / posticipa attività
  if (/(?:sposta|anticipa|posticipa|cambia l'orario di)\s+(?:lo\s+|la\s+|il\s+|l['\s])?([a-zA-Zàèéìòù\s]+?)\s+(?:alle|dalle|a)\s+(\d{1,2}(?:[:\.]\d{2})?)/i.test(m)) {
    const match = m.match(/(?:sposta|anticipa|posticipa|cambia l'orario di)\s+(?:lo\s+|la\s+|il\s+|l['\s])?([a-zA-Zàèéìòù\s]+?)\s+(?:alle|dalle|a)\s+(\d{1,2}(?:[:\.]\d{2})?)/i);
    const query = match[1].trim();
    let timeStr = match[2].replace('.', ':');
    if (!timeStr.includes(':')) timeStr = `${timeStr.padStart(2, '0')}:00`;
    else {
      const parts = timeStr.split(':');
      timeStr = `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
    }
    return {
      type: 'UPDATE_SCHEDULE_ITEM',
      replyText: `Ho spostato "${query}" alle ${timeStr} nel tuo programma della giornata!`,
      action: 'UPDATE_SCHEDULE_ITEM',
      actionData: { query, time: timeStr }
    };
  }

  // 4. Elimina / togli / rimuovi dal programma
  if (/(?:elimina|togli|rimuovi|cancella)\s+(?:lo\s+|la\s+|il\s+|l['\s])?([a-zA-Zàèéìòù\s]+?)\s+(?:dal\s+programma|dalla\s+scaletta)/i.test(m) ||
      /(?:dal\s+programma|dalla\s+scaletta)\s+(?:elimina|togli|rimuovi|cancella)\s+(?:lo\s+|la\s+|il\s+|l['\s])?([a-zA-Zàèéìòù\s]+)/i.test(m)) {
    const match = m.match(/(?:elimina|togli|rimuovi|cancella)\s+(?:lo\s+|la\s+|il\s+|l['\s])?([a-zA-Zàèéìòù\s]+?)\s+(?:dal\s+programma|dalla\s+scaletta)/i) ||
                  m.match(/(?:dal\s+programma|dalla\s+scaletta)\s+(?:elimina|togli|rimuovi|cancella)\s+(?:lo\s+|la\s+|il\s+|l['\s])?([a-zA-Zàèéìòù\s]+)/i);
    const query = match ? match[1].trim() : '';
    if (query) {
      return {
        type: 'DELETE_SCHEDULE_ITEM',
        replyText: `Ho rimosso "${query}" dal programma di oggi!`,
        action: 'DELETE_SCHEDULE_ITEM',
        actionData: { query }
      };
    }
  }

  // 5. Aggiungi attività al programma / scaletta
  if (/(?:aggiungi|metti|inserisci|fissa|programma)\s+(?:nel\s+programma|nella\s+scaletta|al\s+programma)\s+(.+)/i.test(m) ||
      /(?:aggiungi|metti|inserisci|fissa|programma)\s+(.+?)\s+(?:nel\s+programma|nella\s+scaletta|al\s+programma)/i.test(m)) {
    const match = m.match(/(?:aggiungi|metti|inserisci|fissa|programma)\s+(?:nel\s+programma|nella\s+scaletta|al\s+programma)\s+(.+)/i) ||
                  m.match(/(?:aggiungi|metti|inserisci|fissa|programma)\s+(.+?)\s+(?:nel\s+programma|nella\s+scaletta|al\s+programma)/i);
    let rest = match ? match[1].trim() : '';

    // Estrai orario se presente
    let time = '15:00 - 16:00';
    const timeMatch = rest.match(/(?:dalle\s+(\d{1,2}(?:[:\.]\d{2})?)\s+alle\s+(\d{1,2}(?:[:\.]\d{2})?)|(?:alle|ore|h)\s+(\d{1,2}(?:[:\.]\d{2})?))/i);
    if (timeMatch) {
      if (timeMatch[1] && timeMatch[2]) {
        let t1 = timeMatch[1].replace('.', ':');
        let t2 = timeMatch[2].replace('.', ':');
        if (!t1.includes(':')) t1 += ':00';
        if (!t2.includes(':')) t2 += ':00';
        time = `${t1} - ${t2}`;
      } else if (timeMatch[3]) {
        let t1 = timeMatch[3].replace('.', ':');
        if (!t1.includes(':')) t1 += ':00';
        const h = parseInt(t1.split(':')[0], 10);
        const nextH = String((h + 1) % 24).padStart(2, '0');
        time = `${t1} - ${nextH}:00`;
      }
      rest = rest.replace(timeMatch[0], '').trim();
    }

    let title = rest
      .replace(/^(?:un['\s]|una\s+|uno\s+|il\s+|lo\s+|la\s+|l['\s])?(?:sessione\s+di\s+|momento\s+di\s+|pausa\s+)?/i, '')
      .replace(/^(?:di\s+|per\s+)/i, '')
      .trim();

    if (!title) title = 'Nuova Attività';
    title = title.charAt(0).toUpperCase() + title.slice(1);

    let tag = 'Attività';
    let category = 'custom';
    const lowerTitle = title.toLowerCase();
    if (lowerTitle.includes('studio') || lowerTitle.includes('esame') || lowerTitle.includes('appunt')) { tag = 'Studio'; category = 'study'; }
    else if (lowerTitle.includes('lettura') || lowerTitle.includes('libro')) { tag = 'Lettura'; category = 'reading'; }
    else if (lowerTitle.includes('gaming') || lowerTitle.includes('videogioco')) { tag = 'Gaming'; category = 'gaming'; }
    else if (lowerTitle.includes('sport') || lowerTitle.includes('allenamento') || lowerTitle.includes('palestra')) { tag = 'Sport'; category = 'sport'; }
    else if (lowerTitle.includes('pranzo') || lowerTitle.includes('cena')) { tag = 'Pasto'; category = 'meal'; }

    return {
      type: 'ADD_SCHEDULE_ITEM',
      replyText: `Ho inserito "${title}" alle ${time} nel tuo programma della giornata!`,
      action: 'ADD_SCHEDULE_ITEM',
      actionData: {
        time,
        title,
        tag,
        category,
        description: ''
      }
    };
  }

  // 6. Domanda sul programma di oggi
  if (/(?:qual\s+[eè]|mostrami|leggi|dimmi|cosa\s+ho\s+in)\s+(?:il\s+programma|la\s+scaletta|in\s+programma)\s*(?:di\s+oggi|della\s+giornata)?/i.test(m)) {
    if (!currentSchedule || currentSchedule.length === 0) {
      return {
        type: 'QUERY_SCHEDULE',
        replyText: `Al momento la scaletta della giornata non ha attività fissate. Puoi cliccare su "+ Attività" nella dashboard oppure dirmi cosa vuoi inserire!`,
        action: 'NONE'
      };
    }
    const lines = currentSchedule.map(s => `• ${s.time}: ${s.title} ${s.completed ? '(già completato)' : ''}`).join('\n');
    return {
      type: 'QUERY_SCHEDULE',
      replyText: `Ecco il tuo programma per oggi, ${userName}:\n${lines}`,
      action: 'NONE'
    };
  }

  return null;
}

module.exports = new AIService();

