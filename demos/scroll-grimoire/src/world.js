import * as THREE from 'three';
import { clamp, smooth, journeyAt, creatureAt } from './journey.js';
import { creatures } from './creatures.js';
import { whisperMusicAt } from './music.js';
import { creatureMotion } from './creature-motion.js';
import { createCreatureHover } from './creature-hover.js';
import { readingBookScale, bookSafeFrame, createBookFitter } from './book-layout.js';
import { createBookInput } from './book-input.js';
import { canDragBook } from './book-gesture.js';
import { createBookBinding } from './book-binding.js';
import { bookLeaves, pageTurnAt, pageGeometry, createBookTextures, bookPoseAt, bookMotionAt, pageSurface } from './book-pages.js';

// One renderer and one animation clock; all scene changes are reversible by scrolling.
export async function createWorld(host, audio, bookScroll) {
  const renderer = new THREE.WebGLRenderer({ alpha: false, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 700 ? 1.25 : 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#080f11');
  scene.fog = new THREE.FogExp2('#0b1416', 0.029);
  const camera = new THREE.PerspectiveCamera(43, 1, 0.1, 110);
  const archive = new THREE.Group();
  const forest = new THREE.Group();
  scene.add(archive, forest);
  const loader = new THREE.TextureLoader();
  let coverTexture, backCoverTexture, forestTexture, vellumTexture, stoneTexture, spiritTextures;
  try {
    [coverTexture, backCoverTexture, forestTexture, vellumTexture, stoneTexture, ...spiritTextures] = await Promise.all([
      loader.loadAsync('/images/cover-texture.png'),
      loader.loadAsync('/images/back-cover-texture.png'),
      loader.loadAsync('/images/forest-depth.png'),
      loader.loadAsync('/images/blank-vellum.png'),
      loader.loadAsync('/images/stone.png'),
      ...creatures.map((c) => loader.loadAsync(c.image)),
    ]);
  } catch (error) { renderer.dispose(); renderer.domElement.remove(); throw error; }
  for (const texture of [coverTexture, backCoverTexture, forestTexture, vellumTexture, stoneTexture, ...spiritTextures]) { texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); }
  const bookArt = await createBookTextures(creatures, spiritTextures, vellumTexture);
  stoneTexture.wrapS = stoneTexture.wrapT = THREE.RepeatWrapping;
  stoneTexture.repeat.set(1, 3);
  const gold = new THREE.MeshStandardMaterial({ color: '#b49453', metalness: 0.72, roughness: 0.42 });
  const stone = new THREE.MeshStandardMaterial({ map: stoneTexture, bumpMap: stoneTexture, bumpScale: 0.09, color: '#70847b', roughness: 0.94 });
  const leather = new THREE.MeshStandardMaterial({ color: '#191b15', roughness: 0.75, metalness: 0.12 });
  const coverMaterial = new THREE.MeshStandardMaterial({ map: coverTexture, bumpMap: coverTexture, bumpScale: 0.025, roughness: 0.64, metalness: 0.35 });
  const backCoverMaterial = coverMaterial.clone(); backCoverMaterial.map = backCoverTexture; backCoverMaterial.bumpMap = backCoverTexture;
  const book = new THREE.Group();
  archive.add(book);
  const w = 2.35, h = 3.45;
  const binding = createBookBinding(book, w);
  const { pageHinge, frontHinge: hinge, rightStack } = binding;
  const mesh = (geometry, material, parent, position = [0, 0, 0]) => { const item = new THREE.Mesh(geometry, material); item.position.set(...position); parent.add(item); return item; };
  mesh(new THREE.BoxGeometry(w, h, 0.12), [gold, leather, gold, gold, leather, backCoverMaterial], rightStack, [0, 0, -0.22]);
  const spine = mesh(new THREE.CylinderGeometry(0.25, 0.25, h, 20), leather, book, [-w / 2 + 0.055, 0, -0.02]);
  spine.scale.x = 0.52;
  const paper = new THREE.MeshStandardMaterial({ color: '#a79770', roughness: 1 });
  mesh(new THREE.BoxGeometry(w - 0.14, h - 0.15, 0.32), paper, rightStack, [0.025, 0, -0.02]);
  // Fine paper edges across the fore-edge and foot give the closed book depth.
  const paperEdge = new THREE.MeshStandardMaterial({ color: '#66583c', roughness: 1 });
  for (let i = 0; i < 30; i++) {
    const z = -0.17 + i * 0.0105;
    mesh(new THREE.BoxGeometry(w - 0.13, 0.004, 0.002), paperEdge, rightStack, [0.025, -h / 2 + 0.074, z]);
    mesh(new THREE.BoxGeometry(0.003, h - 0.15, 0.002), paperEdge, rightStack, [w / 2 - 0.044, 0, z]);
  }
  mesh(new THREE.BoxGeometry(w, h, 0.095), [gold, leather, gold, gold, coverMaterial, leather], hinge, [w / 2, 0, 0]);
  for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) for (const y of [-h / 2 + 0.08, h / 2 - 0.08]) mesh(new THREE.SphereGeometry(0.045, 8, 6), gold, rightStack, [x, y, -0.28]);

  const illustrationMaterials = bookArt.illustrations.map((map) => new THREE.MeshStandardMaterial({ map, side: THREE.FrontSide, shadowSide: THREE.DoubleSide, roughness: 0.94 }));
  const legendMaterials = bookArt.legends.map((map) => new THREE.MeshStandardMaterial({ map, side: THREE.BackSide, roughness: 0.94 }));
  const pageWidth = w - 0.14, pageHeight = h - 0.15;
  // The inside cover starts the first spread. The last illustration stays on
  // the right, so the final spread keeps its own illustration and lore.
  mesh(pageGeometry(pageWidth, pageHeight, true), legendMaterials[0], hinge, [0.07, 0, -0.051]);
  mesh(pageGeometry(pageWidth, pageHeight), illustrationMaterials.at(-1), rightStack, [-w / 2 + 0.07, 0, 0.145]);
  const leaves = bookLeaves(creatures.length);
  const pages = leaves.map(({ front, back }, i) => {
    const group = new THREE.Group(); group.position.set(0.07, 0, -0.06 + (leaves.length - i) * 0.04 / leaves.length); pageHinge.add(group);
    const frontSheet = mesh(pageGeometry(pageWidth, pageHeight), illustrationMaterials[front], group);
    const backSheet = mesh(pageGeometry(pageWidth, pageHeight, true), legendMaterials[back], group);
    backSheet.userData.reversePaper = true;
    return { group, frontSheet, backSheet, original: frontSheet.geometry.attributes.position.array.slice(), lastFlip: -1 };
  });
  book.traverse((object) => {
    if (!object.isMesh) return;
    object.receiveShadow = true;
    object.castShadow = !object.userData.reversePaper && object.material !== paperEdge;
  });
  const portal = new THREE.Group(); archive.add(portal);
  const haloMaterial = new THREE.MeshBasicMaterial({ color: '#c4a059', transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false });
  const rings = [];
  for (let i = 0; i < 3; i++) { const ring = mesh(new THREE.TorusGeometry(2.7 + i * 0.18, 0.009, 5, 130), haloMaterial, portal); ring.rotation.x = i * 0.18; rings.push(ring); }
  for (let i = 0; i < 56; i++) { const angle = i / 56 * Math.PI * 2; const mark = mesh(new THREE.BoxGeometry(0.009, i % 7 === 0 ? 0.22 : 0.07, 0.008), haloMaterial, portal, [Math.sin(angle) * 2.95, Math.cos(angle) * 2.95, 0]); mark.rotation.z = -angle; }

  // Repeated stone arches give the camera physical near/mid/far geometry to pass.
  const corridor = new THREE.Group(); archive.add(corridor);
  for (let i = 0; i < 9; i++) {
    const z = 4 - i * 4.7;
    for (const side of [-1, 1]) {
      mesh(new THREE.CylinderGeometry(0.23, 0.35, 7.7, 8), stone, corridor, [side * 5.1, 0.1, z]);
      mesh(new THREE.BoxGeometry(0.85, 0.3, 0.85), stone, corridor, [side * 5.1, -3.6, z]);
      mesh(new THREE.BoxGeometry(0.7, 0.24, 0.7), stone, corridor, [side * 5.1, 3.8, z]);
    }
    const arch = mesh(new THREE.TorusGeometry(5.1, 0.23, 7, 48, Math.PI), stone, corridor, [0, 3.9, z]);
    arch.scale.y = 0.55;
  }
  const floorTexture = stoneTexture.clone(); floorTexture.repeat.set(15, 20);
  const floor = mesh(new THREE.PlaneGeometry(90, 120, 1, 1), new THREE.MeshStandardMaterial({ map: floorTexture, bumpMap: floorTexture, bumpScale: 0.1, color: '#33443e', roughness: 0.8, metalness: 0.05 }), archive, [0, -3.8, -20]); floor.rotation.x = -Math.PI / 2;
  mesh(new THREE.PlaneGeometry(100, 66.7), new THREE.MeshBasicMaterial({ map: forestTexture, color: '#526c70' }), archive, [0, 7, -48]);
  // Image planes sit far apart in world space, rather than scaling a single background.
  const forestBackdrop = mesh(new THREE.PlaneGeometry(88, 58.66), new THREE.MeshBasicMaterial({ map: forestTexture, color: '#8daca7', fog: false }), forest, [0, 5, -37]);
  const spirits = spiritTextures.map((map, i) => {
    const ratio = map.image.width / map.image.height;
    const height = Math.min(7.05, 6.4 / ratio) * creatures[i].size;
    const segments = creatureMotion[creatures[i].key]?.segments ?? [18, 25];
    const spirit = mesh(new THREE.PlaneGeometry(height * ratio, height, ...segments), new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.01, depthWrite: false, side: THREE.DoubleSide, color: '#bcc6b8' }), forest, [-2.5, -0.05, -6]);
    spirit.userData.creature = true;
    spirit.userData.creatureKey = creatures[i].key;
    return { spirit, base: spirit.geometry.attributes.position.array.slice() };
  });
  const creatureHover = createCreatureHover(spirits, camera, renderer.domElement);
  const trunks = new THREE.Group(); forest.add(trunks);
  const bark = new THREE.MeshStandardMaterial({ map: stoneTexture, bumpMap: stoneTexture, bumpScale: 0.18, color: '#1b2b22', roughness: 1 });
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1, depth = -24 + Math.floor(i / 2) * 3.4;
    const trunkGeometry = new THREE.CylinderGeometry(0.12, 0.46 + (i % 3) * 0.12, 17, 9, 16);
    const trunkPositions = trunkGeometry.attributes.position;
    for (let j = 0; j < trunkPositions.count; j++) { const y = trunkPositions.getY(j); trunkPositions.setX(j, trunkPositions.getX(j) + Math.sin(y * 0.55 + i) * 0.23); trunkPositions.setZ(j, trunkPositions.getZ(j) + Math.sin(y * 0.34 + i) * 0.16); }
    trunkGeometry.computeVertexNormals();
    const trunk = mesh(trunkGeometry, bark, trunks, [side * (7.6 + (i % 4) * 0.7), 2.4, depth]);
    trunk.rotation.z = side * (0.05 + (i % 3) * 0.035);
    for (let j = 0; j < 2; j++) { const branch = mesh(new THREE.CylinderGeometry(0.025, 0.13, 4, 5), bark, trunks, [trunk.position.x - side * 1.2, 4 + j * 2, depth]); branch.rotation.z = side * 0.85; }
  }

  const ambient = new THREE.AmbientLight('#849b96', 1.05); scene.add(ambient);
  const key = new THREE.DirectionalLight('#e7d5a6', 3.2); key.position.set(1, 4, 7); scene.add(key);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(innerWidth < 700 ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 6, bottom: -6, near: 0.5, far: 32 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.00015; key.shadow.normalBias = 0.012;
  const rim = new THREE.PointLight('#df9b43', 45, 16, 2); rim.position.set(4, 1, 2); scene.add(rim);
  const moon = new THREE.DirectionalLight('#7cbbc4', 2); moon.position.set(-8, 8, -8); scene.add(moon);

  const count = innerWidth < 700 ? 450 : 1050;
  const dustGeometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3), seeds = new Float32Array(count);
  // Seeded particles keep scene layout stable between reloads.
  let seed = 81; const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < count; i++) { positions[i * 3] = (random() - 0.5) * 26; positions[i * 3 + 1] = (random() - 0.5) * 15; positions[i * 3 + 2] = random() * 52 - 36; seeds[i] = random(); }
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3)); dustGeometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
  const dustMaterial = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: { value: 0 }, energy: { value: 0 }, ratio: { value: renderer.getPixelRatio() } }, vertexShader: `attribute float seed; uniform float time; uniform float energy; uniform float ratio; varying float vSeed; void main(){ vSeed=seed; vec3 p=position; p.x+=sin(time*.18+seed*33.)*.55; p.y+=sin(time*.24+seed*50.)*.7; p.z+=sin(time*.13+seed*19.)*.4; vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp((14.+seed*30.+energy*20.)*ratio/max(1.,-mv.z),1.,12.); }`, fragmentShader: `uniform float time; uniform float energy; varying float vSeed; void main(){ float d=length(gl_PointCoord-.5); float a=exp(-d*d*20.)*smoothstep(.5,.13,d); float blink=.45+.35*sin(time*.8+vSeed*42.); gl_FragColor=vec4(mix(vec3(.53,.70,.66),vec3(1.,.66,.24),step(.45,vSeed)),a*blink*(.6+energy*.4)); }` });
  const dust = new THREE.Points(dustGeometry, dustMaterial); scene.add(dust);
  // Animated translucent fog sheets, spatially separated in front of the creature.
  const fogMaterial = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: { value: 0 } }, vertexShader: `varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, fragmentShader: `varying vec2 vUv; uniform float time; float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float noise(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);} void main(){vec2 p=vUv*vec2(5.,2.); float n=noise(p+vec2(time*.045,0.))*.65+noise(p*2.4-vec2(time*.025,0.))*.35; float edge=sin(vUv.x*3.14159)*sin(vUv.y*3.14159); gl_FragColor=vec4(.34,.46,.43,n*edge*.19);}` });
  for (let i = 0; i < 5; i++) mesh(new THREE.PlaneGeometry(28, 5), fogMaterial, scene, [i % 2 ? 2 : -2, -2.8 + i * 0.25, 3 - i * 5]);
  let enabled = true, disposed = false, lost = false, pulseEnergy = 0;
  let pointerX = 0, pointerY = 0, targetX = 0, targetY = 0;
  let bounds, chapterStarts, width, height, safeBookFrame, previousTime = 0;
  const fitBook = createBookFitter();
  const bookSurface = document.createElement('div');
  bookSurface.className = 'book-gesture-surface'; bookSurface.hidden = true;
  bookSurface.setAttribute('aria-hidden', 'true');
  // Leave vertical panning to the browser. Lenis' virtual touchend must not
  // cancel the programmatic snap that follows our horizontal pointer gesture.
  bookSurface.setAttribute('data-lenis-prevent-touch', '');
  bookSurface.title = 'กดค้างแล้วลากเพื่อพลิกหน้าหรือเปิด–ปิดปก · ลูกศร ← → เปลี่ยนหน้า';
  document.body.appendChild(bookSurface);
  const bookRay = new THREE.Raycaster(), bookPointer = new THREE.Vector2(), bookHit = new THREE.Vector3();
  const spreadCorners = [new THREE.Vector3(-w * 1.5, h / 2, .3), new THREE.Vector3(w / 2, h / 2, .3),
    new THREE.Vector3(w / 2, -h / 2, .3), new THREE.Vector3(-w * 1.5, -h / 2, .3)];
  const projectedCorners = spreadCorners.map(() => new THREE.Vector3());
  const inputBounds = new THREE.Box3(), inputPoint = new THREE.Vector3(), spinePoint = new THREE.Vector3();
  let edgeAge = 1, edgeDirection = 1;
  const bookInput = createBookInput({
    surface: bookSurface, leafCount: pages.length,
    getProgress: () => scrollY / Math.max(1, bounds?.heroEnd ?? 1),
    scrollTo: (position, options) => bookScroll?.scrollTo(position, options),
    cancelScroll: () => bookScroll?.cancelScroll(),
    // Cosmetic resistance at a bound; page index/angles still only follow scroll.
    nudge: direction => { edgeAge = 0; edgeDirection = direction; },
    pick(x, y) {
      book.updateWorldMatrix(true, true); camera.updateMatrixWorld();
      bookPointer.set(x / width * 2 - 1, 1 - y / height * 2); bookRay.setFromCamera(bookPointer, camera);
      const hit = bookRay.intersectObject(book, true)[0];
      if (!hit) return null;
      bookHit.copy(hit.point); book.worldToLocal(bookHit);
      spinePoint.set(-w / 2, 0, .22).applyMatrix4(book.matrixWorld).project(camera);
      return { direction: bookHit.x < -w / 2 ? -1 : 1,
        gripRadius: Math.abs(x - (spinePoint.x + 1) * width / 2),
        pageWidth: Math.abs(projectedCorners[1].x - projectedCorners[0].x) * width / 4 };
    },
  });
  const environmentColors = creatures.map((c) => new THREE.Color(c.environment));
  const accentColors = creatures.map((c) => new THREE.Color(c.color));
  const environmentColor = new THREE.Color(), accentColor = new THREE.Color();
  const cameraTarget = new THREE.Vector3(), lookTarget = new THREE.Vector3();
  const pointer = (event) => { if (event.pointerType === 'touch' || bookInput.isDragging()) return; targetX = (event.clientX / innerWidth - 0.5) * 2; targetY = (event.clientY / innerHeight - 0.5) * 2; };
  const leave = () => { targetX = 0; targetY = 0; };
  const resize = () => {
    audio?.resetBook();
    width = innerWidth; height = innerHeight;
    safeBookFrame = bookSafeFrame(width, height, document.querySelector('header').getBoundingClientRect().bottom);
    renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix();
    const hero = document.querySelector('.hero'), chapters = [...document.querySelectorAll('[data-creature]')];
    const last = chapters.at(-1); chapterStarts = chapters.map((c) => c.offsetTop);
    bounds = { heroEnd: hero.offsetHeight - height, whisperStart: document.querySelector('#whisper').offsetTop, forestStart: chapterStarts[0], forestEnd: last.offsetTop + last.offsetHeight - height, viewport: height };
  };
  const contextLost = (event) => { event.preventDefault(); lost = true; creatureHover.setEnabled(false); bookInput.setEnabled(false); document.body.classList.remove('world-ready'); };
  const contextRestored = () => { lost = false; creatureHover.setEnabled(enabled); bookInput.setEnabled(enabled); if (enabled) document.body.classList.add('world-ready'); };
  renderer.domElement.addEventListener('webglcontextlost', contextLost);
  renderer.domElement.addEventListener('webglcontextrestored', contextRestored);
  addEventListener('pointermove', pointer, { passive: true }); document.addEventListener('pointerleave', leave); addEventListener('resize', resize);
  resize();

  function frame(time) {
    if (!enabled || disposed || lost || document.hidden) { previousTime = time; return; }
    const dt = Math.min(0.05, Math.max(0, time - previousTime)); previousTime = time;
    const state = journeyAt(scrollY, bounds), mobile = width < 700;
    pointerX += (targetX - pointerX) * (1 - Math.exp(-dt * 3)); pointerY += (targetY - pointerY) * (1 - Math.exp(-dt * 3));
    const { hero: p, gate: g, forest: f, open, forestMix: mix, ending } = state;
    pulseEnergy *= Math.exp(-dt * 1.1);
    archive.visible = mix < 0.995; forest.visible = mix > 0.005;
    ambient.intensity = 1.05 + mix * 0.75;
    renderer.shadowMap.needsUpdate = archive.visible;
    archive.position.z = -mix * 38;
    // The opening book moves from the right of the typography to the center of view.
    const bookPose = bookPoseAt(p);
    const { reading, closing, unfolding, hintOpacity } = bookPose;
    audio?.bookMotion(bookMotionAt(p, pages.length));
    audio?.musicMotion(whisperMusicAt(scrollY, bounds));
    document.documentElement.style.setProperty('--book-hint-opacity', String(hintOpacity));
    const openingArc = Math.sin(Math.PI * clamp(unfolding));
    const closedCenter = w * readingBookScale(0, width, height);
    book.position.set(THREE.MathUtils.lerp(mobile ? 0.65 : 2.4, 0.95, smooth(reading / 0.65)) + closing * (closedCenter - .95), 0.15 + Math.sin(time * 0.8) * 0.035 - openingArc * 0.08, -smooth(g) * 9 - closing * 0.45);
    book.rotation.set(0.16 + openingArc * 0.17 + Math.sin(time * 0.42) * 0.012, -0.42 + smooth(p / 0.65) * 0.6 - openingArc * 0.14 + pointerX * 0.06, -0.045 - openingArc * 0.04 + Math.sin(time * 0.5) * 0.012);
    edgeAge += dt;
    book.rotation.z += Math.sin(Math.PI * clamp(edgeAge / .36)) * .012 * edgeDirection;
    book.scale.setScalar(readingBookScale(unfolding, width, height));
    binding.pose(bookPose);
    spine.position.z = -.02 + closing * .55;
    pages.forEach((page, i) => {
      const { group, frontSheet, backSheet, original } = page;
      const flip = pageTurnAt(reading, i, pages.length);
      group.rotation.y = -flip * 3.06;
      // Later turned leaves rest above earlier ones on the left stack.
      group.position.z = THREE.MathUtils.lerp(-0.06 + (pages.length - i) * 0.04 / pages.length, 0.10 + i * 0.06 / pages.length, flip);
      if (Math.abs(flip - page.lastFlip) < 0.000001) return;
      page.lastFlip = flip;
      for (const [sheet, offset] of [[frontSheet, 0.002], [backSheet, -0.002]]) {
        const attr = sheet.geometry.attributes.position;
        for (let j = 0; j < attr.count; j++) {
          const point = pageSurface(original[j * 3], original[j * 3 + 1], pageWidth, pageHeight, flip, offset);
          attr.setXYZ(j, ...point);
        }
        attr.needsUpdate = true;
        sheet.geometry.computeBoundingBox();
        sheet.geometry.computeBoundingSphere();
        sheet.geometry.computeVertexNormals();
      }
    });
    portal.position.set((book.position.x - closing * w * book.scale.x) * (1 - g), 0.1, -2 - g * 8);
    portal.scale.setScalar(0.85 + g * 1.65 + pulseEnergy * 0.25);
    portal.rotation.z = time * 0.025 + p * 0.5;
    rings.forEach((ring, i) => { ring.rotation.y = Math.sin(time * 0.25 + i) * 0.16; });
    haloMaterial.opacity = (0.26 + open * 0.5 + pulseEnergy) * (1 - mix);
    // Camera follows a dolly path through the archive, then into the forest clearing.
    const archiveZ = (mobile ? 11.3 : 9.4) - p * 1.5 - g * 10;
    cameraTarget.set(THREE.MathUtils.lerp(pointerX * 0.5 - openingArc * 0.65, -0.3 + pointerX * 0.6, mix), THREE.MathUtils.lerp(0.4 + openingArc * 0.65 - pointerY * 0.25, 0.1 - pointerY * 0.3, mix), THREE.MathUtils.lerp(archiveZ, (mobile ? 12 : 7) - f * 3.3, mix));
    camera.position.copy(cameraTarget);
    lookTarget.set(THREE.MathUtils.lerp(p * 0.15, mobile ? -1.5 : 0, mix), THREE.MathUtils.lerp(0, mobile ? -0.2 : 0.1, mix), -5 - mix * 3);
    camera.lookAt(lookTarget);
    camera.rotation.z = Math.sin(time * 0.15) * 0.002 + pointerX * 0.003;
    if (archive.visible && (unfolding > .00001 || closing > 0)) {
      book.scale.multiplyScalar(fitBook(book, camera, width, height, safeBookFrame));
    }
    let bookPolygon = '';
    const inputProgress = scrollY / Math.max(1, bounds.heroEnd);
    if (canDragBook(inputProgress)) {
      book.updateWorldMatrix(true, false);
      projectedCorners.forEach((point, i) => point.copy(spreadCorners[i]).applyMatrix4(book.matrixWorld).project(camera));
      // Follow the actual closed/open volume; the raycast still verifies each hit.
      inputBounds.setFromObject(book);
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (let i = 0; i < 8; i++) {
        inputPoint.set(i & 1 ? inputBounds.max.x : inputBounds.min.x, i & 2 ? inputBounds.max.y : inputBounds.min.y, i & 4 ? inputBounds.max.z : inputBounds.min.z).project(camera);
        const x = (inputPoint.x + 1) * width / 2, y = (1 - inputPoint.y) * height / 2;
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
      bookPolygon = `polygon(${left}px ${top}px,${right}px ${top}px,${right}px ${bottom}px,${left}px ${bottom}px)`;
    }
    bookInput.update(inputProgress, bounds.heroEnd, bookPolygon);
    const transition = Math.sin(clamp((g - 0.4) / 0.55) * Math.PI);
    renderer.toneMappingExposure = 1.15 + transition * 0.6 + pulseEnergy * 0.4 - ending * 0.25;
    scene.fog.density = 0.025 + transition * 0.055;
    const chapter = creatureAt(scrollY, chapterStarts, height);
    spirits.forEach(({ spirit, base }, index) => {
      const opacity = index === chapter.current ? chapter.blend : index === chapter.previous ? 1 - chapter.blend : 0;
      spirit.visible = opacity > 0.001; spirit.material.opacity = mix * opacity;
      if (!spirit.visible) return;
      spirit.scale.setScalar(mobile ? 0.78 : 1);
      spirit.position.x = mobile ? -1.4 : -2.6 + f * 0.4;
      spirit.position.y = (mobile ? 1.65 : -0.05) + Math.sin(time * 0.7) * creatures[index].float;
      spirit.rotation.y = pointerX * 0.025;
      if (creatureMotion[creatures[index].key]) return; // GPU anatomy replaces the old CPU idle for opted-in creatures.
      const attr = spirit.geometry.attributes.position;
      for (let i = 0; i < attr.count; i++) { const y = base[i * 3 + 1]; attr.setZ(i, Math.sin(y * 1.6 + time * 0.7) * 0.025); }
      attr.needsUpdate = true;
    });
    creatureHover.frame(time, dt);
    environmentColor.copy(environmentColors[chapter.previous]).lerp(environmentColors[chapter.current], chapter.blend);
    accentColor.copy(accentColors[chapter.previous]).lerp(accentColors[chapter.current], chapter.blend);
    forestBackdrop.material.color.copy(environmentColor);
    moon.color.copy(environmentColor); rim.color.copy(accentColor);
    forest.traverse((object) => { if (!object.isMesh || object.userData.creature) return; object.material.transparent = true; object.material.opacity = mix; });
    dustMaterial.uniforms.time.value = time; dustMaterial.uniforms.energy.value = open + transition + pulseEnergy * 3;
    fogMaterial.uniforms.time.value = time;
    rim.intensity = (38 + Math.sin(time * 1.3) * 5 + open * 18) * (1 - mix) + 6;
    host.style.opacity = String(1 - smooth(ending) * 0.8);
    renderer.render(scene, camera);
  }
  return {
    frame,
    pulse() { pulseEnergy = 1; },
    resize,
    setEnabled(value) { enabled = value; creatureHover.setEnabled(value && !lost); bookInput.setEnabled(value && !lost); host.hidden = !value; document.body.classList.toggle('world-ready', value && !lost); if (value) resize(); },
    dispose() { disposed = true; creatureHover.dispose(); bookInput.dispose(); removeEventListener('pointermove', pointer); document.removeEventListener('pointerleave', leave); removeEventListener('resize', resize); renderer.domElement.removeEventListener('webglcontextlost', contextLost); renderer.domElement.removeEventListener('webglcontextrestored', contextRestored); const geometries = new Set(), materials = new Set(); scene.traverse((o) => { if (o.geometry) geometries.add(o.geometry); if (o.material) for (const m of [].concat(o.material)) materials.add(m); }); geometries.forEach((g) => g.dispose()); materials.forEach((m) => m.dispose()); [coverTexture, backCoverTexture, forestTexture, vellumTexture, stoneTexture, floorTexture, ...spiritTextures, ...bookArt.textures].forEach((t) => t.dispose()); key.shadow.dispose(); renderer.dispose(); renderer.domElement.remove(); document.body.classList.remove('world-ready'); },
  };
}
