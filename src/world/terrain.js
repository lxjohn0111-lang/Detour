// Heightfield terrain: region-blended landforms, carved road beds, canyon,
// river, lakes; chunked vertex-coloured meshes; road ribbons; water; and exact
// height/normal/surface queries matching the rendered triangles.
import * as THREE from 'three';
import { fbm2, ridge2, noise2, smoothstep, clamp, lerp, catmull, RNG } from '../core/util.js';
import { WORLD, REGIONS, regionWeights, ROADS, TOWNS, RELAYS, POIS, GATES, polar, angleOf, angDiff, D2R } from './layout.js';
import { painted, globalUniforms } from '../render/materials.js';

export const SURF = { GRASS: 0, ASPHALT: 1, DIRTROAD: 2, SAND: 3, SNOW: 4, ICE: 5, MUD: 6, ROCK: 7, CONCRETE: 8 };
export const SURF_GRIP = [0.86, 1.08, 0.94, 0.78, 0.58, 0.24, 0.62, 0.9, 1.0];
export const SURF_DUST = [
  { r: 0.78, g: 0.62, b: 0.45 }, { r: 0.55, g: 0.5, b: 0.46 }, { r: 0.74, g: 0.6, b: 0.44 }, { r: 0.85, g: 0.72, b: 0.52 },
  { r: 0.95, g: 0.97, b: 0.98 }, { r: 0.9, g: 0.95, b: 0.98 }, { r: 0.45, g: 0.38, b: 0.28 }, { r: 0.7, g: 0.62, b: 0.52 }, { r: 0.6, g: 0.58, b: 0.56 },
];

const N = 560;                 // cells per side
const SIZE = WORLD.half * 2;   // 1400 m
const CELL = SIZE / N;         // 2.5 m
const V = N + 1;
const CHUNK = 35;              // cells per chunk side

export class Terrain {
  constructor() {
    this.N = N; this.cell = CELL; this.half = WORLD.half;
    this.h = new Float32Array(V * V);
    this.surf = new Uint8Array(V * V);
    this.roadDist = new Float32Array(V * V).fill(1e9);
    this.roadH = new Float32Array(V * V);
    this.roadType = new Uint8Array(V * V);
    this.roadHalfW = new Float32Array(V * V);
    this.roadSamples = [];  // per road: array of samples
    this.bridges = [];      // {x,z,dir,len,width,y, active}
    this._compute();
  }

  // ---------------------------------------------------------------- base
  baseHeight(x, z) {
    const r = Math.hypot(x, z);
    const w = regionWeights(x, z);
    let h = 0;
    if (w.dust) h += w.dust * (4.5 + fbm2(x * 0.0042, z * 0.0042, 4) * 7 + fbm2(x * 0.02, z * 0.02, 2) * 0.8);
    if (w.turbine) h += w.turbine * (7 + fbm2(x * 0.0034 + 10, z * 0.0034, 4) * 15 + Math.max(0, ridge2(x * 0.004, z * 0.004, 3) - 0.62) * 34);
    if (w.flood) h += w.flood * (-0.9 + fbm2(x * 0.0065 + 20, z * 0.0065 - 4, 4) * 3.6 + fbm2(x * 0.03, z * 0.03, 2) * 0.5);
    if (w.frost) h += w.frost * (9 + fbm2(x * 0.0038 - 15, z * 0.0038, 5) * 18 + ridge2(x * 0.006 + 3, z * 0.006, 3) * 9);
    if (w.rift) h += w.rift * (12 + fbm2(x * 0.004 + 40, z * 0.004, 4) * 6 + Math.max(0, ridge2(x * 0.008, z * 0.008, 3) - 0.7) * 22);
    if (w.spire) h += w.spire * 6;
    // canyon in the Rift (arc at r~285)
    if (w.rift > 0.05) {
      const a = angleOf(x, z);
      const inArc = smoothstep(0, 12, 50 - Math.abs(angDiff(a, -168)));
      const cr = 285 + 14 * Math.sin(a * D2R * 5);
      const d = Math.abs(r - cr);
      const depth = 21 * (1 - smoothstep(12, 30, d)) * inArc * smoothstep(0.2, 0.6, w.rift);
      h -= depth;
    }
    // edge mountains
    const edge = Math.max(r, Math.max(Math.abs(x), Math.abs(z)) * 0.985);
    const m = smoothstep(WORLD.playR - 30, WORLD.half, edge);
    if (m > 0) h += m * (55 + fbm2(x * 0.01, z * 0.01, 3) * 30) + m * m * 30;
    return h;
  }

