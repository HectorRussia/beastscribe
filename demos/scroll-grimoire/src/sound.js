import { createBookSoundTracker, createTurnGate } from './book-sound.js';
import { createStreamingMusic } from './music.js';

// Firefox does not implement cancelAndHoldAtTime on every AudioParam.
export function holdAudioParam(param, at) {
  if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(at);
  else {
    const value = param.value;
    param.cancelScheduledValues(at);
    param.setValueAtTime(value, at);
  }
}

// Prefetch is silent; only a trusted gesture creates/resumes the AudioContext.
export function createAmbience(button) {
  let context, master, effects, ambience, unlocked = false, motionEnabled = true;
  let enabled = true, opening = 0, closing = 0, buffers = [], decoding, ambientTarget = -1, masterTarget = -1;
  let music, musicLevel = 0, closingSoundUntil = 0;
  try { enabled = localStorage.getItem('bf-demo-sound') !== 'off'; } catch { /* Storage is optional. */ }
  const recordings = Promise.allSettled([1, 2, 3, 4].map(async (i) => {
    const response = await fetch('/audio/page-turn-' + i + '.wav');
    if (!response.ok) throw new Error('Page audio ' + i + ': ' + response.status);
    return response.arrayBuffer();
  }));
  const tracker = createBookSoundTracker(), gate = createTurnGate();
  const voices = new Set(), chimes = new Set();
  const allowed = () => enabled && motionEnabled && !document.hidden;
  const audible = () => allowed() && unlocked && context?.state === 'running';
  function stopVoices() {
    for (const voice of voices) { voice.source.stop(); voice.source.disconnect(); voice.gain.disconnect(); }
    voices.clear();
    for (const tone of chimes) tone.stop();
    chimes.clear();
  }
  function label() {
    button.textContent = !motionEnabled ? 'เสียง: ปิด (ลดแอนิเมชัน)' : !enabled ? 'เสียง: ปิด' : !unlocked ? 'เสียง: รอคลิก / แตะ' : 'เสียง: เปิด';
    button.disabled = !motionEnabled;
    button.setAttribute('aria-pressed', String(enabled && motionEnabled));
  }
  function resetBook() { tracker.reset(); gate.reset(); }
  function init() {
    if (context) return;
    context = new AudioContext();
    master = context.createGain(); master.gain.value = 0; master.connect(context.destination);
    effects = context.createGain(); effects.gain.value = 0.4; effects.connect(master);
    ambience = context.createGain(); ambience.gain.value = 0; ambience.connect(master);
    [55, 82.41, 110.12].forEach((frequency, index) => { const tone = context.createOscillator(); const gain = context.createGain(); tone.type = 'sine'; tone.frequency.value = frequency; gain.gain.value = 0.045 / (index + 1); tone.connect(gain); gain.connect(ambience); tone.start(); });
    const buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
    const data = buffer.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const wind = context.createBufferSource(); wind.buffer = buffer; wind.loop = true;
    const filter = context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 260;
    const windGain = context.createGain(); windGain.gain.value = 0.08; wind.connect(filter); filter.connect(windGain); windGain.connect(ambience); wind.start();
    music = createStreamingMusic(context, master);
  }
  function loadSamples() {
    if (decoding) return decoding;
    decoding = recordings.then((results) => Promise.allSettled(results
      .filter((r) => r.status === 'fulfilled')
      .map(async (r) => context.decodeAudioData(r.value))))
      .then((results) => {
        buffers = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
        if (buffers.length < 4) console.warn('Some page sounds could not be loaded; ambience remains available.');
      });
    return decoding;
  }
  function mix() {
    if (!context) return;
    const at = context.currentTime, active = audible();
    const output = active ? 0.65 : 0;
    if (output !== masterTarget) {
      masterTarget = output;
      master.gain.cancelScheduledValues(at);
      master.gain.setValueAtTime(output, at);
    }
    const target = active ? opening * (1 - closing) : 0;
    if (target !== ambientTarget) {
      ambientTarget = target;
      ambience.gain.cancelScheduledValues(at);
      // Silent before opening and after closing, without muting the effects bus.
      if (target === 0) ambience.gain.setValueAtTime(0, at);
      else ambience.gain.setTargetAtTime(target, at, 0.08);
    }
    music?.update(musicLevel, active, closingSoundUntil);
  }
  async function unlock() {
    if (!allowed()) return;
    try {
      init();
      // Called synchronously from the gesture, before any fetch/decode await.
      const resumed = context.resume();
      music.prime();
      void loadSamples();
      await resumed;
      unlocked = context.state === 'running';
    } catch {
      // Autoplay denial is a waiting state, not a fatal error. Retry next gesture.
      unlocked = false;
    }
    mix(); label();
  }
  function gesture(event) {
    if (event.isTrusted === false || event.repeat || button.contains(event.target)) return;
    if (!unlocked || context?.state !== 'running') void unlock();
    else if (allowed()) music?.prime();
  }
  for (const name of ['pointerdown', 'keydown', 'touchend']) {
    document.addEventListener(name, gesture, { passive: true });
  }
  button.addEventListener('click', async () => {
    if (!motionEnabled) return;
    // A waiting button explicitly unlocks; it does not accidentally toggle off.
    if (enabled && !unlocked) { await unlock(); return; }
    enabled = !enabled;
    try { localStorage.setItem('bf-demo-sound', enabled ? 'on' : 'off'); } catch { /* Optional. */ }
    resetBook();
    if (enabled) await unlock();
    else { stopVoices(); mix(); }
    label();
  });
  document.addEventListener('visibilitychange', () => {
    resetBook();
    if (!context) return;
    stopVoices(); mix();
    if (document.hidden) context.suspend().catch(() => {});
    else if (allowed() && unlocked) void unlock();
  });
  label();
  return {
    resetBook,
    musicMotion(level) { musicLevel = level; music?.update(level, audible(), closingSoundUntil); },
    setMotionEnabled(value) {
      motionEnabled = value; resetBook(); label();
      if (!context) return;
      stopVoices(); mix();
      if (allowed() && unlocked) void unlock();
      else context.suspend().catch(() => {});
    },
    bookMotion(state) {
      const cues = tracker.update(state);
      opening = state.phases.find((phase) => phase.id === 'cover-open')?.value ?? 0;
      closing = state.phases.find((phase) => phase.id === 'cover-close')?.value ?? 0;
      mix();
      if (opening === 0) { if (voices.size || chimes.size) stopVoices(); return; }
      if (!audible() || !buffers.length) return;
      // A fast scroll can cross the entire closing phase in one frame. Allow
      // its closing cue, but no new page sounds in the scenes after the book.
      // Existing closing audio keeps its scheduled tail; master stays available
      // for the user's explicit chime feedback, independently of ambience.
      const eligible = closing === 1 ? cues.filter((cue) => cue.id === 'cover-close' && cue.direction === 1) : cues;
      const cue = gate.take(eligible, context.currentTime, buffers.length);
      if (!cue) return;
      const at = context.currentTime;
      // One foreground sound and one 40ms fading tail, with no queued sounds.
      for (const voice of [...voices]) {
        if (voice.retiring) { voice.source.stop(); voices.delete(voice); continue; }
        voice.retiring = true;
        holdAudioParam(voice.gain.gain, at);
        voice.gain.gain.linearRampToValueAtTime(0, at + 0.04);
        voice.source.stop(at + 0.04);
      }
      const source = context.createBufferSource(), gain = context.createGain();
      source.buffer = buffers[cue.index]; source.playbackRate.value = cue.id.startsWith('cover') ? 0.95 : 1.1;
      const duration = Math.min(source.buffer.duration / source.playbackRate.value, cue.id.startsWith('cover') ? 1.6 : 1.25);
      if (cue.id === 'cover-close' && cue.direction === 1) closingSoundUntil = at + duration;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(cue.id.startsWith('cover') ? 0.9 : 1, at + 0.008);
      gain.gain.setValueAtTime(cue.id.startsWith('cover') ? 0.9 : 1, at + duration - 0.12);
      gain.gain.linearRampToValueAtTime(0, at + duration);
      source.connect(gain); gain.connect(effects);
      const voice = { source, gain, retiring: false }; voices.add(voice);
      source.onended = () => { voices.delete(voice); source.disconnect(); gain.disconnect(); };
      source.start(at); source.stop(at + duration);
    },
    chime() {
      if (!audible() || opening === 0) return;
      [220, 329.63, 440].forEach((frequency, i) => {
        const tone = context.createOscillator(), gain = context.createGain(), at = context.currentTime + i * 0.15;
        tone.frequency.value = frequency; gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(0.055, at + 0.08); gain.gain.exponentialRampToValueAtTime(0.0001, at + 2.5);
        tone.connect(gain); gain.connect(master); chimes.add(tone);
        tone.onended = () => { chimes.delete(tone); tone.disconnect(); gain.disconnect(); };
        tone.start(at); tone.stop(at + 2.6);
      });
    },
  };
}
