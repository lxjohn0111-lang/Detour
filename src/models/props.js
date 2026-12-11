// Loot items and roadside props. Item models are cached and cloned (shared
// geometry/material), sized to sit in the truck-bed grid (0.4 m cells).
import * as THREE from 'three';
import { GB, rbox, box, cyl, lathe, tube, sphere, torus, extrude, wheelGeos, prep, colorize, rockGeo } from './geo.js';
import { RNG } from '../core/util.js';
import { glow } from '../render/materials.js';

const itemCache = new Map();

function build(fn) { const gb = new GB(); fn(gb); return gb.build(); }

const ITEM_BUILDERS = {
  scrap(gb) {
    const r = new RNG(5);
    gb.add(extrude([[-0.15, 0], [0.12, -0.02], [0.17, 0.06], [0.05, 0.1], [-0.12, 0.08]], 0.18, 0.01, 1), '#8f8a82', { p: [0, 0.05, 0], r: [Math.PI / 2, 0, 0.2], mat: 'metal' });
    gb.add(cyl(0.035, 0.035, 0.32, 8), '#a35f3c', { p: [0.02, 0.09, 0.03], r: [0, 0.5, Math.PI / 2 - 0.15], mat: 'metal' });
    gb.add(torus(0.06, 0.02, 6, 10), '#6d6a64', { p: [-0.08, 0.1, -0.06], r: [1.2, 0, 0.3], mat: 'metal' });
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; gb.add(box(0.03, 0.025, 0.03), '#6d6a64', { p: [-0.08 + Math.cos(a) * 0.085, 0.1 + Math.sin(a) * 0.085 * 0.36, -0.06 + Math.sin(a) * 0.085 * 0.93], mat: 'metal' }); }
    gb.add(rbox(0.1, 0.06, 0.08, 0.02), '#7a7a72', { p: [0.1, 0.06, -0.08], r: [0.3, 0.6, 0], mat: 'metal' });
  },
  wood(gb) {
    const cols = ['#a3774f', '#8c6644', '#b4885c'];
    for (let i = 0; i < 3; i++) {
      gb.add(cyl(0.075, 0.08, 1.08, 10), cols[i], { p: [-0.09 + (i % 2) * 0.18, 0.08 + (i === 2 ? 0.13 : 0), (i === 2 ? 0 : 0)], r: [Math.PI / 2, 0, 0], mat: 'wood' });
      for (const z of [-0.54, 0.54]) gb.add(cyl(0.065, 0.065, 0.012, 10), '#e0c08a', { p: [-0.09 + (i % 2) * 0.18, 0.08 + (i === 2 ? 0.13 : 0), z * 1.0], r: [Math.PI / 2, 0, 0], mat: 'wood' });
    }
    for (const z of [-0.3, 0.3]) gb.add(torus(0.16, 0.014, 5, 16), '#c9a96a', { p: [0, 0.13, z], s: [1.1, 0.9, 1], mat: 'std' });
  },
  wire(gb) {
    gb.add(cyl(0.15, 0.15, 0.03, 16), '#8c6644', { p: [0, 0.015, 0], mat: 'wood' });
    gb.add(cyl(0.15, 0.15, 0.03, 16), '#8c6644', { p: [0, 0.25, 0], mat: 'wood' });
    gb.add(cyl(0.12, 0.12, 0.22, 16), '#e8c234', { p: [0, 0.13, 0], mat: 'std' });
    for (let i = 0; i < 5; i++) gb.add(torus(0.121, 0.012, 4, 18), '#cfa920', { p: [0, 0.04 + i * 0.045, 0], r: [Math.PI / 2, 0, 0], mat: 'std' });
    gb.add(tube([[0.12, 0.2, 0], [0.2, 0.1, 0.06], [0.16, 0.02, 0.15]], 0.012, 10, 5), '#e8c234', { mat: 'std' });
  },
  circuit(gb) {
    gb.add(rbox(0.72, 0.04, 0.72, 0.02), '#2f7a6a', { p: [0, 0.02, 0], mat: 'std' });
    gb.add(rbox(0.36, 0.06, 0.36, 0.02), '#222628', { p: [0, 0.07, 0], mat: 'metal' });
    gb.add(rbox(0.26, 0.012, 0.26, 0.005), '#9aa2a4', { p: [0, 0.105, 0], mat: 'chrome' });
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
      gb.add(box(0.04, 0.02, 0.06), '#41c6e8', { p: [-0.25 + i * 0.1, 0.05, s * 0.3], mat: 'std' });
      gb.add(box(0.06, 0.02, 0.04), '#41c6e8', { p: [s * 0.3, 0.05, -0.25 + i * 0.1], mat: 'std' });
    }
    for (let i = 0; i < 4; i++) gb.add(cyl(0.03, 0.03, 0.08, 10), '#3b4a8a', { p: [-0.26 + i * 0.17, 0.08, -0.22 + (i % 2) * 0.44], mat: 'std' });
  },
  battery(gb) {
    gb.add(rbox(0.32, 0.26, 0.6, 0.03), '#2a2c2e', { p: [0, 0.13, 0], mat: 'std' });
    gb.add(rbox(0.33, 0.04, 0.61, 0.02), '#3d4043', { p: [0, 0.27, 0], mat: 'std' });
    gb.add(cyl(0.035, 0.035, 0.06, 10), '#d94a3a', { p: [0, 0.3, 0.2], mat: 'std' });
    gb.add(cyl(0.035, 0.035, 0.06, 10), '#333', { p: [0, 0.3, -0.2], mat: 'std' });
    gb.add(rbox(0.28, 0.08, 0.02, 0.01), '#f2c14e', { p: [0, 0.15, 0.305], mat: 'std' });
    gb.add(tube([[0, 0.29, -0.16], [0.0, 0.38, 0], [0, 0.29, 0.16]], 0.012, 10, 5), '#222', { mat: 'rubber' });
  },
  fuel(gb) {
    gb.add(rbox(0.16, 0.42, 0.32, 0.05), '#c4442f', { p: [0, 0.21, 0], mat: 'std' });
    for (const s of [-1, 1]) gb.add(box(0.17, 0.3, 0.012), '#a33a27', { p: [0, 0.2, s * 0.06], r: [0, 0, 0], mat: 'std' });
    gb.add(cyl(0.025, 0.03, 0.08, 8), '#2a2a2a', { p: [0, 0.45, 0.1], r: [0.5, 0, 0], mat: 'metal' });
    gb.add(rbox(0.05, 0.06, 0.16, 0.015), '#a33a27', { p: [0, 0.45, -0.06], mat: 'std' });
  },
  glass(gb) {
    gb.add(rbox(0.36, 0.3, 0.72, 0.02), '#9b7049', { p: [0, 0.15, 0], mat: 'wood' });
    for (let i = 0; i < 5; i++) gb.add(box(0.012, 0.32, 0.66), '#bfe3e0', { p: [-0.12 + i * 0.06, 0.26, 0], mat: 'glass' });
  },
  rubber(gb) {
    const w = wheelGeos(0.34, 0.24, true);
    gb.add(w.tyre, '#2a2826', { p: [0, 0.12, 0], r: [0, 0, Math.PI / 2], mat: 'rubber' });
  },
  crate(gb) {
    gb.add(rbox(0.74, 0.5, 0.74, 0.03), '#b98c5c', { p: [0, 0.25, 0], mat: 'wood' });
    for (const s of [-1, 1]) {
      gb.add(rbox(0.76, 0.08, 0.04, 0.01), '#8c6644', { p: [0, 0.25 + s * 0.17, 0.37], mat: 'wood' });
      gb.add(rbox(0.04, 0.08, 0.76, 0.01), '#8c6644', { p: [0.37, 0.25 + s * 0.17, 0], mat: 'wood' });
      gb.add(rbox(0.76, 0.08, 0.04, 0.01), '#8c6644', { p: [0, 0.25 + s * 0.17, -0.37], mat: 'wood' });
      gb.add(rbox(0.04, 0.08, 0.76, 0.01), '#8c6644', { p: [-0.37, 0.25 + s * 0.17, 0], mat: 'wood' });
    }
    gb.add(rbox(0.3, 0.12, 0.02, 0.01), '#2f4a52', { p: [0, 0.25, 0.38], mat: 'std' });
  },
  tv(gb) {
    gb.add(rbox(0.66, 0.52, 0.5, 0.08), '#a8734f', { p: [0, 0.34, 0], mat: 'wood' });
    gb.add(rbox(0.46, 0.38, 0.04, 0.08), '#2f3d3a', { p: [-0.06, 0.35, 0.24], mat: 'glass' });
    for (let i = 0; i < 2; i++) gb.add(cyl(0.03, 0.03, 0.03, 10), '#e0d8c0', { p: [0.24, 0.42 - i * 0.12, 0.25], r: [Math.PI / 2, 0, 0], mat: 'std' });
    for (const s of [-1, 1]) gb.add(cyl(0.008, 0.008, 0.45, 5), '#cfcfc8', { p: [s * 0.1, 0.78, 0], r: [0, 0, s * 0.45], mat: 'chrome' });
    for (const s of [-1, 1]) gb.add(cyl(0.02, 0.015, 0.1, 6), '#5a3d2b', { p: [s * 0.24, 0.05, 0], mat: 'wood' });
  },
  gnome(gb) {
    gb.add(cyl(0.11, 0.12, 0.05, 12), '#6a7a4a', { p: [0, 0.025, 0], mat: 'std' });
    gb.add(lathe([[0, 0], [0.1, 0.02], [0.11, 0.12], [0.08, 0.2], [0, 0.22]], 12), '#3f6e8c', { p: [0, 0.04, 0], mat: 'std' });
    gb.add(sphere(0.075, 12, 10), '#f3c9a5', { p: [0, 0.31, 0], mat: 'std' });
    gb.add(sphere(0.022, 8, 6), '#e58b7a', { p: [0, 0.3, 0.075], mat: 'std' });
    gb.add(lathe([[0, 0], [0.07, 0.02], [0.075, 0.08], [0.05, 0.14], [0, 0.18]], 12), '#f0ead8', { p: [0, 0.18, 0.04], r: [0.25, 0, 0], mat: 'std' });
    gb.add(lathe([[0, 0], [0.085, 0.01], [0.06, 0.1], [0.02, 0.2], [0, 0.22]], 12), '#d9473a', { p: [0, 0.35, -0.01], r: [-0.15, 0, 0], mat: 'std' });
  },
  duck(gb) {
    gb.add(sphere(0.13, 14, 10), '#f6cf3a', { p: [0, 0.11, 0], s: [1, 0.85, 1.3], mat: 'std' });
    gb.add(sphere(0.09, 12, 10), '#f6cf3a', { p: [0, 0.25, 0.1], mat: 'std' });
    gb.add(sphere(0.045, 8, 6), '#ef8a2a', { p: [0, 0.23, 0.2], s: [1.1, 0.5, 1.2], mat: 'std' });
    for (const s of [-1, 1]) gb.add(sphere(0.016, 6, 4), '#1b1714', { p: [s * 0.05, 0.28, 0.17], mat: 'std' });
    gb.add(sphere(0.05, 8, 6), '#f6cf3a', { p: [0, 0.17, -0.16], s: [1, 1.2, 1], mat: 'std' });
  },
  aicore(gb) {
    const hex = [];
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; hex.push([Math.cos(a) * 0.16, Math.sin(a) * 0.16]); }
    const g = extrude(hex, 0.55, 0.03, 2); g.rotateX(Math.PI / 2);
    gb.add(g, '#24262b', { p: [0, 0.18, 0], r: [Math.PI / 2, 0, 0], mat: 'metal' });
    gb.add(box(0.02, 0.36, 0.5), '#ffffff', { p: [0.15, 0.18, 0], mat: 'glow:#ff4a3a' });
    gb.add(box(0.02, 0.36, 0.5), '#ffffff', { p: [-0.15, 0.18, 0], mat: 'glow:#ff4a3a' });
    gb.add(cyl(0.06, 0.06, 0.6, 6), '#ffffff', { p: [0, 0.18, 0], r: [Math.PI / 2, 0, 0], mat: 'glow:#ff6a4a' });
  },
  engine(gb) {
    gb.add(rbox(0.6, 0.42, 0.66, 0.05), '#5d6265', { p: [0, 0.23, 0], mat: 'metal' });
    for (let i = 0; i < 4; i++) gb.add(cyl(0.06, 0.06, 0.12, 10), '#3b3e41', { p: [-0.18 + i * 0.12, 0.5, 0], mat: 'metal' });
    gb.add(rbox(0.5, 0.06, 0.5, 0.02), '#c4442f', { p: [0, 0.46, 0], mat: 'metal' });
    gb.add(cyl(0.16, 0.16, 0.05, 16), '#2f3134', { p: [0.32, 0.25, 0], r: [0, 0, Math.PI / 2], mat: 'metal' });
    gb.add(tube([[-0.3, 0.3, 0.2], [-0.42, 0.45, 0.1], [-0.3, 0.55, -0.2]], 0.03, 10, 6), '#2a2a2a', { mat: 'rubber' });
  },
  key(gb) {
    gb.add(rbox(0.28, 0.06, 0.6, 0.03), '#e8e2d2', { p: [0, 0.05, 0], mat: 'metal' });
    gb.add(rbox(0.12, 0.1, 0.42, 0.03), '#ffffff', { p: [0, 0.1, 0.02], mat: 'glow:#38e0ff' });
    gb.add(torus(0.11, 0.025, 8, 18), '#e8e2d2', { p: [0, 0.07, -0.34], r: [Math.PI / 2, 0, 0], mat: 'metal' });
    for (let i = 0; i < 3; i++) gb.add(box(0.06, 0.05, 0.06), '#e8e2d2', { p: [0.1, 0.06, 0.12 + i * 0.1], mat: 'metal' });
  },
  vinyl(gb) {
    gb.add(rbox(0.5, 0.18, 0.5, 0.03), '#7a4f34', { p: [0, 0.09, 0], mat: 'wood' });
    gb.add(cyl(0.2, 0.2, 0.012, 24), '#1b1b1d', { p: [0, 0.19, 0], mat: 'std' });
    gb.add(cyl(0.06, 0.06, 0.014, 12), '#e8c234', { p: [0, 0.192, 0], mat: 'std' });
    gb.add(tube([[0.2, 0.2, -0.18], [0.18, 0.24, 0.0], [0.08, 0.21, 0.08]], 0.008, 8, 4), '#cfcfc8', { mat: 'chrome' });
  },
  lamp(gb) {
    gb.add(cyl(0.12, 0.14, 0.04, 14), '#2f3134', { p: [0, 0.02, 0], mat: 'metal' });
    gb.add(cyl(0.015, 0.015, 0.4, 6), '#c9a54a', { p: [0, 0.22, 0], mat: 'chrome' });
    gb.add(lathe([[0.05, 0.2], [0.18, 0], [0.2, -0.02]], 16), '#5fa8a0', { p: [0, 0.42, 0], mat: 'std' });
  },
  teapot(gb) {
    gb.add(sphere(0.14, 14, 10), '#f0ead8', { p: [0, 0.14, 0], s: [1, 0.85, 1], mat: 'std' });
    gb.add(tube([[0.12, 0.12, 0], [0.22, 0.2, 0], [0.26, 0.26, 0]], 0.025, 8, 6), '#f0ead8', { mat: 'std' });
    gb.add(torus(0.07, 0.018, 6, 12, Math.PI * 1.2), '#f0ead8', { p: [-0.15, 0.16, 0], r: [0, 0, 1.6], mat: 'std' });
    gb.add(sphere(0.03, 6, 4), '#d9473a', { p: [0, 0.27, 0], mat: 'std' });
    gb.add(torus(0.1, 0.012, 4, 16), '#5fa8e8', { p: [0, 0.16, 0], r: [Math.PI / 2, 0, 0], mat: 'std' });
  },
};

