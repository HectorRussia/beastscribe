export const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const smooth = (value) => { const t = clamp(value); return t * t * (3 - 2 * t); };
// Begin the next apparition as its page enters; finish by its anchored position.
// Pure scroll sampling makes direct jumps and reverse scrolling deterministic.
export function creatureAt(scroll, starts, viewport) {
  let current = 0;
  const span = Math.max(1, viewport * 0.5);
  for (let i = 1; i < starts.length; i++) if (scroll >= starts[i] - span) current = i;
  return { current, previous: Math.max(0, current - 1), blend: current ? smooth((scroll - starts[current] + span) / span) : 1 };
}
export function journeyAt(scroll, bounds) {
  const hero = clamp(scroll / Math.max(1, bounds.heroEnd));
  const gate = clamp((scroll - bounds.heroEnd) / Math.max(1, bounds.forestStart - bounds.heroEnd));
  const forest = clamp((scroll - bounds.forestStart) / Math.max(1, bounds.forestEnd - bounds.forestStart));
  const ending = clamp((scroll - bounds.forestEnd) / Math.max(1, bounds.viewport));
  return { hero, gate, forest, ending, open: smooth((hero - 0.23) / 0.65), forestMix: smooth((gate - 0.48) / 0.38) };
}
