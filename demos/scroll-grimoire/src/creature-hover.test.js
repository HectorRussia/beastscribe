import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCreatureHover } from './creature-hover.js';

function fixture(t) {
  const saved = new Map(['document', 'addEventListener', 'removeEventListener', 'scrollY', 'performance'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const listeners = new Map(), classes = new Set();
  let now = 0, blocked = false, reads = 0;
  const element = { closest: () => blocked };
  const data = new Uint8ClampedArray(256 * 384 * 4);
  for (let y = 0; y < 384; y++) for (let x = 0; x < 256; x++) data[(y * 256 + x) * 4 + 3] = x > 170 ? 0 : 255;
  const add = (key, fn) => { if (!listeners.has(key)) listeners.set(key, new Set()); listeners.get(key).add(fn); };
  const remove = (key, fn) => listeners.get(key)?.delete(fn);
  const doc = {
    hidden: false, querySelector: () => null,
    body: { classList: { toggle: (key, value) => value ? classes.add(key) : classes.delete(key) } },
    elementFromPoint: () => { reads++; return element; },
    createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ width: 256, height: 384, data }) }) }),
    addEventListener: add, removeEventListener: remove,
  };
  for (const [key, value] of Object.entries({ document: doc, addEventListener: add, removeEventListener: remove, scrollY: 0, performance: { now: () => now } }))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const texture = new THREE.Texture({ width: 1024, height: 1536 });
  const spirit = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 7.05, 48, 72), new THREE.MeshBasicMaterial({ map: texture }));
  spirit.userData.creatureKey = 'warden';
  const parent = new THREE.Group(); parent.add(spirit);
  const camera = new THREE.PerspectiveCamera(43, 1.25, .1, 100); camera.position.z = 10;
  const hover = createCreatureHover([{ spirit }], camera, { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }) });
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <map_fragment>' };
  spirit.material.onBeforeCompile(shader);
  const fire = (type, extra = {}) => { for (const fn of listeners.get(type) ?? []) fn({ clientX: 500, clientY: 400, pointerType: 'mouse', target: element, ...extra }); };
  let time = 0;
  const frame = (dt = 1 / 60) => { time += dt; now += dt * 1000; hover.frame(time, dt); };
  t.after(() => {
    hover.dispose(); spirit.geometry.dispose(); spirit.material.dispose(); texture.dispose();
    for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
  });
  return { hover, fire, frame, spirit, parent, doc, shader, listeners,
    hovered: () => classes.has('creature-hovered'), reads: () => reads, block: value => { blocked = value; },
    wake: () => shader.uniforms.creatureLife.value.x };
}

test('real raycast follows the deformed proxy and rejects the transparent part of the plane', t => {
  const f = fixture(t);
  f.fire('pointermove'); f.frame(); assert.equal(f.hovered(), true);
  for (let i = 0; i < 60; i++) f.frame();
  assert.ok(f.wake() > .95);
  f.fire('pointermove', { clientX: 650 }); f.frame(.06);
  assert.equal(f.hovered(), false);
  for (let i = 0; i < 360; i++) f.frame();
  assert.ok(Math.abs(f.wake()) < 1e-6);
});
test('stationary pointer is repicked at most 20 Hz and loses hover when chapter fades', t => {
  const f = fixture(t);
  f.fire('pointermove');
  for (let i = 0; i < 120; i++) f.frame(1 / 120);
  assert.ok(f.reads() <= 20 && f.reads() >= 16);
  f.spirit.material.opacity = .3; f.frame(.06);
  assert.equal(f.hovered(), false);
  f.spirit.material.opacity = 1; f.parent.visible = false; f.frame(.06);
  assert.equal(f.hovered(), false);
});
test('controls, dialogs and page exit cannot leave a stuck creature cursor', t => {
  const f = fixture(t);
  f.fire('pointermove'); f.frame(); assert.equal(f.hovered(), true);
  f.block(true); f.fire('pointermove'); assert.equal(f.hovered(), false);
  f.block(false); f.fire('pointermove'); f.frame(.06); assert.equal(f.hovered(), true);
  f.doc.querySelector = () => ({}); f.frame(.06); assert.equal(f.hovered(), false);
  f.doc.querySelector = () => null; f.fire('pointermove'); f.frame(.06);
  f.fire('pointerleave'); assert.equal(f.hovered(), false);
});
test('touch tap plays a short response and settles; touch swipe does not trigger it', t => {
  const f = fixture(t);
  f.fire('pointerdown', { pointerType: 'touch' });
  f.fire('pointerup', { pointerType: 'touch', clientX: 530 });
  f.frame(); assert.equal(f.wake(), 0);
  f.fire('pointerdown', { pointerType: 'touch' }); f.fire('pointerup', { pointerType: 'touch' });
  for (let i = 0; i < 60; i++) f.frame();
  assert.ok(f.wake() > .95); assert.equal(f.hovered(), false);
  for (let i = 0; i < 480; i++) f.frame();
  assert.ok(Math.abs(f.wake()) < 1e-6);
});
test('reduced motion disables picking and tap; hide and disposal clear interaction', t => {
  const f = fixture(t);
  f.fire('pointermove'); f.frame(); assert.equal(f.hovered(), true);
  f.hover.setEnabled(false); assert.equal(f.hovered(), false);
  const wake = f.wake(), reads = f.reads();
  f.fire('pointerdown', { pointerType: 'touch' }); f.fire('pointerup', { pointerType: 'touch' });
  for (let i = 0; i < 60; i++) f.frame();
  assert.equal(f.wake(), wake); assert.equal(f.reads(), reads);
  f.hover.setEnabled(true); f.fire('pointermove'); f.frame(.06); assert.equal(f.hovered(), true);
  f.doc.hidden = true; f.fire('visibilitychange'); assert.equal(f.hovered(), false);
  f.hover.dispose();
  assert.ok([...f.listeners.values()].every(set => set.size === 0));
});
