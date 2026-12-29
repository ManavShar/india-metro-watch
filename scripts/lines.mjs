// Adds newly approved lines, and moves proposed sections on to approved or under construction,
// from new-project events that two publishers have confirmed.
import { kindsOf } from './classify.mjs';
import { names, wordsOf, findSections } from './dates.mjs';

const DAY = 864e5;
const COLOURS = { red: '#d9232e', yellow: '#e0a800', blue: '#1c63b7', green: '#2e9e4f', violet: '#6f4aa8', pink: '#e0578f', magenta: '#b5197a', gold: '#b8892b', orange: '#ee7623', aqua: '#0099b0', purple: '#7a3b96' };
const WORK = /\b(construction|civil works?|work)( work)? (begins?|began|starts?|started|commences?|commenced|kicks? off)\b/i;

const PLACE = "[A-Z][\\w.']*(?:-[\\w.']+)*(?: (?:[Oo]f|[A-Z0-9][\\w.'-]*)){0,5}";
// Words that end a place name, or show that the text was not a place at all.
const STOP = /^(metro|rail|project|extension|line|lines|corridors?|phase|stretch|section|route|link|links|for|at|with|in|on|worth|via|and|to|from|gets?|got|approves?|approved|approval|clears?|cleared|nod|cabinet|union|centre|state|govt|government|pm|cm|new|of|by|as|after|rs|crore|km|the|north|south|east|west|north-south|east-west|boost|connect|connecting|linking|between|project-.*|stations?|integral|ring|elevated|underground|its|cost|check|key|raise|mmrda|mmrcl|mmrc|dmrc|bmrcl|cmrl|kmrl|nmrc)$/i;

