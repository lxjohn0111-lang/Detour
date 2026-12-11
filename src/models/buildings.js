// Rural architecture: cottages with overlapping clay-tile roofs, shuttered
// windows, porches, plus garage, barn, silo, water tower, diner, gas station,
// greenhouse, radio mast, shed and ruins. All parts are colour-baked and added
// into a shared GB (merged per material) with a placement matrix.
import * as THREE from 'three';
import { GB, rbox, box, cyl, lathe, tube, sphere, torus, extrude, prep, colorize } from './geo.js';
import { RNG } from '../core/util.js';

const _M = new THREE.Matrix4();
export function placeM(x, y, z, rotY = 0, s = 1) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)), new THREE.Vector3(s, s, s));
}

// local helper: add with parent matrix
function A(gb, M, geo, color, o = {}) { return gb.add(geo, color, { ...o, m: M }); }

// curved clay-tile strip (barrel tiles) of width w, length l, along local +Z (downslope)
function tileStrip(w, l, ridges, amp = 0.05) {
  // corrugated tile row: profiled top surface + both lips (no hidden underside)
  const n = ridges * 3, th = 0.03;
  const pos = [], idx = [];
  const prof = (i) => Math.abs(Math.sin((i / 3) * Math.PI)) * amp;
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + (w * i) / n, y = prof(i);
    pos.push(x, y, -l / 2, x, y, l / 2, x, y - th, -l / 2, x, y - th, l / 2);
  }
  for (let i = 0; i < n; i++) {
    const a = i * 4, b = a + 4;
    idx.push(a, a + 1, b, a + 1, b + 1, b);              // top
    idx.push(a + 1, a + 3, b + 1, a + 3, b + 3, b + 1);  // +z lip
    idx.push(a, b, a + 2, a + 2, b, b + 2);              // -z lip
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function roof(gb, M, w, d, baseY, pitch, color, o = {}) {
  // gable roof spanning X (width w) with ridge along Z (depth d)
  const rng = o.rng || new RNG(3);
  const half = w / 2 + 0.25;
  const slope = half / Math.cos(pitch);
  const rows = Math.max(3, Math.round(slope / 0.42));
  const rl = slope / rows;
  const ridges = Math.max(4, Math.round((d + 0.5) / 0.26));
  const col = new THREE.Color(color);
  for (const side of [-1, 1]) {
    for (let r = 0; r < rows; r++) {
      if (o.ruined && rng.chance(0.18) && r > 0 && r < rows - 1) continue;
      const t = (r + 0.5) / rows;
      const xo = side * (t * half);
      const yo = baseY + Math.tan(pitch) * half * (1 - t);
      const g = tileStrip(d + 0.5, rl * 1.12, ridges);
      g.rotateY(Math.PI / 2);
      const c = col.clone().multiplyScalar(0.9 + rng.next() * 0.18);
      A(gb, M, g, c, { p: [xo, yo + 0.04, 0], r: [0, 0, -side * pitch], mat: 'std' });
    }
    // under-roof board (dark) to close the roof
    const board = rbox(slope + 0.05, 0.05, d + 0.5, 0.01);
    A(gb, M, board, '#5a4334', { p: [side * half / 2, baseY + Math.tan(pitch) * half / 2 - 0.02, 0], r: [0, 0, -side * pitch], mat: 'wood' });
  }
  // ridge cap
  A(gb, M, cyl(0.09, 0.09, d + 0.55, 10), col.clone().multiplyScalar(0.85), { p: [0, baseY + Math.tan(pitch) * half + 0.06, 0], r: [Math.PI / 2, 0, 0], mat: 'std' });
  // gable triangles
  const gh = Math.tan(pitch) * (w / 2);
  for (const sz of [-1, 1]) {
    const tri = extrude([[-w / 2, 0], [w / 2, 0], [0, gh]], 0.12, 0.01, 1);
    A(gb, M, tri, o.wall || '#e9dcc3', { p: [0, baseY - 0.02, sz * (d / 2 - 0.06)], mat: 'std' });
  }
}

export function windowUnit(gb, M, x, y, z, rotY, o = {}) {
  const wc = o.frame || '#f2ead7', sh = o.shutter || '#6f8f7d';
  const R = new THREE.Matrix4().multiplyMatrices(M, placeM(x, y, z, rotY));
  A(gb, R, box(0.62, 0.82, 0.06), o.boarded ? '#3b3430' : '#2b3a40', { p: [0, 0, -0.03], mat: o.boarded ? 'std' : 'glass' });
  A(gb, R, box(0.72, 0.07, 0.1), wc, { p: [0, 0.44, 0], mat: 'wood' });
  A(gb, R, box(0.8, 0.07, 0.18), wc, { p: [0, -0.45, 0.04], mat: 'wood' });
  A(gb, R, box(0.07, 0.84, 0.1), wc, { p: [-0.36, 0, 0], mat: 'wood' });
  A(gb, R, box(0.07, 0.84, 0.1), wc, { p: [0.36, 0, 0], mat: 'wood' });
  if (!o.boarded) {
    A(gb, R, box(0.04, 0.78, 0.04), wc, { p: [0, 0, 0.0], mat: 'wood' });
    A(gb, R, box(0.66, 0.04, 0.04), wc, { p: [0, 0.05, 0.0], mat: 'wood' });
  } else {
    const rng = o.rng || new RNG(1);
    for (let i = 0; i < 3; i++) A(gb, R, box(0.85, 0.12, 0.04), '#8a6a4a', { p: [0, -0.25 + i * 0.25, 0.06], r: [0, 0, (rng.next() - 0.5) * 0.5], mat: 'wood', jitter: 0.2, rng: () => rng.next() });
  }
  if (o.shutters !== false) {
    for (const s of [-1, 1]) {
      const open = o.broken && s > 0 ? 0.6 : 0;
      A(gb, R, box(0.34, 0.86, 0.04), sh, { p: [s * 0.56, open ? -0.1 : 0, 0.04], r: [0, 0, open * s * 0.3], mat: 'wood' });
      for (let i = 0; i < 5; i++) A(gb, R, box(0.3, 0.02, 0.02), new THREE.Color(sh).multiplyScalar(0.75), { p: [s * 0.56, -0.32 + i * 0.16, 0.065], mat: 'wood' });
    }
  }
  if (o.flowers) {
    A(gb, R, box(0.7, 0.14, 0.18), '#9a5a3a', { p: [0, -0.56, 0.12], mat: 'std' });
    const rng = o.rng || new RNG(2);
    for (let i = 0; i < 6; i++) A(gb, R, sphere(0.06, 6, 4), rng.pick(['#e85d5d', '#f2c14e', '#f4f1e8', '#d77fb3']), { p: [-0.28 + i * 0.11, -0.47, 0.12], mat: 'std' });
  }
}

export function door(gb, M, x, y, z, rotY, color = '#7a4f34', o = {}) {
  const R = new THREE.Matrix4().multiplyMatrices(M, placeM(x, y, z, rotY));
  A(gb, R, box(0.9, 1.9, 0.08), '#2a2420', { p: [0, 0.95, -0.03], mat: 'std' });
  for (let i = 0; i < 5; i++) A(gb, R, box(0.17, 1.82, 0.06), color, { p: [-0.34 + i * 0.17, 0.93, 0.01], mat: 'wood', jitter: 0.12 });
  A(gb, R, box(1.06, 0.1, 0.12), o.frame || '#f2ead7', { p: [0, 1.93, 0.02], mat: 'wood' });
  A(gb, R, box(0.1, 1.95, 0.12), o.frame || '#f2ead7', { p: [-0.5, 0.97, 0.02], mat: 'wood' });
  A(gb, R, box(0.1, 1.95, 0.12), o.frame || '#f2ead7', { p: [0.5, 0.97, 0.02], mat: 'wood' });
  A(gb, R, sphere(0.035, 6, 4), '#c9a54a', { p: [0.3, 0.95, 0.07], mat: 'chrome' });
  A(gb, R, box(1.2, 0.14, 0.5), '#9c968a', { p: [0, 0.07, 0.25], mat: 'std' });
}

const WALLS = ['#efe3c8', '#e7d2b0', '#d9e3d0', '#f0d6c0', '#e3e6df', '#f2e6cc', '#e8c9a8'];
const ROOFS = ['#c45e3e', '#b8553a', '#a84d36', '#cf6d47', '#9e4a33'];
const SHUTTERS = ['#6f8f7d', '#5f86a3', '#a3664a', '#7a7f5a', '#8c5e7a', '#4f6b6f'];

export function house(gb, M, o = {}) {
  const rng = o.rng || new RNG(o.seed || 1);
  const w = o.w || rng.range(5, 7), d = o.d || rng.range(4.2, 5.5), h = o.h || (o.floors === 2 ? 5 : 2.9);
  const wall = o.wall || rng.pick(WALLS), roofC = o.roof || rng.pick(ROOFS), sh = o.shutter || rng.pick(SHUTTERS);
  const ruined = !!o.ruined;
  // plinth + walls
  A(gb, M, rbox(w + 0.2, 0.5, d + 0.2, 0.06), '#9b8f7f', { p: [0, 0.2, 0], mat: 'std' });
  A(gb, M, rbox(w, h, d, 0.08), wall, { p: [0, h / 2 + 0.3, 0], mat: 'std', shadeY: 0.12 });
  // corner stones
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < Math.floor(h / 0.5); i++) {
    if (rng.chance(0.4)) A(gb, M, rbox(0.3, 0.22, 0.3, 0.04), '#cfc4b0', { p: [sx * (w / 2 - 0.1), 0.6 + i * 0.5, sz * (d / 2 - 0.1)], mat: 'std', jitter: 0.1, rng: () => rng.next() });
  }
  // eaves band
  A(gb, M, rbox(w + 0.12, 0.16, d + 0.12, 0.03), new THREE.Color(wall).multiplyScalar(0.88), { p: [0, h + 0.3, 0], mat: 'std' });
  // roof
  roof(gb, M, w, d, h + 0.36, o.pitch || 0.5, roofC, { ruined, rng, wall });
  // windows & door on front (+z) and sides
  const floors = o.floors || 1;
  const nwin = Math.max(1, Math.floor((w - 1.2) / 1.6));
  for (let f = 0; f < floors; f++) {
    const y = 1.5 + f * 2.2;
    for (let i = 0; i < nwin; i++) {
      const x = -w / 2 + (w / (nwin + 1)) * (i + 1);
      if (f === 0 && i === Math.floor(nwin / 2) && o.door !== false) continue;
      windowUnit(gb, M, x, y, d / 2 + 0.04, 0, { shutter: sh, boarded: ruined && rng.chance(0.6), broken: ruined, flowers: !ruined && rng.chance(0.4), rng });
      windowUnit(gb, M, x, y, -d / 2 - 0.04, Math.PI, { shutter: sh, boarded: ruined && rng.chance(0.6), rng, shutters: rng.chance(0.5) });
    }
    windowUnit(gb, M, w / 2 + 0.04, y, 0, Math.PI / 2, { shutter: sh, boarded: ruined && rng.chance(0.5), rng });
    if (rng.chance(0.6)) windowUnit(gb, M, -w / 2 - 0.04, y, 0, -Math.PI / 2, { shutter: sh, rng, boarded: ruined });
  }
  if (o.door !== false) {
    const dx = nwin % 2 === 1 ? -w / 2 + (w / (nwin + 1)) * (Math.floor(nwin / 2) + 1) : 0;
    door(gb, M, dx, 0.3, d / 2 + 0.04, 0, rng.pick(['#7a4f34', '#5c7a8a', '#8a3e30', '#6a7a4a']));
    if (o.porch !== false && rng.chance(0.55)) {
      // small porch roof on posts
      for (const sx of [-1, 1]) A(gb, M, rbox(0.12, 2.3, 0.12, 0.03), '#8a6a4a', { p: [dx + sx * 1.1, 1.45, d / 2 + 1.3], mat: 'wood' });
      A(gb, M, rbox(2.7, 0.1, 1.7, 0.03), roofC, { p: [dx, 2.65, d / 2 + 0.75], r: [0.18, 0, 0], mat: 'std' });
      A(gb, M, rbox(2.6, 0.12, 1.6, 0.03), '#9c8a74', { p: [dx, 0.36, d / 2 + 0.85], mat: 'wood' });
    }
  }
  // chimney
  if (o.chimney !== false && rng.chance(0.75)) {
    const cx = rng.range(-w / 4, w / 4), cz = rng.range(-d / 4, d / 4);
    A(gb, M, rbox(0.6, 1.8, 0.6, 0.05), '#a8735a', { p: [w / 2 - 1, h + 1.4, cz], mat: 'std' });
    A(gb, M, rbox(0.72, 0.14, 0.72, 0.03), '#7d5a48', { p: [w / 2 - 1, h + 2.3, cz], mat: 'std' });
  }
  // grime / ruin details
  if (ruined) {
    for (let i = 0; i < 4; i++) A(gb, M, rbox(rng.range(0.4, 1.2), rng.range(0.2, 0.5), 0.03, 0.02), new THREE.Color(wall).multiplyScalar(0.7), { p: [rng.range(-w / 2 + 0.5, w / 2 - 0.5), rng.range(0.7, h), d / 2 + 0.01], mat: 'std' });
    for (let i = 0; i < 6; i++) A(gb, M, rbox(rng.range(0.2, 0.5), 0.12, rng.range(0.2, 0.4), 0.03), '#b9a88f', { p: [rng.range(-w / 2, w / 2), 0.36, d / 2 + rng.range(0.3, 1.5)], r: [0, rng.next() * 3, 0], mat: 'std' });
  }
  // gutter / pipe
  A(gb, M, cyl(0.05, 0.05, h, 8), '#8f8a80', { p: [w / 2 + 0.05, h / 2 + 0.3, d / 2 + 0.05], mat: 'metal' });
  return { w, d, h };
}

