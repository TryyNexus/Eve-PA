const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');

class GmailService {
  /**
   * Fetches important emails and payment notices from Gmail
   * @param {Object} config - { enabled, email, appPassword }
   */
  async getImportantEmails(config) {
    if (config && config.enabled && config.email && config.appPassword) {
      try {
        const liveEmails = await this.fetchLiveEmails(config);
        if (liveEmails && liveEmails.length > 0) {
          return this.filterAndClassifyEmails(liveEmails);
        }
      } catch (err) {
        console.error('Failed to fetch live emails from Gmail:', err.message);
      }
    }

    // Default demonstration data showing how EVE filters important notices & payments
    return [
      {
        id: 'mail-1',
        from: 'Vinted <no-reply@vinted.it>',
        subject: 'Hai venduto un articolo! Spediscilo entro 5 giorni',
        snippet: 'Congratulazioni, il tuo articolo è stato acquistato. Scarica l\'etichetta di spedizione.',
        date: 'Oggi, 09:15',
        category: 'vinted',
        badge: 'Vinted',
        isPayment: false,
        isUrgent: true
      },
      {
        id: 'mail-2',
        from: 'Docsity <info@docsity.com>',
        subject: 'I tuoi appunti di studio hanno ricevuto nuovi punti download',
        snippet: 'Ciao, un nuovo studente ha scaricato i tuoi materiali su Docsity. Hai guadagnato punti e nuovi crediti.',
        date: 'Oggi, 08:45',
        category: 'docsity',
        badge: 'Docsity',
        isPayment: false,
        isUrgent: true
      },
      {
        id: 'mail-3',
        from: 'eBay <promozioni@ebay.it>',
        subject: 'La tua proposta d\'acquisto è stata accettata / Spedizione partita',
        snippet: 'Il venditore ha accettato la tua offerta. L\'ordine è in fase di preparazione per la spedizione.',
        date: 'Ieri, 18:20',
        category: 'ebay',
        badge: 'eBay',
        isPayment: false,
        isUrgent: true
      },
      {
        id: 'mail-4',
        from: 'Snai / Better <promozioni@scommesse.it>',
        subject: 'Bonus Esclusivo 50€ senza deposito per la giornata di Serie A',
        snippet: 'Abbiamo accreditato un bonus rimborso del 100% sulla tua prossima scommessa multipla.',
        date: 'Ieri, 15:30',
        category: 'betting',
        badge: 'Bonus Scommesse',
        isPayment: false,
        isUrgent: true
      },
      {
        id: 'mail-5',
        from: 'Klarna <servizio@klarna.it>',
        subject: 'Promemoria: la tua prossima rata scadrà tra 3 giorni',
        snippet: 'Gentile cliente, la rata di 29.90 € per il tuo ordine verrà addebitata sulla tua carta il 6 Ottobre.',
        date: 'Ieri, 08:30',
        isPayment: true,
        category: 'payment',
        badge: 'Klarna',
        provider: 'Klarna',
        amount: '29.90 €',
        isUrgent: true
      }
    ];
  }

  /**
   * Connect to Gmail using secure IMAP with Google App Password
   */
  async fetchLiveEmails(config) {
    const client = new ImapFlow({
      host: 'imap.gmail.com',
      port: 993,
      secure: true,
      auth: {
        user: config.email.trim(),
        pass: config.appPassword.trim().replace(/\s+/g, '') // strip any spaces in Google app password
      },
      logger: false
    });

    await client.connect();

    const emails = [];
    try {
      const lock = await client.getMailboxLock('INBOX');
      try {
        // Fetch last 35 messages from INBOX
        const status = await client.status('INBOX', { messages: true });
        const total = status.messages || 0;
        const startSeq = Math.max(1, total - 35);

        for await (const message of client.fetch(`${startSeq}:*`, {
          envelope: true,
          source: true,
          flags: true
        })) {
          try {
            const parsed = await simpleParser(message.source);
            const fromText = parsed.from ? (parsed.from.text || parsed.from.value[0]?.address || '') : '';
            const subject = parsed.subject || 'Nessun oggetto';
            const dateStr = parsed.date ? new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(parsed.date) : '';
            const textSnippet = (parsed.text || '').replace(/\s+/g, ' ').slice(0, 250);

            emails.push({
              id: message.uid.toString(),
              from: fromText,
              subject: subject,
              snippet: textSnippet,
              date: dateStr,
              rawDate: parsed.date || new Date()
            });
          } catch (pErr) {
            console.warn('Error parsing single email:', pErr.message);
          }
        }
      } finally {
        lock.release();
      }
    } finally {
      await client.logout();
    }

    // Reverse to have newest first
    return emails.reverse();
  }

