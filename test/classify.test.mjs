import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, kindsOf, findCity, lineKeys, mergeItems, parseRss } from '../scripts/classify.mjs';

const cities = [
  { id: 'mumbai', name: 'Mumbai', aliases: ['Thane', 'Navi Mumbai'] },
  { id: 'delhi', name: 'Delhi', aliases: ['DMRC'] },
  { id: 'pune', name: 'Pune' }, { id: 'jaipur', name: 'Jaipur' },
];

const cases = [
  ['PM Modi inaugurates Pune Metro Line 3 from Hinjawadi to Shivajinagar', 'opening'],
  ['Mumbai Metro Line 9 first phase opened to public', 'opening'],
  ['CM flags off Mumbai Metro Line 2B stretch', 'opening'],
  ['Cabinet approves Jaipur Metro Phase 2 at Rs 13,037 crore', 'start'],
  ['PM lays foundation stone for Jaipur Metro Phase 2', 'start'],
  ['Construction begins on Pune Metro Line 4', 'start'],
  ['Mumbai Metro Line 4 to open by December', 'progress'],
  ['PM Modi to inaugurate Pune Metro Line 3 tomorrow', 'progress'],
  ['Mumbai Metro Line 5 trial runs begin', 'progress'],
  ['Mumbai Metro Line 9 second phase opening delayed to January 2027', 'progress'],
  ['Union Cabinet likely to approve Hyderabad Metro Phase 2', 'progress'],
  ['Cafe opened at Mumbai Metro station', 'progress'],
  ['Nagpur Metro Phase 2: Work begins on 271-metre bridge', null],
  ['Kochi Metro Phase II: Rail Welding Work Begins for Track Installation', null],
  ['Revanth presses Centre to clear Hyderabad Metro phase II', null],
  ['Technical glitch delays services on Delhi Metro Pink Line', null],
  ['Mumbai Metro Line 13 gets nod: 4.92-km bridge, 16 stations', 'start'],
  ['Maharashtra Approves Mumbai Metro Line 13: New 4.92km Bridge', 'start'],
  ['Centre gives approval to extension of Metro 5 to Kalyan and Ulhasnagar', 'start'],
  ['Bengaluru Metro Pink Line: Centre approves renaming of 3 stations', 'progress'],
  ["Mumbai's Metro Lines 4 and 6 remain unfinished nearly eight years after construction began", null],
  ['Mumbai Metro Line 8: 20 stations to link two airports, state clears plan', 'start'],
  ['MMRDA plans to extend Metro Line 4', 'progress'],
  ['Man arrested at Delhi Metro station', null],
  ['Gold prices in metro cities today', null],
];
for (const [title, kind] of cases) test(`${kind}: ${title}`, () => assert.equal(classify(title), kind));

test('city matching ignores a New Delhi dateline', () => {
  assert.equal(findCity('New Delhi: Cabinet approves Pune Metro extension', cities), 'pune');
  assert.equal(findCity('Delhi Metro opens Golden Line section', cities), 'delhi');
  assert.equal(findCity('Thane metro line opened', cities), 'mumbai');
});

test('line names are extracted, distances are not', () => {
  assert.deepEqual([...lineKeys('Metro Line 2B and Pink Line')], ['line 2b', 'pink']);
  assert.deepEqual([...lineKeys('Metro line 23 km long')], []);
});

test('two publishers confirm an event once; different lines stay separate', () => {
  const now = new Date('2027-01-05T03:00:00Z');
  const item = (title, source, n) => ({ title, source, url: `https://x.test/${n}`, date: '2027-01-04T10:00:00Z' });
  const first = mergeItems([], [item('CM inaugurates Mumbai Metro Line 4', 'A', 1), item('Mumbai Metro Line 9 extension opened', 'A', 2)], cities, now);
  assert.equal(first.events.length, 2);
  assert.equal(first.confirmed.length, 0);
  const second = mergeItems(first.events, [item('Mumbai Metro Line 4 opened for passengers', 'B', 3)], cities, now);
  assert.equal(second.events.length, 2);
  assert.equal(second.confirmed.length, 1);
  const again = mergeItems(second.events, [item('Mumbai Metro Line 4 opened for passengers', 'B', 3)], cities, now);
  assert.equal(again.confirmed.length, 0);
  assert.equal(again.added, 0);
});

test('RSS parsing decodes entities and drops the publisher suffix', () => {
  const [i] = parseRss('<rss><item><title>Metro &amp; more - The Hindu</title><link>https://a.test/1</link><pubDate>Mon, 04 Jan 2027 10:00:00 GMT</pubDate><source url="https://h">The Hindu</source></item></rss>');
  assert.deepEqual(i, { title: 'Metro & more', url: 'https://a.test/1', source: 'The Hindu', date: '2027-01-04T10:00:00.000Z' });
});

test('an old opening published again does not become a new event', () => {
  const now = new Date('2026-12-29T03:00:00Z');
  const old = [{ id: 'x', kind: 'opening', city: 'pune', date: '2026-11-03T06:00:00Z', title: 'PM opens Pune Metro Pink Line from Hinjawadi to Shivajinagar', lineKeys: ['pink'], sources: [{ name: 'A', url: 'https://a.test/9', title: '' }], confirmedAt: '2026-11-03T06:00:00Z' }];
  const again = { title: 'Pune Metro: Hinjawadi to Shivajinagar Pink Line inaugurated', source: 'B', url: 'https://b.test/9', date: '2026-12-28T06:00:00Z' };
  const other = { title: 'Pune Metro line from Swargate to Katraj opened', source: 'B', url: 'https://b.test/10', date: '2026-12-28T06:00:00Z' };
  assert.equal(mergeItems(old, [again], cities, now).events.length, 1);
  assert.equal(mergeItems(old, [other], cities, now).events.length, 2);
});

test('one headline can report an opening and a start', () => {
  assert.deepEqual(kindsOf('PM Modi inaugurates Pune Metro Pink Line, lays foundation stone for Phase 2'), ['start', 'opening']);
  assert.ok(!kindsOf('PM Modi Inaugurates Pachpadra Refinery, Launches Jaipur Metro Phase 2').includes('opening'));
});
