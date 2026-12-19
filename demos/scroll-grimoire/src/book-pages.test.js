import test from 'node:test';
import assert from 'node:assert/strict';
import { bookLeaves, pageTurnAt, pageGeometry, coverAngleAt, bookPoseAt, pageSurface } from './book-pages.js';
import { creatures } from './creatures.js';

test('each resting spread pairs one unique creature illustration with its own lore', () => {
  const leaves = bookLeaves(6);
  const spreads = Array.from({ length: 6 }, (_, turned) => ({
    lore: turned === 0 ? 0 : leaves[turned - 1].back,
    illustration: turned === leaves.length ? 5 : leaves[turned].front,
  }));
  assert.equal(new Set(spreads.map((s) => s.illustration)).size, 6);
  for (const spread of spreads) assert.equal(spread.lore, spread.illustration);
  assert.deepEqual(spreads.at(-1), { lore: 5, illustration: 5 });
});

test('only one leaf turns at a time, with a pause between creatures and no final duplicate turn', () => {
  for (let p = 0; p <= 1; p += 0.001) {
    const flips = bookLeaves(6).map((_, i) => pageTurnAt(p, i));
    assert.ok(flips.filter((f) => f > 0 && f < 1).length <= 1);
  }
  assert.deepEqual(bookLeaves(6).map((_, i) => pageTurnAt(0, i)), [0, 0, 0, 0, 0]);
  assert.deepEqual(bookLeaves(6).map((_, i) => pageTurnAt(1, i)), [1, 1, 1, 1, 1]);
});

test('all eleven creatures have distinct pages and the last five turn before the intro ends', () => {
  assert.equal(creatures.length, 11);
  assert.equal(creatures.filter((c) => c.isNew).length, 5);
  assert.equal(new Set(creatures.map((c) => c.image)).size, 11);
  const leaves = bookLeaves(creatures.length);
  for (let p = 0; p <= 1; p += 0.001) {
    const flips = leaves.map((_, i) => pageTurnAt(p, i, leaves.length));
    assert.ok(flips.filter((f) => f > 0 && f < 1).length <= 1);
  }
  assert.ok(leaves.every((_, i) => pageTurnAt(1, i, leaves.length) === 1));
  assert.ok(leaves.every((_, i) => pageTurnAt(0, i, leaves.length) === 0));
  for (let turned = 1; turned <= leaves.length; turned++) {
    const right = turned === leaves.length ? creatures.length - 1 : leaves[turned].front;
    assert.equal(leaves[turned - 1].back, right);
  }
});

test('reverse page texture reads left to right when viewed from behind', () => {
  const front = pageGeometry(2, 3), back = pageGeometry(2, 3, true);
  for (let i = 0; i < front.attributes.uv.count; i++) {
    assert.ok(Math.abs(back.attributes.uv.getX(i) + front.attributes.uv.getX(i) - 1) < 1e-6);
    assert.equal(back.attributes.uv.getY(i), front.attributes.uv.getY(i));
    assert.equal(back.attributes.position.getX(i), front.attributes.position.getX(i));
  }
  front.dispose(); back.dispose();
});

test('curled paper stays attached to the spine and settles to the same resting shape', () => {
  for (const t of [0, 0.1, 0.3, 0.5, 0.8, 1]) {
    assert.deepEqual(pageSurface(0, 1, 2.2, 3.3, t), [0, 1, 0]);
    for (let x = 0; x <= 2.2; x += 0.1) {
      const point = pageSurface(x, 0, 2.2, 3.3, t);
      assert.ok(point.every(Number.isFinite));
    }
  }
  for (const x of [0, 0.5, 1, 2.2]) {
    const before = pageSurface(x, 0.8, 2.2, 3.3, 0);
    const after = pageSurface(x, 0.8, 2.2, 3.3, 1);
    before.forEach((value, i) => assert.ok(Math.abs(value - after[i]) < 1e-9));
  }
  assert.ok(pageSurface(2.2, 0, 2.2, 3.3, 0.5)[2] < -0.8);
});

test('cover is fully open before any creature page turns and restores exactly on reverse scroll', () => {
  assert.equal(Math.abs(coverAngleAt(0)), 0);
  assert.equal(coverAngleAt(1), -3.06);
  assert.equal(coverAngleAt(0.42), -3.06);
  assert.equal(Math.abs(coverAngleAt(0.12)), 0);
  for (let p = 0; p < 1; p += 0.001) assert.ok(Math.abs(coverAngleAt(p + 0.001) - coverAngleAt(p)) < 0.03);
});

test('final spread finishes before the back cover closes; front cover stays on the left', () => {
  const leafCount = creatures.length - 1;
  for (const p of [0.82, 0.85, 0.875]) {
    const pose = bookPoseAt(p);
    assert.equal(pose.closing, 0);
    assert.equal(pose.openingAngle, -3.06);
    assert.equal(Math.abs(pose.backCoverAngle), 0);
    assert.ok(bookLeaves(creatures.length).every((_, i) => pageTurnAt(pose.reading, i, leafCount) === 1));
  }
  for (const p of [0.99, 1, 1.5]) {
    const pose = bookPoseAt(p);
    assert.equal(pose.closing, 1);
    assert.equal(pose.openingAngle, -3.06);
    assert.equal(pose.backCoverAngle, -3.06);
    assert.equal(pose.unfolding, 0);
  }
  const forward = Array.from({ length: 1001 }, (_, i) => bookPoseAt(i / 1000));
  for (let i = 1000; i >= 0; i--) {
    assert.deepEqual(bookPoseAt(i / 1000), forward[i]);
    if (i) assert.ok(Math.abs(forward[i].backCoverAngle - forward[i - 1].backCoverAngle) < 0.05);
  }
});
test('opening hint fades during closing and restores when scrolling back to the last spread', () => {
  assert.equal(bookPoseAt(0).hintOpacity, 1);
  assert.equal(bookPoseAt(0.88).hintOpacity, 1);
  assert.ok(bookPoseAt(0.90).hintOpacity > 0 && bookPoseAt(0.90).hintOpacity < 1);
  assert.equal(bookPoseAt(0.94).hintOpacity, 0);
  assert.equal(bookPoseAt(1).hintOpacity, 0);
  const reverse = [1, 0.96, 0.94, 0.92, 0.90, 0.88, 0.85].map((p) => bookPoseAt(p).hintOpacity);
  assert.ok(reverse.every((opacity, i) => i === 0 || opacity >= reverse[i - 1]));
  assert.equal(reverse.at(-1), 1);
});