export function garage(gb, M, o = {}) {
  const w = 9, d = 8, h = 4.2;
  A(gb, M, rbox(w + 0.3, 0.3, d + 0.3, 0.05), '#8f8578', { p: [0, 0.1, 0], mat: 'std' });
  A(gb, M, rbox(w, h, d, 0.08), o.wall || '#e7dcc4', { p: [0, h / 2 + 0.2, 0], mat: 'std', shadeY: 0.12 });
  // big roll-up door (ribbed)
  for (let i = 0; i < 9; i++) A(gb, M, rbox(4.6, 0.3, 0.12, 0.03), i % 2 ? '#8aa1a8' : '#7d939a', { p: [0, 0.4 + i * 0.32, d / 2 + 0.02], mat: 'metal' });
  A(gb, M, rbox(5.1, 0.25, 0.3, 0.04), '#c9643c', { p: [0, 3.4, d / 2 + 0.1], mat: 'std' });
  for (const sx of [-1, 1]) A(gb, M, rbox(0.25, 3.3, 0.3, 0.04), '#c9643c', { p: [sx * 2.43, 1.75, d / 2 + 0.1], mat: 'std' });
  // corrugated metal roof (low pitch)
  for (const side of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 40; i++) pts.push([-(d + 0.8) / 2 + (d + 0.8) * i / 40, Math.sin(i * Math.PI / 2) * 0.04]);
    for (let i = 40; i >= 0; i--) pts.push([-(d + 0.8) / 2 + (d + 0.8) * i / 40, Math.sin(i * Math.PI / 2) * 0.04 - 0.04]);
    const g = extrude(pts, w / 2 + 0.5, 0, 0);
    g.rotateY(Math.PI / 2);
    A(gb, M, g, '#a7aeb0', { p: [side * (w / 4 + 0.12), h + 0.5, 0], r: [0, 0, -side * 0.18], mat: 'metal' });
  }
  // side window + sign board
  windowUnit(gb, M, w / 2 + 0.04, 2.0, 0, Math.PI / 2, { shutters: false, frame: '#d9d2bf' });
  windowUnit(gb, M, -w / 2 - 0.04, 2.0, 1.5, -Math.PI / 2, { shutters: false, frame: '#d9d2bf' });
  A(gb, M, rbox(4.2, 0.9, 0.12, 0.05), '#2f4a52', { p: [0, h + 0.05, d / 2 + 0.2], mat: 'std' });
  A(gb, M, rbox(3.6, 0.12, 0.06, 0.02), '#f2c14e', { p: [0, h + 0.15, d / 2 + 0.28], mat: 'std' });
  A(gb, M, rbox(2.6, 0.12, 0.06, 0.02), '#f2ead7', { p: [0, h - 0.12, d / 2 + 0.28], mat: 'std' });
  // workbench, tyre stack, oil drums outside
  A(gb, M, rbox(2.2, 0.1, 0.8, 0.02), '#8a6a4a', { p: [w / 2 + 1.2, 0.95, 2.2], mat: 'wood' });
  for (const sx of [-1, 1]) A(gb, M, rbox(0.08, 0.9, 0.7, 0.02), '#5a4a3a', { p: [w / 2 + 1.2 + sx, 0.45, 2.2], mat: 'wood' });
  for (let i = 0; i < 4; i++) A(gb, M, torus(0.36, 0.14, 8, 16), '#2a2826', { p: [-w / 2 - 1.0, 0.14 + i * 0.27, 2.5], r: [Math.PI / 2, 0, 0], mat: 'rubber' });
  for (let i = 0; i < 3; i++) A(gb, M, cyl(0.3, 0.3, 0.9, 14), ['#3f6e8c', '#c4442f', '#3f6e8c'][i], { p: [-w / 2 - 1.1 + (i % 2) * 0.65, 0.45, 0.5 - i * 0.6], mat: 'metal' });
}

