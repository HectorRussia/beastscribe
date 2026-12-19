import test from 'node:test';
import assert from 'node:assert/strict';
import { journeyAt, creatureAt } from './journey.js';
const bounds = { heroEnd: 1800, forestStart: 3800, forestEnd: 5200, viewport: 800 };
test('scrolling backward restores the closed book and removes the forest', () => {
  const beginning = journeyAt(0, bounds);
  assert.equal(beginning.open, 0);
  assert.equal(beginning.forestMix, 0);
  assert.equal(journeyAt(1800, bounds).open, 1);
  assert.equal(journeyAt(3800, bounds).forestMix, 1);
  assert.deepEqual(journeyAt(0, bounds), beginning);
});
test('camera phases stay finite, bounded and continuous at scene boundaries', () => {
  for (const position of [-500, 0, 1800, 3800, 5200, 9000]) {
    const state = journeyAt(position, bounds);
    for (const value of Object.values(state)) assert.ok(Number.isFinite(value) && value >= 0 && value <= 1);
    const before = journeyAt(position - 0.01, bounds), after = journeyAt(position + 0.01, bounds);
    for (const key of Object.keys(state)) assert.ok(Math.abs(before[key] - after[key]) < 0.001);
  }
});
test('collapsed scroll ranges do not produce NaN', () => {
  const state = journeyAt(0, { heroEnd: 0, forestStart: 0, forestEnd: 0, viewport: 0 });
  for (const value of Object.values(state)) assert.ok(Number.isFinite(value));
});

const chapterStarts = [3800, 5360, 6920, 8480, 10040, 11600];
test('direct chapter navigation selects the matching creature completely', () => {
  chapterStarts.forEach((start, index) => {
    const result = creatureAt(start, chapterStarts, 800);
    assert.equal(result.current, index);
    assert.equal(result.blend, 1);
  });
});
test('creature transitions crossfade continuously and reverse without stale state', () => {
  for (let i = 1; i < chapterStarts.length; i++) {
    const start = chapterStarts[i];
    assert.deepEqual(creatureAt(start - 200, chapterStarts, 800), { current: i, previous: i - 1, blend: 0.5 });
    const before = creatureAt(start - 400.01, chapterStarts, 800);
    const after = creatureAt(start - 399.99, chapterStarts, 800);
    assert.equal(before.current, i - 1);
    assert.ok(after.blend < 0.00001);
  }
  creatureAt(13000, chapterStarts, 800);
  assert.deepEqual(creatureAt(0, chapterStarts, 800), { current: 0, previous: 0, blend: 1 });
});