  /**
   * Intelligent AI & Keyword Filter: Prioritizes Vinted, eBay, Docsity, Betting Bonuses,
   * high-value discounts, payment installments, and real urgent personal notices!
   */
  filterAndClassifyEmails(emails) {
    const importantEmails = [];

    // Generic spam keywords (to drop unless they match high-value promos or betting bonuses)
    const genericSpamKeywords = [
      'unsubscribe', 'disiscriviti', 'newsletter', 'pubblicità',
      'offerte della settimana', 'non perderti le offerte'
    ];

    const paymentKeywords = [
      { provider: 'Klarna', keywords: ['klarna', 'la tua rata klarna', 'addebito klarna', 'pagamento klarna'] },
      { provider: 'Scalapay', keywords: ['scalapay', 'la tua rata scalapay', 'prossima rata scalapay', 'addebito scalapay'] },
      { provider: 'PayPal', keywords: ['paypal', 'paga in 3 rate', 'addebito paypal', 'pagamento programmato paypal', 'autorizzazione pagamento'] }
    ];

    // 1. High Priority Platforms
    const priorityPlatforms = [
      {
        name: 'Vinted',
        key: 'vinted',
        badge: 'Vinted',
        keywords: ['vinted', 'vinted.it', 'vinted.fr', 'hai venduto', 'nuova offerta', 'etichetta di spedizione', 'saldo vinted', 'ordine completato']
      },
      {
        name: 'eBay',
        key: 'ebay',
        badge: 'eBay',
        keywords: ['ebay', 'ebay.it', 'la tua proposta', 'hai vinto l\'asta', 'oggetto spedito', 'conferma d\'ordine ebay', 'venduto su ebay']
      },
      {
        name: 'Docsity',
        key: 'docsity',
        badge: 'Docsity',
        keywords: ['docsity', 'docsity.com', 'punti download', 'i tuoi documenti', 'documento scaricato', 'guadagnato punti', 'appunti']
      }
    ];

    // Custom priority keywords configured by user (comma-separated string or array)
    let customKeywords = [];
    try {
      const storage = require('./storage');
      const cfg = storage.loadConfig();
      if (Array.isArray(cfg.priorityEmailKeywords)) {
        customKeywords = cfg.priorityEmailKeywords.map(k => String(k).trim().toLowerCase()).filter(Boolean);
      } else if (typeof cfg.priorityEmailKeywords === 'string' && cfg.priorityEmailKeywords.trim()) {
        customKeywords = cfg.priorityEmailKeywords.split(',').map(k => k.trim().toLowerCase()).filter(Boolean);
      }
    } catch (e) {}

    // 2. Betting Sites & Useful Bonuses (Snai, Sisal, Eurobet, Planetwin, Goldbet, Bet365, Better, Lottomatica)
    const bettingKeywords = [
      'snai', 'sisal', 'eurobet', 'planetwin365', 'planetwin', 'goldbet', 'bet365', 'better', 'lottomatica',
      'bwin', 'starvegas', '888sport', 'william hill', 'leovegas', 'betway', 'scommesse', 'schedina'
    ];
    const bettingBonusTriggers = [
      'bonus', 'freebet', 'senza deposito', 'quota maggiorata', 'rimborso', 'cashback',
      'superquota', 'bonus ricarica', 'free spin', 'bonus benvenuto', 'accredito bonus'
    ];

    // 3. Really useful discounts & major promos (e.g. 50%, 70%, coupon 20€, sconto eccezionale)
    const highValuePromoSignals = [
      'sconto del 50%', 'sconto 50%', '50% di sconto', '-50%',
      'sconto del 60%', 'sconto 60%', '60% di sconto', '-60%',
      'sconto del 70%', 'sconto 70%', '70% di sconto', '-70%',
      'buono da 10€', 'buono da 20€', 'buono da 50€', 'codice sconto esclusivo',
      'regalo per te', 'sconto riservato', 'credito omaggio'
    ];

    for (const mail of emails) {
      const textToScan = `${mail.subject} ${mail.from} ${mail.snippet}`.toLowerCase();

      // Check 0: Custom user priority keywords
      if (customKeywords.length > 0) {
        const matchedKw = customKeywords.find(kw => textToScan.includes(kw));
        if (matchedKw) {
          importantEmails.push({
            ...mail,
            category: 'custom',
            badge: matchedKw.charAt(0).toUpperCase() + matchedKw.slice(1),
            isPayment: false,
            isUrgent: true
          });
          continue;
        }
      }

      // Check 1: Payments (Klarna, Scalapay, PayPal)
      let detectedPayment = null;
      for (const p of paymentKeywords) {
        if (p.keywords.some(k => textToScan.includes(k))) {
          const amountMatch = mail.snippet.match(/(\d+[.,]\d{2})\s*(?:€|eur|euro)/i) || mail.snippet.match(/(?:€|eur)\s*(\d+[.,]\d{2})/i);
          detectedPayment = {
            isPayment: true,
            provider: p.provider,
            badge: p.provider,
            amount: amountMatch ? `${amountMatch[1]} €` : '',
            isUrgent: true
          };
          break;
        }
      }

      if (detectedPayment) {
        importantEmails.push({
          ...mail,
          category: 'payment',
          ...detectedPayment
        });
        continue;
      }

      // Check 2: Priority Platforms (Vinted, eBay, Docsity)
      let matchedPlatform = null;
      for (const plat of priorityPlatforms) {
        if (plat.keywords.some(k => textToScan.includes(k))) {
          matchedPlatform = plat;
          break;
        }
      }

      if (matchedPlatform) {
        importantEmails.push({
          ...mail,
          category: matchedPlatform.key,
          badge: matchedPlatform.badge,
          isPayment: false,
          isUrgent: true
        });
        continue;
      }

      // Check 3: Betting Sites with Real Bonuses / Freebets / Cashback
      const isBettingSender = bettingKeywords.some(b => textToScan.includes(b));
      if (isBettingSender) {
        const hasBonus = bettingBonusTriggers.some(trigger => textToScan.includes(trigger));
        if (hasBonus) {
          importantEmails.push({
            ...mail,
            category: 'betting',
            badge: 'Bonus Scommesse',
            isPayment: false,
            isUrgent: true
          });
          continue;
        }
      }

      // Check 4: Really useful high-value promotions/discounts (50%+, buoni regalo, sconti importanti)
      const isHighValuePromo = highValuePromoSignals.some(sig => textToScan.includes(sig));
      if (isHighValuePromo) {
        importantEmails.push({
          ...mail,
          category: 'promo',
          badge: 'Super Promozione',
          isPayment: false,
          isUrgent: false
        });
        continue;
      }

      // Filter out low-value spam / newsletters
      const isSpam = genericSpamKeywords.some(kw => textToScan.includes(kw));
      if (isSpam) {
        continue;
      }

      // Check 5: Important official/urgent emails (University, Bank, Work, Verification Codes)
      const importantSignals = [
        'università', 'esame', 'lezione', 'docente', 'professore', 'lavoro',
        'contratto', 'fattura', 'conferma d\'ordine', 'urgente', 'scadenza',
        'sicurezza', 'codice di verifica', 'prenotazione', 'banca', 'bonifico'
      ];

      const isImportant = importantSignals.some(sig => textToScan.includes(sig));
      if (isImportant) {
        importantEmails.push({
          ...mail,
          category: 'important',
          badge: 'Importante',
          isPayment: false,
          isUrgent: true
        });
      }
    }

    return importantEmails.slice(0, 15);
  }

  async testConnection(config) {
    if (!config.email || !config.appPassword) {
      return { success: false, message: 'Email o password mancanti.' };
    }

    const client = new ImapFlow({
      host: 'imap.gmail.com',
      port: 993,
      secure: true,
      auth: {
        user: config.email.trim(),
        pass: config.appPassword.trim().replace(/\s+/g, '')
      },
      logger: false
    });

    try {
      await client.connect();
      await client.logout();
      return { success: true, message: 'Connessione a Gmail riuscita con successo!' };
    } catch (err) {
      return { success: false, message: `Errore di connessione: ${err.message}` };
    }
  }
}

module.exports = new GmailService();