export function barn(gb, M, o = {}) {
  const w = 8, d = 11, h = 4.5;
  const red = o.color || '#a8432f';
  A(gb, M, rbox(w, h, d, 0.06), red, { p: [0, h / 2, 0], mat: 'wood', shadeY: 0.15 });
  for (let i = 0; i < 16; i++) A(gb, M, box(0.04, h, 0.02), new THREE.Color(red).multiplyScalar(0.8), { p: [-w / 2 + 0.25 + i * 0.5, h / 2, d / 2 + 0.01], mat: 'wood' });
  // gambrel-ish roof via two pitches
  roof(gb, M, w, d, h, 0.62, o.roof || '#5a5f63', { wall: red });
  // big doors with white X trim
  for (const sx of [-1, 1]) {
    A(gb, M, rbox(1.6, 3.2, 0.1, 0.02), new THREE.Color(red).multiplyScalar(0.92), { p: [sx * 0.82, 1.6, d / 2 + 0.06], mat: 'wood' });
    A(gb, M, rbox(0.1, 3.6, 0.06, 0.02), '#f0ead8', { p: [sx * 0.82, 1.6, d / 2 + 0.13], r: [0, 0, sx * 0.45], mat: 'wood' });
    A(gb, M, rbox(0.1, 3.6, 0.06, 0.02), '#f0ead8', { p: [sx * 0.82, 1.6, d / 2 + 0.13], r: [0, 0, -sx * 0.45], mat: 'wood' });
    A(gb, M, rbox(1.7, 0.12, 0.08, 0.02), '#f0ead8', { p: [sx * 0.82, 3.2, d / 2 + 0.12], mat: 'wood' });
    A(gb, M, rbox(1.7, 0.12, 0.08, 0.02), '#f0ead8', { p: [sx * 0.82, 0.06, d / 2 + 0.12], mat: 'wood' });
  }
  A(gb, M, rbox(1.0, 1.0, 0.1, 0.02), '#2a2420', { p: [0, h + 0.6, d / 2 + 0.03], mat: 'std' });
  // hay loft hay
  A(gb, M, rbox(0.9, 0.5, 0.2, 0.08), '#e0c26a', { p: [0, h + 0.4, d / 2 + 0.02], mat: 'std' });
}

