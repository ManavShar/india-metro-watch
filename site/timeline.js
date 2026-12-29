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

/** One row per line, status and target, soonest first; sections without a target are returned separately. */
export function upcoming(lines) {
  const rows = new Map(), undated = [];
  for (const line of lines) {
    for (const s of line.segments) {
      if (s.status !== 'building' && s.status !== 'approved') continue;
      const date = targetDate(s.target);
      if (!date) { undated.push({ line, section: s }); continue; }
      const id = [line.name, s.status, s.target].join('|');
      if (!rows.has(id)) rows.set(id, { line, status: s.status, target: s.target, date, sections: [] });
      rows.get(id).sections.push(s.name);
    }
  }
  return { rows: [...rows.values()].sort((a, b) => a.date - b.date), undated };
}
