import test from 'node:test';
import assert from 'node:assert/strict';
import { createBookInput } from './book-input.js';
import { spreadStops, spreadAt } from './book-gesture.js';

function fixture(t, initial = spreadStops(10)[5]) {
  const saved = new Map(['document', 'addEventListener', 'removeEventListener', 'performance'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const listeners = new Map(), local = new Map(), classes = new Set(), calls = [], nudges = [];
  let p = initial, pending = null, now = 0, modal = false, hit = true, captured = null, cancels = 0;
  const add = (map, type, fn) => { if (!map.has(type)) map.set(type, new Set()); map.get(type).add(fn); };
  const surface = { style: {}, hidden: true, closest: () => null,
    addEventListener: (type, fn) => add(local, type, fn), removeEventListener: (type, fn) => local.get(type)?.delete(fn),
    setPointerCapture: id => { captured = id; }, hasPointerCapture: id => captured === id,
    releasePointerCapture: () => { captured = null; }, remove() {} };
  const doc = { hidden: false, querySelector: () => modal ? {} : null,
    body: { classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) } },
    addEventListener: (type, fn) => add(listeners, type, fn), removeEventListener: (type, fn) => listeners.get(type)?.delete(fn) };
  for (const [key, value] of Object.entries({ document: doc, performance: { now: () => now },
    addEventListener: (type, fn) => add(listeners, type, fn), removeEventListener: (type, fn) => listeners.get(type)?.delete(fn) }))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const input = createBookInput({ surface, leafCount: 10, getProgress: () => p,
    pick: x => hit ? { direction: x >= 500 ? 1 : -1, pageWidth: 200 } : null,
    scrollTo: (position, options) => { const call = { position, options }; calls.push(call); if (options.immediate) p = position / 10000; else pending = call; },
    cancelScroll: () => { cancels++; pending = null; }, nudge: direction => nudges.push(direction) });
  input.update(p, 10000, 'polygon(0px 0px,100px 0px,100px 100px)');
  const fire = (type, extra = {}) => {
    now += 20;
    const event = { target: surface, clientX: 700, clientY: 400, pointerId: 1, button: 0, pointerType: 'mouse',
      isPrimary: true, cancelable: true, preventDefault() { this.prevented = true; }, ...extra };
    for (const fn of listeners.get(type) ?? []) fn(event);
    if (event.target === surface) for (const fn of local.get(type) ?? []) fn(event);
    return event;
  };
  t.after(() => { input.dispose(); for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } });
  return { input, surface, doc, calls, nudges, classes, fire, listeners, local,
    progress: () => p, cancels: () => cancels, advance: ms => { now += ms; },
    setProgress: value => { p = value; input.update(p, 10000, 'polygon(0px 0px,100px 0px,100px 100px)'); },
    modal: value => { modal = value; }, miss: () => { hit = false; },
    complete() { assert.ok(pending); const call = pending; pending = null; p = call.position / 10000; call.options.onComplete(); input.update(p, 10000, 'polygon(0px 0px,100px 0px,100px 100px)'); } };
}