export function itemModel(id) {
  if (!itemCache.has(id)) {
    const fn = ITEM_BUILDERS[id] || ITEM_BUILDERS.scrap;
    itemCache.set(id, build(fn));
  }
  const g = itemCache.get(id).clone();
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// ---------------- world props (added into a GB with matrix) ----------------
function A(gb, M, geo, color, o = {}) { return gb.add(geo, color, { ...o, m: M }); }

export function fence(gb, M, len = 6, o = {}) {
  const rng = o.rng || new RNG(3);
  const posts = Math.max(2, Math.round(len / 2) + 1);
  for (let i = 0; i < posts; i++) {
    const x = -len / 2 + (len * i) / (posts - 1);
    A(gb, M, rbox(0.12, 1.1, 0.12, 0.02), '#8a6a4a', { p: [x, 0.5, 0], r: [rng.range(-0.06, 0.06), 0, rng.range(-0.06, 0.06)], mat: 'wood', jitter: 0.15, rng: () => rng.next() });
  }
  for (const y of [0.45, 0.85]) {
    if (o.broken && rng.chance(0.4)) continue;
    A(gb, M, rbox(len, 0.1, 0.05, 0.02), '#9b7a55', { p: [0, y, 0.07], r: [0, 0, rng.range(-0.03, 0.03)], mat: 'wood', jitter: 0.12, rng: () => rng.next() });
  }
}

export function powerPole(gb, M) {
  A(gb, M, cyl(0.12, 0.16, 8, 8), '#6b5440', { p: [0, 4, 0], mat: 'wood' });
  A(gb, M, rbox(1.8, 0.12, 0.12, 0.02), '#6b5440', { p: [0, 7.4, 0], mat: 'wood' });
  for (const x of [-0.75, 0, 0.75]) A(gb, M, cyl(0.04, 0.05, 0.16, 8), '#cfd6d4', { p: [x, 7.55, 0], mat: 'glass' });
}

export function roadSign(gb, M, kind = 'left') {
  A(gb, M, cyl(0.04, 0.04, 2.2, 6), '#9a9a95', { p: [0, 1.1, 0], mat: 'metal' });
  A(gb, M, cyl(0.38, 0.38, 0.04, 20), '#ffffff', { p: [0, 2.2, 0.03], r: [Math.PI / 2, 0, 0], mat: 'std' });
  A(gb, M, cyl(0.34, 0.34, 0.045, 20), '#2f5aa8', { p: [0, 2.2, 0.035], r: [Math.PI / 2, 0, 0], mat: 'std' });
  // arrow
  const s = kind === 'left' ? 1 : -1;
  A(gb, M, rbox(0.06, 0.32, 0.02, 0.01), '#ffffff', { p: [-s * 0.07, 2.13, 0.065], mat: 'std' });
  A(gb, M, rbox(0.24, 0.06, 0.02, 0.01), '#ffffff', { p: [0.0, 2.27, 0.065], mat: 'std' });
  A(gb, M, extrude([[0, 0.1], [0.1, 0], [0, -0.1]], 0.02, 0, 0), '#ffffff', { p: [s * 0.13, 2.27, 0.065], r: [0, s > 0 ? 0 : Math.PI, 0], mat: 'std' });
}

export function signpost(gb, M, n = 2, rng = new RNG(4)) {
  A(gb, M, rbox(0.12, 2.6, 0.12, 0.02), '#8a6a4a', { p: [0, 1.3, 0], mat: 'wood' });
  for (let i = 0; i < n; i++) {
    const dir = rng.chance(0.5) ? 1 : -1;
    A(gb, M, extrude([[0, 0], [0.9, 0], [1.1, 0.13], [0.9, 0.26], [0, 0.26]], 0.04, 0.01, 1), rng.pick(['#e9dcc0', '#d9c39b', '#c9d6c0']), { p: [0, 2.1 - i * 0.36, 0.08], r: [0, dir > 0 ? rng.range(-0.4, 0.4) : Math.PI + rng.range(-0.4, 0.4), rng.range(-0.08, 0.08)], mat: 'wood' });
  }
}

export function mailbox(gb, M, color = '#5fa8a0') {
  A(gb, M, rbox(0.08, 1.0, 0.08, 0.02), '#8a6a4a', { p: [0, 0.5, 0], mat: 'wood' });
  A(gb, M, rbox(0.28, 0.24, 0.45, 0.1), color, { p: [0, 1.1, 0], mat: 'metal' });
  A(gb, M, rbox(0.03, 0.18, 0.05, 0.01), '#d9473a', { p: [0.15, 1.2, 0.1], mat: 'std' });
}

export function wreckCar(gb, M, o = {}) {
  const rng = o.rng || new RNG(o.seed || 8);
  const col = o.color || rng.pick(['#7a8f9a', '#a8734f', '#8a9a6a', '#b0a28a', '#9a5a4a']);
  A(gb, M, rbox(1.8, 0.6, 4.0, 0.25), col, { p: [0, 0.6, 0], mat: 'std' });
  A(gb, M, rbox(1.6, 0.55, 1.9, 0.25), col, { p: [0, 1.1, -0.2], mat: 'std' });
  for (const s of [-1, 1]) A(gb, M, box(0.02, 0.36, 1.5), '#2b3a40', { p: [s * 0.8, 1.15, -0.2], mat: 'glass' });
  A(gb, M, box(1.4, 0.36, 0.02), '#2b3a40', { p: [0, 1.15, 0.76], r: [-0.4, 0, 0], mat: 'glass' });
  // rust patches
  for (let i = 0; i < 6; i++) A(gb, M, box(rng.range(0.3, 0.7), rng.range(0.15, 0.35), 0.02), '#8e5a3a', { p: [0.905 * (rng.chance(0.5) ? 1 : -1), rng.range(0.4, 0.8), rng.range(-1.6, 1.6)], r: [0, Math.PI / 2, 0], mat: 'std' });
  // flat tyres
  for (const [x, z] of [[-0.85, 1.3], [0.85, 1.3], [-0.85, -1.3], [0.85, -1.3]]) {
    if (rng.chance(0.25)) continue;
    A(gb, M, torus(0.26, 0.12, 6, 12), '#2a2826', { p: [x, 0.22, z], r: [0, Math.PI / 2, 0], s: [1, 0.8, 1], mat: 'rubber' });
  }
  A(gb, M, rbox(1.85, 0.14, 0.12, 0.04), '#9a988f', { p: [0, 0.42, 2.02], mat: 'chrome' });
}

export function tractor(gb, M, o = {}) {
  const col = o.color || '#c9643c';
  A(gb, M, rbox(0.9, 0.8, 2.0, 0.15), col, { p: [0, 1.0, 0.6], mat: 'std' });
  A(gb, M, rbox(1.2, 1.4, 1.1, 0.1), col, { p: [0, 1.5, -0.6], mat: 'std' });
  A(gb, M, rbox(1.25, 0.08, 1.2, 0.03), '#2f3134', { p: [0, 2.25, -0.6], mat: 'metal' });
  for (const s of [-1, 1]) {
    A(gb, M, torus(0.62, 0.22, 8, 16), '#2a2826', { p: [s * 0.85, 0.82, -0.8], r: [0, Math.PI / 2, 0], mat: 'rubber' });
    A(gb, M, cyl(0.42, 0.42, 0.3, 14), '#e3b53c', { p: [s * 0.85, 0.82, -0.8], r: [0, 0, Math.PI / 2], mat: 'metal' });
    A(gb, M, torus(0.32, 0.13, 6, 14), '#2a2826', { p: [s * 0.62, 0.42, 1.2], r: [0, Math.PI / 2, 0], mat: 'rubber' });
  }
  A(gb, M, cyl(0.06, 0.06, 1.0, 8), '#3a3a3a', { p: [0.25, 1.8, 1.0], mat: 'metal' });
}

export function hayBale(gb, M) {
  A(gb, M, cyl(0.7, 0.7, 1.2, 18), '#e0c26a', { p: [0, 0.7, 0], r: [0, 0, Math.PI / 2], mat: 'std' });
  for (let i = 0; i < 3; i++) A(gb, M, torus(0.705, 0.015, 3, 20), '#b89a4a', { p: [-0.4 + i * 0.4, 0.7, 0], r: [0, Math.PI / 2, 0], mat: 'std' });
  A(gb, M, cyl(0.6, 0.6, 1.21, 18), '#c9aa55', { p: [0, 0.7, 0], r: [0, 0, Math.PI / 2], mat: 'std' });
}

export function barrel(gb, M, color = '#3f6e8c') {
  A(gb, M, cyl(0.3, 0.3, 0.9, 14), color, { p: [0, 0.45, 0], mat: 'metal' });
  for (const y of [0.15, 0.45, 0.75]) A(gb, M, torus(0.305, 0.02, 4, 16), new THREE.Color(color).multiplyScalar(0.7), { p: [0, y, 0], r: [Math.PI / 2, 0, 0], mat: 'metal' });
}

export function scarecrow(gb, M) {
  A(gb, M, rbox(0.08, 2.0, 0.08, 0.02), '#8a6a4a', { p: [0, 1.0, 0], mat: 'wood' });
  A(gb, M, rbox(1.4, 0.08, 0.08, 0.02), '#8a6a4a', { p: [0, 1.5, 0], mat: 'wood' });
  A(gb, M, rbox(0.5, 0.6, 0.25, 0.08), '#7a8fb3', { p: [0, 1.35, 0], mat: 'std' });
  for (const s of [-1, 1]) A(gb, M, rbox(0.5, 0.16, 0.16, 0.06), '#7a8fb3', { p: [s * 0.45, 1.5, 0], mat: 'std' });
  A(gb, M, sphere(0.2, 10, 8), '#e9d9b0', { p: [0, 1.85, 0], mat: 'std' });
  A(gb, M, cyl(0.38, 0.38, 0.03, 16), '#d9b65a', { p: [0, 2.0, 0], mat: 'std' });
  A(gb, M, cyl(0.15, 0.17, 0.2, 12), '#d9b65a', { p: [0, 2.1, 0], mat: 'std' });
  for (const s of [-1, 1]) A(gb, M, sphere(0.03, 6, 4), '#2a2420', { p: [s * 0.07, 1.88, 0.18], mat: 'std' });
  for (let i = 0; i < 5; i++) A(gb, M, cyl(0.01, 0.01, 0.2, 4), '#e0c26a', { p: [0.68 + i * 0.01, 1.42 - i * 0.02, 0], r: [0, 0, 0.3 + i * 0.2], mat: 'std' });
}

export function billboard(gb, M, o = {}) {
  for (const s of [-1, 1]) A(gb, M, rbox(0.25, 5, 0.25, 0.05), '#5a5f63', { p: [s * 2.2, 2.5, 0], mat: 'metal' });
  A(gb, M, rbox(6, 3, 0.25, 0.08), '#6b7074', { p: [0, 5, 0], mat: 'metal' });
  A(gb, M, rbox(5.6, 2.6, 0.05, 0.05), '#e9e0cc', { p: [0, 5, 0.14], mat: 'std' });
  // back bracing so the rear isn't a flat slab
  for (const y of [4.2, 5.8]) A(gb, M, rbox(5.8, 0.14, 0.12, 0.03), '#8a8f92', { p: [0, y, -0.17], mat: 'metal' });
  A(gb, M, rbox(0.14, 2.8, 0.12, 0.03), '#8a8f92', { p: [0, 5, -0.17], mat: 'metal' });
  // AI eye emblem
  A(gb, M, torus(0.75, 0.12, 8, 24), '#d9473a', { p: [-1.6, 5, 0.18], mat: 'std' });
  A(gb, M, sphere(0.32, 12, 8), '#2a2c30', { p: [-1.6, 5, 0.17], s: [1, 1, 0.3], mat: 'std' });
  for (let i = 0; i < 3; i++) A(gb, M, rbox(2.6 - i * 0.5, 0.22, 0.03, 0.02), i === 0 ? '#d9473a' : '#3a3c40', { p: [0.9 - i * 0.2, 5.7 - i * 0.55, 0.18], mat: 'std' });
}

export function picnic(gb, M) {
  A(gb, M, rbox(1.8, 0.08, 0.8, 0.02), '#9b7049', { p: [0, 0.75, 0], mat: 'wood' });
  for (const s of [-1, 1]) {
    A(gb, M, rbox(1.8, 0.06, 0.3, 0.02), '#8a6444', { p: [0, 0.45, s * 0.65], mat: 'wood' });
    A(gb, M, rbox(0.08, 0.9, 0.08, 0.02), '#7a5a3c', { p: [s * 0.7, 0.4, 0], r: [0.6, 0, 0], mat: 'wood' });
    A(gb, M, rbox(0.08, 0.9, 0.08, 0.02), '#7a5a3c', { p: [s * 0.7, 0.4, 0], r: [-0.6, 0, 0], mat: 'wood' });
  }
}

export function junkPile(gb, M, rng = new RNG(6)) {
  for (let i = 0; i < 14; i++) {
    const t = rng.int(0, 3);
    const p = [rng.range(-1.2, 1.2), rng.range(0.1, 0.6), rng.range(-1.0, 1.0)];
    const r = [rng.next() * 3, rng.next() * 3, rng.next() * 3];
    if (t === 0) A(gb, M, rbox(rng.range(0.3, 0.9), 0.06, rng.range(0.3, 0.7), 0.02), rng.pick(['#8f8a82', '#a35f3c', '#6d6a64', '#7a8f9a']), { p, r, mat: 'metal' });
    else if (t === 1) A(gb, M, cyl(0.05, 0.05, rng.range(0.5, 1.2), 8), rng.pick(['#a35f3c', '#6d6a64']), { p, r, mat: 'metal' });
    else if (t === 2) A(gb, M, torus(0.3, 0.12, 6, 12), '#2a2826', { p, r, mat: 'rubber' });
    else A(gb, M, cyl(0.25, 0.25, 0.7, 10), rng.pick(['#3f6e8c', '#c4442f', '#6a7a4a']), { p, r, mat: 'metal' });
  }
  A(gb, M, rockGeo(1.1, 0, 3, 0.4), '#7a6a58', { p: [0, 0.1, 0], mat: 'flat' });
}

export function logPile(gb, M, rng = new RNG(7)) {
  for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - r; i++) {
    A(gb, M, cyl(0.2, 0.22, 3, 10), rng.pick(['#8c6644', '#a3774f', '#7a5a3c']), { p: [-0.6 + i * 0.42 + r * 0.21, 0.2 + r * 0.36, 0], r: [Math.PI / 2, 0, 0], mat: 'wood' });
    for (const z of [-1.5, 1.5]) A(gb, M, cyl(0.17, 0.17, 0.02, 10), '#e0c08a', { p: [-0.6 + i * 0.42 + r * 0.21, 0.2 + r * 0.36, z], r: [Math.PI / 2, 0, 0], mat: 'wood' });
  }
}

