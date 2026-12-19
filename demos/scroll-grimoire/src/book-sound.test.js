import test from 'node:test';
import assert from 'node:assert/strict';
import { bookMotionAt } from './book-pages.js';
import { createBookSoundTracker, createTurnGate } from './book-sound.js';

const ids = ['cover-open', ...Array.from({ length: 10 }, (_, i) => `page-${i}`), 'cover-close'];
test('forward scroll sounds once for the opening cover, every leaf and closing cover', () => {
  const tracker = createBookSoundTracker(), cues = [];
  for (let i = 0; i <= 10000; i++) cues.push(...tracker.update(bookMotionAt(i / 10000, 10)));
  assert.deepEqual(cues.map((cue) => cue.id), ids);
  assert.ok(cues.every((cue) => cue.direction === 1));
});
test('reverse scroll sounds each phase once in reverse order', () => {
  const tracker = createBookSoundTracker(), cues = [];
  for (let i = 10000; i >= 0; i--) cues.push(...tracker.update(bookMotionAt(i / 10000, 10)));
  assert.deepEqual(cues.map((cue) => cue.id), ids.toReversed());
  assert.ok(cues.every((cue) => cue.direction === -1));
});
test('stationary scroll, subpixel jitter and reset snapshots stay silent', () => {
  const tracker = createBookSoundTracker();
  for (const p of [.5, .5, .50001, .49999, .5]) assert.deepEqual(tracker.update(bookMotionAt(p, 10)), []);
  tracker.reset();
  assert.deepEqual(tracker.update(bookMotionAt(.95, 10)), []);
  assert.deepEqual(tracker.update(bookMotionAt(.95, 10)), []);
});
test('changing direction in the middle of a leaf sounds once, then continues silently', () => {
  const tracker = createBookSoundTracker();
  tracker.update(bookMotionAt(.34, 10));
  assert.equal(tracker.update(bookMotionAt(.35, 10))[0].id, 'page-0');
  assert.deepEqual(tracker.update(bookMotionAt(.36, 10)), []);
  assert.deepEqual(tracker.update(bookMotionAt(.355, 10)), [{ id: 'page-0', direction: -1 }]);
  assert.deepEqual(tracker.update(bookMotionAt(.35, 10)), []);
});
test('large jumps coalesce to one sound; throttled sounds are discarded with no backlog', () => {
  const tracker = createBookSoundTracker(), gate = createTurnGate(() => .5);
  tracker.update(bookMotionAt(0, 10));
  const cues = tracker.update(bookMotionAt(1, 10));
  assert.equal(cues.length, 12);
  assert.equal(gate.take(cues, 0, 4).id, 'cover-close');
  assert.equal(gate.take(cues, .1, 4), null);
  assert.equal(gate.take([], 1, 4), null);
  assert.ok(gate.take(cues, 1, 4));
});
test('sample selection never repeats adjacent sounds, even with a fixed random source', () => {
  const gate = createTurnGate(() => 0), cues = [{ id: 'page-0', direction: 1 }];
  const picks = Array.from({ length: 20 }, (_, i) => gate.take(cues, i, 4).index);
  assert.ok(picks.every((pick, i) => !i || pick !== picks[i - 1]));
  assert.equal(gate.take(cues, 30, 0), null);
  assert.equal(gate.take(cues, 31, 1).index, 0);
});
