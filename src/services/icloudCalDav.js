// iCloud CalDAV Service - Dynamic read/write & auto-discovery for Apple iCloud Calendar
const crypto = require('crypto');
const storage = require('./storage');

const BASE_HOST = 'https://caldav.icloud.com';

function getCalDavConfig() {
  const cfg = storage.loadConfig();
  const caldav = cfg.caldavSettings || {};
  const email = (caldav.email || '').trim();
  const appPassword = (caldav.appPassword || '').trim();
  const enabled = Boolean(caldav.enabled && email && appPassword);
  const auth = enabled ? Buffer.from(`${email}:${appPassword}`).toString('base64') : null;
  const calendars = (caldav.calendars && typeof caldav.calendars === 'object') ? caldav.calendars : {};
  const knownLocations = (caldav.knownLocations && typeof caldav.knownLocations === 'object') ? caldav.knownLocations : {};
  return {
    enabled,
    email,
    appPassword,
    auth,
    calendars,
    knownLocations,
    userCity: (cfg.userCity || 'Roma').trim(),
    userCountry: (cfg.userCountry || 'Italia').trim()
  };
}

function formatICalDate(d) {
  const dt = d instanceof Date ? d : new Date(d);
  return dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function normalizeCalendarName(inputName, calendarsMap = null) {
  const cals = calendarsMap || getCalDavConfig().calendars;
  const keys = Object.keys(cals);
  if (keys.length === 0) return inputName || 'Calendario';
  if (!inputName) {
    return keys.find(k => k.toLowerCase() === 'calendario' || k.toLowerCase() === 'calendar' || k.toLowerCase() === 'home') || keys[0];
  }
  const clean = inputName.trim().toLowerCase();
  for (const key of keys) {
    if (key.toLowerCase() === clean) return key;
  }
  for (const key of keys) {
    if (key.toLowerCase().includes(clean) || clean.includes(key.toLowerCase())) return key;
  }
  if (clean.includes('univ')) {
    const match = keys.find(k => k.toLowerCase().includes('univ'));
    if (match) return match;
  }
  if (clean.includes('lav')) {
    const match = keys.find(k => k.toLowerCase().includes('lav') || k.toLowerCase().includes('work'));
    if (match) return match;
  }
  if (clean.includes('svag') || clean.includes('uscit') || clean.includes('amic')) {
    const match = keys.find(k => k.toLowerCase().includes('svag') || k.toLowerCase().includes('person'));
    if (match) return match;
  }
  return keys.find(k => k.toLowerCase() === 'calendario' || k.toLowerCase() === 'calendar') || keys[0];
}

function extractXmlTagText(xml, tagNameRegex) {
  const re = new RegExp(`<(?:[a-z0-9_]+:)?${tagNameRegex}[^>]*>([\\s\\S]*?)<\\/(?:[a-z0-9_]+:)?${tagNameRegex}>`, 'i');
  const m = xml.match(re);
  return m ? m[1].trim() : '';
}

function normalizeCalDavHref(rawHref) {
  if (!rawHref) return '';
  let h = rawHref.trim();
  if (h.startsWith('http://') || h.startsWith('https://')) {
    try {
      const u = new URL(h);
      return { host: `${u.protocol}//${u.host}`, path: u.pathname };
    } catch (e) {}
  }
  return { host: BASE_HOST, path: h };
}

/**
 * Discovers all user calendars via standard CalDAV PROPFIND flow on Apple iCloud
 */
async function discoverCalendars({ email, appPassword }) {
  const cleanEmail = (email || '').trim();
  const cleanPass = (appPassword || '').trim();
  if (!cleanEmail || !cleanPass) {
    return { success: false, message: 'Inserisci email Apple ID e Password per le app.' };
  }
  const auth = Buffer.from(`${cleanEmail}:${cleanPass}`).toString('base64');

  try {
    // 1. Discover current-user-principal
    const propPrincipalBody = `<?xml version="1.0" encoding="utf-8" ?>
<D:propfind xmlns:D="DAV:">
  <D:prop>
    <D:current-user-principal/>
  </D:prop>
</D:propfind>`;

    const r1 = await fetch(`${BASE_HOST}/`, {
      method: 'PROPFIND',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Depth': '0',
        'Content-Type': 'application/xml; charset=utf-8'
      },
      body: propPrincipalBody
    });

    if (r1.status === 401 || r1.status === 403) {
      return { success: false, message: 'Credenziali iCloud non valide. Usa una Password specifica per app generata su appleid.apple.com.' };
    }
    if (r1.status !== 207 && !r1.ok) {
      return { success: false, message: `Errore iCloud CalDAV (${r1.status})` };
    }

    const xml1 = await r1.text();
    const principalBlock = extractXmlTagText(xml1, 'current-user-principal');
    const principalHref = extractXmlTagText(principalBlock || xml1, 'href');
    if (!principalHref) {
      return { success: false, message: 'Impossibile trovare il principal iCloud CalDAV.' };
    }
    const pTarget = normalizeCalDavHref(principalHref);

    // 2. Discover calendar-home-set
    const propHomeBody = `<?xml version="1.0" encoding="utf-8" ?>
<D:propfind xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:prop>
    <C:calendar-home-set/>
  </D:prop>
</D:propfind>`;

    const r2 = await fetch(`${pTarget.host}${pTarget.path}`, {
      method: 'PROPFIND',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Depth': '0',
        'Content-Type': 'application/xml; charset=utf-8'
      },
      body: propHomeBody
    });
    const xml2 = await r2.text();
    const homeBlock = extractXmlTagText(xml2, 'calendar-home-set');
    const homeHref = extractXmlTagText(homeBlock || xml2, 'href');
    if (!homeHref) {
      return { success: false, message: 'Impossibile trovare calendar-home-set su iCloud.' };
    }
    const hTarget = normalizeCalDavHref(homeHref);

    // 3. List all collections in calendar-home-set
    const propListBody = `<?xml version="1.0" encoding="utf-8" ?>
<D:propfind xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:prop>
    <D:displayname/>
    <D:resourcetype/>
    <C:supported-calendar-component-set/>
  </D:prop>
</D:propfind>`;

    const r3 = await fetch(`${hTarget.host}${hTarget.path}`, {
      method: 'PROPFIND',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Depth': '1',
        'Content-Type': 'application/xml; charset=utf-8'
      },
      body: propListBody
    });
    const xml3 = await r3.text();

    const calendars = {};
    const respRe = /<(?:[a-z0-9_]+:)?response>([\s\S]*?)<\/(?:[a-z0-9_]+:)?response>/gi;
    let match;
    while ((match = respRe.exec(xml3)) !== null) {
      const block = match[1];
      const href = extractXmlTagText(block, 'href');
      const displayName = extractXmlTagText(block, 'displayname');
      const resourceType = extractXmlTagText(block, 'resourcetype');
      const isCalendar = /<(?:[a-z0-9_]+:)?calendar\b/i.test(resourceType);
      const isInboxOrOutbox = /inbox|outbox|notification/i.test(href);
      const supportsVevent = !/supported-calendar-component-set/i.test(block) || /name="VEVENT"/i.test(block);

      if (isCalendar && !isInboxOrOutbox && supportsVevent && href) {
        const cleanName = (displayName || 'Calendario').trim();
        const norm = normalizeCalDavHref(href);
        calendars[cleanName] = norm.path;
      }
    }

    const names = Object.keys(calendars);
    if (names.length === 0) {
      return { success: false, message: 'Nessun calendario eventi trovato su questo account iCloud.' };
    }

    return {
      success: true,
      calendars,
      names,
      message: `Trovati ${names.length} calendari su iCloud: ${names.join(', ')}`
    };
  } catch (err) {
    return { success: false, message: `Errore connessione iCloud: ${err.message}` };
  }
}

