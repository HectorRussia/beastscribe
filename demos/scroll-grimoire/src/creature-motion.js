import { clamp, smooth } from './journey.js';

// UV coordinates measured on the original transparent artwork (v points up).
// New creatures opt in with their own anatomical regions; others keep their idle.
export const creatureMotion = {
  warden: {
    segments: [48, 72],
    regions: {
      head: { center: [.735, .70], radius: [.19, .17] },
      neck: { center: [.68, .57], radius: [.18, .25] },
      crown: { center: [.51, .91], radius: [.56, .36] },
      ear: { center: [.63, .754], radius: [.085, .065] },
      chest: { center: [.68, .44], radius: [.24, .27] },
      eye: { center: [.737, .719], radius: [.025, .022] },
    },
  },
};

export function regionWeight(u, v, { center, radius }) {
  return 1 - smooth(Math.hypot((u - center[0]) / radius[0], (v - center[1]) / radius[1]));
}

export function motionWeights(u, v, config) {
  const r = config.regions;
  const crown = regionWeight(u, v, r.crown);
  return [Math.max(regionWeight(u, v, r.head), regionWeight(u, v, r.neck) * .8, crown),
    crown, regionWeight(u, v, r.ear), regionWeight(u, v, r.chest)];
}

export const spring = () => ({ value: 0, velocity: 0 });
export function stepSpring(state, target, dt, stiffness = 65, damping = 13) {
  // Small integration steps remain stable after a dropped frame. No background catch-up.
  let remaining = clamp(dt, 0, .05);
  while (remaining > 0) {
    const step = Math.min(remaining, 1 / 120);
    state.velocity += ((target - state.value) * stiffness - state.velocity * damping) * step;
    state.value += state.velocity * step;
    remaining -= step;
  }
  return state.value;
}

export function createMotionState() {
  return { wake: spring(), x: spring(), y: spring(), lag: spring(), ear: spring(), nextEar: 0, earStart: -10 };
}

export function updateMotion(state, target, time, dt, random = Math.random) {
  const wake = stepSpring(state.wake, target ? 1 : 0, dt);
  const x = stepSpring(state.x, target ? clamp((target.u - .65) * 3, -1, 1) : 0, dt);
  const y = stepSpring(state.y, target ? clamp((target.v - .55) * 3, -1, 1) : 0, dt);
  const lag = stepSpring(state.lag, x + y * .35, dt, 38, 7);
  if (target && time >= state.nextEar) {
    state.earStart = time;
    state.nextEar = time + 1.6 + random() * 3;
  }
  const age = time - state.earStart;
  const twitch = target && age < .36 ? Math.sin(age / .36 * Math.PI * 2) : 0;
  const ear = stepSpring(state.ear, twitch, dt, 240, 17);
  const breath = Math.sin(time * 1.65) * (.18 + .82 * wake);
  return { x, y, lag, ear, wake, breath, time };
}

// Also used to deform the raycast proxy, so alpha picking follows the visible pose.
export function deformPoint(x, y, weights, pose, out) {
  const [head, crown, ear, chest] = weights;
  out[0] = x + head * (.09 * pose.x + .02 * pose.wake) + crown * .05 * pose.lag
    + ear * .025 * pose.ear + chest * (x - .85) * .018 * pose.breath;
  out[1] = y + head * (.10 * pose.y + .07 * pose.wake) + crown * .018 * pose.lag
    + ear * .065 * pose.ear + chest * .025 * pose.breath;
  out[2] = Math.sin(y * 1.6 + pose.time * .7) * .025 + head * .06 * pose.x + chest * .035 * pose.breath;
  return out;
}

export function alphaAt(mask, u, v) {
  if (!mask || u < 0 || u > 1 || v < 0 || v > 1) return 0;
  const x = Math.min(mask.width - 1, Math.floor(u * mask.width));
  const y = Math.min(mask.height - 1, Math.floor((1 - v) * mask.height));
  return mask.data[(y * mask.width + x) * 4 + 3] / 255;
}

export function selectCreatureHit(hits, enabledKeys, getAlpha) {
  return hits.find(hit => enabledKeys.has(hit.object.userData.creatureKey)
    && hit.object.userData.opacity >= .55 && hit.uv && getAlpha(hit) >= .25) ?? null;
}