function place(raw, fromEnd) {
  // "Gateway of India" is a place; "Shahpur of Gujarat Metro" is a place and then its owner.
  let w = raw.replace(/^the /i, '').replace(/ of India\b/i, '~of~India').split(' ');
  if (fromEnd) { const i = w.findLastIndex((x) => STOP.test(x)); w = w.slice(i + 1); }
  else { const i = w.findIndex((x) => STOP.test(x)); if (i >= 0) w = w.slice(0, i); }
  return w.join(' ').replace(/~/g, ' ').replace(/[.,'-]+$/, '').replace(/\b(Sector)-(?=\d)/i, '$1 ').replace(/\bSector 0/, 'Sector ');
}

/** The two ends of a line named in a headline, or null. */
export function findRoute(title, city) {
  const t = title.replace(/[’‘]/g, "'").replace(/[‐‑–—]/g, '-').replace(/₹[\d.,]+/g, '#');
  const tries = [
    [new RegExp(`\\b[Ff]rom (${PLACE}) [Tt]o (${PLACE})`), false],
    [new RegExp(`\\b(?:[Bb]etween|[Ll]inking|[Cc]onnecting|[Ll]ink|[Cc]onnect) (${PLACE}) (?:[Aa]nd|[Ww]ith|[Tt]o) (${PLACE})`), false],
    // A bare "X to Y" only counts when it is called a line: "MMRDA To Raise" is not a route.
    [new RegExp(`(${PLACE}) [Tt]o (${PLACE})(?= ?(?:\\(|[Mm]etro|[Cc]orridor|[Ll]ine|[Ee]xtension))`), true],
    [new RegExp(`(${PLACE}) [Tt]o (${PLACE} (?:Metro|Corridor|Line|Extension)\\b)`), true],
    [/\b([A-Z][a-z]{3,}(?: [A-Z][a-z]+)?)-([A-Z][a-z]{3,}(?: (?!Metro|Corridor|Line|Rail|Extension)[A-Z][a-z]+)?)(?= (?:[Mm]etro|[Cc]orridor|[Ll]ine|\())/, true],
  ];
  const cityWords = new Set(wordsOf(city.name));
  for (const [re, trimLeft] of tries) {
    const m = t.match(re);
    if (!m) continue;
    // In Title Case the greedy left side can swallow "To": cut at the last joining word.
    const a = place(m[1], trimLeft), b = place(m[2], false);
    if (!a || !b || a === b || /^(north|south|east|west)$/i.test(a) || wordsOf(`${a} ${b}`).length > 9) continue;
    if ((city.aliases || []).some((x) => x.toLowerCase() === `${a}-${b}`.toLowerCase())) continue; // "Mira-Bhayandar" is one place
    const specific = (p) => wordsOf(p).some((w) => (w.length > 3 && !cityWords.has(w) && !/^(airport|airports|international|station|railway|terminal|city|central|junction|road|sector|stadium)$/.test(w)) || /^\d+$/.test(w));
    if (!specific(a) && !specific(b)) continue;
    // One end may be the city itself (Bengaluru to Tumakuru), but not a vague word such as "Airport".
    const whole = (p) => wordsOf(p).every((w) => cityWords.has(w));
    if (![a, b].every((p) => specific(p) || whole(p))) continue;
    return [a, b];
  }
  return null;
}

function findKm(titles) {
  const all = titles.flatMap((t) => [...t.replace(/\b(cut|cuts|cutting|reduce[sd]?|save[sd]?|shorten\w*|by) \d[\d.]*[ -]?km/gi, '').matchAll(/(\d{1,3}(?:\.\d+)?)[ -]?km\b(?! ?(?:bridge|tunnel|road|detour))/gi)].map((m) => +m[1])).filter((n) => n >= 1 && n <= 150);
  return all.length ? all.sort((x, y) => String(y).length - String(x).length)[0] : undefined; // the most exact figure
}
const lineNumber = (t) => t.match(/\b(?:line|metro)[ -]?(\d{1,2} ?[a-d]?)\b(?![.\d]| ?-?km)/i)?.[1].replace(' ', '').toUpperCase();
const lineColour = (t) => t.match(/\b(red|blue|green|yellow|pink|purple|orange|magenta|gold|golden|aqua|violet) line\b/i)?.[1].toLowerCase().replace('golden', 'gold');
const ownNumbers = (line) => [...line.name.matchAll(/\b(\d{1,2}[A-D]?)\b/g)].map((m) => m[1]);

/** Whether the city already lists a line covering this route. */
function listed(city, [a, b], km) {
  const cityWords = new Set(wordsOf(city.name));
  const isCity = (p) => wordsOf(p).every((w) => cityWords.has(w));
  return city.lines.some((l) => {
    const text = [l.name, l.route, ...l.segments.map((s) => s.name)].join(' ');
    const hit = [a, b].map((p) => isCity(p) || names(text, p, cityWords));
    if (hit[0] && hit[1]) return true;
    return Boolean(km) && (hit[0] || hit[1]) && l.segments.some((s) => s.status !== 'open' && s.km && Math.abs(s.km - km) / km < 0.03);
  });
}

const numberListed = (city, n) => city.lines.some((l) => ownNumbers(l).includes(n));

const source = ({ title, url, name }) => ({ title, url, name });

/** "In-principle" approval is not approval. Often only some of the reports say so, and those are filed as progress news. */
function onlyInPrinciple(events, e, title, ends) {
  const words = (ends || []).flatMap(wordsOf).filter((w) => w.length > 4), n = lineNumber(title);
  return events.some((x) => x.city === e.city && Math.abs(new Date(x.date) - new Date(e.date)) < 14 * DAY
    && x.sources.some((y) => /\bin[- ]principle\b/i.test(y.title || '') && ((n && lineNumber(y.title) === n) || words.some((w) => wordsOf(y.title).includes(w) && !wordsOf(e.city).includes(w)))));
}

/** `cities` is the hand-kept list. Returns new `statuses` and `added` for dates.json. */
export function updateLines(store, events, cities, now = new Date()) {
  const statuses = structuredClone(store.statuses || {});
  const changed = [];
  // Once a line has been written into lines.json by hand, the automatic copy goes.
  const added = (store.added || []).filter((x) => { const c = cities.find((y) => y.id === x.city); return c && !(x.ends ? listed(c, x.ends, x.line.segments[0].km) : numberListed(c, x.number)); });

  for (const e of events) {
    if (e.kind !== 'start' || !e.confirmedAt || now - new Date(e.confirmedAt) > 14 * DAY || new Date(e.confirmedAt) > now) continue;
    const base = cities.find((c) => c.id === e.city);
    if (!base || (store.ignored || []).includes(e.id)) continue; // `ignored`: event ids to leave out for good
    const city = { ...base, lines: [...base.lines, ...added.filter((x) => x.city === e.city).map((x) => x.line)] };
    const said = e.sources.filter((s) => s.title && kindsOf(s.title).includes('start'));
    const about = { updatedAt: now.toISOString(), sources: said.slice(0, 3).map(source) };

    // 1. A section already listed moves on.
    let known = false;
    for (const { title } of said) {
      const to = WORK.test(title) ? 'building' : 'approved';
      const from = to === 'building' ? ['proposed', 'approved'] : ['proposed'];
      const as = { ...city, lines: city.lines.map((l) => ({ ...l, segments: l.segments.map((s) => ({ ...s, was: s.status, status: from.includes(s.status) ? 'approved' : 'skip' })) })) };
      const ids = findSections(title, as, { strict: true });
      const n = lineNumber(title);
      const whole = n && as.lines.filter((l) => ownNumbers(l).includes(n) && l.segments.every((s) => s.was === 'proposed'));
      if (!ids.length && whole?.length === 1) ids.push(...whole[0].segments.map((s) => [city.id, whole[0].name, s.name].join('|')));
      const idWords = ids.map((id) => id.split('|')[2]);
      for (const id of ids) {
        known = true;
        if (to === 'approved' && onlyInPrinciple(events, e, title, idWords)) continue;
        if (statuses[id]?.status === to || statuses[id]?.status === 'building') continue;
        const was = as.lines.flatMap((l) => l.segments.map((s) => [[city.id, l.name, s.name].join('|'), s.was])).find(([x]) => x === id)[1];
        statuses[id] = { status: to, was, ...about };
        changed.push(`${id}: ${was} -> ${to}`);
      }
    }
    if (known) continue;

    const start = added.length;
    // 2. A route that is not listed is added. One event can carry several routes.
    const support = (x) => { const r = findRoute(x.title, base)?.join(); return r ? said.filter((y) => findRoute(y.title, base)?.join() === r).length : 0; };
    for (const s of [...said].sort((a, b) => support(b) - support(a))) {
      const ends = findRoute(s.title, base);
      if (!ends) continue;
      const same = said.filter((x) => { const r = findRoute(x.title, base); return r && r.join() === ends.join(); });
      const n = lineNumber(s.title), colour = lineColour(s.title);
      const bare = added.findIndex((x) => x.city === e.city && !x.ends && x.number === n); // was added before its route was known
      if (n && bare < 0 && numberListed(city, n) && !/extension/i.test(s.title)) continue; // known line, new wording
      const km = findKm(same.map((x) => x.title)) ?? (said.every((x) => !findRoute(x.title, base) || findRoute(x.title, base).join() === ends.join()) ? findKm(said.map((x) => x.title)) : undefined);
      if (listed(city, ends, km)) continue;
      const route = ends.join(' to ');
      const status = said.some((x) => WORK.test(x.title)) ? 'building' : onlyInPrinciple(events, e, s.title, ends) ? 'proposed' : 'approved';
      const ext = /extension/i.test(s.title) ? ' extension' : '';
      const label = n ? `Line ${n}${ext}` : colour ? `${colour[0].toUpperCase()}${colour.slice(1)} Line${ext}` : route;
      const name = city.lines.some((l) => l.name === label) ? `${label}, ${route}` : label;
      const line = { name, color: COLOURS[colour] || '#7d8587', route, segments: [{ name: route, ...(km && { km }), status }], source: s.url, news: about };
      if (bare >= 0) {
        const [old] = added.splice(bare, 1);
        city.lines = city.lines.filter((l) => l !== old.line);
      }
      added.push({ city: e.city, ends, event: e.id, line });
      city.lines.push(line);
      changed.push(`${e.city}: added ${name}${km ? `, ${km} km` : ''}`);
    }

    // 3. A new line number that two publishers name is added even before its route is known.
    const counts = said.map((s) => lineNumber(s.title)).filter(Boolean);
    const n = counts.find((x) => counts.filter((y) => y === x).length > 1);
    if (n && added.length === start && !numberListed(city, n)) {
      const km = findKm(said.map((s) => s.title));
      added.push({ city: e.city, ends: null, number: n, event: e.id, line: { name: `Line ${n}`, color: '#7d8587', route: 'Route not reported yet', segments: [{ name: 'Whole line', ...(km && { km }), status: onlyInPrinciple(events, e, `line ${n}`) ? 'proposed' : 'approved' }], source: said[0].url, news: about } });
      changed.push(`${e.city}: added Line ${n}, route unknown`);
    }
  }
  return { statuses, added, changed };
}
