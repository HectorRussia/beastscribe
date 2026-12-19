import test from 'node:test';
import assert from 'node:assert/strict';
import { canTurnBook, canDragBook, spreadStops, spreadAt, turnPlan, pointerTurnPlan, dragTurn, releaseMotion, trackPointer, pointerVelocity, gestureAxis } from './book-gesture.js';
import { bookPoseAt, pageTurnAt } from './book-pages.js';

test('every manual stop is a fully resting spread within the original open-book scroll range', () => {
  for (const count of [1, 5, 10, 20]) {
    const stops = spreadStops(count);
    assert.equal(stops.length, count + 1);
    stops.forEach((p, index) => {
      assert.ok(canTurnBook(p)); assert.equal(spreadAt(p, count), index);
      const pose = bookPoseAt(p);
      assert.equal(pose.openingAngle, -3.06); assert.equal(pose.closing, 0);
      for (let leaf = 0; leaf < count; leaf++) assert.equal(pageTurnAt(pose.reading, leaf, count), leaf < index ? 1 : 0);
    });
  }
});
test('input only enables after full opening and disables before closing or forest scenes', () => {
  for (const p of [0, .2, .327, .88, .99, 1]) assert.equal(canTurnBook(p), false);
  for (const p of [.328, .6, .879]) assert.equal(canTurnBook(p), true);
});
test('keyboard plans advance exactly one spread in either direction; boundaries never enter cover phases', () => {
  const stops = spreadStops(10);
  stops.forEach((p, i) => {
    for (const direction of [-1, 1]) {
      const plan = turnPlan(p, direction, 10), target = Math.max(0, Math.min(10, i + direction));
      assert.equal(plan.to, target); assert.equal(plan.destination, stops[target]);
      assert.equal(plan.boundary, target === i);
    }
  });
  assert.equal(turnPlan(.87, 1, 10).destination, .87);
});
test('drag scrubs only the selected leaf, forward and backward; strictly more than half commits', () => {
  const stops = spreadStops(10);
  for (const direction of [-1, 1]) {
    const plan = turnPlan(stops[5], direction, 10);
    for (const fraction of [0, .2, .5, .501, 1]) {
      const turn = dragTurn(plan, -direction * fraction * 200, 200);
      assert.ok(Math.abs(turn.fraction - fraction) < 1e-9);
      assert.equal(releaseMotion(plan, turn.fraction).progress, fraction > .5 ? stops[5 + direction] : stops[5]);
      const turns = Array.from({ length: 10 }, (_, leaf) => pageTurnAt(bookPoseAt(turn.progress).reading, leaf, 10));
      assert.ok(Math.abs(turns[direction > 0 ? 5 : 4] - (direction > 0 ? fraction : 1 - fraction)) < 1e-8, 'visible angle follows pointer linearly');
      assert.ok(turns.filter(value => value > 1e-8 && value < 1 - 1e-8).length <= 1);
    }
  }
});

test('cover drags invert the existing cover curves and remain reversible at partial poses', () => {
  const stops = spreadStops(10);
  for (const [p, side, kind, reverse] of [[0, 1, 'opening', false], [stops[0], -1, 'opening', true],
    [stops[10], 1, 'closing', false], [.99, -1, 'closing', true]]) {
    const plan = pointerTurnPlan(p, side, 10);
    assert.equal(plan.kind, kind); assert.equal(plan.reverse, reverse);
    for (const fraction of [.05, .2, .5, .8, .95]) {
      const turn = dragTurn(plan, -plan.direction * fraction * 500, 500), pose = bookPoseAt(turn.progress);
      const visible = kind === 'opening' ? -pose.openingAngle / 3.06 : pose.closing;
      assert.ok(Math.abs(visible - (reverse ? 1 - fraction : fraction)) < 1e-6);
      const resumed = pointerTurnPlan(turn.progress, side, 10);
      assert.ok(Math.abs(dragTurn(resumed, 0, 500).progress - turn.progress) < 1e-6);
    }
  }
  assert.equal(pointerTurnPlan(stops[0], 1, 10).kind, 'page');
  assert.equal(pointerTurnPlan(stops.at(-1), -1, 10).kind, 'page');
  assert.equal(pointerTurnPlan(stops.at(-1), -1, 10).to, 9);
  for (const p of [0, .2, .6, .95, 1]) assert.ok(canDragBook(p));
  for (const p of [-.01, 1.001, 2]) assert.ok(!canDragBook(p));
});

test('release uses momentum, ignores tiny jitter and bounds duration with a monotone settling curve', () => {
  const plan = turnPlan(spreadStops(10)[5], 1, 10);
  assert.equal(releaseMotion(plan, .3, 0).target, 0);
  assert.equal(releaseMotion(plan, .3, 2).target, 1);
  assert.equal(releaseMotion(plan, .8, -2).target, 0);
  assert.equal(releaseMotion(plan, .02, 10).target, 0);
  assert.ok(releaseMotion(plan, .7, 3).duration < releaseMotion(plan, .7, .2).duration);
  for (const velocity of [-100, -2, 0, .2, 2, 100]) for (const fraction of [0, .2, .5, .8, 1]) {
    const release = releaseMotion(plan, fraction, velocity);
    assert.ok(release.duration >= .18 && release.duration <= .95);
    let previous = 0;
    for (let i = 0; i <= 100; i++) { const value = release.easing(i / 100); assert.ok(value >= previous - 1e-9 && value <= 1 + 1e-9); previous = value; }
    assert.equal(release.easing(0), 0); assert.equal(release.easing(1), 1);
  }
});

test('velocity uses recent time-based samples and loses momentum after a held release', () => {
  const samples = [];
  for (const [x, time] of [[500, 0], [480, 20], [440, 60], [400, 100]]) trackPointer(samples, x, time);
  assert.equal(pointerVelocity(samples, 100), -1000);
  assert.equal(pointerVelocity(samples, 250), 0);
  trackPointer(samples, 400, 300); assert.equal(pointerVelocity(samples, 300), 0);
  trackPointer(samples, 430, 330); assert.equal(pointerVelocity(samples, 330), 1000);
});
test('long resting pauses are skipped without changing the visible pose; already-curled leaves stay continuous', () => {
  const late = turnPlan(.86, -1, 10);
  const firstMove = dragTurn(late, 1, 200);
  assert.ok(firstMove.progress > late.start && firstMove.progress < late.end);
  const half = (late.start + late.end) / 2;
  const resumed = turnPlan(half + .0001, -1, 10);
  assert.ok(Math.abs(dragTurn(resumed, 0, 200).progress - half - .0001) < 1e-9);
});
test('wrong-way or excessive drags clamp safely, including first and last spreads', () => {
  const plan = turnPlan(spreadStops(10)[3], 1, 10);
  assert.equal(dragTurn(plan, 1000, 200).fraction, 0);
  assert.equal(dragTurn(plan, -1000, 200).fraction, 1);
  for (const [p, direction] of [[.3362, -1], [.87, 1]]) {
    const boundary = turnPlan(p, direction, 10);
    assert.equal(dragTurn(boundary, 1000, 200).progress, p);
  }
});
test('touch direction waits for intent and distinguishes horizontal page turns from native vertical pan', () => {
  assert.equal(gestureAxis(3, 2), null);
  assert.equal(gestureAxis(15, 14), null);
  assert.equal(gestureAxis(-20, 4), 'horizontal');
  assert.equal(gestureAxis(3, -20), 'vertical');
});
