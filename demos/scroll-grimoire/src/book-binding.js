import * as THREE from 'three';

// Both boards share the spine, but only the rear board and its remaining paper
// move during final closure. The original right-stack coordinates are preserved.
export function createBookBinding(book, width) {
  const pageHinge = new THREE.Group(); pageHinge.position.set(-width / 2, 0, .22); book.add(pageHinge);
  const frontHinge = new THREE.Group(); pageHinge.add(frontHinge);
  const backHinge = new THREE.Group(); backHinge.position.copy(pageHinge.position); book.add(backHinge);
  const rightStack = new THREE.Group(); rightStack.position.set(width / 2, 0, -.22); backHinge.add(rightStack);
  return { pageHinge, frontHinge, rightStack,
    pose({ openingAngle, backCoverAngle, backCoverLift }) {
      frontHinge.rotation.y = openingAngle;
      backHinge.rotation.y = backCoverAngle;
      backHinge.position.z = .22 + backCoverLift;
    },
  };
}
