import { clamp, smooth } from './journey.js';
import { bookPoseAt, pageTurnWindow, pageTurnAt, coverAngleAt } from './book-pages.js';

export const canTurnBook = progress => progress >= .4 * .82 && progress < .88;
export const canDragBook = progress => progress >= 0 && progress <= 1;
export const inverseSmooth = value => .5 - Math.sin(Math.asin(1 - 2 * clamp(value)) / 3);
const openingValue = progress => clamp(-coverAngleAt(progress / .82) / 3.06);
function openingProgress(value) {
  if (value <= 0) return .12 * .82;
  if (value >= 1) return .4 * .82;
  let low = .12 * .82, high = .4 * .82;
  // Invert the existing cover curve, including its small settling arc.
  for (let i = 0; i < 24; i++) { const mid = (low + high) / 2; if (openingValue(mid) < value) low = mid; else high = mid; }
  return (low + high) / 2;
}
export function spreadStops(leafCount) {
  return [.41 * .82, ...Array.from({ length: leafCount }, (_, i) => {
    const { end, start, interval } = pageTurnWindow(i, leafCount);
    return (end + (start + interval - end) / 2) * .82;
  })];
}
export function spreadAt(progress, leafCount) {
  const { reading } = bookPoseAt(progress);
  let spread = 0;
  for (let i = 0; i < leafCount; i++) if (pageTurnAt(reading, i, leafCount) >= .5) spread++;
  return spread;
}
export function turnPlan(progress, direction, leafCount) {
  const from = spreadAt(progress, leafCount), to = clamp(from + direction, 0, leafCount);
  const stops = spreadStops(leafCount);
  if (from === to) return { from, to, boundary: true, origin: progress, destination: progress };
  const window = pageTurnWindow(direction > 0 ? from : from - 1, leafCount);
  const start = window.start * .82, end = window.end * .82;
  const value = smooth((progress - start) / (end - start));
  const initial = direction > 0 ? value : 1 - value;
  return { kind: 'page', reverse: direction < 0, from, to, direction, start, end, initial, origin: stops[from], destination: stops[to], boundary: false };
}
export function pointerTurnPlan(progress, side, leafCount) {
  const stops = spreadStops(leafCount), spread = spreadAt(progress, leafCount);
  let kind, reverse;
  if (progress < .4 * .82) { kind = 'opening'; reverse = false; }
  else if (progress >= .88) { kind = 'closing'; reverse = true; }
  else if (side < 0 && spread === 0) { kind = 'opening'; reverse = true; }
  else if (side > 0 && spread === leafCount) { kind = 'closing'; reverse = false; }
  else return turnPlan(progress, side, leafCount);
  const first = kind === 'opening';
  const value = first ? openingValue(progress) : bookPoseAt(progress).closing;
  const before = first ? 0 : stops.at(-1), after = first ? stops[0] : .99;
  return { kind, reverse, initial: reverse ? 1 - value : value, direction: reverse ? -1 : 1,
    origin: reverse ? after : before, destination: reverse ? before : after, boundary: false };
}
export function motionProgressAt(plan, fraction) {
  const value = plan.reverse ? 1 - fraction : fraction;
  if (plan.kind === 'opening') return openingProgress(value);
  if (plan.kind === 'closing') return .88 + inverseSmooth(value) * .105;
  return plan.start + inverseSmooth(value) * (plan.end - plan.start);
}
export function dragTurn(plan, deltaX, travel) {
  if (plan.boundary) return { fraction: 0, progress: plan.origin };
  const fraction = clamp(plan.initial - plan.direction * deltaX / Math.max(1, travel));
  return { fraction, progress: motionProgressAt(plan, fraction) };
}
export function releaseMotion(plan, fraction, velocity = 0) {
  // Velocity is visible turns / second. Require real displacement, so a small
  // pointer jitter cannot turn a click into a flick.
  const flick = Math.abs(fraction - plan.initial) >= .06 && Math.abs(velocity) >= 1.1;
  const target = flick ? (velocity > 0 ? 1 : 0) : (fraction > .5 ? 1 : 0);
  const remaining = Math.abs(target - fraction);
  const speed = Math.max(0, velocity * Math.sign(target - fraction));
  const duration = clamp(remaining / Math.max(.65, speed), .18, .95);
  const slope = clamp(speed * duration / Math.max(.001, remaining), 0, 2.5);
  return { progress: target ? plan.destination : plan.origin, duration, target,
    easing: t => (3 * t * t - 2 * t * t * t) + (t * t * t - 2 * t * t + t) * slope };
}
export function trackPointer(samples, x, time) {
  samples.push({ x, time });
  while (samples.length > 2 && samples[1].time < time - 120) samples.shift();
}
export function pointerVelocity(samples, now) {
  const recent = samples.filter(sample => sample.time >= now - 120);
  if (recent.length < 2 || now - recent.at(-1).time > 90) return 0;
  const elapsed = recent.at(-1).time - recent[0].time;
  return elapsed >= 8 ? (recent.at(-1).x - recent[0].x) * 1000 / elapsed : 0;
}
export function gestureAxis(dx, dy, slop = 8) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < slop) return null;
  if (Math.abs(dx) > Math.abs(dy) * 1.2) return 'horizontal';
  if (Math.abs(dy) > Math.abs(dx) * 1.2) return 'vertical';
  return null;
}
