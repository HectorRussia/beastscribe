// Initial snapshots and mode changes never play a cue.
export function createBookSoundTracker() {
  let previous, lastDirection = 0;
  return {
    reset() { previous = undefined; lastDirection = 0; },
    update(state) {
      if (!previous) { previous = state; return []; }
      const distance = state.progress - previous.progress;
      // Accumulate tiny deltas rather than reacting to subpixel jitter.
      if (Math.abs(distance) < 0.0001) return [];
      const direction = Math.sign(distance);
      const cues = state.phases.flatMap((phase, index) => {
        const before = previous.phases[index].value, after = phase.value;
        const started = direction > 0
          ? after > before && (before === 0 || direction !== lastDirection)
          : after < before && (before === 1 || direction !== lastDirection);
        return started ? [{ id: phase.id, direction }] : [];
      });
      previous = state; lastDirection = direction;
      return direction > 0 ? cues : cues.reverse();
    },
  };
}

// Coalesce jumps into one sound; discard throttled cues rather than queue them.
export function createTurnGate(random = Math.random, cooldown = 0.35) {
  let lastTime = -Infinity, lastIndex = -1;
  return {
    reset() { lastTime = -Infinity; },
    take(cues, now, count) {
      if (!cues.length || count < 1 || now - lastTime < cooldown) return null;
      const choices = Array.from({ length: count }, (_, i) => i).filter((i) => count === 1 || i !== lastIndex);
      const index = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))];
      lastIndex = index; lastTime = now;
      return { ...cues.at(-1), index };
    },
  };
}
