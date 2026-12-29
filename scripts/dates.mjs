// Reads opening targets and completed openings out of headlines and matches them to exact line sections.
// Curated facts stay in lines.json; what is learned here goes to dates.json and is laid on top by applyDates().
import { kindsOf, findCity } from './classify.mjs';
import { segmentId } from '../site/timeline.js';

const DAY = 864e5;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const monthOf = (m) => MONTHS.findIndex((x) => x.toLowerCase().startsWith(m.slice(0, 3).toLowerCase()));

// The sentence must be about the public opening of a line...
const OPENS = /\b(open(s|ing|ed)?|operational|operations|complet(e|ed|ion)|launch(ed)?|commission(ed|ing)?|(start|begin)s? (commercial |passenger |public )?(services?|operations?)|(services|operations) (likely|targeted|expected|set|to (start|begin))|be ready|deadline|delay(ed|s)?|pushed)\b/i;
// ...and not about something else that also has a date.
const OTHER = /\b(corridors|trains?(?! operations)|trainsets?|rakes?|driverless|timings?|frequency|weekday|weekend|\d ?(am|pm)|tender|dpr|foundation|approv\w*|loan|parking|restrooms?|gates?|depot|bullet|ridership|will not|bridge|flyover|property|construction (to|will) (begin|start)|work (to|will) (begin|start))\b/i;
const TRIAL = /\b(trials?|cmrs|safety|inspection|tunnel\w*|tbm)\b/i;
const PARTIAL = /\b(stretch|sections?|phases?|priority|first|second|stations?|partial(ly)?|part|segment)\b/i;

/** The period a phrase such as "mid-2027" covers. */
export function period(target) {
  const [, word, y] = target.match(/(?:([a-z]+)[ -])?(\d{4})$/i) || [];
  const m = word ? MONTHS.findIndex((x) => x.toLowerCase() === word.toLowerCase()) : -1;
  const [a, b] = m >= 0 ? [m, m] : { early: [0, 3], mid: [3, 7], late: [8, 11] }[word?.toLowerCase()] ?? [0, 11];
  return { from: new Date(Date.UTC(+y, a, 1)), to: new Date(Date.UTC(+y, b + 1, 0)) };
}

/** The single target date in a headline, such as "January 2027" or "mid-2027"; null if there is none or several. */
export function findTarget(title, published) {
  let text = title.replace(/[’‘]/g, "'");
  const pub = new Date(published), found = new Set();
  const take = (re, make) => { text = text.replace(re, (...m) => { const t = make(m); if (t) found.add(t); return ' # '; }); };
  const parts = { early: 'early', mid: 'mid', late: 'late', end: 'late', 'end of': 'late' };
  take(new RegExp(`\\b${MONTH}[ -]?end\\b`, 'gi'), (m) => nextMonth(m[1], pub));
  take(new RegExp(`\\b${MONTH}\\.?,? (?:\\d{1,2},? )?'?(20\\d\\d|\\d\\d)\\b(?! ?(?:am|pm|km|stations))`, 'gi'), (m) => (m[2].length === 4 || m[0].includes("'") ? `${MONTHS[monthOf(m[1])]} ${m[2].length === 2 ? '20' + m[2] : m[2]}` : nextMonth(m[1], pub)));
  take(/\b(early|mid|late|end of|end)[ -](20\d\d)\b/gi, (m) => `${parts[m[1].toLowerCase()]} ${m[2]}`.replace('mid ', 'mid-'));
  take(/\b(20\d\d)[ -]end\b/gi, (m) => `late ${m[1]}`);
  take(/\b(?:by|in|until|till|to) (20\d\d)\b/gi, (m) => m[1]);
  take(new RegExp(`\\b(?:by|in|from|until|till|on|to|for) (?:the )?(?:end of |end |early |late |mid[ -])?${MONTH}\\b`, 'gi'), (m) => nextMonth(m[1], pub));
  take(new RegExp(`\\b${MONTH} (?=opening|launch|deadline|target|start)`, 'gi'), (m) => (m[1].toLowerCase() === 'may' ? null : nextMonth(m[1], pub)));
  if (found.size !== 1) return null;
  const [target] = found;
  const { to } = period(target);
  return to >= pub && to - pub < 12 * 366 * DAY ? target : null;
}
function nextMonth(name, pub) {
  const m = monthOf(name);
  return `${MONTHS[m]} ${pub.getUTCFullYear() + (m < pub.getUTCMonth() ? 1 : 0)}`;
}

