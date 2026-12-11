// The governing AI's brutalist structures: the Spire, relay towers, monoliths,
// ribbed cables, canyon arms, drones, laser barriers, sweeper bots, turbines,
// and the cargo freighter. Graphite + concrete with coral-red lenses.
import * as THREE from 'three';
import { GB, rbox, box, cyl, lathe, tube, sphere, torus, extrude, prep, colorize } from './geo.js';
import { RNG } from '../core/util.js';

const GRAPH = '#2c2f34', GRAPH2 = '#3a3e44', CONC = '#a29d93', CONC2 = '#8c877e';
const RED = '#ff4a3a';
function A(gb, M, geo, color, o = {}) { return gb.add(geo, color, { ...o, m: M }); }

function hexPrism(r, h, bevel = 0.1) {
  const pts = [];
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
  const g = extrude(pts, h, bevel, 2);
  g.rotateX(Math.PI / 2);
  return g;
}

export function lensMesh(r = 1, color = RED) {
  const g = new THREE.Group();
  const lens = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.2), toneMapped: false }));
  lens.scale.z = 0.45;
  g.add(lens);
  const iris = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 16, 10), new THREE.MeshBasicMaterial({ color: 0x1a0a08 }));
  iris.position.z = r * 0.32; iris.scale.z = 0.3;
  g.add(iris);
  const ringG = new GB();
  ringG.add(torus(r * 1.08, r * 0.12, 8, 28), GRAPH, { mat: 'metal' });
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ringG.add(box(r * 0.08, r * 0.28, r * 0.12), CONC, { p: [Math.cos(a) * r * 1.22, Math.sin(a) * r * 1.22, 0], r: [0, 0, a], mat: 'std' }); }
  g.add(ringG.build());
  g.userData.lens = lens; g.userData.iris = iris;
  return g;
}

export function buildSpire() {
  const group = new THREE.Group();
  const gb = new GB();
  const M = new THREE.Matrix4();
  // base buttresses
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const slab = extrude([[0, 0], [26, 0], [6, 52], [0, 60]], 4, 0.6, 2);
    A(gb, M, slab, i % 2 ? GRAPH : GRAPH2, { r: [0, -a, 0], p: [Math.cos(a) * 9, 0, Math.sin(a) * 9], mat: 'metal' });
  }
  // stacked hex segments with gaps
  let y = 0, r = 14;
  for (let i = 0; i < 9; i++) {
    const h = 16 - i * 0.8;
    A(gb, M, hexPrism(r, h, 0.8), i % 2 ? GRAPH : GRAPH2, { p: [0, y + h / 2, 0], mat: 'metal' });
    A(gb, M, hexPrism(r * 0.82, 1.2, 0.1), '#ffffff', { p: [0, y + h + 0.6, 0], mat: 'glow:#ff5a44' });
    // vertical fins
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; A(gb, M, rbox(1.2, h * 0.9, 2.4, 0.2), CONC2, { p: [Math.cos(a) * r * 0.93, y + h / 2, Math.sin(a) * r * 0.93], r: [0, -a, 0], mat: 'std' }); }
    y += h + 1.2;
    r *= 0.86;
  }
  // crown
  A(gb, M, lathe([[r, 0], [r * 1.4, 4], [r * 0.6, 14], [0.5, 30], [0, 31]], 6), GRAPH, { p: [0, y, 0], mat: 'metal' });
  group.add(gb.build({ cast: false }));
  const top = y + 10;
  // floating halo rings (rotate)
  const halo = new THREE.Group();
  const hg = new GB();
  hg.add(torus(24, 1.2, 8, 48), GRAPH2, { r: [Math.PI / 2, 0, 0], mat: 'metal' });
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; hg.add(rbox(3, 1.6, 1.6, 0.3), i % 3 === 0 ? '#ffffff' : CONC, { p: [Math.cos(a) * 24, 0, Math.sin(a) * 24], r: [0, -a, 0], mat: i % 3 === 0 ? 'glow:#ff5a44' : 'std' }); }
  halo.add(hg.build({ cast: false }));
  halo.position.y = top - 22;
  group.add(halo);
  const halo2 = halo.clone(); halo2.scale.setScalar(0.65); halo2.position.y = top - 8; group.add(halo2);
  const eye = lensMesh(6);
  eye.position.set(0, top - 15, 0);
  group.add(eye);
  return { group, halo, halo2, eye, height: top + 20 };
}