export function silo(gb, M, o = {}) {
  const r = o.r || 2.2, h = o.h || 9;
  A(gb, M, cyl(r, r, h, 24), o.color || '#c9cfd1', { p: [0, h / 2, 0], mat: 'metal' });
  for (let i = 1; i < 6; i++) A(gb, M, torus(r + 0.02, 0.05, 6, 28), '#9fa6a8', { p: [0, i * h / 6, 0], r: [Math.PI / 2, 0, 0], mat: 'metal' });
  A(gb, M, lathe([[0, 1.4], [r * 0.3, 1.3], [r * 0.8, 0.7], [r + 0.1, 0.05], [r + 0.1, 0]], 24), '#b4bcbe', { p: [0, h, 0], mat: 'metal' });
  // ladder
  for (const sx of [-0.2, 0.2]) A(gb, M, cyl(0.03, 0.03, h, 6), '#6b6f70', { p: [sx, h / 2, r + 0.15], mat: 'metal' });
  for (let i = 0; i < h / 0.4; i++) A(gb, M, cyl(0.02, 0.02, 0.4, 5), '#6b6f70', { p: [0, 0.3 + i * 0.4, r + 0.15], r: [0, 0, Math.PI / 2], mat: 'metal' });
  // rust streaks
  const rng = new RNG(o.seed || 4);
  for (let i = 0; i < 5; i++) { const a = rng.next() * Math.PI * 2; A(gb, M, box(0.25, rng.range(1, 3), 0.02), '#9a6a4a', { p: [Math.cos(a) * (r + 0.01), h - rng.range(1, 2.5), Math.sin(a) * (r + 0.01)], r: [0, -a + Math.PI / 2, 0], mat: 'std' }); }
}

