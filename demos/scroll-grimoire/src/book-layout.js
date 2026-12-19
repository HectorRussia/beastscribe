import * as THREE from 'three';
import { clamp, smooth } from './journey.js';

export function readingBookScale(unfolding, width, height) {
  const open = smooth(unfolding);
  const base = width < 700 ? .79 - open * .14 : 1;
  // Reserve the full enlargement for roomy viewports; portrait phones already
  // use almost all their width. Neither closed-cover endpoint changes size.
  const room = smooth((height - 480) / 300) * smooth((width / height - .55) / .85);
  return base * (1 + .18 * open * room);
}

export function bookSafeFrame(width, height, headerBottom = 90) {
  return { left: Math.max(16, width * .025), right: width - (width > 540 ? Math.max(64, width * .08) : 16),
    top: Math.max(100, headerBottom + 18), bottom: height - 110 };
}

// The real, transformed book bounds include covers and the current curled leaf.
// A conservative world box gives eight corners to project rather than scanning
// every paper vertex. Scratch objects are reused by the animation clock.
export function createBookFitter() {
  const bounds = new THREE.Box3(), pivot = new THREE.Vector3(), point = new THREE.Vector3();
  const corners = Array.from({ length: 8 }, () => new THREE.Vector3());
  return (book, camera, width, height, safe) => {
    book.updateWorldMatrix(true, true); camera.updateMatrixWorld();
    bounds.setFromObject(book); book.getWorldPosition(pivot);
    for (let i = 0; i < 8; i++) corners[i].set(i & 1 ? bounds.max.x : bounds.min.x,
      i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z);
    const fits = ratio => corners.every(corner => {
      point.copy(corner).sub(pivot).multiplyScalar(ratio).add(pivot).project(camera);
      const x = (point.x + 1) * width / 2, y = (1 - point.y) * height / 2;
      return point.z < 1 && x >= safe.left && x <= safe.right && y >= safe.top && y <= safe.bottom;
    });
    if (fits(1)) return 1;
    let low = 0, high = 1;
    for (let i = 0; i < 12; i++) { const mid = (low + high) / 2; if (fits(mid)) low = mid; else high = mid; }
    return clamp(low);
  };
}