export function relayTower(gb, M, o = {}) {
  // plinth (stepped concrete)
  A(gb, M, rbox(7, 1, 7, 0.15), CONC2, { p: [0, 0.5, 0], mat: 'std' });
  A(gb, M, rbox(5.4, 1, 5.4, 0.15), CONC, { p: [0, 1.5, 0], mat: 'std' });
  // key socket pedestal
  A(gb, M, rbox(1.2, 1.4, 0.8, 0.1), GRAPH, { p: [0, 2.7, 3.0], mat: 'metal' });
  // lattice mast
  const h = o.h || 16;
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; A(gb, M, tube([[Math.cos(a) * 2.2, 2, Math.sin(a) * 2.2], [Math.cos(a) * 0.6, h, Math.sin(a) * 0.6]], 0.14, 2, 6), GRAPH, { mat: 'metal' }); }
  for (let j = 0; j < 7; j++) {
    const t0 = j / 7, t1 = (j + 1) / 7;
    for (let i = 0; i < 3; i++) {
      const a0 = i / 3 * Math.PI * 2, a1 = (i + 1) / 3 * Math.PI * 2;
      const r0 = 2.2 - t0 * 1.6, r1 = 2.2 - t1 * 1.6;
      A(gb, M, tube([[Math.cos(a0) * r0, 2 + t0 * (h - 2), Math.sin(a0) * r0], [Math.cos(a1) * r1, 2 + t1 * (h - 2), Math.sin(a1) * r1]], 0.05, 2, 4), GRAPH2, { mat: 'metal' });
    }
  }
  // top pod
  A(gb, M, rbox(2.6, 2.2, 2.6, 0.5), GRAPH2, { p: [0, h + 1, 0], mat: 'metal' });
  A(gb, M, rbox(2.8, 0.25, 2.8, 0.1), CONC, { p: [0, h - 0.1, 0], mat: 'std' });
  A(gb, M, cyl(0.06, 0.06, 4, 6), '#9a9a95', { p: [0.8, h + 4, 0.8], mat: 'chrome' });
}

export function monolith(gb, M, o = {}) {
  const rng = o.rng || new RNG(o.seed || 2);
  const h = o.h || rng.range(7, 13), w = o.w || rng.range(2.5, 4), d = o.d || rng.range(0.9, 1.5);
  const tilt = o.tilt ?? rng.range(-0.25, 0.25);
  A(gb, M, rbox(w, h, d, 0.12), rng.chance(0.5) ? GRAPH : GRAPH2, { p: [0, h / 2 - 1.2, 0], r: [tilt * 0.3, 0, tilt], mat: 'metal' });
  if (o.seam !== false) A(gb, M, box(0.12, h * 0.75, d + 0.04), '#ffffff', { p: [Math.sin(tilt) * -h * 0.05, h / 2 - 1.0, 0], r: [tilt * 0.3, 0, tilt], mat: 'glow:#ff5a44' });
}

// Giant ribbed cable along a curve (world-space points)
export function cableGeometry(points, r = 0.9, ribEvery = 1.8, color = '#24272b') {
  const gb = new GB();
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const len = curve.getLength();
  const segs = Math.max(8, Math.floor(len / 1.5));
  gb.add(new THREE.TubeGeometry(curve, segs, r, 10, false), color, { mat: 'metal' });
  const n = Math.floor(len / ribEvery);
  const up = new THREE.Vector3(0, 0, 1);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const p = curve.getPointAt(t), tan = curve.getTangentAt(t);
    const q = new THREE.Quaternion().setFromUnitVectors(up, tan);
    const m = new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
    gb.add(torus(r * 1.04, r * 0.16, 6, 14), i % 6 === 0 ? '#4a4e55' : '#33363c', { m, mat: 'metal' });
  }
  // end plugs
  for (const t of [0, 1]) {
    const p = curve.getPointAt(t), tan = curve.getTangentAt(t);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
    gb.add(cyl(r * 1.5, r * 1.3, r * 2, 10), CONC2, { m: new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1)), mat: 'std' });
  }
  return gb;
}

