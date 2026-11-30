class PaymentsService {
  /**
   * Process installment list and calculate deadlines and urgency
   */
  processInstallments(installments = []) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return installments.map(item => {
      const dueDate = new Date(item.dueDate);
      dueDate.setHours(0, 0, 0, 0);

      const diffTime = dueDate.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      let urgency = 'normal'; // 'urgent' (<= 2 days), 'soon' (<= 7 days), 'normal' (> 7 days), 'expired' (< 0)
      let statusText = '';

      if (diffDays < 0) {
        urgency = 'expired';
        statusText = `Scaduto da ${Math.abs(diffDays)} giorni`;
      } else if (diffDays === 0) {
        urgency = 'urgent';
        statusText = 'In scadenza OGGI!';
      } else if (diffDays === 1) {
        urgency = 'urgent';
        statusText = 'In scadenza DOMANI!';
      } else if (diffDays <= 3) {
        urgency = 'urgent';
        statusText = `In scadenza tra ${diffDays} giorni`;
      } else if (diffDays <= 7) {
        urgency = 'soon';
        statusText = `Tra ${diffDays} giorni (questa settimana)`;
      } else {
        urgency = 'normal';
        statusText = `Tra ${diffDays} giorni`;
      }

      return {
        ...item,
        daysLeft: diffDays,
        urgency,
        statusText
      };
    }).sort((a, b) => a.daysLeft - b.daysLeft);
  }

  /**
   * Detects payments from email snippets
   */
  detectPaymentsFromEmails(emails = []) {
    const paymentKeywords = [
      { provider: 'Klarna', keywords: ['klarna', 'la tua rata klarna', 'addebito klarna'] },
      { provider: 'Scalapay', keywords: ['scalapay', 'prossima rata scalapay', 'pagamento scalapay'] },
      { provider: 'PayPal', keywords: ['paypal', 'paga in 3 rate', 'addebito paypal automatico'] }
    ];

    const detected = [];

    for (const email of emails) {
      const content = `${email.subject || ''} ${email.snippet || ''}`.toLowerCase();
      for (const p of paymentKeywords) {
        if (p.keywords.some(kw => content.includes(kw))) {
          detected.push({
            provider: p.provider,
            subject: email.subject,
            snippet: email.snippet,
            date: email.date
          });
          break;
        }
      }
    }

    return detected;
  }
}

module.exports = new PaymentsService();