test('clicks, taps and holds without dragging never turn pages or covers', t => {
  const f = fixture(t);
  for (const p of [0, spreadStops(10)[0], spreadStops(10)[5], .99]) {
    f.setProgress(p);
    for (const pointerType of ['mouse', 'touch']) {
      f.fire('pointerdown', { pointerType }); f.fire('pointerup', { pointerType });
      f.fire('pointerdown', { pointerType, clientX: 400 }); f.advance(1000);
      f.fire('pointerup', { pointerType, clientX: 402 });
    }
    assert.equal(f.progress(), p);
  }
  assert.equal(f.calls.length, 0);
});
test('drag previews scrub actual scroll; short drag snaps back and a long drag commits', t => {
  const f = fixture(t);
  f.fire('pointerdown'); f.fire('pointermove', { clientX: 640 });
  assert.equal(f.calls.at(-1).options.immediate, true); assert.ok(f.classes.has('book-grabbing'));
  f.advance(200); f.fire('pointerup', { clientX: 640 }); f.complete();
  assert.equal(f.progress(), spreadStops(10)[5]); assert.equal(f.classes.has('book-grabbing'), false);
  f.fire('pointerdown'); f.fire('pointermove', { clientX: 440 }); f.advance(200); f.fire('pointerup', { clientX: 440 }); f.complete();
  assert.equal(f.progress(), spreadStops(10)[6]);
});
test('touch vertical pan is never prevented or converted into a tap; horizontal swipe turns', t => {
  const f = fixture(t);
  assert.ok(!f.fire('pointerdown', { pointerType: 'touch' }).prevented);
  assert.ok(!f.fire('pointermove', { pointerType: 'touch', clientX: 695, clientY: 470 }).prevented);
  f.fire('pointerup', { pointerType: 'touch', clientX: 695, clientY: 470 }); assert.equal(f.calls.length, 0);
  f.fire('pointerdown', { pointerType: 'touch' });
  assert.equal(f.fire('pointermove', { pointerType: 'touch', clientX: 540, clientY: 405 }).prevented, true);
  f.fire('pointerup', { pointerType: 'touch', clientX: 540, clientY: 405 }); f.complete();
  assert.equal(spreadAt(f.progress(), 10), 6);
});
test('keyboard uses the same scroll stops and ignores controls, dialogs, modifiers and key repeat', t => {
  const f = fixture(t);
  for (const extra of [{ repeat: true }, { ctrlKey: true }, { target: { closest: () => ({}) } }]) f.fire('keydown', { key: 'ArrowRight', ...extra });
  f.modal(true); f.fire('keydown', { key: 'ArrowRight' }); assert.equal(f.calls.length, 0); f.modal(false);
  assert.equal(f.fire('keydown', { key: 'ArrowLeft' }).prevented, true); f.complete();
  assert.equal(spreadAt(f.progress(), 10), 4);
});
test('keyboard boundaries resist; pointer drags can close both covers and open them again', t => {
  const f = fixture(t, spreadStops(10)[0]);
  f.fire('keydown', { key: 'ArrowLeft' }); assert.deepEqual(f.nudges, [-1]);
  f.setProgress(.87); f.fire('keydown', { key: 'ArrowRight' });
  assert.deepEqual(f.nudges, [-1, 1]); assert.equal(f.calls.length, 0);
  for (const [start, x, endX, destination] of [
    [0, 700, 440, spreadStops(10)[0]],
    [spreadStops(10)[0], 400, 660, 0],
    [spreadStops(10)[10], 700, 440, .99],
    [.99, 400, 660, spreadStops(10)[10]],
  ]) {
    f.setProgress(start); f.fire('pointerdown', { clientX: x });
    f.fire('pointermove', { clientX: endX }); f.advance(200);
    f.fire('pointerup', { clientX: endX }); f.complete();
    assert.equal(f.progress(), destination);
  }
});
test('wheel and pointer cancellation abandon scrubbing without an automatic competing snap', t => {
  const f = fixture(t);
  f.fire('pointerdown'); f.fire('pointermove', { clientX: 640 });
  const count = f.calls.length; f.fire('pointercancel'); f.fire('pointerup');
  assert.equal(f.calls.length, count); assert.equal(f.classes.has('book-grabbing'), false);
  f.fire('keydown', { key: 'ArrowRight' }); const cancels = f.cancels(); f.fire('wheel');
  assert.equal(f.cancels(), cancels + 1);
  assert.ok(!f.fire('keydown', { key: 'PageDown' }).prevented);
});
test('ray misses, reduced motion and forest phases leave input alone; cover input and cleanup work', t => {
  const f = fixture(t);
  f.miss(); f.fire('pointerdown'); f.fire('pointerup'); assert.equal(f.calls.length, 0);
  f.input.setEnabled(false); f.fire('keydown', { key: 'ArrowRight' }); assert.equal(f.calls.length, 0); assert.equal(f.surface.hidden, true);
  f.input.setEnabled(true);
  for (const p of [0, .2, .9, 1]) { f.setProgress(p); assert.ok(!f.fire('keydown', { key: 'ArrowRight' }).prevented); assert.equal(f.surface.hidden, false); }
  for (const p of [-.01, 1.001, 2]) { f.setProgress(p); assert.equal(f.surface.hidden, true); }
  f.input.dispose(); assert.ok([...f.listeners.values(), ...f.local.values()].every(set => set.size === 0));
});

test('quick flick commits below half and finishes faster than a slow release', t => {
  const f = fixture(t);
  f.fire('pointerdown'); f.fire('pointermove', { clientX: 600 }); f.fire('pointerup', { clientX: 600 });
  const fast = f.calls.at(-1);
  assert.equal(fast.position, spreadStops(10)[6] * 10000); f.complete();
  f.setProgress(spreadStops(10)[5]);
  f.fire('pointerdown'); f.fire('pointermove', { clientX: 600 }); f.advance(200); f.fire('pointerup', { clientX: 600 });
  const slow = f.calls.at(-1);
  assert.equal(slow.position, spreadStops(10)[5] * 10000);
  assert.ok(fast.options.duration < slow.options.duration);
});

test('dragging the last spread left page right goes back one creature instead of closing', t => {
  const f = fixture(t, spreadStops(10)[10]);
  f.fire('pointerdown', { clientX: 400 }); f.fire('pointermove', { clientX: 660 }); f.advance(200);
  f.fire('pointerup', { clientX: 660 }); f.complete();
  assert.equal(f.progress(), spreadStops(10)[9]);
});
