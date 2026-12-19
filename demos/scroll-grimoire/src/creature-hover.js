import * as THREE from 'three';
import { creatureMotion, motionWeights, createMotionState, updateMotion, deformPoint, alphaAt, selectCreatureHit } from './creature-motion.js';

function rigCreature(spirit, config) {
  const { geometry, material } = spirit;
  const uv = geometry.attributes.uv;
  const weights = new Float32Array(uv.count * 4);
  for (let i = 0; i < uv.count; i++) weights.set(motionWeights(uv.getX(i), uv.getY(i), config), i * 4);
  geometry.setAttribute('anatomy', new THREE.BufferAttribute(weights, 4));
  const uniforms = { creaturePose: { value: new THREE.Vector4() }, creatureLife: { value: new THREE.Vector3() },
    creatureEye: { value: new THREE.Vector4(...config.regions.eye.center, ...config.regions.eye.radius) } };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute vec4 anatomy;
      uniform vec4 creaturePose; uniform vec3 creatureLife; varying vec2 creatureUv;
      ${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      creatureUv = uv;
      float head = anatomy.x, crown = anatomy.y, ear = anatomy.z, chest = anatomy.w;
      float wake = creatureLife.x, breath = creatureLife.y, t = creatureLife.z;
      transformed.x += head * (.09 * creaturePose.x + .02 * wake) + crown * .05 * creaturePose.z
        + ear * .025 * creaturePose.w + chest * (position.x - .85) * .018 * breath;
      transformed.y += head * (.10 * creaturePose.y + .07 * wake) + crown * .018 * creaturePose.z
        + ear * .065 * creaturePose.w + chest * .025 * breath;
      transformed.z += sin(position.y * 1.6 + t * .7) * .025 + head * .06 * creaturePose.x + chest * .035 * breath;`);
    shader.fragmentShader = `uniform vec3 creatureLife; uniform vec4 creatureEye; varying vec2 creatureUv;
      ${shader.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
      // Gate by warm hue, saturation and brightness: dark fur stays dark.
      vec3 ink = diffuseColor.rgb;
      float gold = smoothstep(.025, .16, ink.r) * smoothstep(.015, .12, ink.r - ink.b)
        * smoothstep(1.03, 1.35, ink.r / max(.001, ink.g));
      float eye = 1. - smoothstep(0., 1., length((creatureUv - creatureEye.xy) / creatureEye.zw));
      float pulse = creatureLife.x * (.68 + .32 * sin(creatureLife.z * 2.3));
      diffuseColor.rgb += vec3(1., .55, .13) * gold * pulse * (.18 + eye * .65);`);
  };
  material.customProgramCacheKey = () => 'creature-anatomy-v1';
  // Read alpha once, at 1/4 resolution. Never read pixels in the animation loop.
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = Math.round(256 * material.map.image.height / material.map.image.width);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(material.map.image, 0, 0, canvas.width, canvas.height);
  const mask = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const proxy = new THREE.Mesh(geometry.clone(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  proxy.matrixAutoUpdate = false;
  proxy.userData.creatureKey = spirit.userData.creatureKey;
  const base = geometry.attributes.position.array.slice();
  const state = createMotionState();
  let pose = updateMotion(state, null, 0, 0);
  const point = [0, 0, 0], region = [0, 0, 0, 0];
  return {
    spirit, proxy, mask,
    animate(target, time, dt) {
      pose = updateMotion(state, target, time, dt);
      uniforms.creaturePose.value.set(pose.x, pose.y, pose.lag, pose.ear);
      uniforms.creatureLife.value.set(pose.wake, pose.breath, time);
    },
    preparePick() {
      spirit.updateWorldMatrix(true, false);
      proxy.matrixWorld.copy(spirit.matrixWorld);
      proxy.userData.opacity = spirit.material.opacity;
      const attr = proxy.geometry.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        for (let j = 0; j < 4; j++) region[j] = weights[i * 4 + j];
        deformPoint(base[i * 3], base[i * 3 + 1], region, pose, point);
        attr.setXYZ(i, ...point);
      }
      proxy.geometry.computeBoundingSphere();
    },
    dispose() { proxy.geometry.dispose(); proxy.material.dispose(); },
  };
}

export function createCreatureHover(spirits, camera, canvas) {
  const rigs = spirits.filter(({ spirit }) => creatureMotion[spirit.userData.creatureKey])
    .map(({ spirit }) => rigCreature(spirit, creatureMotion[spirit.userData.creatureKey]));
  const keys = new Set(rigs.map(r => r.spirit.userData.creatureKey));
  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
  let position = null, hovered = null, tap = null, nextPick = 0, active = true, touchStart = null;
  const blocked = element => !!element?.closest('a,button,input,textarea,select,dialog,[role="button"]') || !!document.querySelector('dialog[open]');
  const cursor = on => document.body.classList.toggle('creature-hovered', on);
  const pick = (x, y) => {
    if (!active || document.hidden || blocked(document.elementFromPoint(x, y))) return null;
    const rect = canvas.getBoundingClientRect();
    pointer.set((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1);
    camera.updateMatrixWorld(); ray.setFromCamera(pointer, camera);
    const visible = rigs.filter(r => r.spirit.visible && r.spirit.parent.visible && r.spirit.material.opacity >= .55);
    for (const rig of visible) rig.preparePick();
    const hit = selectCreatureHit(ray.intersectObjects(visible.map(r => r.proxy), false), keys,
      hit => alphaAt(visible.find(r => r.proxy === hit.object).mask, hit.uv.x, hit.uv.y));
    return hit ? { key: hit.object.userData.creatureKey, u: hit.uv.x, v: hit.uv.y } : null;
  };
  const move = event => {
    if (event.pointerType === 'touch') return;
    position = blocked(event.target) ? null : { x: event.clientX, y: event.clientY };
    if (!position) { hovered = null; cursor(false); }
  };
  const leave = () => { position = null; hovered = null; tap = null; touchStart = null; cursor(false); };
  const down = event => {
    if (event.pointerType === 'touch' && !blocked(event.target)) touchStart = { x: event.clientX, y: event.clientY, scroll: scrollY, time: performance.now() };
  };
  const up = event => {
    if (event.pointerType !== 'touch' || !touchStart) return;
    const start = touchStart; touchStart = null;
    if (performance.now() - start.time > 600 || Math.abs(scrollY - start.scroll) > 10 || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) return;
    const hit = pick(event.clientX, event.clientY);
    if (hit) tap = { ...hit, until: performance.now() + 2200 };
  };
  addEventListener('pointermove', move, { passive: true });
  addEventListener('pointerdown', down, { passive: true });
  addEventListener('pointerup', up, { passive: true });
  addEventListener('pointercancel', leave, { passive: true });
  addEventListener('blur', leave);
  document.addEventListener('pointerleave', leave);
  document.addEventListener('visibilitychange', leave);
  return {
    frame(time, dt) {
      if (!active) return;
      if (time >= nextPick) {
        nextPick = time + 1 / 20;
        hovered = position ? pick(position.x, position.y) : null;
        cursor(!!hovered);
      }
      if (tap && performance.now() >= tap.until) tap = null;
      for (const rig of rigs) {
        const visible = rig.spirit.visible && rig.spirit.parent.visible && rig.spirit.material.opacity >= .55;
        if (!visible) { if (tap?.key === rig.spirit.userData.creatureKey) tap = null; }
        const target = visible ? (tap ?? hovered) : null;
        rig.animate(target?.key === rig.spirit.userData.creatureKey ? target : null, time, dt);
      }
    },
    setEnabled(value) { active = value; leave(); nextPick = 0; },
    dispose() {
      leave(); rigs.forEach(r => r.dispose());
      removeEventListener('pointermove', move); removeEventListener('pointerdown', down); removeEventListener('pointerup', up);
      removeEventListener('pointercancel', leave); removeEventListener('blur', leave);
      document.removeEventListener('pointerleave', leave); document.removeEventListener('visibilitychange', leave);
    },
  };
}