export function waterTower(gb, M, o = {}) {
  const h = 9;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    A(gb, M, tube([[sx * 2.2, 0, sz * 2.2], [sx * 1.6, h, sz * 1.6]], 0.12, 2, 8), '#6b5a4a', { mat: 'metal' });
  }
  for (let i = 1; i < 4; i++) {
    const y = i * h / 4, r = 2.2 - (i * 0.6) / 4 * 1;
    A(gb, M, torus(r * 1.41 * 0.72, 0.05, 4, 4), '#6b5a4a', { p: [0, y, 0], r: [Math.PI / 2, 0, Math.PI / 4], mat: 'metal' });
  }
  A(gb, M, cyl(2.4, 2.4, 3.2, 20), o.color || '#c9b79a', { p: [0, h + 1.6, 0], mat: 'metal' });
  for (let i = 0; i < 4; i++) A(gb, M, torus(2.42, 0.05, 4, 24), '#8a7a62', { p: [0, h + 0.4 + i * 0.8, 0], r: [Math.PI / 2, 0, 0], mat: 'metal' });
  A(gb, M, cone(2.7, 1.4, 20), '#8a5a44', { p: [0, h + 3.9, 0], mat: 'metal' });
  A(gb, M, torus(2.6, 0.06, 4, 24), '#6b5a4a', { p: [0, h + 0.1, 0], r: [Math.PI / 2, 0, 0], mat: 'metal' });
}
function cone(r, h, s) { return new THREE.ConeGeometry(r, h, s); }

