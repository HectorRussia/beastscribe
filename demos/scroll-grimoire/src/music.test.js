import test from 'node:test';
import assert from 'node:assert/strict';
import { createStreamingMusic, whisperMusicAt } from './music.js';

const flush = () => new Promise((resolve) => setImmediate(resolve));
function harness() {
  const media = [], connections = [], timers = new Map(), ramps = [];
  let timerId = 0;
  const param = { value: 0, cancelScheduledValues() {}, setValueAtTime(value) { this.value = value; }, linearRampToValueAtTime(value, at) { this.value = value; ramps.push([value, at]); } };
  const context = { currentTime: 0, createGain: () => ({ gain: param, connect() {} }), createMediaElementSource(element) { connections.push(element); return { connect() {} }; } };
  const music = createStreamingMusic(context, {}, {
    createAudio: () => {
      const element = { paused: true, currentTime: 0, plays: 0, deny: false, addEventListener() {},
        play() { this.plays++; if (this.deny) return Promise.reject(new Error('NotAllowedError')); this.paused = false; return Promise.resolve(); },
        pause() { this.paused = true; },
      }; media.push(element); return element;
    },
    schedule: (fn) => { timers.set(++timerId, fn); return timerId; }, cancel: (id) => timers.delete(id),
  });
  return { music, media, connections, timers, context, param, ramps, expire: () => { for (const fn of timers.values()) fn(); timers.clear(); } };
}

test('music enters at whisper after hero closure and remains on throughout later scenes', () => {
  const bounds = { heroEnd: 6000, whisperStart: 7000, viewport: 1000 };
  for (const p of [0, 5900, 6000, 6400]) assert.equal(whisperMusicAt(p, bounds), 0);
  assert.equal(whisperMusicAt(6700, bounds), .5);
  for (const p of [7000, 9000, 30000]) assert.equal(whisperMusicAt(p, bounds), 1);
  assert.equal(whisperMusicAt(6400, bounds), 0);
});
test('music is lazy and primes one looping media element silently without PCM decoding', async () => {
  const h = harness();
  h.music.update(0, false); h.music.update(1, false);
  assert.equal(h.media.length, 0);
  h.music.prime(); await flush();
  assert.equal(h.media[0].src, '/audio/before-the-mountain-wakes.mp3');
  assert.equal(h.media[0].preload, 'metadata');
  assert.equal(h.media[0].loop, true);
  assert.equal(h.media[0].paused, true);
  assert.equal(h.param.value, 0);
  h.music.prime(); assert.equal(h.connections.length, 1);
});
test('entry fades in, reverse fades out then pauses, and reentry resumes the same position', async () => {
  const h = harness(); h.music.prime(); await flush();
  h.music.update(1, true); await flush();
  assert.equal(h.media[0].paused, false);
  assert.deepEqual(h.ramps.at(-1), [.12, 1.2]);
  h.media[0].currentTime = 83;
  h.music.update(0, true);
  assert.equal(h.media[0].paused, false);
  assert.deepEqual(h.ramps.at(-1), [0, .8]);
  h.expire(); assert.equal(h.media[0].paused, true);
  h.music.update(1, true); await flush();
  assert.equal(h.media[0].paused, false);
  assert.equal(h.media[0].currentTime, 83);
  assert.equal(h.connections.length, 1);
});
test('rapid reversal cancels stale pause timers', async () => {
  const h = harness(); h.music.prime(); await flush();
  h.music.update(1, true); await flush(); h.music.update(0, true);
  h.music.update(.5, true); h.expire();
  assert.equal(h.media[0].paused, false);
  assert.equal(h.param.value, .06);
});
test('music waits until the closing sound tail ends before starting', async () => {
  const h = harness(); h.music.prime(); await flush();
  h.music.update(1, true, 1.6);
  assert.equal(h.media[0].paused, true); assert.equal(h.param.value, 0);
  h.context.currentTime = 1.6;
  h.music.update(1, true, 1.6); await flush();
  assert.equal(h.media[0].paused, false);
  assert.equal(h.param.value, .12);
});
test('mute pauses immediately, including a pending play promise, and keeps playback position', async () => {
  const h = harness(); h.music.prime(); await flush();
  h.media[0].currentTime = 43;
  h.music.update(1, true); h.music.update(1, false); await flush();
  assert.equal(h.media[0].paused, true); assert.equal(h.param.value, 0);
  h.music.update(1, true); await flush();
  assert.equal(h.media[0].currentTime, 43);
  assert.equal(h.media[0].paused, false);
});
test('media autoplay rejection stays quiet without per-frame retries; gesture can retry', async () => {
  const h = harness(); h.music.prime(); await flush();
  h.media[0].deny = true;
  h.music.update(1, true); await flush();
  const count = h.media[0].plays;
  for (let i = 0; i < 30; i++) h.music.update(1, true);
  assert.equal(h.media[0].plays, count);
  h.media[0].deny = false;
  h.music.prime(); await flush();
  assert.equal(h.media[0].paused, false);
});
