/**
 * EVE Web Search & Online Browsing Service
 * Provides direct, independent internet access for EVE:
 * - Real-time web search (DuckDuckGo Lite + Wikipedia API)
 * - Live Italian news (ANSA RSS feeds)
 * - Real-time weather and forecasts (Open-Meteo Geocoding + Weather API)
 * - Direct webpage fetching & clean text extraction (Web Scraper / Reader)
 * - Smart Italian synthesis for when Gemini is rate-limited (429) or offline
 */

const WMO_CODES = {
  0: { desc: 'sereno', emoji: '☀️' },
  1: { desc: 'prevalentemente sereno', emoji: '🌤️' },
  2: { desc: 'parzialmente nuvoloso', emoji: '⛅' },
  3: { desc: 'coperto', emoji: '☁️' },
  45: { desc: 'nebbioso', emoji: '🌫️' },
  48: { desc: 'nebbia con brina', emoji: '🌫️' },
  51: { desc: 'pioggerella leggera', emoji: '🌦️' },
  53: { desc: 'pioggia debole', emoji: '🌦️' },
  55: { desc: 'pioviggine intensa', emoji: '🌧️' },
  61: { desc: 'pioggia debole', emoji: '🌧️' },
  63: { desc: 'pioggia moderata', emoji: '🌧️' },
  65: { desc: 'pioggia battente', emoji: '🌧️' },
  71: { desc: 'neve leggera', emoji: '❄️' },
  73: { desc: 'nevicata moderata', emoji: '❄️' },
  75: { desc: 'forte nevicata', emoji: '❄️' },
  80: { desc: 'rovesci sparsi', emoji: '🌦️' },
  81: { desc: 'rovesci moderati', emoji: '🌧️' },
  82: { desc: 'forti rovesci temporaleschi', emoji: '⛈️' },
  95: { desc: 'temporale', emoji: '⛈️' },
  96: { desc: 'temporale con grandine', emoji: '⛈️' }
};

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

class WebSearchService {
  /**
   * Search the web for a query using DuckDuckGo Lite with fallback to Wikipedia
   * @param {string} query
   * @param {object} options
   * @returns {Promise<{ query: string, results: Array<{ title: string, url: string, snippet: string }> }>}
   */
  async search(query, options = {}) {
    const cleanQuery = (query || '').trim();
    if (!cleanQuery) {
      return { query: '', results: [] };
    }

    const maxResults = options.limit || 5;
    let results = [];

    // 1. Try DuckDuckGo Lite (POST request)
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);