export function aiArm(o = {}) {
  // giant hanging industrial arm (canyon). returns group with animatable joints
  const root = new THREE.Group();
  const mk = (fn) => { const gb = new GB(); fn(gb); return gb.build(); };
  const hub = mk((gb) => {
    gb.add(sphere(2.2, 16, 12), GRAPH2, { mat: 'metal' });
    gb.add(torus(2.3, 0.3, 8, 24), CONC, { r: [Math.PI / 2, 0, 0], mat: 'std' });
  });
  root.add(hub);
  const lens = lensMesh(0.9); lens.position.set(0, -0.6, 2.0); root.add(lens);
  const j1 = new THREE.Group(); j1.position.y = -1.5; root.add(j1);
  j1.add(mk((gb) => {
    gb.add(rbox(1.4, 9, 1.6, 0.4), '#2f5a5a', { p: [0, -4.5, 0], mat: 'metal' });
    gb.add(rbox(1.5, 2, 1.7, 0.3), GRAPH, { p: [0, -1.5, 0], mat: 'metal' });
    gb.add(cyl(0.3, 0.3, 6, 8), '#c9c9c2', { p: [0.9, -4.5, 0], mat: 'chrome' });
  }));
  const j2 = new THREE.Group(); j2.position.y = -9; j1.add(j2);
  j2.add(mk((gb) => {
    gb.add(cyl(0.9, 0.9, 2, 14), GRAPH, { r: [0, 0, Math.PI / 2], mat: 'metal' });
    gb.add(rbox(1.1, 7, 1.2, 0.35), '#2f5a5a', { p: [0, -3.5, 0], mat: 'metal' });
  }));
  const claw = new THREE.Group(); claw.position.y = -7; j2.add(claw);
  claw.add(mk((gb) => {
    gb.add(cyl(1.0, 0.7, 1.2, 12), GRAPH2, { mat: 'metal' });
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; gb.add(rbox(0.4, 2.6, 0.5, 0.15), GRAPH, { p: [Math.cos(a) * 0.8, -1.5, Math.sin(a) * 0.8], r: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4], mat: 'metal' }); }
  }));
  return { root, j1, j2, claw, lens };
}

export function droneMesh(kind = 'warden') {
  const root = new THREE.Group();
  const gb = new GB();
  const bodyC = kind === 'courier' ? '#d9d4c6' : '#2f3237';
  gb.add(sphere(0.42, 18, 12), bodyC, { s: [1, 0.55, 1.1], mat: 'metal' });
  gb.add(torus(0.46, 0.05, 6, 24), CONC, { r: [Math.PI / 2, 0, 0], mat: 'std' });
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    gb.add(rbox(0.6, 0.06, 0.1, 0.02), GRAPH, { p: [Math.cos(a) * 0.5, 0.05, Math.sin(a) * 0.5], r: [0, -a, 0], mat: 'metal' });
    gb.add(cyl(0.2, 0.2, 0.08, 14, true), GRAPH2, { p: [Math.cos(a) * 0.78, 0.08, Math.sin(a) * 0.78], mat: 'metal' });
  }
  if (kind === 'courier') { gb.add(rbox(0.3, 0.2, 0.3, 0.05), '#c9643c', { p: [0, -0.32, 0], mat: 'std' }); }
  root.add(gb.build());
  const rotors = [];
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.012, 0.05), new THREE.MeshStandardMaterial({ color: 0x1b1d20, transparent: true, opacity: 0.7 }));
    r.position.set(Math.cos(a) * 0.78, 0.12, Math.sin(a) * 0.78);
    root.add(r); rotors.push(r);
  }
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(kind === 'courier' ? '#7dffb0' : RED).multiplyScalar(2.5), toneMapped: false }));
  lens.position.set(0, -0.03, 0.43); lens.scale.z = 0.6;
  root.add(lens);
  // scan cone
  const coneMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(RED), transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(3.2, 7, 20, 1, true), coneMat);
  cone.position.y = -3.5;
  root.add(cone);
  return { root, rotors, lens, cone, coneMat };
}