/**
 * Resolves location name to fullAddress, title, and lat/lon coords (using user cache or OpenStreetMap)
 */
async function resolveLocationCoordinates(locationStr) {
  if (!locationStr || typeof locationStr !== 'string') return null;
  const clean = locationStr.trim().toLowerCase();
  const { knownLocations, userCity, userCountry } = getCalDavConfig();

  for (const [key, val] of Object.entries(knownLocations)) {
    if (clean.includes(key.toLowerCase())) {
      return val;
    }
  }

  try {
    const cityLower = userCity.toLowerCase();
    const countryLower = userCountry.toLowerCase();
    const query = (clean.includes(cityLower) || clean.includes(countryLower))
      ? locationStr
      : `${locationStr}, ${userCity}, ${userCountry}`;
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'EVE-Assistant/1.0 (AppleCalendar-Integration)' }
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        return {
          title: locationStr,
          fullAddress: data[0].display_name || locationStr,
          lat: parseFloat(data[0].lat),
          lon: parseFloat(data[0].lon)
        };
      }
    }
  } catch (err) {
    console.warn(`[CalDAV] Geocoding lookup failed for "${locationStr}":`, err.message);
  }

  return {
    title: locationStr,
    fullAddress: locationStr,
    lat: null,
    lon: null
  };
}

