import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readingBookScale, bookSafeFrame, createBookFitter } from './book-layout.js';
import { bookPoseAt } from './book-pages.js';

test('roomy desktop gets 18% at reading; closed covers keep their original sizes at both ends', () => {
  assert.equal(readingBookScale(1, 1897, 942), 1.18);
  for (const p of [0, .05, .99, 1]) {
    const open = bookPoseAt(p).unfolding;
    assert.equal(readingBookScale(open, 1897, 942), 1);
    assert.equal(readingBookScale(open, 375, 812), .79);
  }
});
test('reading enlargement is continuous, follows the cover and reverses without accumulated state', () => {
  const forward = Array.from({ length: 1001 }, (_, i) => readingBookScale(bookPoseAt(i / 1000).unfolding, 1897, 942));
  for (let i = 1000; i >= 0; i--) {
    assert.equal(readingBookScale(bookPoseAt(i / 1000).unfolding, 1897, 942), forward[i]);
    assert.ok(forward[i] >= 1 && forward[i] <= 1.18);
    if (i) assert.ok(Math.abs(forward[i] - forward[i - 1]) < .005);
  }
  assert.equal(forward[600], 1.18);
  assert.ok(forward[940] < forward[900]);
});
test('short or portrait viewports receive less enlargement with continuous responsive limits', () => {
  assert.equal(readingBookScale(1, 375, 812), .65);
  assert.ok(readingBookScale(1, 1024, 600) > 1 && readingBookScale(1, 1024, 600) < 1.07);
  assert.equal(readingBookScale(1, 1897, 480), 1);
  for (let height = 500; height <= 900; height++) {
    assert.ok(Math.abs(readingBookScale(1, 1897, height) - readingBookScale(1, 1897, height - 1)) < .001);
  }
});
test('projected spread and raised leaf fit inside nav, chapter rail and footer margins across viewports', () => {
  const fit = createBookFitter();
  for (const [width, height] of [[1897, 942], [1280, 720], [1024, 600], [375, 812], [375, 667], [700, 942], [812, 375]]) {
    for (const depth of [.4, 2.2]) {
      const book = new THREE.Group();
      const geometry = new THREE.BoxGeometry(4.7, 3.45, depth); geometry.translate(-1.175, 0, depth / 2 - .2);
      const material = new THREE.MeshBasicMaterial(); book.add(new THREE.Mesh(geometry, material));
      book.position.set(.95, .15, 0); book.rotation.set(.17, .18, -.05);
      book.scale.setScalar(readingBookScale(1, width, height));
      const camera = new THREE.PerspectiveCamera(43, width / height, .1, 110);
      camera.position.set(.5, .4, width < 700 ? 10.4 : 8.5); camera.lookAt(.09, 0, -5);
      const safe = bookSafeFrame(width, height, 90), ratio = fit(book, camera, width, height, safe);
      assert.ok(ratio > 0 && ratio <= 1);
      if (width === 1897 && depth === .4) assert.equal(ratio, 1);
      book.scale.multiplyScalar(ratio); book.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(book);
      for (let i = 0; i < 8; i++) {
        const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
        const x = (p.x + 1) * width / 2, y = (1 - p.y) * height / 2;
        assert.ok(x >= safe.left - .01 && x <= safe.right + .01 && y >= safe.top - .01 && y <= safe.bottom + .01, `${width}x${height}: ${x}, ${y}`);
      }
      geometry.dispose(); material.dispose();
    }
  }
});