export function barrierGate(gb, M, width = 9) {
  for (const s of [-1, 1]) {
    A(gb, M, rbox(1.4, 6, 1.4, 0.15), GRAPH, { p: [s * width / 2, 3, 0], mat: 'metal' });
    A(gb, M, rbox(1.6, 0.4, 1.6, 0.1), CONC, { p: [s * width / 2, 6.1, 0], mat: 'std' });
    A(gb, M, rbox(1.8, 0.5, 1.8, 0.1), CONC2, { p: [s * width / 2, 0.25, 0], mat: 'std' });
    for (let i = 0; i < 4; i++) A(gb, M, cyl(0.12, 0.12, 0.2, 8), '#ffffff', { p: [s * (width / 2 - 0.7), 1 + i * 1.2, 0], r: [0, 0, Math.PI / 2], mat: 'glow:#ff5a44' });
  }
}
export function laserBeams(width = 9) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(RED).multiplyScalar(3), toneMapped: false, transparent: true, opacity: 0.85 });
  const halo = new THREE.MeshBasicMaterial({ color: new THREE.Color(RED).multiplyScalar(1.4), toneMapped: false, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
  const coreG = new THREE.CylinderGeometry(0.065, 0.065, width - 1.4, 6), haloG = new THREE.CylinderGeometry(0.24, 0.24, width - 1.4, 8, 1, true);
  for (let i = 0; i < 4; i++) {
    for (const [geo, m] of [[coreG, mat], [haloG, halo]]) { const b = new THREE.Mesh(geo, m); b.rotation.z = Math.PI / 2; b.position.y = 1 + i * 1.2; g.add(b); }
  }
  return g;
}

export function sweeperBot() {
  const root = new THREE.Group();
  const gb = new GB();
  gb.add(rbox(0.9, 0.5, 1.1, 0.18), '#e8e2d2', { p: [0, 0.45, 0], mat: 'std' });
  gb.add(rbox(0.92, 0.12, 1.12, 0.05), '#e3b53c', { p: [0, 0.25, 0], mat: 'std' });
  gb.add(rbox(0.5, 0.3, 0.4, 0.12), GRAPH, { p: [0, 0.82, 0.1], mat: 'metal' });
  for (const s of [-1, 1]) gb.add(rbox(0.16, 0.3, 1.0, 0.08), '#2a2826', { p: [s * 0.5, 0.18, 0], mat: 'rubber' });
  gb.add(cyl(0.012, 0.012, 0.5, 4), '#9a9a95', { p: [0.2, 1.2, -0.1], mat: 'chrome' });
  root.add(gb.build());
  const brush = new THREE.Mesh(prep(colorize(cyl(0.16, 0.16, 0.9, 10), '#c9a14a')), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  brush.rotation.z = Math.PI / 2; brush.position.set(0, 0.16, 0.62);
  root.add(brush);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(RED).multiplyScalar(2.4), toneMapped: false }));
  eye.position.set(0, 0.85, 0.31); root.add(eye);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd34a').multiplyScalar(2), toneMapped: false }));
  tip.position.set(0.2, 1.46, -0.1); root.add(tip);
  return { root, brush, eye };
}

export function windTurbine() {
  const root = new THREE.Group();
  const gb = new GB();
  gb.add(cyl(0.7, 1.4, 42, 16), '#ece8df', { p: [0, 21, 0], mat: 'std', shadeY: 0.1 });
  gb.add(cyl(1.6, 1.8, 1.2, 16), '#c9c4b8', { p: [0, 0.6, 0], mat: 'std' });
  gb.add(rbox(1.6, 1.6, 4.2, 0.6), '#ece8df', { p: [0, 42.6, -0.6], mat: 'std' });
  root.add(gb.build());
  const rotor = new THREE.Group();
  rotor.position.set(0, 42.6, 1.8);
  const rg = new GB();
  rg.add(sphere(0.9, 14, 10), '#ece8df', { s: [1, 1, 1.4], mat: 'std' });
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    const blade = extrude([[0, -0.5], [1.0, -0.6], [18, -0.15], [18.5, 0.1], [1.2, 0.55], [0, 0.5]], 0.18, 0.06, 1);
    rg.add(blade, '#f2efe8', { r: [0, 0.1, a], mat: 'std' });
  }
  rotor.add(rg.build());
  root.add(rotor);
  return { root, rotor };
}

export function freighterMesh() {
  const root = new THREE.Group();
  const gb = new GB();
  gb.add(rbox(10, 2.2, 24, 1), GRAPH2, { mat: 'metal' });
  gb.add(rbox(8, 1, 20, 0.5), CONC, { p: [0, 1.4, 0], mat: 'std' });
  for (const [x, z] of [[-6.5, -9], [6.5, -9], [-6.5, 9], [6.5, 9]]) {
    gb.add(cyl(2.4, 2.4, 1.4, 18, true), GRAPH, { p: [x, 0, z], mat: 'metal' });
    gb.add(rbox(2.5, 0.5, 0.6, 0.1), GRAPH, { p: [x * 0.8, 0, z], mat: 'metal' });
  }
  for (let i = 0; i < 6; i++) gb.add(rbox(2, 1.6, 2, 0.1), ['#c9643c', '#3f6e8c', '#d9b65a'][i % 3], { p: [-3 + (i % 2) * 6, -2.4, -7.5 + Math.floor(i / 2) * 7.5], mat: 'std' });
  gb.add(sphere(0.7, 10, 8), '#ffffff', { p: [0, 0, 12.2], mat: 'glow:#ff5a44' });
  root.add(gb.build());
  return { root };
}
