// Turns target text such as "early 2027" into dates, and a city's lines into timeline rows.
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** The last day of the target period. A range counts as its final date; a bare year as its end. */
export function targetDate(text = '') {
  const found = [...text.toLowerCase().matchAll(/(?:(early|mid|late|[a-z]+)[ -])?(\d{4})/g)].pop();
  if (!found) return null;
  const [, word, year] = found;
  const month = MONTHS.indexOf(word);
  const months = month >= 0 ? month + 1 : { early: 3, mid: 6 }[word] ?? 12;
  return new Date(+year, months, 0);
}

export const segmentId = (cityId, line, segment) => [cityId, line.name, segment.name].join('|');

/**
 * Lay what the news says over the curated lines: added lines, then statuses, then dates.
 * Each change remembers what it replaced, so a later hand edit of the same fact cancels it.
 */
export function applyNews(cities, { added = [], statuses = {}, updates = {} } = {}) {
  for (const x of added) cities.find((c) => c.id === x.city)?.lines.push(structuredClone(x.line));
  for (const c of cities) for (const l of c.lines) for (const s of l.segments) {
    const id = segmentId(c.id, l, s), st = statuses[id], u = updates[id];
    if (st && s.status === st.was) { s.status = st.status; s.news = st; }
    if (!u || s.status === 'open' || (s.target ?? null) !== u.was) continue;
    s.news = u;
    if (u.status === 'open') Object.assign(s, { status: 'open', date: u.date });
    else s.target = u.target;
  }
  return cities;
}

/** One row per line, status and target, soonest first; sections without a target are returned separately. */
export function upcoming(cities) {
  const rows = new Map(), undated = [];
  for (const city of cities) for (const line of city.lines) {
    for (const s of line.segments) {
      if (s.status !== 'building' && s.status !== 'approved') continue;
      const date = targetDate(s.target);
      if (!date) { undated.push({ city, line, section: s }); continue; }
      const id = [city.id, line.name, s.status, s.target].join('|');
      if (!rows.has(id)) rows.set(id, { city, line, status: s.status, target: s.target, date, sections: [], news: s.news });
      rows.get(id).sections.push(s.name);
    }
  }
  return { rows: [...rows.values()].sort((a, b) => a.date - b.date), undated };
}