export function diner(gb, M, o = {}) {
  const w = 10, d = 6, h = 3.4;
  const restored = !!o.restored;
  A(gb, M, rbox(w, h, d, 0.4), restored ? '#e8e2d2' : '#b9b2a2', { p: [0, h / 2 + 0.3, 0], mat: 'metal' });
  A(gb, M, rbox(w + 0.1, 0.4, d + 0.1, 0.15), restored ? '#d9534f' : '#8a5a50', { p: [0, 1.0, 0], mat: 'std' });
  A(gb, M, rbox(w + 0.4, 0.3, d + 0.4, 0.12), '#d0d0c8', { p: [0, h + 0.4, 0], mat: 'chrome' });
  for (let i = 0; i < 5; i++) windowUnit(gb, M, -w / 2 + 1.2 + i * 1.9, 2.1, d / 2 + 0.02, 0, { shutters: false, frame: '#d0d0c8', boarded: !restored && i % 2 === 0 });
  door(gb, M, w / 2 - 0.9, 0.3, d / 2 + 0.02, 0, '#c94a3a', { frame: '#d0d0c8' });
  // rooftop sign
  A(gb, M, rbox(4.5, 1.2, 0.2, 0.1), restored ? '#2f4a52' : '#4a4a46', { p: [0, h + 1.3, 0], mat: 'std' });
  if (restored) {
    A(gb, M, rbox(3.8, 0.35, 0.05, 0.05), '#ffffff', { p: [0, h + 1.45, 0.13], mat: 'glow:#ff7a59' });
    A(gb, M, rbox(2.4, 0.18, 0.05, 0.03), '#ffffff', { p: [0, h + 1.0, 0.13], mat: 'glow:#ffe07a' });
    // parasols and tables
    for (let i = 0; i < 3; i++) {
      const x = -3 + i * 3;
      A(gb, M, cyl(0.03, 0.03, 2.2, 6), '#ddd', { p: [x, 1.1, d / 2 + 2.5], mat: 'metal' });
      A(gb, M, cone(1.2, 0.5, 12), i % 2 ? '#e8c14a' : '#d9534f', { p: [x, 2.3, d / 2 + 2.5], mat: 'std' });
      A(gb, M, cyl(0.5, 0.5, 0.06, 12), '#f0ead8', { p: [x, 0.75, d / 2 + 2.5], mat: 'std' });
    }
  }
}