async function createEvent({ calendarName = 'Calendario', summary, startDate, endDate, description = '', location = '', lat = null, lon = null, appleMapPin = true }) {
  const cfg = getCalDavConfig();
  if (!cfg.enabled || !cfg.auth) {
    throw new Error('Sincronizzazione iCloud CalDAV non configurata. Vai in Impostazioni -> iCloud CalDAV per collegare il tuo account Apple.');
  }
  const normCal = normalizeCalendarName(calendarName, cfg.calendars);
  const calPath = cfg.calendars[normCal];
  if (!calPath) {
    throw new Error('Nessun calendario iCloud rilevato. Apri Impostazioni -> "Rileva i miei Calendari" prima di creare eventi.');
  }

  const uid = crypto.randomUUID();
  const dtStamp = formatICalDate(new Date());

  const startObj = new Date(startDate);
  let endObj = endDate ? new Date(endDate) : new Date(startObj.getTime() + 60 * 60 * 1000);
  if (isNaN(endObj.getTime())) {
    endObj = new Date(startObj.getTime() + 60 * 60 * 1000);
  }

  const dtStart = formatICalDate(startObj);
  const dtEnd = formatICalDate(endObj);

  let finalLocation = location;
  let finalLat = lat;
  let finalLon = lon;
  let locationTitle = location;

  if (location && (finalLat == null || finalLon == null) && appleMapPin) {
    const geo = await resolveLocationCoordinates(location);
    if (geo) {
      if (geo.fullAddress) finalLocation = geo.fullAddress;
      if (geo.title) locationTitle = geo.title;
      if (geo.lat != null && geo.lon != null) {
        finalLat = geo.lat;
        finalLon = geo.lon;
      }
    }
  }

  const escapedAddress = (finalLocation || '').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const escapedTitle = (locationTitle || finalLocation || '').replace(/"/g, "'");

  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EVE AI Assistant//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${summary}`,
    description ? `DESCRIPTION:${description}` : '',
    finalLocation ? `LOCATION:${escapedAddress}` : ''
  ];

  if (finalLat != null && finalLon != null) {
    icsLines.push(`GEO:${finalLat.toFixed(6)};${finalLon.toFixed(6)}`);
    icsLines.push(`X-APPLE-STRUCTURED-LOCATION;VALUE=URI;X-APPLE-REFERENCEFRAME=0;X-TITLE="${escapedTitle}":geo:${finalLat.toFixed(6)},${finalLon.toFixed(6)}`);
  }

  icsLines.push('END:VEVENT');
  icsLines.push('END:VCALENDAR');

  const icsData = icsLines.filter(Boolean).join('\r\n');

  const res = await fetch(`${BASE_HOST}${calPath}${uid}.ics`, {
    method: 'PUT',
    headers: {
      'Authorization': `Basic ${cfg.auth}`,
      'Content-Type': 'text/calendar; charset=utf-8'
    },
    body: icsData
  });

  if (res.status === 201 || res.status === 200 || res.status === 204) {
    return {
      success: true,
      uid,
      summary,
      calendar: normCal,
      startDate: startObj.toISOString(),
      endDate: endObj.toISOString(),
      location: finalLocation,
      lat: finalLat,
      lon: finalLon
    };
  } else {
    const errText = await res.text();
    throw new Error(`CalDAV error (${res.status}): ${errText}`);
  }
}

