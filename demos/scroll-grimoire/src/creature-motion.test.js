import test from 'node:test';
import assert from 'node:assert/strict';
import { creatureMotion, regionWeight, motionWeights, spring, stepSpring, createMotionState, updateMotion, deformPoint, alphaAt, selectCreatureHit } from './creature-motion.js';

const config = creatureMotion.warden;
test('anatomical ellipses peak at their centers and smoothly reach zero at their boundary', () => {
  for (const region of Object.values(config.regions)) {
    const [u, v] = region.center, [rx, ry] = region.radius;
    assert.equal(regionWeight(u, v, region), 1);
    assert.ok(regionWeight(u + rx / 2, v, region) > 0);
    assert.ok(regionWeight(u + rx * .999, v, region) < .00001);
    assert.equal(regionWeight(u + rx * 2, v + ry, region), 0);
  }
});
test('head and crown move while hooves remain anchored; ear and chest masks are local', () => {
  assert.ok(motionWeights(.735, .7, config)[0] > .95);
  assert.ok(motionWeights(.51, .91, config)[1] > .95);
  assert.ok(motionWeights(.63, .754, config)[2] > .95);
  assert.ok(motionWeights(.68, .44, config)[3] > .95);
  assert.deepEqual(motionWeights(.60, .03, config), [0, 0, 0, 0]);
  assert.equal(motionWeights(.15, .5, config)[2], 0);
  assert.deepEqual(Object.keys(creatureMotion), ['warden']);
});
test('springs settle back to zero without snapping after leaving hover', () => {
  const state = spring();
  for (let i = 0; i < 120; i++) stepSpring(state, 1, 1 / 60);
  const before = state.value;
  stepSpring(state, 0, 1 / 60);
  assert.ok(state.value > .9 && state.value < before);
  for (let i = 0; i < 600; i++) stepSpring(state, 0, 1 / 60);
  assert.ok(Math.abs(state.value) < 1e-8);
  assert.ok(Math.abs(state.velocity) < 1e-8);
});
test('spring frame integration remains finite after a long background pause', () => {
  const state = spring();
  stepSpring(state, 1, 600);
  assert.ok(state.value > 0 && state.value < .2);
  assert.ok(Number.isFinite(state.velocity));
});
test('hover drives directional head movement, delayed antlers and irregular ear intervals', () => {
  const state = createMotionState();
  let pose;
  for (let i = 0; i < 20; i++) pose = updateMotion(state, { u: .9, v: .85 }, i / 60, 1 / 60, () => .5);
  assert.ok(pose.x > 0 && pose.y > 0 && pose.wake > .5);
  assert.ok(pose.lag < pose.x + pose.y * .35);
  assert.equal(state.nextEar, 3.1);
  assert.notEqual(pose.ear, 0);
  for (let i = 0; i < 600; i++) pose = updateMotion(state, null, 1 + i / 60, 1 / 60);
  for (const key of ['x', 'y', 'lag', 'ear', 'wake']) assert.ok(Math.abs(pose[key]) < 1e-7, key);
  assert.ok(Math.abs(pose.breath) <= .181);
});
test('deformation is bounded and preserves the planted hooves', () => {
  const pose = { x: 1, y: 1, lag: 1.4, ear: 1, wake: 1, breath: 1, time: 2 };
  const out = [0, 0, 0];
  for (let u = 0; u <= 1; u += .025) for (let v = 0; v <= 1; v += .025) {
    const x = (u - .5) * 4.7, y = (v - .5) * 7.05;
    deformPoint(x, y, motionWeights(u, v, config), pose, out);
    assert.ok(Math.hypot(out[0] - x, out[1] - y, out[2]) < .3);
  }
  deformPoint(.5, -3.3, motionWeights(.6, .03, config), pose, out);
  assert.equal(out[0], .5); assert.equal(out[1], -3.3);
});
test('alpha lookup converts bottom-up UV to top-down image pixels, including edges', () => {
  const mask = { width: 2, height: 2, data: new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 64, 0, 0, 0, 128]) };
  assert.equal(alphaAt(mask, 0, 1), 1);
  assert.equal(alphaAt(mask, 1, 1), 0);
  assert.equal(alphaAt(mask, 1, 0), 128 / 255);
  assert.equal(alphaAt(mask, -.1, .5), 0);
});
test('hover selects the nearest enabled opaque creature and rejects transparent/crossfade regions', () => {
  const hit = (key, opacity, alpha) => ({ object: { userData: { creatureKey: key, opacity } }, uv: { x: .5, y: .5 }, alpha });
  const warden = hit('warden', 1, .9);
  const others = [hit('dragon', 1, 1), hit('warden', 1, 0), hit('warden', .3, 1)];
  const keys = new Set(['warden']);
  assert.equal(selectCreatureHit([...others, warden], keys, h => h.alpha), warden);
  assert.equal(selectCreatureHit(others, keys, h => h.alpha), null);
  assert.equal(selectCreatureHit([warden], new Set(), h => h.alpha), null);
});