  _pads(x, z, h) {
    // flatten towns, relays, POIs & spire plaza
    const flat = (cx, cz, r0, r1, target) => { const d = Math.hypot(x - cx, z - cz); if (d < r1) { const t = smoothstep(r0, r1, d); h = lerp(target, h, t); } };
    for (const t of this._padTargets) flat(t.x, t.z, t.r0, t.r1, t.h);
    return h;
  }

  // ---------------------------------------------------------------- compute
  _compute() {
    // pad targets from base heights at their centres
    this._padTargets = [];
    const addPad = (x, z, r0, r1, dh = 0) => this._padTargets.push({ x, z, r0, r1, h: this.baseHeight(x, z) + dh });
    for (const t of TOWNS) { addPad(t.x, t.z, 34, 58); const pt = this._padTargets[this._padTargets.length - 1]; if (t.region === 'flood') pt.h = Math.max(pt.h, 1.35); }
    for (const r of RELAYS) addPad(r.pos[0], r.pos[1], 16, 30, r.region === 'flood' ? 2.2 - this.baseHeight(r.pos[0], r.pos[1]) * 0.0 : 0);
    for (const p of POIS) {
      if (p.kind === 'lake') addPad(p.pos[0], p.pos[1], 38, 60, -2.5);
      else if (p.kind === 'sunken') addPad(p.pos[0], p.pos[1], 20, 40, -1.2 - this.baseHeight(p.pos[0], p.pos[1]));
      else if (p.kind === 'canyon') { /* natural */ }
      else addPad(p.pos[0], p.pos[1], 16, 32);
    }
    // relay in flood must be an island above water
    for (const t of this._padTargets) if (Math.hypot(t.x - RELAYS[2].pos[0], t.z - RELAYS[2].pos[1]) < 1) t.h = Math.max(t.h, 1.6);
    const base = new Float32Array(V * V);
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const x = -this.half + i * CELL, z = -this.half + j * CELL;
      base[i + j * V] = this._pads(x, z, this.baseHeight(x, z));
    }
    this.base = base;
    this._roads();
    // blend road beds
    for (let k = 0; k < V * V; k++) {
      const d = this.roadDist[k];
      let hv = base[k];
      if (d < 40) {
        const hw = this.roadHalfW[k];
        const t = smoothstep(hw + 0.6, hw + 13, d);
        hv = lerp(this.roadH[k] - (this.roadType[k] === 1 ? 0.02 : 0), hv, t);
      }
      this.h[k] = hv;
    }
    // river channel at the turbine/flood gate (bridge)
    const g2 = GATES[1];
    const bd = [Math.cos(g2.angle * D2R), Math.sin(g2.angle * D2R)];
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const x = -this.half + i * CELL, z = -this.half + j * CELL;
      const rx = x - g2.x, rz = z - g2.z;
      const along = rx * bd[0] + rz * bd[1];
      const perp = Math.abs(-rx * bd[1] + rz * bd[0]);
      if (Math.abs(along) < 120 && perp < 16) {
        const k = i + j * V;
        const depth = (1 - smoothstep(5, 13, perp)) * (1 - smoothstep(90, 120, Math.abs(along)));
        this.h[k] = lerp(this.h[k], Math.min(this.h[k], -2.8), depth);
      }
    }
    this.bridgeG2 = { x: g2.x, z: g2.z, dir: g2.dir, len: 22, width: 6.5, y: this._roadHeightNear(g2.x, g2.z), active: false };
    this.bridges.push(this.bridgeG2);
    // frost lake ice level
    const lake = POIS.find((p) => p.kind === 'lake');
    this.lake = { x: lake.pos[0], z: lake.pos[1], r: 44, y: this.heightAt(lake.pos[0], lake.pos[1]) };
    this._surfaces();
  }

  _roadHeightNear(x, z) {
    const i = Math.round((x + this.half) / CELL), j = Math.round((z + this.half) / CELL);
    return this.roadH[i + j * V];
  }

  _roads() {
    const gate3 = GATES[2];
    for (const road of ROADS) {
      const pts = road.pts;
      const n = pts.length;
      const samples = [];
      const segs = road.closed ? n : n - 1;
      for (let s = 0; s < segs; s++) {
        const p0 = pts[(s - 1 + n) % n], p1 = pts[s], p2 = pts[(s + 1) % n], p3 = pts[(s + 2) % n];
        const P0 = road.closed || s > 0 ? p0 : p1;
        const P3 = road.closed || s < n - 2 ? p3 : p2;
        const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
        const steps = Math.max(2, Math.ceil(len / 1.5));
        for (let k = 0; k < steps; k++) {
          const t = k / steps;
          samples.push({ x: catmull(P0[0], p1[0], p2[0], P3[0], t), z: catmull(P0[1], p1[1], p2[1], P3[1], t) });
        }
      }
      if (!road.closed) samples.push({ x: pts[n - 1][0], z: pts[n - 1][1] });
      // heights: base + smoothing
      for (const sm of samples) { const i = clamp(Math.round((sm.x + this.half) / CELL), 0, N), j = clamp(Math.round((sm.z + this.half) / CELL), 0, N); sm.h = this.base[i + j * V]; }
      const smooth = (arr, win) => {
        const out = arr.map((s) => s.h);
        const m = arr.length;
        for (let i = 0; i < m; i++) {
          let s = 0, c = 0;
          for (let k = -win; k <= win; k++) {
            let idx = i + k;
            if (road.closed) idx = (idx + m) % m; else if (idx < 0 || idx >= m) continue;
            s += arr[idx].h; c++;
          }
          out[i] = s / c;
        }
        arr.forEach((s, i) => (s.h = out[i]));
      };
      smooth(samples, 14); smooth(samples, 14); smooth(samples, 8);
      // anchor side-road ends onto earlier roads (junctions without steps)
      if (!road.closed) {
        let along = 0;
        const anchor = (sm) => {
          let best = 1e9, bh = 0;
          for (const r2 of this.roadSamples) for (const q of r2.samples) { const d = (q.x - sm.x) ** 2 + (q.z - sm.z) ** 2; if (d < best) { best = d; bh = q.h; } }
          return best < 100 ? bh : null;
        };
        const hs = anchor(samples[0]);
        if (hs !== null) for (let i = 0; i < samples.length; i++) { if (i) along += Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z); if (along > 60) break; samples[i].h = lerp(hs, samples[i].h, smoothstep(0, 60, along)); }
      }
      for (const sm of samples) {
        const w = regionWeights(sm.x, sm.z);
        if ((w.flood || 0) > 0.25 || road.causeway) sm.h = Math.max(sm.h, 1.1 + (road.causeway ? 0.2 : 0));
        // flooded dip at the flood/frost gate
        const dg = Math.hypot(sm.x - gate3.x, sm.z - gate3.z);
        if (road.id === 'ring' && dg < 40) sm.h = lerp(-1.45, sm.h, smoothstep(10, 40, dg));
      }
      // directions
      for (let i = 0; i < samples.length; i++) {
        const a = samples[Math.max(0, i - 1)], b = samples[Math.min(samples.length - 1, i + 1)];
        samples[i].dir = Math.atan2(b.z - a.z, b.x - a.x);
        samples[i].w = road.width;
      }
      road.samples = samples;
      this.roadSamples.push(road);
      // rasterize
      const hw = road.width / 2;
      const R = hw + 16;
      const type = road.type === 'asphalt' ? 1 : 2;
      const m = samples.length;
      for (let s = 0; s < (road.closed ? m : m - 1); s++) {
        const a = samples[s], b = samples[(s + 1) % m];
        const minI = Math.max(0, Math.floor((Math.min(a.x, b.x) - R + this.half) / CELL));
        const maxI = Math.min(N, Math.ceil((Math.max(a.x, b.x) + R + this.half) / CELL));
        const minJ = Math.max(0, Math.floor((Math.min(a.z, b.z) - R + this.half) / CELL));
        const maxJ = Math.min(N, Math.ceil((Math.max(a.z, b.z) + R + this.half) / CELL));
        const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
        for (let j = minJ; j <= maxJ; j++) for (let i = minI; i <= maxI; i++) {
          const x = -this.half + i * CELL, z = -this.half + j * CELL;
          const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1);
          const px = a.x + dx * t, pz = a.z + dz * t;
          const d = Math.hypot(x - px, z - pz);
          const k = i + j * V;
          // asphalt wins ties over dirt
          if (d < this.roadDist[k] - (type === 1 ? 0.5 : 0)) {
            this.roadDist[k] = d; this.roadH[k] = a.h + (b.h - a.h) * t; this.roadType[k] = type; this.roadHalfW[k] = hw;
          }
        }
      }
    }
  }

  _surfaces() {
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const k = i + j * V;
      const x = -this.half + i * CELL, z = -this.half + j * CELL;
      const w = regionWeights(x, z);
      const ny = this._normalY(i, j);
      let s = SURF.GRASS;
      if ((w.frost || 0) > 0.5) s = SURF.SNOW;
      if ((w.dust || 0) > 0.5 || (w.rift || 0) > 0.5) s = noise2(x * 0.02, z * 0.02) > 0.2 ? SURF.SAND : SURF.GRASS;
      if ((w.flood || 0) > 0.5 && this.h[k] < 0.8) s = SURF.MUD;
      if ((w.spire || 0) > 0.6) s = SURF.CONCRETE;
      if (ny < 0.78) s = SURF.ROCK;
      if (this.roadDist[k] < this.roadHalfW[k] + 0.3) s = this.roadType[k] === 1 ? SURF.ASPHALT : SURF.DIRTROAD;
      if (this.lake && Math.hypot(x - this.lake.x, z - this.lake.z) < this.lake.r) s = SURF.ICE;
      this.surf[k] = s;
    }
  }

  _normalY(i, j) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(N, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(N, j + 1);
    const dx = (this.h[i1 + j * V] - this.h[i0 + j * V]) / ((i1 - i0) * CELL);
    const dz = (this.h[i + j1 * V] - this.h[i + j0 * V]) / ((j1 - j0) * CELL);
    return 1 / Math.sqrt(dx * dx + 1 + dz * dz);
  }

  // ---------------------------------------------------------------- queries
  heightAt(x, z) {
    const fx = (x + this.half) / CELL, fz = (z + this.half) / CELL;
    const i = clamp(Math.floor(fx), 0, N - 1), j = clamp(Math.floor(fz), 0, N - 1);
    const u = clamp(fx - i, 0, 1), v = clamp(fz - j, 0, 1);
    const a = this.h[i + j * V], b = this.h[i + 1 + j * V], c = this.h[i + (j + 1) * V], d = this.h[i + 1 + (j + 1) * V];
    if (u + v <= 1) return a + (b - a) * u + (c - a) * v;
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  // ground including bridge decks / ice
  groundAt(x, z) {
    let h = this.heightAt(x, z);
    for (const b of this.bridges) {
      if (!b.active) continue;
      const rx = x - b.x, rz = z - b.z;
      const c = Math.cos(b.dir), s = Math.sin(b.dir);
      const along = rx * c + rz * s, perp = -rx * s + rz * c;
      if (Math.abs(along) < b.len / 2 && Math.abs(perp) < b.width / 2) h = Math.max(h, b.y + 0.06);
    }
    return h;
  }
  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 0.8;
    const hx = this.groundAt(x + e, z) - this.groundAt(x - e, z);
    const hz = this.groundAt(x, z + e) - this.groundAt(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }
  surfaceAt(x, z) {
    const i = clamp(Math.round((x + this.half) / CELL), 0, N), j = clamp(Math.round((z + this.half) / CELL), 0, N);
    for (const b of this.bridges) if (b.active) { const rx = x - b.x, rz = z - b.z; const c = Math.cos(b.dir), s = Math.sin(b.dir); if (Math.abs(rx * c + rz * s) < b.len / 2 && Math.abs(-rx * s + rz * c) < b.width / 2) return SURF.DIRTROAD; }
    return this.surf[i + j * V];
  }
  waterDepthAt(x, z) {
    // water only in the flood basin area
    if (x < 110 || z > 330 || z < -540) return 0;
    const g = this.groundAt(x, z);
    return Math.max(0, WORLD.waterLevel - g);
  }
  nearestRoad(x, z) {
    const i = clamp(Math.round((x + this.half) / CELL), 0, N), j = clamp(Math.round((z + this.half) / CELL), 0, N);
    const k = i + j * V;
    return { dist: this.roadDist[k], type: this.roadType[k], halfW: this.roadHalfW[k] };
  }

  // ---------------------------------------------------------------- meshes
  build(scene, quality) {
    this.group = new THREE.Group();
    this._colors();
    const mat = painted({ ground: true, grunge: 0.08, grungeScale: 0.32, roughness: 0.96, wrap: 0.22, unique: true });
    this.material = mat;
    const chunks = N / CHUNK;
    const idx = [];
    for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
      const a = i + j * (CHUNK + 1), b = a + 1, c = a + (CHUNK + 1), d = c + 1;
      idx.push(a, c, b, c, d, b);
    }
    this.chunks = [];
    for (let cj = 0; cj < chunks; cj++) for (let ci = 0; ci < chunks; ci++) {
      const pos = new Float32Array((CHUNK + 1) ** 2 * 3), nor = new Float32Array((CHUNK + 1) ** 2 * 3), col = new Float32Array((CHUNK + 1) ** 2 * 3);
      let p = 0;
      for (let j = 0; j <= CHUNK; j++) for (let i = 0; i <= CHUNK; i++) {
        const gi = ci * CHUNK + i, gj = cj * CHUNK + j, k = gi + gj * V;
        pos[p] = -this.half + gi * CELL; pos[p + 1] = this.h[k]; pos[p + 2] = -this.half + gj * CELL;
        const i0 = Math.max(0, gi - 1), i1 = Math.min(N, gi + 1), j0 = Math.max(0, gj - 1), j1 = Math.min(N, gj + 1);
        const dx = (this.h[i1 + gj * V] - this.h[i0 + gj * V]) / ((i1 - i0) * CELL);
        const dz = (this.h[gi + j1 * V] - this.h[gi + j0 * V]) / ((j1 - j0) * CELL);
        const l = Math.sqrt(dx * dx + 1 + dz * dz);
        nor[p] = -dx / l; nor[p + 1] = 1 / l; nor[p + 2] = -dz / l;
        col[p] = this.col[k * 3]; col[p + 1] = this.col[k * 3 + 1]; col[p + 2] = this.col[k * 3 + 2];
        p += 3;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      this.group.add(m);
      this.chunks.push(m);
    }
    scene.add(this.group);
    this._roadMeshes(scene);
    this._water(scene);
    this._farMountains(scene);
  }

  _colors() {
    const col = new Float32Array(V * V * 3);
    const C = (h) => new THREE.Color(h);
    const pal = {
      dust: [C('#d9a26b'), C('#c47f55'), C('#cdb06c'), C('#e2b27c')],
      turbine: [C('#c9b46e'), C('#a5ad63'), C('#c49d6a'), C('#d8c47e')],
      flood: [C('#7ea262'), C('#7a6b4c'), C('#cdb78a'), C('#6b9658')],
      frost: [C('#eef3f5'), C('#d3e1e8'), C('#e6eef1'), C('#f6f9fa')],
      rift: [C('#d0a566'), C('#b98a58'), C('#c99a5e'), C('#dcb276')],
      spire: [C('#8c8782'), C('#76726e'), C('#9a948c'), C('#837d77')],
    };
    const rock = { dust: C('#a8785a'), turbine: C('#8e8a7a'), flood: C('#6e7a6a'), frost: C('#8d959b'), rift: C('#a87d50'), spire: C('#5d5a58') };
    const track = C('#a98b63'), trackDark = C('#8e7350'), asphalt = C('#3a3b3d'), under = C('#4f8476'), ice = C('#cfe6ee'), mud = C('#6f6145');
    const tmp = new THREE.Color(), acc = new THREE.Color();
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const k = i + j * V;
      const x = -this.half + i * CELL, z = -this.half + j * CELL;
      const w = regionWeights(x, z);
      const n1 = noise2(x * 0.012, z * 0.012) * 0.5 + 0.5, n2 = noise2(x * 0.05 + 7, z * 0.05) * 0.5 + 0.5, n3 = noise2(x * 0.004 - 3, z * 0.004) * 0.5 + 0.5;
      const ny = this._normalY(i, j);
      acc.setRGB(0, 0, 0);
      for (const r in w) {
        const p = pal[r]; if (!p || w[r] <= 0) continue;
        tmp.copy(p[0]).lerp(p[2], smoothstep(0.4, 0.7, n1)).lerp(p[1], smoothstep(0.62, 0.8, n2) * 0.7).lerp(p[3], smoothstep(0.55, 0.85, n3) * 0.6);
        tmp.lerp(rock[r], smoothstep(0.86, 0.7, ny));
        acc.r += tmp.r * w[r]; acc.g += tmp.g * w[r]; acc.b += tmp.b * w[r];
      }
      const hgt = this.h[k];
      if ((w.flood || 0) > 0.2 && x > 100) {
        if (hgt < 0.4) acc.lerp(mud, smoothstep(0.4, -0.2, hgt) * 0.7);
        if (hgt < -0.3) acc.lerp(under, smoothstep(-0.3, -1.5, hgt));
      }
      if (this.lake && Math.hypot(x - this.lake.x, z - this.lake.z) < this.lake.r) acc.lerp(ice, 0.85 + noise2(x * 0.1, z * 0.1) * 0.1);
      const rd = this.roadDist[k], hw = this.roadHalfW[k];
      if (this.roadType[k] === 2 && rd < hw + 2.5) {
        const t = 1 - smoothstep(hw - 0.5, hw + 2.5, rd);
        const rut = Math.abs(rd - hw * 0.45) < 0.5 ? 0.6 : 0;
        acc.lerp(track, t * 0.9).lerp(trackDark, t * rut);
        if ((w.frost || 0) > 0.5) acc.lerp(C('#dfe8ec'), t * 0.5);
      }
      if (this.roadType[k] === 1 && rd < hw + 3) acc.lerp(trackDark, (1 - smoothstep(hw, hw + 3, rd)) * 0.55);
      col[k * 3] = acc.r; col[k * 3 + 1] = acc.g; col[k * 3 + 2] = acc.b;
    }
    this.col = col;
  }

  _roadMeshes(scene) {
    const pos = [], col = [], idx = [];
    const line = [], lineIdx = [];
    const rng = new RNG(21);
    const cA = new THREE.Color('#3d3e40'), cB = new THREE.Color('#4a4a4b'), cPatch = new THREE.Color('#2e2f31'), cSnow = new THREE.Color('#e3ecef');
    for (const road of this.roadSamples) {
      if (road.type !== 'asphalt') continue;
      const s = road.samples, m = s.length;
      const base = pos.length / 3;
      const hw = road.width / 2;
      for (let i = 0; i < m; i++) {
        const p = s[i];
        // skip bridge span over the river
        const nx = -Math.sin(p.dir), nz = Math.cos(p.dir);
        const raggedL = hw + noise2(i * 0.31, 3.3) * 0.45 + 0.1, raggedR = hw + noise2(i * 0.29, 8.1) * 0.45 + 0.1;
        const w = regionWeights(p.x, p.z);
        const snow = (w.frost || 0);
        for (const [side, off] of [[-1, raggedL], [-0.55, hw * 0.55], [0, 0], [0.55, hw * 0.55], [1, raggedR]]) {
          const x = p.x + nx * off * Math.sign(side || 1) * (side === 0 ? 0 : 1);
          const z = p.z + nz * off * Math.sign(side || 1) * (side === 0 ? 0 : 1);
          const y = this.heightAt(x, z) + (side === 0 ? 0.13 : Math.abs(side) === 1 ? 0.08 : 0.11);
          pos.push(x, y, z);
          const n = noise2(x * 0.08, z * 0.08);
          const c = cA.clone().lerp(cB, 0.5 + n * 0.5).lerp(cPatch, noise2(x * 0.03 + 5, z * 0.03) > 0.45 ? 0.6 : 0);
          if (Math.abs(side) === 1) c.lerp(new THREE.Color('#6a5f52'), 0.25);
          if (snow > 0) c.lerp(cSnow, snow * (Math.abs(side) === 1 ? 0.85 : 0.45 + n * 0.2));
          col.push(c.r, c.g, c.b);
        }
        // dashed center line
        if (i % 6 < 3 && i < m - 1) {
          const q = s[i + 1];
          const lb = line.length / 3;
          const w2 = 0.09;
          for (const pp of [p, q]) {
            const nx2 = -Math.sin(pp.dir), nz2 = Math.cos(pp.dir);
            for (const sd of [-1, 1]) { const x = pp.x + nx2 * w2 * sd, z = pp.z + nz2 * w2 * sd; line.push(x, this.heightAt(x, z) + 0.15, z); }
          }
          lineIdx.push(lb, lb + 1, lb + 2, lb + 1, lb + 3, lb + 2);
        }
      }
      const segs = road.closed ? m : m - 1;
      for (let i = 0; i < segs; i++) {
        const a = base + i * 5, b = base + ((i + 1) % m) * 5;
        // skip river bridge span
        const p = s[i];
        if (this.bridgeG2 && Math.hypot(p.x - this.bridgeG2.x, p.z - this.bridgeG2.z) < this.bridgeG2.len / 2 + 0.5) continue;
        for (let k = 0; k < 4; k++) idx.push(a + k, a + k + 1, b + k, a + k + 1, b + k + 1, b + k);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mat = painted({ grunge: 0.12, grungeScale: 0.8, roughness: 0.92, unique: true, wrap: 0.2 });
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -4;
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
    lg.setIndex(lineIdx); lg.computeVertexNormals();
    const lmat = new THREE.MeshStandardMaterial({ color: 0xe9e4d4, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
    const lm = new THREE.Mesh(lg, lmat); lm.receiveShadow = true;
    scene.add(lm);
  }

  _heightTexture() {
    const data = new Uint16Array(V * V);
    for (let k = 0; k < V * V; k++) data[k] = THREE.DataUtils.toHalfFloat(this.h[k]);
    const tex = new THREE.DataTexture(data, V, V, THREE.RedFormat, THREE.HalfFloatType);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  _water(scene) {
    this.heightTex = this._heightTexture();
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, THREE.UniformsLib.lights]);
    uniforms.uHeight = { value: this.heightTex };
    uniforms.uTime = globalUniforms.uTime;
    uniforms.uHalf = { value: this.half };
    uniforms.uDeep = { value: new THREE.Color('#1f4a5a') };
    uniforms.uShallow = { value: new THREE.Color('#4fb3a6') };
    uniforms.uFoam = { value: new THREE.Color('#e4f4ee') };
    uniforms.uSky = { value: new THREE.Color('#cfe6e2') };
    const mat = new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, fog: true, lights: false,
      vertexShader: /* glsl */`
        varying vec3 vW; #include <fog_pars_vertex>
        void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition; #include <fog_vertex> }`.replace(/#include <(\w+)>/g, '\n#include <$1>\n'),
      fragmentShader: /* glsl */`
        uniform sampler2D uHeight; uniform float uTime, uHalf; uniform vec3 uDeep, uShallow, uFoam, uSky; varying vec3 vW;
        #include <fog_pars_fragment>
        float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
        void main(){
          vec2 uv = (vW.xz + uHalf) / (2.0 * uHalf);
          float ground = texture2D(uHeight, uv).r;
          float depth = max(0.0, vW.y - ground);
          float t = smoothstep(0.0, 2.6, depth);
          vec3 col = mix(uShallow, uDeep, t);
          float w = vn(vW.xz * 0.35 + vec2(uTime * 0.12, uTime * 0.07)) * 0.6 + vn(vW.xz * 0.9 - vec2(uTime * 0.18, -uTime * 0.1)) * 0.4;
          col = mix(col, uSky, smoothstep(0.62, 0.9, w) * 0.35);
          float foam = smoothstep(0.35, 0.0, depth + (w - 0.5) * 0.25);
          col = mix(col, uFoam, foam * 0.85);
          float a = mix(0.55, 0.92, t) ;
          a = max(a, foam);
          if (depth < 0.005) discard;
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const geo = new THREE.PlaneGeometry(560, 880, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(geo, mat);
    water.position.set(390, WORLD.waterLevel, -105);
    water.renderOrder = 2;
    scene.add(water);
    this.water = water;
  }

  _farMountains(scene) {
    const pos = [], col = [];
    const rng = new RNG(99);
    const seg = 96;
    const cols = { dust: '#b98a6a', turbine: '#a6b29a', flood: '#8fa8a0', frost: '#d8e6ec', rift: '#b8a07a' };
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const r0 = 820 + rng.range(-40, 40), h0 = 90 + rng.range(0, 110), h1 = 90 + rng.range(0, 110);
      const px = Math.cos((a0 + a1) / 2) * r0, pz = Math.sin((a0 + a1) / 2) * r0;
      const w = regionWeights(Math.cos(a0) * 400, Math.sin(a0) * 400);
      const c = new THREE.Color(0, 0, 0);
      for (const k in w) if (cols[k]) c.add(new THREE.Color(cols[k]).multiplyScalar(w[k]));
      const R = 900;
      const tri = [[Math.cos(a0) * R, 0, Math.sin(a0) * R], [Math.cos(a1) * R, 0, Math.sin(a1) * R], [px, (h0 + h1) * 0.6, pz]];
      for (const t of tri) { pos.push(...t); col.push(c.r, c.g, c.b); }
      const tri2 = [[Math.cos(a0) * 760, 0, Math.sin(a0) * 760], [Math.cos(a0) * R, 0, Math.sin(a0) * R], [Math.cos(a0) * 840, h0, Math.sin(a0) * 840]];
      const c2 = c.clone().multiplyScalar(0.92);
      for (const t of tri2) { pos.push(...t); col.push(c2.r, c2.g, c2.b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, painted({ flat: true, grunge: 0.05, side: THREE.DoubleSide, unique: true }));
    m.frustumCulled = false;
    scene.add(m);
  }
}