async function fetchCalendarEvents(calName) {
  const cfg = getCalDavConfig();
  if (!cfg.enabled || !cfg.auth) return [];
  const normCal = normalizeCalendarName(calName, cfg.calendars);
  const calPath = cfg.calendars[normCal];
  if (!calPath) return [];

  const ical = require('node-ical');

  const query = `<?xml version="1.0" encoding="utf-8" ?>
<C:calendar-query xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:prop>
    <D:getetag/>
    <C:calendar-data/>
  </D:prop>
  <C:filter>
    <C:comp-filter name="VCALENDAR">
      <C:comp-filter name="VEVENT"/>
    </C:comp-filter>
  </C:filter>
</C:calendar-query>`;

  try {
    const res = await fetch(`${BASE_HOST}${calPath}`, {
      method: 'REPORT',
      headers: {
        'Authorization': `Basic ${cfg.auth}`,
        'Depth': '1',
        'Content-Type': 'application/xml; charset=utf-8'
      },
      body: query
    });

    if (res.status !== 207) {
      console.warn(`[CalDAV] REPORT on ${normCal} returned status ${res.status}`);
      return [];
    }

    const text = await res.text();
    const responseRegex = /<response>([\s\S]*?)<\/response>/gi;
    let match;
    const events = [];

    while ((match = responseRegex.exec(text)) !== null) {
      const block = match[1];
      const hrefMatch = /<href>([\s\S]*?)<\/href>/i.exec(block);
      const calDataMatch = /<calendar-data[^>]*><!\[CDATA\[([\s\S]*?)\]\]><\/calendar-data>/i.exec(block) ||
                           /<calendar-data[^>]*>([\s\S]*?)<\/calendar-data>/i.exec(block);

      if (hrefMatch && calDataMatch && hrefMatch[1].endsWith('.ics')) {
        const href = hrefMatch[1].trim();
        const ics = calDataMatch[1].trim();
        try {
          const parsed = ical.sync.parseICS(ics);
          for (const k in parsed) {
            const item = parsed[k];
            if (item.type === 'VEVENT') {
              events.push({
                href,
                calendar: normCal,
                uid: item.uid || k,
                summary: item.summary || '',
                start: item.start ? new Date(item.start) : null,
                end: item.end ? new Date(item.end) : null
              });
            }
          }
        } catch (e) {}
      }
    }
    return events;
  } catch (err) {
    console.error(`[CalDAV] Error fetching events for ${normCal}:`, err);
    return [];
  }
}

async function findEvents({ calendarName, summaryQuery, dateQuery }) {
  const cfg = getCalDavConfig();
  if (!cfg.enabled || !cfg.auth) return [];

  let targetCalendars = [];
  if (calendarName && calendarName.trim()) {
    const norm = normalizeCalendarName(calendarName, cfg.calendars);
    targetCalendars = [norm];
  } else {
    targetCalendars = Object.keys(cfg.calendars);
  }

  const allEventsNested = await Promise.all(targetCalendars.map(c => fetchCalendarEvents(c)));
  const allEvents = allEventsNested.flat();

  if (!summaryQuery && !dateQuery) {
    return allEvents;
  }

  const cleanQuery = (summaryQuery || '')
    .toLowerCase()
    .replace(/^(?:dell[a'oe]|del|dei|degli|d['\s]|di\s+|il\s+|lo\s+|la\s+|l['\s]|un['\s]|una\s+|uno\s+)/i, '')
    .trim();

  return allEvents.filter(ev => {
    const evSummary = (ev.summary || '').toLowerCase();

    let summaryMatches = true;
    if (cleanQuery) {
      summaryMatches = evSummary.includes(cleanQuery) || cleanQuery.includes(evSummary);
      if (!summaryMatches) {
        const queryWords = cleanQuery.split(/\s+/).filter(w => w.length > 2);
        const matchedWords = queryWords.filter(w => evSummary.includes(w));
        if (matchedWords.length > 0 && matchedWords.length >= Math.ceil(queryWords.length / 2)) {
          summaryMatches = true;
        }
      }
    }

    if (!summaryMatches) return false;

    if (dateQuery && ev.start) {
      const evDateStr = ev.start.toISOString().split('T')[0];
      const targetDate = new Date(dateQuery);
      if (!isNaN(targetDate.getTime())) {
        const targetDateStr = targetDate.toISOString().split('T')[0];
        if (evDateStr !== targetDateStr) return false;
      }
    }

    return true;
  });
}

