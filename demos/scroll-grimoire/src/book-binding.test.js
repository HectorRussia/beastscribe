import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBookBinding } from './book-binding.js';
import { bookPoseAt } from './book-pages.js';
import { pointerTurnPlan, dragTurn } from './book-gesture.js';

test('rear board travels over the spine from right to left while front cover and read pages stay fixed', () => {
  const book = new THREE.Group(), binding = createBookBinding(book, 2.35);
  const readPage = new THREE.Group(); readPage.position.set(.07, 0, .154); readPage.rotation.y = -3.06; binding.pageHinge.add(readPage);
  const point = (group, x, z) => { book.updateMatrixWorld(true); return group.localToWorld(new THREE.Vector3(x, 0, z)); };
  binding.pose(bookPoseAt(.85));
  const leftBefore = point(readPage, 2.21, 0), frontBefore = point(binding.frontHinge, 2.35, 0);
  assert.ok(point(binding.rightStack, 1.175, -.28).x > 0);
  binding.pose(bookPoseAt(.9325));
  const midway = point(binding.rightStack, 1.175, -.28);
  assert.ok(midway.z > 2, 'rear edge lifts toward viewer over the spine');
  for (const p of [.90, .9325, .96, .99]) {
    binding.pose(bookPoseAt(p));
    assert.ok(point(readPage, 2.21, 0).distanceTo(leftBefore) < 1e-9);
    assert.ok(point(binding.frontHinge, 2.35, 0).distanceTo(frontBefore) < 1e-9);
  }
  const rearOuter = point(binding.rightStack, 1.175, -.28), inside = point(binding.rightStack, 1.105, .145);
  assert.ok(rearOuter.x < -3, 'closed back cover rests on the left');
  assert.ok(inside.z > leftBefore.z, 'last illustration clears the resting left pages');
  assert.ok(rearOuter.z > inside.z, 'decorated back faces the viewer above the paper');
  binding.pose(bookPoseAt(.85));
  assert.ok(point(binding.rightStack, 1.175, -.28).distanceTo(new THREE.Vector3(1.175, 0, -.28)) < 1e-9);
});

test('right-to-left drag and scroll use the same linear rear-cover angle; reverse opens to the right', () => {
  const close = pointerTurnPlan(.85, 1, 10), reopen = pointerTurnPlan(.99, -1, 10);
  assert.equal(close.direction, 1); assert.equal(reopen.direction, -1);
  for (const fraction of [0, .1, .25, .5, .75, .9, 1]) {
    const forward = bookPoseAt(dragTurn(close, -fraction * 400, 400).progress);
    const backward = bookPoseAt(dragTurn(reopen, (1 - fraction) * 400, 400).progress);
    assert.ok(Math.abs(forward.backCoverAngle + 3.06 * fraction) < 1e-8);
    assert.ok(Math.abs(backward.backCoverAngle - forward.backCoverAngle) < 1e-8);
  }
});
