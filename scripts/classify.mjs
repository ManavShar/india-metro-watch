// Pure functions: decide what a headline means and group headlines into events.

const APPROVERS = 'cabinet|state|centre|center|union government|govt|government|maharashtra|karnataka|tamil nadu|kerala|telangana|andhra pradesh|gujarat|rajasthan|madhya pradesh|uttar pradesh|bihar|west bengal|haryana|odisha|punjab|assam';
const APPROVAL = [
  new RegExp(`\\b(${APPROVERS})\\b.*\\b(approves?|approved|clears?|cleared|sanctions?|sanctioned|nod|(gives?|gave|grants?|granted) (approval|clearance|nod)|green signal)\\b`, 'i'),
  new RegExp(`\\b(approved|cleared|sanctioned|(gets?|got|receives?|received) (the )?(nod|approval|clearance|go-ahead))\\b.*\\b(${APPROVERS})\\b`, 'i'),
  /\b(line \d+\w?|phase[ -]?(\d+\w?|[ivx]+)|corridor|extension)\b.{0,25}\b(approved|gets? (\w+ )?(nod|approval|go-ahead))\b/i,
];
const FOUNDATION = [
  /\b(lays?|laid|laying)\b.*\bfoundation\b/i,
  /\bfoundation\b.*\blaid\b/i,
  /\bperforms? bhoo?mi ?puja?n?\b/i,
];
const WORK = [/\b(construction|civil work|work)s?( work)? (begins?|began|starts?|started|commences?|commenced|kicks? off)\b/i];
const OPENING = [
  /\binaugurat(es|ed)\b/i,
  /\bflag(s|ged) off\b/i,
  /\b(opens|opened)\b/i,
  /\bthrown open\b/i,
  /\bnow (open|operational)\b/i,
  /\b(commercial|passenger|public)? ?(operations?|services?) (begins?|began|starts?|started|commences?|commenced)\b/i,
  /\b(begins?|began|starts?|started|commences?|commenced) (commercial |passenger |revenue )?(operations?|services?)\b/i,
];
// Anything that has not happened yet is progress, never an alert.
const FUTURE = /\b(will|to (virtually|formally|be|unveil|open|start|begin|launch|get|inaugurate|flag|lay|commence|become)|likely|soon|expected|targets?|targeted|set (to|for)|by (january|february|march|april|may|june|july|august|september|october|november|december|20\d\d|year)|deadline|ahead of|before|tomorrow|awaits?|awaiting|seeks?|urges?|demands?|press(es)?|requests?|asks?|wants?|pushes|push|proposes?|proposed|proposal|plans? (to|for)|planning|may|could|when|eyes|gears? up|ready|nears?|yet to|not|delay(s|ed)?|in-principle|days? away|next (week|month|year))\b/i;
// Words that show the approval or the work is for something smaller than a line.
const NOT_APPROVAL = /\b(land|tod|housing|renam\w+|redevelopment|zone|rolling stock|trains?|coaches|cost escalation|loan(?! ?s?$)|funds?|funding|names?|policy|tender|revised|awaits?|alignment|tree|trees)\b/i;
const COMPONENT = /\b(bridge|deck|welding|track|casting|surveys?|piling|flyover|utility|utilities|pillars?|piers?|roof|platform|land|unfinished|since|years after)\b/i;
const NOT_LINE_NEWS = /\b(ridership|passenger numbers|daily passengers|fares?|housing|tod|policy|trials?|dry run|tunnel|tbm|girder|parking|skywalk|foot ?over ?bridge|fob|escalators?|lifts?|kiosk|caf[eé]|shops?|mall|store|art|exhibition|tickets?|ticketing|recruitment|jobs?|vacanc(y|ies)|tenders?|bids?|depots?|feeder|bus(es)?|suicide|arrested|museum|library|entry|exit|gates?|subway entrance|anniversary|years? (of|since)|property|real estate|homebuyers?|explained|guide|crowd|tracker|timings?)\b/i;
const PROGRESS = /\b(trials?|dry run|cmrs|safety (inspection|clearance|certificate|nod)|breakthrough|tbm|tunnel(ling|ing)?|girder|per ?cent|%|deadline|delay(s|ed)?|to open|will open|to be inaugurated|to inaugurate|likely to|targets?|dpr|tenders?|bids?|contract|approv(es|ed|al)|cabinet|foundation stone|inaugurat\w+|opens|opened|flags? off|extend\w*|extension|corridor|under construction|land acquisition|cost)\b/i;
const LINE_WORDS = /\b(lines?|corridors?|stretch|section|phase|extension|route|network|metro (rail )?(projects?|services?)|metro rail|metro \d+[a-d]?|ring metro|ring network|\d+(\.\d+)? ?-?km|first metro|rrts|namo bharat)\b/i;
const RAIL = /\b(metro|rrts|namo bharat)\b/i;
const NOT_RAIL = /\b(metro cities|metro city|metro brands|metro cash|metro ag|metro shoes|metro in dino|metro manila|non-metro|metro bank)\b/i;

