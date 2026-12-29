import test from 'node:test';
import assert from 'node:assert/strict';
import { findRoute, updateLines } from '../scripts/lines.mjs';
import { applyNews } from '../site/timeline.js';

const seg = (name, status, km) => ({ name, status, km });
const make = () => [
  { id: 'mumbai', name: 'Mumbai', aliases: ['Thane', 'Mira-Bhayandar', 'Vasai', 'MMRDA'], lines: [
    { name: 'Line 9 (Red)', route: 'Dahisar East to Mira-Bhayandar', segments: [seg('Dahisar East to Kashigaon', 'open', 4.7)] },
    { name: 'Line 14 (Magenta)', route: 'Vikhroli to Badlapur', segments: [seg('Vikhroli EEH to Badlapur', 'proposed', 45)] }] },
  { id: 'bengaluru', name: 'Bengaluru', aliases: ['Namma Metro'], lines: [{ name: 'Red Line', route: 'Hebbala to Sarjapura', segments: [seg('Hebbala to Sarjapura', 'proposed', 37)] }] },
  { id: 'nashik', name: 'Nashik', aliases: [], lines: [] },
];
const now = new Date('2027-01-05T06:00:00Z');
const event = (city, ...titles) => ({ id: `e-${city}`, kind: 'start', city, date: '2027-01-04T06:00:00.000Z', confirmedAt: '2027-01-05T02:00:00.000Z', sources: titles.map((title, i) => ({ title, url: `https://x.test/${i}`, name: `P${i}` })) });
const run = (...events) => updateLines({}, events, make(), now);

test('routes are read from real headlines', () => {
  const [mumbai, bengaluru] = make();
  for (const [title, city, want] of [
    ['Cabinet approves Mumbai Metro extension from GIFT City to Shahpur', mumbai, 'GIFT City > Shahpur'],
    ["Maharashtra Approves Mumbai Metro's Rs 23,487-Crore Line 11 Linking Wadala And Gateway Of India, Fares Announced", mumbai, 'Wadala > Gateway of India'],
    ['Maharashtra Govt Approves Metro Line 13 Linking Mira-Bhayandar With Vasai-Virar', mumbai, 'Mira-Bhayandar > Vasai-Virar'],
    ['Karnataka Govt. approves ₹19,101 crore Bengaluru–Tumakuru Metro Extension Project', bengaluru, 'Bengaluru > Tumakuru'],
    ['Maharashtra Govt Approves Metro Line 13; MMRDA To Raise ₹13,294 Crore Through External Loans', mumbai, undefined],
    ['Cabinet approves extension of existing North-South corridor of Mumbai Metro', mumbai, undefined],
    ['Cabinet approves Mumbai Metro Phase 2', mumbai, undefined],
  ]) assert.equal(findRoute(title, city)?.join(' > '), want, title);
});

test('a new route becomes a new approved line, once', () => {
  const e = event('bengaluru', 'Karnataka Govt. approves Bengaluru–Tumakuru Metro Extension Project', 'Bengaluru-Tumakuru metro project gets Karnataka Cabinet nod: 59.6 km line');
  const r = run(e);
  assert.equal(r.added.length, 1);
  assert.deepEqual(r.added[0].line.segments, [{ name: 'Bengaluru to Tumakuru', km: 59.6, status: 'approved' }]);
  assert.equal(applyNews(make(), r)[1].lines.length, 2);
  assert.deepEqual(updateLines(r, [e], make(), now).changed, []);
});

test('a city can get its first line', () => {
  const r = run(event('nashik', 'Cabinet approves Nashik metro line from Gangapur to Mumbai Naka', 'Union Cabinet clears 22.4 km Nashik Metro project'));
  assert.equal(r.added[0].line.name, 'Gangapur to Mumbai Naka');
});

test('a proposed line that gets approved moves on instead of being added again', () => {
  const byNumber = run(event('mumbai', 'Maharashtra approves Mumbai Metro Line 14', 'Mumbai Metro Line 14 gets state cabinet nod'));
  assert.equal(byNumber.added.length, 0);
  assert.equal(applyNews(make(), byNumber)[0].lines[1].segments[0].status, 'approved');
  const byRoute = run(event('bengaluru', 'Cabinet approves Bengaluru metro line from Hebbal to Sarjapur', 'Centre clears Bengaluru Metro Phase 3A'));
  assert.equal(byRoute.added.length, 0);
  assert.equal(Object.values(byRoute.statuses)[0].status, 'approved');
});

test('a new number without a route is added, then completed when the route is known', () => {
  const first = run(event('mumbai', 'Maharashtra approves Mumbai Metro Line 16', 'Mumbai Metro Line 16 gets cabinet nod'));
  assert.equal(first.added[0].line.route, 'Route not reported yet');
  const later = event('mumbai', 'Maharashtra approves Mumbai Metro Line 16', 'Cabinet approves Mumbai Metro Line 16 from Kurla to Panvel');
  const second = updateLines(first, [later], make(), now);
  assert.deepEqual(second.added.map((x) => x.line.route), ['Kurla to Panvel']);
});

test('in-principle approval is only a proposal, even when some headlines just say approved', () => {
  const e = event('bengaluru', 'Karnataka Govt. approves Bengaluru–Tumakuru Metro Extension Project', 'Bengaluru-Tumakuru metro project gets Karnataka Cabinet nod');
  const other = { ...e, id: 'p', kind: 'progress', confirmedAt: null, sources: [{ title: 'Karnataka Cabinet gives ‘in-principle’ approval for Tumakuru Metro', url: 'https://x.test/p', name: 'M' }] };
  assert.equal(run(e, other).added[0].line.segments[0].status, 'proposed');
});

test('vague, unconfirmed or ignored approvals add nothing', () => {
  assert.deepEqual(run(event('mumbai', 'Cabinet approves Mumbai Metro Phase 4', 'Centre clears Mumbai Metro expansion project')).added, []);
  const e = event('nashik', 'Cabinet approves Nashik metro line from Gangapur to Mumbai Naka');
  assert.deepEqual(run({ ...e, confirmedAt: null }).added, []);
  assert.deepEqual(updateLines({ ignored: [e.id] }, [e], make(), now).added, []);
});

test('once written into lines.json by hand, the automatic copy goes', () => {
  const r = run(event('nashik', 'Cabinet approves Nashik metro line from Gangapur to Mumbai Naka'));
  const byHand = make();
  byHand[2].lines.push({ name: 'Line 1', route: 'Gangapur to Mumbai Naka', segments: [seg('Gangapur to Mumbai Naka', 'building', 20)] });
  assert.deepEqual(updateLines(r, [], byHand, now).added, []);
});