async function deleteEvent({ calendarName, summary, date, href }) {
  const cfg = getCalDavConfig();
  if (!cfg.enabled || !cfg.auth) {
    throw new Error('Sincronizzazione iCloud CalDAV non configurata nelle Impostazioni di EVE.');
  }

  if (href) {
    const res = await fetch(`${BASE_HOST}${href}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Basic ${cfg.auth}`
      }
    });
    if (res.status === 204 || res.status === 200) {
      return { success: true, message: 'Evento eliminato con successo su iCloud!' };
    } else {
      const err = await res.text();
      throw new Error(`CalDAV delete error (${res.status}): ${err}`);
    }
  }

  const candidates = await findEvents({ calendarName, summaryQuery: summary, dateQuery: date });

  if (candidates.length === 0) {
    return {
      success: false,
      notFound: true,
      message: `Non ho trovato nessun impegno corrispondente a "${summary}" sui tuoi calendari iCloud.`
    };
  }

  const now = Date.now();
  candidates.sort((a, b) => {
    const aDist = a.start ? Math.abs(a.start.getTime() - now) : Infinity;
    const bDist = b.start ? Math.abs(b.start.getTime() - now) : Infinity;
    return aDist - bDist;
  });

  const eventToDelete = candidates[0];

  const res = await fetch(`${BASE_HOST}${eventToDelete.href}`, {
    method: 'DELETE',
    headers: {
      'Authorization': `Basic ${cfg.auth}`
    }
  });

  if (res.status === 204 || res.status === 200) {
    return {
      success: true,
      deletedEvent: eventToDelete,
      message: `Ho eliminato "${eventToDelete.summary}" dal tuo calendario ${eventToDelete.calendar} su iCloud!`
    };
  } else {
    const err = await res.text();
    throw new Error(`CalDAV delete error (${res.status}): ${err}`);
  }
}

async function createEventsBatch(eventsList = []) {
  const created = [];
  const errors = [];
  for (const ev of eventsList) {
    try {
      const res = await createEvent({
        calendarName: ev.calendarName,
        summary: ev.summary,
        startDate: ev.startDate,
        endDate: ev.endDate,
        location: ev.location,
        description: ev.description
      });
      created.push(res);
    } catch (err) {
      console.error(`[CalDAV] Errore creazione evento batch "${ev.summary}":`, err.message);
      errors.push({ summary: ev.summary, error: err.message });
    }
  }
  return {
    success: created.length > 0,
    created,
    errors
  };
}