export function gasStation(gb, M, o = {}) {
  for (const [x, z] of [[-3, -2], [3, -2], [-3, 2], [3, 2]]) A(gb, M, rbox(0.3, 4, 0.3, 0.05), '#d9d4c6', { p: [x, 2, z], mat: 'metal' });
  A(gb, M, rbox(7.5, 0.5, 5.5, 0.1), '#e6e1d4', { p: [0, 4.2, 0], mat: 'metal' });
  A(gb, M, rbox(7.6, 0.18, 5.6, 0.05), '#d9643c', { p: [0, 3.95, 0], mat: 'std' });
  for (const x of [-1.2, 1.2]) {
    A(gb, M, rbox(0.7, 1.5, 0.5, 0.1), '#e6e1d4', { p: [x, 0.95, 0], mat: 'std' });
    A(gb, M, rbox(0.6, 0.4, 0.05, 0.05), '#2b3a40', { p: [x, 1.3, 0.26], mat: 'glass' });
    A(gb, M, rbox(0.72, 0.3, 0.52, 0.06), '#d9643c', { p: [x, 1.8, 0], mat: 'std' });
    A(gb, M, tube([[x + 0.35, 1.2, 0.1], [x + 0.6, 0.6, 0.4], [x + 0.45, 1.0, 0.3]], 0.025, 8, 6), '#222', { mat: 'rubber' });
  }
  A(gb, M, rbox(1.6, 0.25, 0.8, 0.05), '#9c968a', { p: [0, 0.12, 0], mat: 'std' });
  // sign pole
  A(gb, M, cyl(0.12, 0.12, 6, 8), '#d9d4c6', { p: [5, 3, 3], mat: 'metal' });
  A(gb, M, rbox(1.8, 1.4, 0.25, 0.2), '#d9643c', { p: [5, 6.3, 3], mat: 'std' });
  A(gb, M, cyl(0.5, 0.5, 0.06, 18), '#f2ead7', { p: [5, 6.3, 3.14], r: [Math.PI / 2, 0, 0], mat: 'std' });
}

export function shed(gb, M, o = {}) {
  const rng = o.rng || new RNG(5);
  const w = 3, d = 2.6, h = 2.2;
  A(gb, M, rbox(w, h, d, 0.03), o.color || '#8a6a4a', { p: [0, h / 2, 0], mat: 'wood', shadeY: 0.2 });
  for (let i = 0; i < 7; i++) A(gb, M, box(0.03, h, 0.02), '#6a4f36', { p: [-w / 2 + 0.2 + i * 0.43, h / 2, d / 2 + 0.01], mat: 'wood' });
  A(gb, M, rbox(w + 0.5, 0.08, d + 0.6, 0.02), '#9aa0a2', { p: [0, h + 0.15, 0], r: [0.12, 0, 0], mat: 'metal' });
  door(gb, M, 0.4, 0, d / 2 + 0.02, 0, '#6a4f36');
}

export function greenhouse(gb, M, o = {}) {
  const restored = !!o.restored;
  const w = 5, d = 8;
  for (let i = 0; i <= 4; i++) {
    const z = -d / 2 + i * d / 4;
    A(gb, M, tube([[-w / 2, 0, z], [-w / 2, 1.8, z], [-w / 4, 2.6, z], [0, 2.9, z], [w / 4, 2.6, z], [w / 2, 1.8, z], [w / 2, 0, z]], 0.05, 24, 6), '#e8e8e2', { mat: 'metal' });
  }
  const glassCol = restored ? '#bfe3d6' : '#8aa39a';
  for (const sx of [-1, 1]) A(gb, M, box(0.04, 1.8, d), glassCol, { p: [sx * w / 2, 0.9, 0], mat: 'glass' });
  for (const sx of [-1, 1]) A(gb, M, box(w * 0.55, 0.04, d), glassCol, { p: [sx * w * 0.26, 2.5, 0], r: [0, 0, -sx * 0.45], mat: 'glass' });
  if (restored) {
    const rng = new RNG(9);
    for (let i = 0; i < 18; i++) A(gb, M, sphere(rng.range(0.25, 0.45), 7, 5), rng.pick(['#6aa84f', '#7fbf5a', '#4f8a3f', '#e8c14a', '#d9534f']), { p: [rng.range(-1.8, 1.8), 0.4, rng.range(-3.5, 3.5)], mat: 'foliage' });
  }
}

export function radioMast(gb, M, o = {}) {
  const h = o.h || 22;
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    A(gb, M, tube([[Math.cos(a) * 1.2, 0, Math.sin(a) * 1.2], [Math.cos(a) * 0.2, h, Math.sin(a) * 0.2]], 0.06, 2, 6), '#c9463a', { mat: 'metal' });
  }
  for (let j = 0; j < 10; j++) {
    const y = j * h / 10, r = 1.2 - j * 0.1;
    A(gb, M, torus(r * 0.6, 0.03, 3, 3), j % 2 ? '#f0ead8' : '#c9463a', { p: [0, y, 0], r: [Math.PI / 2, 0, 0], mat: 'metal' });
  }
  A(gb, M, sphere(0.25, 8, 6), '#ffffff', { p: [0, h + 0.2, 0], mat: o.lit ? 'glow:#ff4a3a' : 'std' });
  if (o.lit) for (let i = 0; i < 3; i++) A(gb, M, cyl(0.5, 0.5, 0.1, 12), '#e5e1d5', { p: [0.35, h * 0.6 + i * 2, 0], r: [0, 0, Math.PI / 2], mat: 'std' });
}