export function bridgeDeck(gb, M, len, width = 4.6, rng = new RNG(9), o = {}) {
  // wooden plank bridge along local Z
  const n = Math.floor(len / 0.32);
  for (let i = 0; i < n; i++) {
    if (o.broken && rng.chance(0.25)) continue;
    A(gb, M, rbox(width + rng.range(-0.2, 0.3), 0.12, 0.3, 0.02), rng.pick(['#8c6644', '#9b7049', '#7a5a3c', '#a8805a']), { p: [rng.range(-0.08, 0.08), 0, -len / 2 + i * 0.32 + 0.16], r: [0, rng.range(-0.04, 0.04), 0], mat: 'wood' });
  }
  for (const s of [-1, 1]) A(gb, M, rbox(0.25, 0.25, len, 0.04), '#6a4f36', { p: [s * (width / 2 - 0.3), -0.18, 0], mat: 'wood' });
  const posts = Math.floor(len / 3);
  for (let i = 0; i <= posts; i++) for (const s of [-1, 1]) {
    A(gb, M, cyl(0.15, 0.17, 4, 8), '#5a4430', { p: [s * (width / 2 + 0.1), -1.6, -len / 2 + i * (len / posts)], mat: 'wood' });
    A(gb, M, rbox(0.1, 0.9, 0.1, 0.02), '#7a5a3c', { p: [s * (width / 2 + 0.1), 0.45, -len / 2 + i * (len / posts)], mat: 'wood' });
  }
  for (const s of [-1, 1]) A(gb, M, rbox(0.08, 0.1, len, 0.02), '#8c6644', { p: [s * (width / 2 + 0.1), 0.8, 0], mat: 'wood' });
}