      const body = new URLSearchParams({ q: cleanQuery }).toString();
      const res = await fetch('https://lite.duckduckgo.com/lite/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': USER_AGENT,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        },
        body,
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const html = await res.text();
        const linkMatches = [...html.matchAll(/<a[^>]+href="([^"]+)"[^>]+class=['"]result-link['"][^>]*>([\s\S]*?)<\/a>/gi)];
        const snippetMatches = [...html.matchAll(/<td[^>]+class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi)];

        for (let i = 0; i < Math.min(linkMatches.length, maxResults); i++) {
          let rawUrl = linkMatches[i][1];
          // Handle duckduckgo redirect wrapper if present
          if (rawUrl.includes('uddg=')) {
            try {
              const u = new URL(rawUrl.startsWith('http') ? rawUrl : 'https://duckduckgo.com' + rawUrl);
              rawUrl = decodeURIComponent(u.searchParams.get('uddg'));
            } catch (e) {}
          }

          const title = linkMatches[i][2].replace(/<[^>]+>/g, '').trim();
          const snippet = snippetMatches[i] ? snippetMatches[i][1].replace(/<[^>]+>/g, '').trim() : '';

          if (title && rawUrl) {
            results.push({
              title,
              url: rawUrl,
              snippet
            });
          }
        }
      }
    } catch (ddgErr) {
      console.warn('[WebSearch] DuckDuckGo search error/timeout:', ddgErr.message);
    }

    // 2. If results are empty, try Bing Search with SafeSearch strict
    if (results.length === 0) {
      try {
        const bingResults = await this.searchBing(cleanQuery, maxResults);
        if (bingResults && bingResults.length > 0) {
          results = bingResults;
        }
      } catch (bErr) {
        console.warn('[WebSearch] Bing search fallback error:', bErr.message);
      }
    }

    // 3. If results are still empty, query Wikipedia Italian API for factual context
    if (results.length === 0) {
      try {
        const wikiRes = await this.searchWikipedia(cleanQuery);
        if (wikiRes && wikiRes.results && wikiRes.results.length > 0) {
          results = wikiRes.results;
        }
      } catch (wErr) {
        console.warn('[WebSearch] Wikipedia fallback error:', wErr.message);
      }
    }

    return {
      query: cleanQuery,
      results
    };
  }

  /**
   * Search Wikipedia in Italian for definitions and encyclopedic entries
   */
  async searchWikipedia(topic) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    try {
      const url = `https://it.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(topic)}&utf8=1&format=json`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'EveAssistant/1.0 (https://github.com/eve-assistant)' },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!res.ok) return { query: topic, results: [] };
      const data = await res.json();
      const searchItems = (data.query && data.query.search) || [];

      const results = [];
      for (const item of searchItems.slice(0, 3)) {
        // Try to get summary extract
        let snippet = item.snippet.replace(/<[^>]+>/g, '').trim();
        try {
          const sumRes = await fetch(`https://it.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(item.title)}`, {
            headers: { 'User-Agent': 'EveAssistant/1.0 (https://github.com/eve-assistant)' }
          });
          if (sumRes.ok) {
            const sumData = await sumRes.json();
            if (sumData.extract) {
              snippet = sumData.extract;
            }
          }
        } catch (e) {}

        results.push({
          title: `${item.title} - Wikipedia`,
          url: `https://it.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`,
          snippet
        });
      }

      return { query: topic, results };
    } catch (err) {
      clearTimeout(timeoutId);
      return { query: topic, results: [] };
    }
  }

  /**
   * Search Bing in Italian with SafeSearch strict
   */
  async searchBing(query, limit = 5) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    try {
      const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&setlang=it-IT&adlt=strict`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7'
        },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!res.ok) return [];
      const html = await res.text();
      const blocks = [...html.matchAll(/<li class="b_algo"[^>]*>([\s\S]*?)<\/li>/gi)];
      const results = [];

      for (const block of blocks.slice(0, limit)) {
        const titleMatch = /<h2[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block[1]);
        const snippetMatch = /<div class="b_caption"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i.exec(block[1]);
        if (titleMatch) {
          let directUrl = titleMatch[1];
          if (directUrl.includes('&u=')) {
            try {
              const uMatch = directUrl.match(/[?&]u=([a-zA-Z0-9_\-]+)/);
              if (uMatch && uMatch[1]) {
                let b64 = uMatch[1];
                if (b64.startsWith('a1')) b64 = b64.slice(2);
                directUrl = Buffer.from(b64, 'base64').toString('utf8');
              }
            } catch (e) {}
          }

          const title = titleMatch[2].replace(/<[^>]+>/g, '').replace(/&#\d+;/g, '').trim();
          const snippet = snippetMatch ? snippetMatch[1].replace(/<[^>]+>/g, '').replace(/&#\d+;/g, '').trim() : '';
          if (title && directUrl) {
            results.push({ title, url: directUrl, snippet });
          }
        }
      }
      return results;
    } catch (err) {
      clearTimeout(timeoutId);
      return [];
    }
  }

  /**
   * Fetch a web page and extract clean, readable text
   * @param {string} targetUrl
   * @param {number} maxLength
   */
  async fetchPage(targetUrl, maxLength = 4000) {
    let cleanUrl = (targetUrl || '').trim();
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      cleanUrl = 'https://' + cleanUrl;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    try {
      const res = await fetch(cleanUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!res.ok) {
        return {
          success: false,
          url: cleanUrl,
          error: `HTTP ${res.status}: ${res.statusText}`
        };
      }

      const html = await res.text();

      // Extract page title
      const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
      const title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, '').trim() : '';

      // Extract meta description
      const metaMatch = /<meta\b[^>]*name=['"]description['"][^>]*content=['"]([\s\S]*?)['"]/i.exec(html) ||
                        /<meta\b[^>]*property=['"]og:description['"][^>]*content=['"]([\s\S]*?)['"]/i.exec(html);
      const description = metaMatch ? metaMatch[1].trim() : '';

      // Extract paragraphs (<p>) first for high quality reading
      const pMatches = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)];
      const paragraphs = pMatches
        .map(m => m[1]
          .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
          .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\[\d+\]/g, '')
          .replace(/&nbsp;/g, ' ')
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .replace(/&#39;/g, "'")
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/[ \t]+/g, ' ')
          .trim()
        )
        .filter(p => p.length > 40);

      let text = '';
      if (paragraphs.length > 0) {
        text = paragraphs.join('\n\n');
      } else {
        // Fallback to stripping all tags
        text = html
          .replace(/<head[\s\S]*?<\/head>/gi, '')
          .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
          .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
          .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '')
          .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, '')
          .replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, '')
          .replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, '')
          .replace(/<aside\b[^<]*(?:(?!<\/aside>)<[^<]*)*<\/aside>/gi, '')
          .replace(/<!--[\s\S]*?-->/g, '')
          .replace(/<\/(p|div|h[1-6]|li|blockquote|tr)>/gi, '\n')
          .replace(/<br\s*[\/]?>/gi, '\n')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;/g, ' ')
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .replace(/&#39;/g, "'")
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/[ \t]+/g, ' ')
          .replace(/\n\s*\n+/g, '\n\n')
          .trim();
      }

      const truncated = text.length > maxLength ? text.slice(0, maxLength) + '...' : text;

      return {
        success: true,
        url: cleanUrl,
        title,
        description,
        content: truncated,
        totalLength: text.length
      };
    } catch (err) {
      clearTimeout(timeoutId);
      return {
        success: false,
        url: cleanUrl,
        error: err.name === 'AbortError' ? 'Timeout di caricamento della pagina' : err.message
      };
    }
  }

  /**
   * Get latest news headlines from ANSA RSS feed
   */
  async getLiveNews(category = 'topnews') {
    const feeds = {
      topnews: 'https://www.ansa.it/sito/notizie/topnews/topnews_rss.xml',
      cronaca: 'https://www.ansa.it/sito/notizie/cronaca/cronaca_rss.xml',
      mondo: 'https://www.ansa.it/sito/notizie/mondo/mondo_rss.xml',
      politica: 'https://www.ansa.it/sito/notizie/politica/politica_rss.xml',
      economia: 'https://www.ansa.it/sito/notizie/economia/economia_rss.xml'
    };

    const feedUrl = feeds[category] || feeds.topnews;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    try {
      const res = await fetch(feedUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!res.ok) return { success: false, news: [] };
      const xml = await res.text();

      const itemRegex = /<item>[\s\S]*?<title><!\[CDATA\[(.*?)\]\]><\/title>[\s\S]*?<description><!\[CDATA\[(.*?)\]\]><\/description>[\s\S]*?<link>(.*?)<\/link>(?:[\s\S]*?<pubDate>(.*?)<\/pubDate>)?/g;
      const news = [];
      let match;
      while ((match = itemRegex.exec(xml)) !== null && news.length < 8) {
        news.push({
          title: match[1].replace(/<[^>]+>/g, '').trim(),
          description: match[2].replace(/<[^>]+>/g, '').trim(),
          link: match[3].trim(),
          pubDate: match[4] ? match[4].trim() : ''
        });
      }

      return {
        success: true,
        source: 'ANSA',
        news
      };
    } catch (err) {
      clearTimeout(timeoutId);
      console.warn('[WebSearch] ANSA news fetch error:', err.message);
      return { success: false, news: [] };
    }
  }

  /**
   * Get real-time weather and forecast for any city via Open-Meteo
   */
  async getLiveWeather(city = 'Roma') {
    const cleanCity = (city || 'Roma').trim();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    try {
      // 1. Geocoding
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanCity)}&count=1&language=it&format=json`;
      const geoRes = await fetch(geoUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: controller.signal
      });
      if (!geoRes.ok) return { success: false, error: 'Città non trovata' };
      const geoData = await geoRes.json();

      if (!geoData.results || geoData.results.length === 0) {
        return { success: false, error: `Non ho trovato la località "${cleanCity}"` };
      }

      const place = geoData.results[0];
      const { latitude, longitude, name, country, admin1 } = place;

      // 2. Weather Forecast
      const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current_weather=true&daily=temperature_2m_max,temperature_2m_min,weathercode&timezone=auto`;
      const wRes = await fetch(weatherUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (!wRes.ok) return { success: false, error: 'Errore nel recupero meteo' };
      const wData = await wRes.json();

      const cur = wData.current_weather || {};
      const code = cur.weathercode ?? 0;
      const wmoInfo = WMO_CODES[code] || { desc: 'variabile', emoji: '⛅' };

      const tempCurrent = Math.round(cur.temperature);
      const windSpeed = Math.round(cur.windspeed);
      const maxTemp = wData.daily?.temperature_2m_max?.[0] != null ? Math.round(wData.daily.temperature_2m_max[0]) : null;
      const minTemp = wData.daily?.temperature_2m_min?.[0] != null ? Math.round(wData.daily.temperature_2m_min[0]) : null;

      let speech = `A ${name} attualmente ci sono ${tempCurrent} gradi con cielo ${wmoInfo.desc}.`;
      if (maxTemp != null && minTemp != null) {
        speech += ` La temperatura massima prevista per oggi è di ${maxTemp}°C e la minima di ${minTemp}°C.`;
      }

      return {
        success: true,
        city: name,
        region: admin1 || '',
        country: country || 'Italia',
        temperature: tempCurrent,
        weatherDescription: wmoInfo.desc,
        emoji: wmoInfo.emoji,
        windSpeed,
        maxTemp,
        minTemp,
        speech
      };
    } catch (err) {
      clearTimeout(timeoutId);
      console.warn('[WebSearch] Weather fetch error:', err.message);
      return { success: false, error: err.message };
    }
  }

  /**
   * Synthesize search results into a clean, natural conversational Italian reply
   * Used as high-reliability local fallback when Gemini is offline or rate-limited (429)
   */
  synthesizeLocalSearchResult({ query, results, userName = 'Utente' }) {
    if (!results || results.length === 0) {
      return {
        replyText: `Ho effettuato una ricerca online per "${query}", ma al momento non ho trovato risultati pertinenti. Puoi provare a specificare meglio la ricerca!`,
        action: 'NONE'
      };
    }

    const top = results[0];
    const topSnippet = top.snippet.replace(/\s+/g, ' ');

    let reply = `Ho cercato online per te! Ecco cosa ho trovato su **${top.title}**:\n\n${topSnippet}`;

    if (results.length > 1) {
      reply += `\n\n📌 **Altri risultati correlati:**\n`;
      for (let i = 1; i < Math.min(results.length, 4); i++) {
        reply += `• [${results[i].title}](${results[i].url})\n`;
      }
    }

    return {
      replyText: reply,
      action: 'NONE',
      results
    };
  }

  /**
   * Synthesize live news into natural conversational Italian reply
   */
  synthesizeLocalNews({ news, userName = 'Utente' }) {
    if (!news || news.length === 0) {
      return {
        replyText: `Ho provato a controllare le ultime notizie ANSA, ma non sono riuscita a caricarle in questo momento. Riprova tra poco!`,
        action: 'NONE'
      };
    }

    const topItems = news.slice(0, 4);
    let reply = `Ecco le principali notizie di oggi dall'ANSA, ${userName}:\n\n`;
    topItems.forEach((n, idx) => {
      reply += `${idx + 1}. **${n.title}**\n   ${n.description}\n`;
    });

    return {
      replyText: reply.trim(),
      action: 'NONE',
      news: topItems
    };
  }
}

module.exports = new WebSearchService();