async function updateEventLocation({ calendarName, summary, date, href, newLocation, title = null, lat = null, lon = null }) {
  const cfg = getCalDavConfig();
  if (!cfg.enabled || !cfg.auth) {
    throw new Error('Sincronizzazione iCloud CalDAV non configurata nelle Impostazioni di EVE.');
  }

  let targetHref = href;
  let targetEvent = null;

  if (!targetHref) {
    const candidates = await findEvents({ calendarName, summaryQuery: summary, dateQuery: date });
    if (candidates.length === 0) {
      return {
        success: false,
        notFound: true,
        message: `Non ho trovato nessun impegno corrispondente a "${summary}" sui tuoi calendari iCloud da aggiornare.`
      };
    }

    const now = Date.now();
    candidates.sort((a, b) => {
      const aDist = a.start ? Math.abs(a.start.getTime() - now) : Infinity;
      const bDist = b.start ? Math.abs(b.start.getTime() - now) : Infinity;
      return aDist - bDist;
    });

    targetEvent = candidates[0];
    targetHref = targetEvent.href;
  }

  const url = `${BASE_HOST}${targetHref}`;

  const getRes = await fetch(url, {
    headers: { 'Authorization': `Basic ${cfg.auth}` }
  });
  if (!getRes.ok) {
    throw new Error(`Failed to fetch event at ${targetHref}: ${getRes.status} ${getRes.statusText}`);
  }

  const etag = getRes.headers.get('etag');
  let ics = await getRes.text();

  let finalAddress = newLocation;
  let finalTitle = title || summary || 'Luogo';
  let finalLat = lat;
  let finalLon = lon;

  if (finalLat == null || finalLon == null) {
    const geo = await resolveLocationCoordinates(newLocation);
    if (geo) {
      if (geo.fullAddress) finalAddress = geo.fullAddress;
      if (geo.title) finalTitle = geo.title;
      if (geo.lat != null && geo.lon != null) {
        finalLat = geo.lat;
        finalLon = geo.lon;
      }
    }
  }

  const escapedAddress = (finalAddress || '').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const escapedTitle = (finalTitle || finalAddress || '').replace(/"/g, "'");

  if (/^LOCATION:.*$/m.test(ics)) {
    ics = ics.replace(/^LOCATION:.*$/m, `LOCATION:${escapedAddress}`);
  } else {
    ics = ics.replace(/END:VEVENT/i, `LOCATION:${escapedAddress}\r\nEND:VEVENT`);
  }

  ics = ics.replace(/X-APPLE-STRUCTURED-LOCATION[\s\S]*?(?=\r?\n[A-Z])/g, '');
  ics = ics.replace(/^GEO:.*$\r?\n?/m, '');

  if (finalLat != null && finalLon != null) {
    const geoBlock = `GEO:${finalLat.toFixed(6)};${finalLon.toFixed(6)}\r\nX-APPLE-STRUCTURED-LOCATION;VALUE=URI;X-APPLE-REFERENCEFRAME=0;X-TITLE="${escapedTitle}":geo:${finalLat.toFixed(6)},${finalLon.toFixed(6)}\r\n`;
    ics = ics.replace(/END:VEVENT/i, `${geoBlock}END:VEVENT`);
  }

  const nowStr = formatICalDate(new Date());
  if (/^LAST-MODIFIED:.*$/m.test(ics)) {
    ics = ics.replace(/^LAST-MODIFIED:.*$/m, `LAST-MODIFIED:${nowStr}`);
  } else {
    ics = ics.replace(/END:VEVENT/i, `LAST-MODIFIED:${nowStr}\r\nEND:VEVENT`);
  }

  const putHeaders = {
    'Authorization': `Basic ${cfg.auth}`,
    'Content-Type': 'text/calendar; charset=utf-8'
  };
  if (etag) {
    putHeaders['If-Match'] = etag;
  }

  const putRes = await fetch(url, {
    method: 'PUT',
    headers: putHeaders,
    body: ics
  });

  if (putRes.status === 200 || putRes.status === 201 || putRes.status === 204) {
    const eventName = targetEvent ? targetEvent.summary : (summary || 'Evento');
    return {
      success: true,
      message: `Ho aggiornato il luogo di "${eventName}" in "${finalAddress}" e inserito il punto su Mappe iPhone!`,
      location: finalAddress,
      lat: finalLat,
      lon: finalLon
    };
  } else {
    const err = await putRes.text();
    throw new Error(`CalDAV PUT error (${putRes.status}): ${err}`);
  }
}

function getAvailableCalendars() {
  const { calendars } = getCalDavConfig();
  return Object.keys(calendars);
}

module.exports = {
  discoverCalendars,
  createEvent,
  createEventsBatch,
  deleteEvent,
  updateEventLocation,
  resolveLocationCoordinates,
  findEvents,
  normalizeCalendarName,
  getAvailableCalendars
};
