import test from 'node:test';
import assert from 'node:assert/strict';
import { createAmbience, holdAudioParam } from './sound.js';
import { bookMotionAt } from './book-pages.js';

function harness(t, options = {}) {
  const original = Object.fromEntries(['AudioContext', 'Audio', 'document', 'fetch', 'localStorage'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const contexts = [], requests = [], media = [], events = {}, storage = new Map(options.saved ? [['bf-demo-sound', options.saved]] : []);
  const param = () => {
    const value = {
      value: 0, calls: [],
      setValueAtTime(v, at) { this.value = v; this.calls.push(['set', v, at]); },
      setTargetAtTime(v, at, decay) { this.value = v; this.calls.push(['target', v, at, decay]); },
      linearRampToValueAtTime(v, at) { this.calls.push(['ramp', v, at]); },
      exponentialRampToValueAtTime() {},
      cancelScheduledValues(at) { this.calls.push(['cancel', at]); },
    };
    if (options.nativeHold !== false) value.cancelAndHoldAtTime = function(at) { this.calls.push(['hold', at]); };
    return value;
  };
  class Context {
    constructor() { this.currentTime = 0; this.sampleRate = 100; this.state = 'suspended'; this.sources = []; this.gains = []; this.oscillators = []; this.attempts = 0; contexts.push(this); }
    createGain() { const node = { gain: param(), connect() {}, disconnect() {} }; this.gains.push(node); return node; }
    createOscillator() {
      const tone = { frequency: param(), connect() {}, disconnect() {}, start() { this.started = true; }, stop(at = 0) { this.stopAt = at; } };
      this.oscillators.push(tone); return tone;
    }
    createBiquadFilter() { return { frequency: param(), connect() {} }; }
    createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
    createBufferSource() {
      const source = { playbackRate: { value: 1 }, connect() {}, disconnect() {}, start() { this.started = true; }, stop(at = 0) { this.stopAt = at; } };
      this.sources.push(source); return source;
    }
    decodeAudioData() { return Promise.resolve({ duration: 2 }); }
    createMediaElementSource(element) { return { mediaElement: element, connect() {} }; }
    resume() {
      this.attempts++;
      if (options.denyFirst && this.attempts === 1) return Promise.reject(new Error('NotAllowedError'));
      this.state = 'running'; return Promise.resolve();
    }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
  }
  const replacements = {
    AudioContext: Context,
    Audio: class {
      constructor() { this.paused = true; this.currentTime = 0; media.push(this); }
      play() { this.paused = false; return Promise.resolve(); }
      pause() { this.paused = true; }
      addEventListener() {}
    },
    document: { hidden: false, addEventListener(name, fn) { events[name] = fn; } },
    fetch: async (url) => { requests.push(url); return { ok: true, arrayBuffer: async () => new ArrayBuffer(0) }; },
    localStorage: { getItem(key) { return storage.get(key) ?? null; }, setItem(key, value) { storage.set(key, value); } },
  };
  for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const button = { textContent: '', disabled: false, contains(target) { return target === this; }, addEventListener(name, fn) { this[name] = fn; }, setAttribute(name, value) { this[name] = value; } };
  t.after(() => { for (const [key, descriptor] of Object.entries(original)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } });
  const audio = createAmbience(button);
  return {
    audio, button, contexts, requests, events, storage, media,
    gesture: async (name = 'pointerdown', target = {}) => { events[name]({ target, isTrusted: true }); await loaded(); },
    samples: () => contexts[0]?.sources.filter((source) => !source.loop) ?? [],
    ambient: () => contexts[0].gains[2].gain,
    master: () => contexts[0].gains[0].gain,
  };
}
const loaded = () => new Promise((resolve) => setImmediate(resolve));

test('default-on prefetches silently; wheel-only scrolling never creates a context', (t) => {
  const h = harness(t);
  assert.equal(h.button['aria-pressed'], 'true');
  assert.match(h.button.textContent, /รอคลิก/);
  assert.equal(h.requests.length, 4);
  assert.equal(h.events.wheel, undefined);
  h.audio.bookMotion(bookMotionAt(0, 10)); h.audio.bookMotion(bookMotionAt(.2, 10));
  assert.equal(h.contexts.length, 0);
});

for (const name of ['pointerdown', 'keydown', 'touchend']) {
  test(name + ' anywhere unlocks without requiring the sound button, while the landing page stays silent', async (t) => {
    const h = harness(t);
    await h.gesture(name);
    assert.equal(h.contexts[0].state, 'running');
    assert.equal(h.button.textContent, 'เสียง: เปิด');
    assert.equal(h.ambient().value, 0);
    h.audio.bookMotion(bookMotionAt(0, 10)); h.audio.bookMotion(bookMotionAt(.09, 10));
    h.audio.chime();
    assert.equal(h.ambient().value, 0);
    assert.equal(h.samples().length, 0);
  });
}

test('cover cue starts independently of ambience; ambience follows opening and returns to silence', async (t) => {
  const h = harness(t);
  await h.gesture();
  h.audio.bookMotion(bookMotionAt(.09, 10));
  h.audio.bookMotion(bookMotionAt(.10, 10));
  assert.equal(h.samples().length, 1);
  assert.ok(h.ambient().value > 0 && h.ambient().value < .1);
  assert.equal(h.master().value, .65);
  h.audio.bookMotion(bookMotionAt(.35, 10)); assert.equal(h.ambient().value, 1);
  h.contexts[0].currentTime = 1;
  h.audio.bookMotion(bookMotionAt(.15, 10));
  assert.ok(h.ambient().value > 0 && h.ambient().value < 1);
  h.audio.bookMotion(bookMotionAt(0, 10));
  assert.equal(h.ambient().value, 0);
  assert.ok(h.samples().every((voice) => voice.stopAt === 0));
});

test('explicit mute persists and later gestures cannot re-enable sound', async (t) => {
  const h = harness(t);
  await h.gesture();
  h.audio.bookMotion(bookMotionAt(0, 10)); h.audio.bookMotion(bookMotionAt(.2, 10));
  await h.button.click();
  assert.equal(h.storage.get('bf-demo-sound'), 'off');
  assert.equal(h.samples()[0].stopAt, 0);
  assert.equal(h.master().value, 0);
  await h.gesture('keydown');
  h.audio.bookMotion(bookMotionAt(.4, 10));
  assert.equal(h.samples().length, 1);
  assert.equal(h.button['aria-pressed'], 'false');
  await h.button.click();
  assert.equal(h.storage.get('bf-demo-sound'), 'on');
  assert.equal(h.button['aria-pressed'], 'true');
});

test('saved mute survives initialization until explicitly enabled', async (t) => {
  const h = harness(t, { saved: 'off' });
  await h.gesture();
  assert.equal(h.contexts.length, 0);
  assert.equal(h.button.textContent, 'เสียง: ปิด');
  await h.button.click(); await loaded();
  assert.equal(h.contexts.length, 1);
  assert.equal(h.storage.get('bf-demo-sound'), 'on');
  assert.equal(h.ambient().value, 0);
});

test('waiting sound button unlocks without its pointer gesture toggling it off', async (t) => {
  const h = harness(t);
  await h.gesture('pointerdown', h.button);
  assert.equal(h.contexts.length, 0);
  await h.button.click(); await loaded();
  assert.equal(h.button.textContent, 'เสียง: เปิด');
  assert.notEqual(h.storage.get('bf-demo-sound'), 'off');
});

test('autoplay denial remains a silent waiting state and retries on the next gesture', async (t) => {
  const h = harness(t, { denyFirst: true });
  await h.gesture();
  assert.match(h.button.textContent, /รอคลิก/);
  assert.equal(h.button.disabled, false);
  assert.equal(h.master().value, 0);
  await h.gesture('touchend');
  assert.equal(h.button.textContent, 'เสียง: เปิด');
  assert.equal(h.contexts[0].attempts, 2);
});

test('late unlock does not replay cues already passed while locked', async (t) => {
  const h = harness(t);
  h.audio.bookMotion(bookMotionAt(0, 10)); h.audio.bookMotion(bookMotionAt(.6, 10));
  await h.gesture();
  h.audio.bookMotion(bookMotionAt(.6, 10));
  assert.equal(h.samples().length, 0);
  assert.equal(h.ambient().value, 1);
});

test('reduced motion and hidden tabs stop audio and reset without catch-up sounds', async (t) => {
  const h = harness(t);
  h.audio.setMotionEnabled(false);
  await h.gesture();
  assert.equal(h.contexts.length, 0);
  h.audio.setMotionEnabled(true);
  await h.gesture();
  h.audio.bookMotion(bookMotionAt(0, 10)); h.audio.bookMotion(bookMotionAt(.2, 10));
  h.audio.setMotionEnabled(false);
  assert.equal(h.contexts[0].state, 'suspended'); assert.equal(h.button.disabled, true);
  assert.equal(h.master().value, 0);
  h.audio.bookMotion(bookMotionAt(1, 10)); assert.equal(h.samples().length, 1);
  h.audio.setMotionEnabled(true); await loaded();
  h.audio.bookMotion(bookMotionAt(1, 10)); assert.equal(h.samples().length, 1);
  globalThis.document.hidden = true; h.events.visibilitychange();
  assert.equal(h.contexts[0].state, 'suspended');
  globalThis.document.hidden = false; h.events.visibilitychange(); await loaded();
  h.audio.bookMotion(bookMotionAt(.5, 10)); assert.equal(h.samples().length, 1);
});

test('rapid cues remain throttled and crossfade without native cancelAndHoldAtTime', async (t) => {
  const h = harness(t, { nativeHold: false });
  await h.gesture();
  h.audio.bookMotion(bookMotionAt(0, 10)); h.audio.bookMotion(bookMotionAt(.2, 10));
  h.contexts[0].currentTime = .1; h.audio.bookMotion(bookMotionAt(.36, 10));
  assert.equal(h.samples().length, 1);
  h.contexts[0].currentTime = .4; h.audio.bookMotion(bookMotionAt(.41, 10));
  assert.equal(h.samples().length, 2);
  assert.equal(h.samples()[0].stopAt, .44);
  assert.notEqual(h.samples()[0].buffer, h.samples()[1].buffer);
});

test('Firefox hold fallback captures the current value before cancelling automation', () => {
  const calls = [];
  const param = {
    value: .37,
    cancelScheduledValues(at) { calls.push(['cancel', at]); this.value = 0; },
    setValueAtTime(value, at) { calls.push(['set', value, at]); },
  };
  holdAudioParam(param, 2);
  assert.deepEqual(calls, [['cancel', 2], ['set', .37, 2]]);
});

test('closing fades ambience to zero and preserves the closing cue through subsequent scenes', async (t) => {
  const h = harness(t);
  await h.gesture();
  h.audio.bookMotion(bookMotionAt(.88, 10));
  assert.equal(h.ambient().value, 1);
  h.audio.bookMotion(bookMotionAt(.9, 10));
  assert.equal(h.samples().length, 1);
  const voice = h.samples()[0], scheduledEnd = voice.stopAt;
  assert.equal(scheduledEnd, 1.6);
  const levels = [h.ambient().value];
  for (const p of [.93, .96, .985, 1, 1.5, 2]) {
    h.audio.bookMotion(bookMotionAt(p, 10)); levels.push(h.ambient().value);
    assert.equal(voice.stopAt, scheduledEnd);
    assert.equal(h.samples().length, 1);
  }
  assert.ok(levels.every((level, i) => i === 0 || level <= levels[i - 1]));
  assert.equal(levels.at(-1), 0);
  assert.equal(h.master().value, .65);
});

test('jumping past the book permits the closing cue but never starts another page cue after it', async (t) => {
  const h = harness(t);
  await h.gesture();
  h.audio.bookMotion(bookMotionAt(.85, 10));
  h.audio.bookMotion(bookMotionAt(1, 10));
  assert.equal(h.samples().length, 1);
  assert.equal(h.samples()[0].playbackRate.value, .95);
  assert.equal(h.ambient().value, 0);
  h.contexts[0].currentTime = 3;
  h.audio.bookMotion(bookMotionAt(2, 10));
  h.audio.bookMotion(bookMotionAt(1, 10));
  assert.equal(h.samples().length, 1);
});

test('reverse scroll reopens the cover with a cue and restores ambience without replaying pages', async (t) => {
  const h = harness(t);
  await h.gesture();
  h.audio.bookMotion(bookMotionAt(1, 10));
  assert.equal(h.ambient().value, 0);
  h.audio.bookMotion(bookMotionAt(.97, 10));
  assert.equal(h.samples().length, 1);
  assert.equal(h.samples()[0].playbackRate.value, .95);
  assert.ok(h.ambient().value > 0 && h.ambient().value < 1);
  h.audio.bookMotion(bookMotionAt(.88, 10));
  assert.equal(h.ambient().value, 1);
  assert.equal(h.samples().length, 1);
});

test('explicit chime works after closure without restarting ambience, and still respects mute', async (t) => {
  const h = harness(t);
  await h.gesture();
  h.audio.bookMotion(bookMotionAt(1, 10));
  const droneCount = h.contexts[0].oscillators.length;
  h.audio.chime();
  assert.equal(h.contexts[0].oscillators.length, droneCount + 3);
  const chimes = h.contexts[0].oscillators.slice(droneCount);
  const ends = chimes.map((tone) => tone.stopAt);
  assert.ok(chimes.every((tone) => tone.started));
  h.audio.bookMotion(bookMotionAt(1.2, 10));
  assert.equal(h.ambient().value, 0);
  assert.deepEqual(chimes.map((tone) => tone.stopAt), ends);
  await h.button.click();
  h.audio.chime();
  assert.equal(h.contexts[0].oscillators.length, droneCount + 3);
  assert.ok(chimes.every((tone) => tone.stopAt === 0));
});

test('unlocking or enabling sound in the forest does not restart ambience', async (t) => {
  const h = harness(t);
  h.audio.bookMotion(bookMotionAt(1, 10));
  await h.gesture();
  assert.equal(h.ambient().value, 0);
  assert.equal(h.samples().length, 0);
  await h.button.click(); await h.button.click();
  assert.equal(h.ambient().value, 0);
  assert.equal(h.samples().length, 0);
});

test('streamed music shares mute, reduced motion and visibility rules while chime can overlap', async (t) => {
  const h = harness(t);
  assert.equal(h.media.length, 0);
  h.audio.bookMotion(bookMotionAt(1, 10));
  h.audio.musicMotion(1);
  await h.gesture();
  assert.equal(h.media.length, 1);
  assert.equal(h.media[0].paused, false);
  h.media[0].currentTime = 72;
  const tones = h.contexts[0].oscillators.length;
  h.audio.chime();
  assert.equal(h.contexts[0].oscillators.length, tones + 3);
  assert.equal(h.media[0].paused, false);
  assert.equal(h.ambient().value, 0);
  await h.button.click(); assert.equal(h.media[0].paused, true);
  await h.button.click(); await loaded(); assert.equal(h.media[0].paused, false);
  h.audio.setMotionEnabled(false); assert.equal(h.media[0].paused, true);
  h.audio.setMotionEnabled(true); await loaded(); assert.equal(h.media[0].paused, false);
  globalThis.document.hidden = true; h.events.visibilitychange(); assert.equal(h.media[0].paused, true);
  globalThis.document.hidden = false; h.events.visibilitychange(); await loaded();
  assert.equal(h.media[0].paused, false);
  assert.equal(h.media[0].currentTime, 72);
  assert.equal(h.requests.filter((url) => url.endsWith('.mp3')).length, 0);
});