// Daily operations and station trivia: not construction news at all.
const JUNK = /\b(snag|glitch|christmas|diwali|festival|clothes|kendra|services? (hit|delayed|disrupted|suspended)|delays? services?|derail\w*|assault|molest\w*|fine[ds]?|selfie|reel|concert|marathon|quiz|flags off (christmas|cleanliness|awareness)|share price|stocks?)\b/i;

export function decode(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .trim();
}

export function parseRss(xml, fallbackSource = '') {
  const pick = (block, tag) => {
    const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
    return m ? decode(m[1]) : '';
  };
  return [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map(([, block]) => {
    const source = pick(block, 'source') || fallbackSource;
    let title = pick(block, 'title');
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    // "Headline | Site section" becomes "Headline".
    const bar = title.indexOf(' | ');
    if (bar >= 30) title = title.slice(0, bar);
    const date = new Date(pick(block, 'pubDate'));
    return { title: title.trim(), url: pick(block, 'link'), source, date: isNaN(date) ? null : date.toISOString() };
  }).filter((i) => i.title && i.date && /^https?:\/\//.test(i.url));
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function findCity(title, cities) {
  // "New Delhi" is usually a dateline, so it only counts when no other city is named.
  const text = title.replace(/\bnew delhi\b(?! metro)/gi, ' ');
  let best = null;
  for (const city of cities) {
    for (const alias of [city.name, ...(city.aliases || [])]) {
      const at = text.search(new RegExp(`\\b${escapeRe(alias)}\\b`, 'i'));
      if (at >= 0 && (!best || at < best.at)) best = { id: city.id, at };
    }
  }
  return best ? best.id : null;
}

const SUBJECT = /\b(metro|lines?|corridors?|stretch|section|phase|extension|network|rrts|namo bharat)\b/i;

/** Every meaning a headline carries: any of 'start' and 'opening', else 'progress', else nothing. */
export function kindsOf(title) {
  if (!RAIL.test(title) || NOT_RAIL.test(title) || JUNK.test(title)) return [];
  const kinds = [];
  if (!FUTURE.test(title) && !title.trim().endsWith('?') && LINE_WORDS.test(title)) {
    const has = (list) => list.some((r) => r.test(title));
    if (has(FOUNDATION) || (has(APPROVAL) && !NOT_APPROVAL.test(title)) || (has(WORK) && !COMPONENT.test(title) && !NOT_LINE_NEWS.test(title))) kinds.push('start');
    // The verb must be about the metro: "inaugurates refinery, launches metro work" is not an opening.
    const clauses = title.split(/[,;:] /);
    if (!NOT_LINE_NEWS.test(title) && clauses.some((c) => SUBJECT.test(c) && OPENING.some((r) => r.test(c)))) kinds.push('opening');
  }
  return kinds.length ? kinds : PROGRESS.test(title) ? ['progress'] : [];
}

export const classify = (title) => kindsOf(title)[0] ?? null;

export function lineKeys(title) {
  const keys = new Set();
  for (const m of title.matchAll(/\blines?[\s-]*(\d+\s?\(?[a-d]?\)?)(?![\w.]|\s?-?km)/gi)) keys.add('line ' + m[1].toLowerCase().replace(/[\s()]/g, ''));
  for (const m of title.matchAll(/\bmetro (\d{1,2}[a-d]?)\b(?! ?-?km)/gi)) keys.add('line ' + m[1].toLowerCase());
  for (const m of title.matchAll(/\b(red|blue|green|yellow|pink|purple|orange|magenta|golden|aqua|violet|gold|grey|gray|silver|brown)\b(?=[\s-]+line)/gi)) keys.add(m[1].toLowerCase().replace('golden', 'gold'));
  return keys;
}

const DAY = 864e5;
const norm = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const COMMON = new Set(('a an the of on in at to for from by with and or as is are its it s this that be has have after new first india indian metro metros rail railway line lines corridor corridors stretch section phase extension extended project route network station stations km ' +
  'opens opened open opening inaugurates inaugurated inauguration flags flagged off launch launches launched public passengers commuters service services operations operational operation begins begin began starts started start commences ' +
  'cabinet union centre central government govt approves approved approval clears cleared nod lays laid foundation stone work construction crore rs worth lakh ' +
  'pm cm modi narendra minister chief prime fadnavis details check key all you need know latest news today update').split(' '));
const words = (titles, cityNames) => new Set(titles.flatMap((t) => norm(t).split(' ')).filter((w) => w.length > 1 && !COMMON.has(w) && !cityNames.has(w)));

function similar(event, item, cityNames) {
  const a = words([event.title, ...event.sources.map((s) => s.title || '')], cityNames), b = words([item.title], cityNames);
  const shared = [...b].filter((w) => a.has(w)).length;
  return shared >= 2 && shared >= 0.5 * Math.min(a.size, b.size);
}

function sameEvent(event, item, cityNames) {
  if (event.kind !== item.kind || event.city !== item.city) return false;
  const gap = Math.abs(new Date(item.date) - new Date(event.date)) / DAY;
  if (event.kind === 'progress') return gap <= 7 && similar(event, item, cityNames);
  if (gap > 7) return gap < 300 && similar(event, item, cityNames); // an old story published again
  // Two numbers or two colours can contradict each other; "Line 3" and "Pink Line" cannot.
  const a = event.lineKeys || [], b = [...lineKeys(item.title)];
  const numbered = (k) => k.startsWith('line ');
  const conflict = (f) => a.some(f) && b.some(f) && !b.filter(f).some((k) => a.includes(k));
  return !conflict(numbered) && !conflict((k) => !numbered(k));
}

/**
 * Merge fresh headlines into the stored events.
 * An opening or start becomes confirmed, and so worth an alert, when two different publishers report it.
 */
export function mergeItems(events, items, cities, now = new Date()) {
  const out = structuredClone(events);
  const seen = new Set(out.flatMap((e) => (e.sources || []).flatMap((s) => [s.url, norm(s.title || '')])));
  let added = 0;
  for (const raw of [...items].sort((a, b) => a.date.localeCompare(b.date))) {
    const kinds = kindsOf(raw.title);
    const city = kinds.length ? findCity(raw.title, cities) : null;
    if (!city || seen.has(raw.url) || seen.has(norm(raw.title))) continue;
    seen.add(raw.url).add(norm(raw.title));
    const c = cities.find((x) => x.id === city);
    const cityNames = new Set([c.name, ...(c.aliases || [])].flatMap((n) => norm(n).split(' ')));
    const link = { title: raw.title, url: raw.url, name: raw.source };
    for (const kind of kinds) {
      const match = out.find((e) => sameEvent(e, { ...raw, kind, city }, cityNames));
      if (match) {
        if (match.sources.length < 6 && !match.sources.some((s) => s.name === raw.source)) match.sources.push(link);
        match.lineKeys = [...new Set([...(match.lineKeys || []), ...lineKeys(raw.title)])];
      } else {
        out.push({
          id: `${raw.date.slice(0, 10)}-${city}-${kind}-${hash(raw.title)}`,
          kind, city, date: raw.date, title: raw.title,
          lineKeys: [...lineKeys(raw.title)], sources: [link], confirmedAt: null,
        });
        added++;
      }
    }
  }
  const confirmed = [];
  for (const e of out) {
    if (e.kind === 'progress' || e.confirmedAt) continue;
    if (new Set(e.sources.map((s) => s.name)).size >= 2) {
      e.confirmedAt = now.toISOString();
      confirmed.push(e);
    }
  }
  out.sort((a, b) => b.date.localeCompare(a.date));
  // Keep every start and opening, but only recent smaller news.
  const cutoff = new Date(now - 90 * DAY).toISOString();
  return { events: out.filter((e) => e.kind !== 'progress' || e.date >= cutoff), added, confirmed };
}

function hash(s) {
  let h = 5381;
  for (const c of norm(s)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h.toString(36);
}