export function catShelter(gb, M, o = {}) {
  const restored = !!o.restored;
  house(gb, M, { w: 5, d: 4, wall: '#f4e1c9', roof: '#d77a54', shutter: '#e0a33a', seed: 77, porch: false, ruined: !restored });
  // giant cat-ear roof ornaments + fish sign
  for (const sx of [-1, 1]) A(gb, M, cone(0.45, 0.9, 4), '#d77a54', { p: [sx * 1.0, 5.3, 0], mat: 'std' });
  if (restored) {
    A(gb, M, rbox(1.4, 0.6, 0.1, 0.2), '#5fa8e8', { p: [1.6, 2.8, 2.15], mat: 'std' });
    A(gb, M, sphere(0.18, 8, 6), '#f2c14e', { p: [1.6, 2.8, 2.25], s: [2, 1, 0.4], mat: 'std' });
    for (let i = 0; i < 3; i++) A(gb, M, cyl(0.25, 0.2, 0.12, 12), '#e85d5d', { p: [-1 + i * 0.7, 0.36, 2.8], mat: 'std' });
  }
}

export function windmill(gb, M) {
  // farm windpump (lattice tower + fan) - fan is separate animated mesh, returned
  const h = 8;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) A(gb, M, tube([[sx * 1.2, 0, sz * 1.2], [sx * 0.2, h, sz * 0.2]], 0.06, 2, 6), '#7a7a74', { mat: 'metal' });
  for (let j = 1; j < 5; j++) A(gb, M, torus((1.2 - j * 0.2) * 1.41, 0.025, 3, 4), '#7a7a74', { p: [0, j * h / 5, 0], r: [Math.PI / 2, 0, Math.PI / 4], mat: 'metal' });
  A(gb, M, rbox(0.4, 0.4, 0.8, 0.05), '#6a6a64', { p: [0, h + 0.2, 0], mat: 'metal' });
  A(gb, M, extrude([[0, 0], [1.8, 0.4], [1.8, 1.2], [0, 0.6]], 0.03, 0, 0), '#c9463a', { p: [0, h, -0.5], r: [0, Math.PI / 2, 0], mat: 'metal' });
}

export function fanMesh(blades = 12, r = 1.4, color = '#d9d4c6') {
  const gb = new GB();
  for (let i = 0; i < blades; i++) {
    const a = i / blades * Math.PI * 2;
    gb.add(box(0.28, r, 0.02), color, { p: [Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, 0], r: [0, 0.4, a - Math.PI / 2], mat: 'metal' });
  }
  gb.add(cyl(0.16, 0.16, 0.2, 10), '#555', { r: [Math.PI / 2, 0, 0], mat: 'metal' });
  gb.add(torus(r, 0.03, 4, 24), color, { mat: 'metal' });
  return gb.build();
}

export function ruinWall(gb, M, o = {}) {
  const rng = o.rng || new RNG(o.seed || 11);
  const len = o.len || 6;
  for (let i = 0; i < len / 0.5; i++) {
    const hh = rng.range(0.4, 2.2) * (1 - Math.abs(i / (len / 0.5) - 0.5));
    for (let j = 0; j < hh / 0.25; j++) A(gb, M, rbox(0.48, 0.24, 0.3, 0.03), rng.pick(['#b8644a', '#a8563f', '#c4735a', '#9a4d38']), { p: [-len / 2 + i * 0.5 + (j % 2) * 0.12, 0.12 + j * 0.25, 0], r: [0, (rng.next() - 0.5) * 0.08, 0], mat: 'std' });
  }
  for (let i = 0; i < 8; i++) A(gb, M, rbox(0.48, 0.24, 0.3, 0.03), '#a8563f', { p: [rng.range(-len / 2, len / 2), 0.12, rng.range(0.4, 1.6)], r: [0, rng.next() * 3, 0], mat: 'std' });
}
