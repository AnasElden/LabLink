// Real-time 3D lab board for the landing hero (Three.js, built from primitives, no model files).
// Follows the pointer, can be turned by dragging, pulses its LEDs. Pauses off-screen; renders one still frame
// with prefers-reduced-motion; falls back to the SVG drawing if WebGL is unavailable.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { categoryArt } from './art.js';

export function mountHero3D(container) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    container.append(categoryArt('microcontrollers'));
    container.classList.add('fallback');
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55; // keeps the green of the board from washing out

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  camera.position.set(0, 7.5, 13);
  camera.lookAt(0, 0.2, 0);

  // Lights: one soft key light from top-left casts the shadow.
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(-5, 10, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -7; key.shadow.camera.right = 7;
  key.shadow.camera.top = 7; key.shadow.camera.bottom = -7;
  key.shadow.radius = 8;
  key.shadow.bias = -0.0005;
  scene.add(key);
  scene.add(new THREE.HemisphereLight(0xe8f0ff, 0x8494a8, 0.6));

  // Shadow catcher on the "floor".
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.6;
  floor.receiveShadow = true;
  scene.add(floor);

  // ---------- materials ----------
  const mat = {
    pcb: new THREE.MeshPhysicalMaterial({ color: 0x0f6b52, roughness: 0.45, clearcoat: 0.8, clearcoatRoughness: 0.25 }),
    pcbEdge: new THREE.MeshStandardMaterial({ color: 0x084534, roughness: 0.7 }),
    black: new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.55 }),
    chip: new THREE.MeshPhysicalMaterial({ color: 0x1a1d22, roughness: 0.35, clearcoat: 0.4 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xd9dee4, metalness: 1, roughness: 0.22 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xe2b04a, metalness: 1, roughness: 0.3 }),
    red: new THREE.MeshStandardMaterial({ color: 0xc9423d, roughness: 0.4 }),
    ledGreen: new THREE.MeshStandardMaterial({ color: 0x5cf0a6, emissive: 0x22ff88, emissiveIntensity: 1.6 }),
    ledAmber: new THREE.MeshStandardMaterial({ color: 0xffc145, emissive: 0xffa500, emissiveIntensity: 1.2 }),
    cap: new THREE.MeshStandardMaterial({ color: 0xbfc7cf, metalness: 0.9, roughness: 0.35 })
  };

  // Silkscreen: drawn on a canvas and used as the board's top texture.
  const silk = document.createElement('canvas');
  silk.width = 1024; silk.height = 800;
  const g = silk.getContext('2d');
  g.fillStyle = '#0f6b52'; g.fillRect(0, 0, 1024, 800);
  g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 4;
  g.strokeRect(30, 30, 964, 740);
  g.fillStyle = 'rgba(255,255,255,.92)';
  g.font = '600 76px "IBM Plex Sans", Arial, sans-serif'; g.fillText('LabLink', 560, 440);
  g.font = '500 28px "IBM Plex Sans", Arial, sans-serif'; g.fillText('CSE LAB B101', 562, 484);
  g.fillRect(478, 386, 17, 54); g.fillRect(478, 424, 54, 16); // the logo: an L ...
  g.fillStyle = '#f0a45a'; g.fillRect(504, 386, 28, 29); // ... and the free slot
  g.fillStyle = 'rgba(255,255,255,.92)';
  g.font = '500 22px monospace';
  ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].forEach((t, i) => g.fillText(t, 600 + i * 62, 700));
  ['~3', '4', '~5', '~6', '7', '8', '~9', '~10'].forEach((t, i) => g.fillText(t, 380 + i * 70, 110));
  g.strokeStyle = 'rgba(160,230,220,.35)'; g.lineWidth = 3;
  for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(320 + i * 40, 300); g.lineTo(320 + i * 40, 230); g.lineTo(380 + i * 55, 160); g.stroke(); }
  const silkTex = new THREE.CanvasTexture(silk);
  silkTex.colorSpace = THREE.SRGBColorSpace;
  silkTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const pcbTop = new THREE.MeshPhysicalMaterial({ map: silkTex, roughness: 0.45, clearcoat: 0.8, clearcoatRoughness: 0.25 });

  // ---------- board ----------
  const board = new THREE.Group();
  const W = 6.8; const D = 5.3; const T = 0.16;
  const add = (geo, m, x, y, z, ry = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    board.add(mesh);
    return mesh;
  };

  // PCB: top face gets the silkscreen (BoxGeometry face order: +x,-x,+y,-y,+z,-z)
  add(new THREE.BoxGeometry(W, T, D), [mat.pcbEdge, mat.pcbEdge, pcbTop, mat.pcbEdge, mat.pcbEdge, mat.pcbEdge], 0, 0, 0);
  const top = T / 2;

  // USB-B port and barrel jack hanging over the left edge
  add(new RoundedBoxGeometry(1.3, 1.0, 1.2, 3, 0.06), mat.metal, -W / 2 + 0.35, top + 0.5, -1.1);
  add(new RoundedBoxGeometry(1.5, 0.95, 0.95, 3, 0.08), mat.black, -W / 2 + 0.45, top + 0.47, 1.6);

  // Main chip with legs
  add(new RoundedBoxGeometry(3.3, 0.32, 0.85, 2, 0.04), mat.chip, 1.1, top + 0.22, 1.35);
  const leg = new THREE.BoxGeometry(0.08, 0.12, 0.22);
  const legs = new THREE.InstancedMesh(leg, mat.metal, 28);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 14; i++) {
    const x = 1.1 - 1.5 + i * (3.0 / 13);
    m4.makeTranslation(x, top + 0.1, 1.35 - 0.5); legs.setMatrixAt(i, m4);
    m4.makeTranslation(x, top + 0.1, 1.35 + 0.5); legs.setMatrixAt(i + 14, m4);
  }
  legs.castShadow = true;
  board.add(legs);

  // Female headers along the long edges, with gold contacts showing in the holes
  const header = (len, z, x) => {
    add(new THREE.BoxGeometry(len, 0.75, 0.28), mat.black, x, top + 0.375, z);
    const n = Math.round(len / 0.254 * 0.9);
    const holes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.02, 0.1), mat.gold, n);
    for (let i = 0; i < n; i++) { m4.makeTranslation(x - len / 2 + 0.17 + i * ((len - 0.34) / (n - 1)), top + 0.76, z); holes.setMatrixAt(i, m4); }
    board.add(holes);
  };
  header(4.6, -D / 2 + 0.3, 0.75);
  header(2.4, D / 2 - 0.3, -0.6);
  header(2.0, D / 2 - 0.3, 2.0);

  // Crystal, capacitors, reset button, LEDs
  const crystal = add(new THREE.CapsuleGeometry(0.16, 0.5, 6, 16), mat.metal, -0.9, top + 0.17, -0.2);
  crystal.rotation.z = Math.PI / 2;
  [[-1.9, 0.4], [-1.9, -0.2]].forEach(([x, z]) => {
    add(new THREE.CylinderGeometry(0.26, 0.26, 0.6, 32), mat.cap, x, top + 0.3, z);
  });
  add(new THREE.BoxGeometry(0.5, 0.22, 0.5), mat.metal, -2.3, top + 0.11, -2.0);
  add(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 24), mat.red, -2.3, top + 0.28, -2.0);
  const leds = [
    add(new THREE.BoxGeometry(0.18, 0.1, 0.12), mat.ledGreen, 2.6, top + 0.05, -0.6),
    add(new THREE.BoxGeometry(0.18, 0.1, 0.12), mat.ledAmber, 2.6, top + 0.05, -0.3)
  ];
  const glow = new THREE.PointLight(0x44ff99, 0.6, 2.5);
  glow.position.set(2.6, top + 0.4, -0.6);
  board.add(glow);

  board.rotation.set(0.42, -0.55, 0.06);
  scene.add(board);

  // ---------- sizing ----------
  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Pull back on narrow (portrait) frames so the whole board stays in view.
    camera.position.z = w / h < 0.8 ? 22 : (w / h < 0.9 ? 19 : 14);
    camera.lookAt(0, 0.2, 0);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(() => { resize(); if (reduced) renderer.render(scene, camera); }).observe(container);
  resize();

  if (reduced) {
    renderer.render(scene, camera);
    return;
  }

  // ---------- motion ----------
  const target = { x: 0, y: 0 };
  container.closest('[data-hero]')?.addEventListener('pointermove', (e) => {
    const r = container.getBoundingClientRect();
    target.x = ((e.clientX - r.left) / r.width - 0.5) * 0.6;
    target.y = ((e.clientY - r.top) / r.height - 0.5) * 0.35;
  });
  container.closest('[data-hero]')?.addEventListener('pointerleave', () => { target.x = 0; target.y = 0; });

  // Drag to turn the board; it keeps some speed and then settles.
  const spin = { angle: 0, speed: 0, from: null };
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => { spin.from = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (spin.from === null) return;
    const turn = (e.clientX - spin.from) * 0.01;
    spin.angle += turn;
    spin.speed = Math.max(-0.1, Math.min(0.1, turn));
    spin.from = e.clientX;
  });
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { spin.from = null; });

  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(container);

  const clock = new THREE.Clock();
  const intro = { t: 0 };
  let last = 0;
  renderer.setAnimationLoop(() => {
    if (!visible || document.hidden) return;
    const t = clock.getElapsedTime();
    const step = Math.min(t - last, 0.1) * 60; // 1 at 60 frames per second, so every screen moves at the same speed
    last = t;
    const part = (share) => 1 - (1 - share) ** step;
    intro.t = Math.min(1, intro.t + 0.012 * step);
    const ease = 1 - Math.pow(1 - intro.t, 3);

    board.position.y = Math.sin(t * 1.1) * 0.18 + (1 - ease) * -1.2;
    if (spin.from === null) { spin.angle += spin.speed * step; spin.speed *= 0.88 ** step; }
    const turning = spin.from !== null || Math.abs(spin.speed) > 0.002;
    const aim = -0.55 + Math.sin(t * 0.35) * 0.25 + (turning ? 0 : target.x) + spin.angle;
    board.rotation.y += (aim - board.rotation.y) * part(turning ? 0.35 : 0.05);
    board.rotation.x += ((0.42 + target.y) - board.rotation.x) * part(0.05);
    board.scale.setScalar(0.85 + ease * 0.15);

    const pulse = 0.9 + Math.sin(t * 3) * 0.7;
    leds[0].material.emissiveIntensity = pulse + 0.6;
    glow.intensity = 0.3 + pulse * 0.4;

    renderer.render(scene, camera);
  });
}
