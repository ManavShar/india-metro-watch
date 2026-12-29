import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { targetDate, upcoming } from '../site/timeline.js';

const ym = (t) => { const d = targetDate(t); return d && `${d.getFullYear()}-${d.getMonth() + 1}`; };

test('target text becomes the end of its period', () => {
  assert.equal(ym('January 2027'), '2027-1');
  assert.equal(ym('early 2027'), '2027-3');
  assert.equal(ym('2030'), '2030-12');
  assert.equal(ym('December 2027 to December 2028'), '2028-12');
  assert.equal(ym(undefined), null);
});

test('every target in the data can be placed on the timeline', () => {
  const { cities } = JSON.parse(readFileSync(new URL('../site/data/lines.json', import.meta.url)));
  for (const c of cities) for (const l of c.lines) for (const s of l.segments) if (s.target) assert.ok(targetDate(s.target), `${c.name}: ${s.target}`);
});

test('rows are soonest first, grouped by line and target, without open sections', () => {
  const s = (name, status, target) => ({ name, status, target });
  const { rows, undated } = upcoming([{ id: 'x', lines: [
    { name: 'A', segments: [s('a1', 'building', '2030'), s('a2', 'open'), s('a3', 'approved')] },
    { name: 'B', segments: [s('b1', 'building', 'early 2027'), s('b2', 'building', 'early 2027')] },
  ] }]);
  assert.deepEqual(rows.map((r) => r.sections), [['b1', 'b2'], ['a1']]);
  assert.deepEqual(undated.map((u) => u.section.name), ['a3']);
});
