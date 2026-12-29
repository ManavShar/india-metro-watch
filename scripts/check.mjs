// Daily check: read news feeds, update site/data/events.json and status.json.
// Usage: node scripts/check.mjs [days=3] [--dry]
import { readFile, writeFile } from 'node:fs/promises';
import { parseRss, mergeItems } from './classify.mjs';
import { updateDates } from './dates.mjs';
import { updateLines } from './lines.mjs';
import { applyNews } from '../site/timeline.js';

const days = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) || 3);
const dry = process.argv.includes('--dry');
const file = (name) => new URL(`../site/data/${name}`, import.meta.url);
const load = async (name) => JSON.parse(await readFile(file(name), 'utf8'));

const { cities } = await load('lines.json');
const { events } = await load('events.json');
const dates = await load('dates.json');
const curated = structuredClone(cities);

const chunk = (list, n) => list.length ? [list.slice(0, n), ...chunk(list.slice(n), n)] : [];
const google = (q) => `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:${days}d`)}&hl=en-IN&gl=IN&ceid=IN:en`;
const feeds = [
  google('India metro line (inaugurates OR inaugurated OR "flags off" OR opens)'),
  google('India metro ("foundation stone" OR "cabinet approves" OR "construction begins")'),
  google('metro line approved OR approves OR clears India'),
  google('Maharashtra metro line approves OR approved OR clears'),
  google('India metro line ("to open" OR "to be operational" OR deadline OR delayed)'),
  google('Mumbai metro line ("to open" OR "opening" OR deadline OR delayed)'),
  google('MMRDA metro line'),
  google('"Mumbai metro" line opens OR inaugurated OR approved'),
  google('MMRCL metro'),
  'https://themetrorailguy.com/feed/',
  ...cities.filter((c) => c.lines.some((l) => l.segments.some((x) => x.status !== 'proposed'))).map((c) => google(`"${c.name.split(' and ')[0]} metro"`)),
  // Cities without a metro yet share searches, six at a time, to stay under Google's rate limit.
  ...chunk(cities.filter((c) => !c.lines.some((l) => l.segments.some((x) => x.status !== 'proposed'))), 6)
    .map((group) => google(group.map((c) => `"${c.name} metro"`).join(' OR '))),
];

const giveUpAt = Date.now() + 150e3; // a slow news source must not hold up the run
const items = [];
const failed = [];
async function read(url, attempt = 1) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; metro-news-reader/1.0)' }, signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    items.push(...parseRss(await res.text(), url.includes('themetrorailguy') ? 'The Metro Rail Guy' : ''));
  } catch (err) {
    if (attempt < 3 && Date.now() < giveUpAt) {
      await new Promise((r) => setTimeout(r, attempt * 5000));
      return read(url, attempt + 1);
    }
    failed.push(url);
    console.warn(`Feed failed (${err.message}): ${url}`);
  }
}
const queue = [...feeds];
await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) {
    const url = queue.shift();
    if (Date.now() < giveUpAt) await read(url);
    else failed.push(url);
  } }));

// Fail loudly: GitHub emails the owner when a scheduled run fails.
if (failed.length > feeds.length / 2) {
  console.error(`${failed.length} of ${feeds.length} feeds failed. Nothing was updated.`);
  process.exit(1);
}

const now = new Date();
const since = new Date(now - days * 864e5).toISOString();
const fresh = items.filter((i) => i.date >= since && i.date <= now.toISOString());
const result = mergeItems(events, fresh, cities, now);
const lines = updateLines(dates, result.events, curated, now);
const store = { ...dates, statuses: lines.statuses, added: lines.added };
// Match dates against the lines as they now stand, except that targets stay as written by hand for comparison.
applyNews(cities, { ...store, updates: Object.fromEntries(Object.entries(store.updates).filter(([, u]) => u.status === 'open')) });
const found = updateDates(store, fresh, result.events, cities, now);

console.log(`Read ${items.length} headlines from ${feeds.length - failed.length}/${feeds.length} feeds. ${result.added} new entries.`);
for (const e of result.confirmed) console.log(`CONFIRMED ${e.kind}: [${e.city}] ${e.title}`);
for (const c of lines.changed) console.log(`LINE ${c}`);
for (const c of found.changed) console.log(`DATE ${c}`);

if (!dry) {
  await writeFile(file('dates.json'), JSON.stringify(found.store, null, 1) + '\n');
  await writeFile(file('events.json'), JSON.stringify({ events: result.events }, null, 1) + '\n');
  await writeFile(file('status.json'), JSON.stringify({ checkedAt: now.toISOString(), headlines: items.length, feedsFailed: failed.length, feeds: feeds.length }, null, 1) + '\n');
}