export function railTrack(gb, M, len) {
  const n = Math.floor(len / 0.7);
  for (let i = 0; i < n; i++) A(gb, M, rbox(2.4, 0.14, 0.25, 0.02), '#6a4f36', { p: [0, 0.07, -len / 2 + i * 0.7], mat: 'wood', jitter: 0.15 });
  for (const s of [-1, 1]) A(gb, M, box(0.1, 0.14, len), '#7a7672', { p: [s * 0.72, 0.2, 0], mat: 'metal' });
}

// Breakable / dynamic props get their own small meshes
export function coneMesh() {
  const gb = new GB();
  gb.add(rbox(0.5, 0.06, 0.5, 0.02), '#e2622f', { p: [0, 0.03, 0], mat: 'std' });
  gb.add(new THREE.ConeGeometry(0.2, 0.7, 14), '#ef7a3a', { p: [0, 0.4, 0], mat: 'std' });
  gb.add(cyl(0.135, 0.165, 0.12, 14), '#f4f1e8', { p: [0, 0.36, 0], mat: 'std' });
  return gb.build();
}
export function barricadeMesh() {
  const gb = new GB();
  for (const s of [-1, 1]) {
    gb.add(rbox(0.08, 1.1, 0.08, 0.02), '#d9d4c6', { p: [s * 0.9, 0.55, 0.15], r: [0.25, 0, 0], mat: 'wood' });
    gb.add(rbox(0.08, 1.1, 0.08, 0.02), '#d9d4c6', { p: [s * 0.9, 0.55, -0.15], r: [-0.25, 0, 0], mat: 'wood' });
  }
  for (let i = 0; i < 7; i++) gb.add(box(0.3, 0.24, 0.05), i % 2 ? '#f4f1e8' : '#d9473a', { p: [-0.9 + i * 0.3, 0.85, 0], mat: 'std' });
  gb.add(sphere(0.06, 8, 6), '#ffffff', { p: [0, 1.05, 0], mat: 'glow:#ffae3b' });
  return gb.build();
}
export function crateMesh() {
  const g = itemModel('crate');
  g.scale.setScalar(1.1);
  return g;
}
export function tumbleweedMesh() {
  const gb = new GB();
  const rng = new RNG(13);
  for (let i = 0; i < 26; i++) {
    const a = rng.next() * Math.PI * 2, b = rng.next() * Math.PI;
    gb.add(torus(rng.range(0.25, 0.4), 0.012, 3, 10), rng.pick(['#b89a5a', '#a88a4a', '#c9ab6a']), { r: [a, b, rng.next() * 3], mat: 'std' });
  }
  return gb.build({ cast: true });
}