const GENERIC = new Set('the and metro line road nagar junction station terminal bus stand depot stop sector airport east west north south central city stadium park gate chowk phase international extension circle naka cantonment railway new corridor'.split(' '));
export const wordsOf = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

function close(a, b) { // the same name, allowing one letter of difference in longer ones: Tughlakabad, Tughlaqabad
  if (a === b) return true;
  if (a.length < 6 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

/** Whether a headline names a place such as "Subhash Chandra Bose Stadium" or "Sector 51". */
export function names(title, place, cityWords) {
  const words = wordsOf(title), own = wordsOf(place);
  const special = own.filter((w) => w.length > 3 && !GENERIC.has(w) && !cityWords.has(w) && !/^\d+$/.test(w));
  if (special.length) return special.some((w) => words.some((x) => close(w, x)));
  return own.length > 0 && ` ${words.join(' ')} `.includes(` ${own.join(' ')} `);
}

const NUMBER = /\b(?:lines?|metro)[ -]*(\d{1,2}) ?([a-d]\b)?/gi;
const COLOUR = /\b(red|blue|green|yellow|pink|purple|orange|magenta|golden|gold|aqua|violet|grey|gray|silver|brown)(?= (?:and|&|, )|,|[ -]+lines?\b)/gi;
const lineIds = (text) => ({
  numbers: new Set([...text.matchAll(NUMBER)].map((m) => (m[1] + (m[2] || '')).toLowerCase())),
  colours: new Set([...text.matchAll(COLOUR)].map((m) => m[1].toLowerCase().replace('golden', 'gold').replace('gray', 'grey'))),
});
function ownIds(line) {
  return {
    numbers: new Set([...line.name.matchAll(/\b(\d{1,2}[A-D]?)\b/g)].map((m) => m[1].toLowerCase())),
    colours: new Set([...line.name.toLowerCase().matchAll(/\b(red|blue|green|yellow|pink|purple|orange|magenta|gold|golden|aqua|violet|grey)\b/g)].map((m) => m[1].replace('golden', 'gold'))),
  };
}

/** The unopened sections a headline is about: a list, or empty when that is not certain. */
export function findSections(title, city, { strict = false } = {}) {
  const said = lineIds(title);
  if (said.numbers.size > 1 || said.colours.size > 1) return [];
  const cityWords = new Set([city.name, ...(city.aliases || [])].flatMap(wordsOf));
  const results = [];
  for (const line of city.lines) {
    const own = ownIds(line);
    const [n] = said.numbers, [c] = said.colours;
    if (n && own.numbers.size && !own.numbers.has(n)) continue;
    if (c && own.colours.size && !own.colours.has(c)) continue;
    const named = Boolean((n && own.numbers.has(n)) || (c && own.colours.has(c)));
    const segs = line.segments, last = segs.length - 1;
    const pending = (s) => s.status === 'building' || s.status === 'approved';
    const [routeStart, routeEnd] = line.route.split(' to ');
    const ends = segs.map((s, i) => {
      const [a, b = a] = s.name.split(' to ');
      return {
        start: names(title, a, cityWords) || (i === 0 && routeEnd && names(title, routeStart, cityWords)),
        // The last section may be reported by the area it serves, which can also be a city alias: Mira-Bhayandar.
        end: names(title, b, cityWords) || (i === last && Boolean(routeEnd) && names(title, routeEnd, new Set())),
      };
    });
    const from = ends.findIndex((e, i) => e.start && pending(segs[i]));
    const to = ends.findLastIndex((e, i) => e.end && pending(segs[i]));
    const run = from >= 0 && to >= from ? segs.slice(from, to + 1) : [];
    if (run.length && run.every(pending)) { results.push({ sure: 2, line, run }); continue; }
    if (strict) continue;
    const nick = segs.filter((s) => pending(s) && (s.also || []).some((x) => ` ${wordsOf(title).join(' ')} `.includes(` ${wordsOf(x).join(' ')} `)));
    if (nick.length && (named || !(n || c)) && (named || nick.every((s) => s.also.some((x) => !/^(first |second )?phase/i.test(x) && title.toLowerCase().includes(x.toLowerCase()))))) { results.push({ sure: 2, line, run: nick }); continue; }
    const open = segs.filter(pending);
    if (named && open.length === 1 && !PARTIAL.test(title)) results.push({ sure: 1, line, run: open });
  }
  const best = results.filter((r) => r.sure === Math.max(...results.map((x) => x.sure)));
  return best.length === 1 ? best[0].run.map((s) => segmentId(city.id, best[0].line, s)) : [];
}

/** A dated claim in one headline, or null. */
export function readReport(item, cities) {
  const { title } = item;
  if (!/\b(metro|rrts)\b/i.test(title) || !OPENS.test(title) || title.trim().endsWith('?')) return null;
  if (kindsOf(title).includes('opening')) return null;
  // "Trials begin, services by mid-2027" is a target; "trials by October" is not.
  const text = title.split(/[;:,] | after /).filter((part) => !TRIAL.test(part) || /\b(open|services|operations|launch)/i.test(part)).join(', ');
  if (OTHER.test(text) || !OPENS.test(text)) return null;
  if (/\btrials?\b.*\b(by|in|from|likely|until)\b/i.test(text) && !/\b(open|services|operations|launch)\w*\b.*\b(by|in|from|mid|early|late)\b/i.test(text)) return null;
  const target = findTarget(text, item.date);
  const city = target && cities.find((c) => c.id === findCity(title, cities));
  const ids = city ? findSections(title, city) : [];
  return ids.length ? { ids, target, title, url: item.url, name: item.source, date: item.date } : null;
}

const inside = (a, b) => a.from >= b.from && a.to <= b.to;

/** Add new headlines to the evidence and work out which sections have a new date. */
export function updateDates(store, items, events, cities, now = new Date()) {
  const cutoff = new Date(now - 30 * DAY).toISOString();
  const reports = (store.reports || []).filter((r) => r.date >= cutoff);
  for (const item of items) {
    const r = item.date >= cutoff && readReport(item, cities);
    if (r && !reports.some((x) => x.url === r.url || (x.title === r.title && x.name === r.name))) reports.push(r);
  }
  const updates = structuredClone(store.updates || {});
  const changed = [];
  for (const city of cities) for (const line of city.lines) for (const s of line.segments) {
    if (s.status !== 'building' && s.status !== 'approved') continue;
    const id = segmentId(city.id, line, s), current = updates[id];
    // Someone corrected lines.json by hand since: their version wins and the old update goes.
    if (current && current.status !== 'open' && current.was !== (s.target ?? null)) delete updates[id];

    // Opened: a confirmed opening whose headline names both ends of the section.
    if (updates[id]?.status !== 'open') {
      const event = s.status === 'building' && events.find((e) => e.kind === 'opening' && e.confirmedAt && e.city === city.id && now - new Date(e.confirmedAt) < 14 * DAY
        && e.sources.some((x) => x.title && findSections(x.title, city, { strict: true }).includes(id)));
      if (event) {
        updates[id] = { status: 'open', date: event.date.slice(0, 10), previous: updates[id]?.target ?? s.target ?? null, was: s.target ?? null, updatedAt: now.toISOString(), sources: event.sources.slice(0, 3).map(({ title, url, name }) => ({ title, url, name })) };
        changed.push(`${id}: open`);
      }
    }
    if (updates[id]?.status === 'open') continue;

    // New target: the most recent one that two publishers agree on. "June 2027" agrees with "mid-2027".
    const mine = reports.filter((r) => r.ids.includes(id)).sort((a, b) => b.date.localeCompare(a.date));
    for (const r of mine) {
      const p = period(r.target);
      const agree = mine.filter((x) => inside(p, period(x.target)) || inside(period(x.target), p));
      if (new Set(agree.map((x) => x.name)).size < 2) continue;
      const { target } = agree.reduce((a, b) => (period(b.target).to - period(b.target).from < period(a.target).to - period(a.target).from ? b : a));
      const shown = updates[id]?.target ?? s.target;
      const latest = agree[0].date;
      if (updates[id] && latest <= updates[id].reportedAt) break;
      if (shown && target !== shown && !(/\d{4}$/.test(shown) && !shown.includes(' to ') && inside(period(shown), period(target)))) {
        updates[id] = { target, previous: shown, was: s.target ?? null, reportedAt: latest, updatedAt: now.toISOString(), sources: agree.slice(0, 3).map(({ title, url, name }) => ({ title, url, name })) };
        changed.push(`${id}: ${shown} -> ${target}`);
      } else if (!shown) {
        updates[id] = { target, previous: null, was: null, reportedAt: latest, updatedAt: now.toISOString(), sources: agree.slice(0, 3).map(({ title, url, name }) => ({ title, url, name })) };
        changed.push(`${id}: none -> ${target}`);
      }
      break;
    }
  }
  return { store: { ...store, updates, reports }, changed };
}
