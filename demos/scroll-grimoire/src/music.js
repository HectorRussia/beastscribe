import { smooth } from './journey.js';

// Enter only after the book is fully closed, as the whisper section comes in.
export function whisperMusicAt(scroll, bounds) {
  const start = Math.max(bounds.heroEnd, bounds.whisperStart - bounds.viewport * 0.6);
  return smooth((scroll - start) / Math.max(1, bounds.viewport * 0.6));
}

export function createStreamingMusic(context, destination, {
  createAudio = () => {
    const element = new Audio(); element.hidden = true; element.id = 'whisper-music';
    document.body?.append(element);
    return element;
  }, schedule = setTimeout, cancel = clearTimeout,
} = {}) {
  const gain = context.createGain(); gain.gain.value = 0; gain.connect(destination);
  let element, source, pending, primed = false, blocked = false, failed = false;
  let wanted = false, target = 0, pauseTimer;
  const clearPause = () => { if (pauseTimer !== undefined) cancel(pauseTimer); pauseTimer = undefined; };
  function ensureElement() {
    if (element) return;
    element = createAudio();
    element.preload = 'metadata'; element.loop = true;
    element.src = '/audio/before-the-mountain-wakes.mp3';
    source = context.createMediaElementSource(element); source.connect(gain);
    element.addEventListener('error', () => { failed = true; element.pause(); gain.gain.value = 0; });
  }
  function play() {
    if (pending || failed || blocked || !element.paused) return;
    // Called directly during prime(), inside a gesture, for media autoplay rules.
    try {
      pending = Promise.resolve(element.play()).then(() => {
        if (!wanted) element.pause();
      }).catch(() => {
        // Do not retry every animation frame after a media autoplay denial.
        blocked = true;
      }).finally(() => {
        pending = undefined;
        // Unlock can finish between the silent prime and the next animation frame.
        if (wanted && !blocked && element.paused) play();
      });
    } catch { blocked = true; }
  }
  return {
    prime() {
      if (primed && !blocked) return;
      primed = true;
      ensureElement(); blocked = false;
      play(); // Silent prime on first gesture, paused again if still in the book.
    },
    update(level, allowed, waitUntil = 0) {
      wanted = allowed && level > 0 && context.currentTime >= waitUntil;
      if (!element) return;
      if (!allowed) {
        clearPause(); target = 0;
        gain.gain.cancelScheduledValues(context.currentTime);
        gain.gain.setValueAtTime(0, context.currentTime);
        element.pause(); return;
      }
      const next = wanted ? level * 0.12 : 0;
      if (next !== target) {
        target = next; clearPause();
        const at = context.currentTime, value = gain.gain.value;
        if (typeof gain.gain.cancelAndHoldAtTime === 'function') gain.gain.cancelAndHoldAtTime(at);
        else { gain.gain.cancelScheduledValues(at); gain.gain.setValueAtTime(value, at); }
        gain.gain.linearRampToValueAtTime(target, at + (target > 0 ? 1.2 : 0.8));
        if (!wanted) pauseTimer = schedule(() => { pauseTimer = undefined; if (!wanted) element.pause(); }, 800);
      }
      if (wanted) { clearPause(); play(); }
    },
  };
}
