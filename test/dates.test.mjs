import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findTarget, readReport, updateDates } from '../scripts/dates.mjs';
import { applyNews, segmentId } from '../site/timeline.js';

const seg = (name, status, target, also) => ({ name, status, target, also, km: 5 });
const make = () => [
  { id: 'mumbai', name: 'Mumbai', aliases: ['Thane', 'Mira-Bhayandar'], lines: [
    { name: 'Lines 4 and 4A (Green)', route: 'Gaimukh to Wadala', segments: [seg('Gaimukh to Kasarvadavali (4A)', 'building', 'early 2027'), seg('Kasarvadavali to Cadbury Junction', 'building', 'early 2027'), seg('Cadbury Junction to Bhakti Park, Wadala', 'building', 'December 2028')] },
    { name: 'Line 9 (Red)', route: 'Dahisar East to Mira-Bhayandar', segments: [seg('Dahisar East to Kashigaon', 'open'), seg('Kashigaon to Subhash Chandra Bose Stadium', 'building', 'December 2026', ['phase 2'])] },
    { name: 'Line 6 (Pink)', route: 'Lokhandwala to Vikhroli', segments: [seg('Swami Samarth Nagar to Vikhroli EEH', 'building', 'December 2028')] }] },
  { id: 'delhi', name: 'Delhi', aliases: [], lines: [
    { name: 'Golden Line (10)', route: 'Aerocity to Tughlakabad', segments: [seg('Aerocity to Tughlakabad', 'building', '2027')] }] },
  { id: 'chennai', name: 'Chennai', aliases: [], lines: [
    { name: 'Yellow Line (4)', route: 'Poonamallee to Lighthouse', segments: [seg('Poonamallee Bypass to Vadapalani', 'open'), seg('Vadapalani to Lighthouse', 'building')] }] },
];
const date = '2026-12-24T06:00:00.000Z', now = new Date('2026-12-29T06:00:00Z');
const item = (title, source = 'A', d = date) => ({ title, source, url: `https://x.test/${source}/${title.length}`, date: d });
const read = (title) => { const r = readReport(item(title), make()); return r && `${r.target} ${r.ids.map((i) => i.split('|')[2]).join(' + ')}`; };

test('dates are read as written, and a bare month means the next one', () => {
  for (const [title, want] of [
    ['to open in January 2027', 'January 2027'], ['to open in Jan', 'January 2027'], ['opening by December', 'December 2026'],
    ['completed in Aug ’27', 'August 2027'], ['services by mid-2027', 'mid-2027'], ['to open by end of 2027', 'late 2027'], ['ready by 2028', '2028'],
    ['may open soon', null], ['moved from March 2027 to June 2027', null], ['opened in March 2024', null],
  ]) assert.equal(findTarget(title, date), want, title);
});

test('real headlines match the right section', () => {
  const second = 'Kashigaon to Subhash Chandra Bose Stadium', first = 'Gaimukh to Kasarvadavali (4A) + Kasarvadavali to Cadbury Junction';
  for (const [title, want] of [
    ['Metro Line 9: Second phase from Kashigaon to Mira-Bhayandar to open in Jan', `January 2027 ${second}`],
    ['Mumbai Metro Line 9 Phase 2: Kashigaon To Mira-Bhayandar Stretch To Open In January 2027', `January 2027 ${second}`],
    ['Thane Metro Line 4 First Phase From Gaimukh To Cadbury Junction Set To Open In March 2027', `March 2027 ${first}`],
    ['Mumbai Metro Line 6 likely to open by June 2029', 'June 2029 Swami Samarth Nagar to Vikhroli EEH'],
  ]) assert.equal(read(title), want, title);
});

test('headlines about something else are ignored', () => {
  for (const title of [
    'Mumbai Metro Line 4 to open by 2028', // which of three sections?
    'Delhi Metro Golden Line Tughlaqabad-Sangam Vihar stretch to open by March 2027', // only part of the section
    'Chennai Metro Yellow Line to start at 6am from Jan 23; check new timings',
    'Alstom to deliver first Mumbai metro line 6 train by December, says official',
    'Mumbai Metro Line 6 trial runs likely by March 2027',
    'Delhi Metro’s Phase-IV corridors to be completed by 2030; trials on Tughlakabad-Aerocity line from mid-2027',
    'Will Mumbai Metro Line 6 open in 2027?',
  ]) assert.equal(read(title), null, title);
});

const id = 'mumbai|Line 9 (Red)|Kashigaon to Subhash Chandra Bose Stadium';
const A = item('Metro Line 9: Second phase from Kashigaon to Mira-Bhayandar to open in Jan', 'Mid-Day');
const B = item('Mumbai Metro Line 9 Phase 2: Kashigaon To Mira-Bhayandar Stretch To Open In January 2027', 'NDTV Profit');

test('one publisher is not enough; two are, even on different days', () => {
  const one = updateDates({}, [A], [], make(), now);
  assert.deepEqual(one.changed, []);
  const two = updateDates(one.store, [B], [], make(), now);
  assert.equal(two.store.updates[id].target, 'January 2027');
  assert.equal(two.store.updates[id].was, 'December 2026');
  assert.deepEqual(updateDates(two.store, [A, B], [], make(), now).changed, []); // reading them again changes nothing
  const shown = applyNews(make(), two.store)[0].lines[1].segments[1];
  assert.equal(shown.target, 'January 2027');
});

test('newer reports replace older ones', () => {
  const { store } = updateDates({}, [A, B], [], make(), now);
  const later = ['P', 'Q'].map((s) => item('Mumbai Metro Line 9 Phase 2 to open by April 2027', s, '2027-01-10T06:00:00.000Z'));
  const u = updateDates(store, later, [], make(), new Date('2027-01-11')).store.updates[id];
  assert.deepEqual([u.target, u.previous, u.was], ['April 2027', 'January 2027', 'December 2026']); // the last date shown, and the hand-kept one
});

test('a hand edit wins over an earlier update', () => {
  const { store } = updateDates({}, [A, B], [], make(), now);
  const edited = make();
  edited[0].lines[1].segments[1].target = 'May 2027';
  assert.equal(applyNews(edited, store)[0].lines[1].segments[1].target, 'May 2027');
});

test('a confirmed opening marks exactly that section open', () => {
  const event = (title, confirmedAt) => ({ kind: 'opening', city: 'mumbai', date, confirmedAt, sources: [{ title, url: 'https://x.test/o', name: 'A' }] });
  const title = 'CM inaugurates Mumbai Metro Line 4 from Gaimukh to Cadbury Junction';
  const ids = make()[0].lines[0].segments.slice(0, 2).map((s) => segmentId('mumbai', make()[0].lines[0], s));
  assert.deepEqual(Object.keys(updateDates({}, [], [event(title, date)], make(), now).store.updates), ids);
  assert.deepEqual(updateDates({}, [], [event(title, null)], make(), now).changed, []);
  assert.deepEqual(updateDates({}, [], [event('Mumbai Metro Line 6 opened', date)], make(), now).changed, []); // may be only part of it
});
