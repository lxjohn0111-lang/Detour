// World builder: towns, POIs, sector walls + gate obstacles, the Spire, relay
// towers, turbines, canyon arms, roadside furniture, vegetation scatter,
// breakable props, colliders, loot spawn points and the map image.
import * as THREE from 'three';
import { RNG, clamp, lerp, smoothstep, noise2, noise3, damp } from '../core/util.js';
import { WORLD, REGIONS, TOWNS, RELAYS, POIS, GATES, SPIRE_GATE, CAT_SPOTS, ROADS, polar, onRing, ringRadius, regionWeights, sectorOf, angleOf, angDiff, D2R } from './layout.js';
import { SURF } from './terrain.js';
import { GB, rbox, box, cyl, sphere, tube, extrude, prep, colorize, matFor } from '../models/geo.js';
import * as BL from '../models/buildings.js';
import * as PR from '../models/props.js';
import * as AI from '../models/ai.js';
import { treeGeometry, rockMesh, slabRock, grassTuftGeometry, flowerGeometry } from '../models/nature.js';
import { painted, glow } from '../render/materials.js';
import { Scatter } from './scatter.js';
import { Colliders } from './colliders.js';
import { PROJECTS } from '../game/data.js';

const placeM = BL.placeM;
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % 100000; };
const tick = () => new Promise((r) => setTimeout(r, 0));
// rotation so that local +Z points along (dx, dz)
const faceRot = (dx, dz) => Math.atan2(dx, dz);

// ---------------------------------------------------------------- small set pieces
function stall(gb, M, rng) {
  const A = (g, c, o = {}) => gb.add(g, c, { ...o, m: M });
  A(rbox(3.2, 1.0, 1.1, 0.05), '#9b7049', { p: [0, 0.5, 0], mat: 'wood' });
  A(rbox(3.4, 0.08, 1.3, 0.02), '#c9a46a', { p: [0, 1.04, 0], mat: 'wood' });
  for (const [x, z] of [[-1.6, -0.5], [1.6, -0.5], [-1.6, 0.6], [1.6, 0.6]]) A(rbox(0.1, 2.6, 0.1, 0.02), '#7a5a3c', { p: [x, 1.3, z], mat: 'wood' });
  for (let i = 0; i < 7; i++) A(box(0.5, 0.05, 1.7), i % 2 ? '#f2ead7' : '#d9534f', { p: [-1.5 + i * 0.5, 2.7, 0.15], r: [0.28, 0, 0], mat: 'std' });
  for (let i = 0; i < 4; i++) A(rbox(0.45, 0.32, 0.4, 0.04), rng.pick(['#c99a63', '#b8864f']), { p: [-1.2 + i * 0.75, 1.25, -0.15], mat: 'wood' });
  for (let i = 0; i < 6; i++) A(sphere(0.12, 8, 6), rng.pick(['#e8c14a', '#d9534f', '#7fbf5a', '#f08a3a']), { p: [-1.3 + i * 0.5, 1.48, -0.1], mat: 'std' });
  A(rbox(1.6, 0.5, 0.06, 0.04), '#2f4a52', { p: [0, 2.2, 0.62], mat: 'std' });
  A(rbox(1.3, 0.1, 0.03, 0.01), '#f2c14e', { p: [0, 2.24, 0.66], mat: 'std' });
}
function noticeBoard(gb, M, rng) {
  const A = (g, c, o = {}) => gb.add(g, c, { ...o, m: M });
  for (const x of [-0.8, 0.8]) A(rbox(0.12, 2.2, 0.12, 0.02), '#7a5a3c', { p: [x, 1.1, 0], mat: 'wood' });
  A(rbox(1.9, 1.1, 0.1, 0.03), '#9b7049', { p: [0, 1.5, 0], mat: 'wood' });
  A(rbox(2.1, 0.12, 0.4, 0.02), '#6a4f36', { p: [0, 2.15, 0.05], r: [0.3, 0, 0], mat: 'wood' });
  for (let i = 0; i < 5; i++) A(box(rng.range(0.3, 0.45), rng.range(0.3, 0.42), 0.02), rng.pick(['#f2ead7', '#f6e7b0', '#e9d6c0', '#d6e6ee']), { p: [-0.6 + i * 0.3, 1.5 + rng.range(-0.25, 0.25), 0.06], r: [0, 0, rng.range(-0.15, 0.15)], mat: 'std' });
}
function well(gb, M) {
  const A = (g, c, o = {}) => gb.add(g, c, { ...o, m: M });
  A(cyl(1.0, 1.1, 0.9, 16), '#a89c8a', { p: [0, 0.45, 0], mat: 'std' });
  A(cyl(0.8, 0.8, 0.92, 16, true), '#6a6056', { p: [0, 0.47, 0], mat: 'std' });
  for (const x of [-0.9, 0.9]) A(rbox(0.12, 1.9, 0.12, 0.02), '#7a5a3c', { p: [x, 1.4, 0], mat: 'wood' });
  A(rbox(2.4, 0.08, 1.4, 0.02), '#b8644a', { p: [0, 2.4, 0.3], r: [0.45, 0, 0], mat: 'std' });
  A(rbox(2.4, 0.08, 1.4, 0.02), '#b8644a', { p: [0, 2.4, -0.3], r: [-0.45, 0, 0], mat: 'std' });
  A(cyl(0.06, 0.06, 1.9, 8), '#6a4f36', { p: [0, 1.9, 0], r: [0, 0, Math.PI / 2], mat: 'wood' });
  A(cyl(0.18, 0.16, 0.26, 10), '#8a6a4a', { p: [0, 1.4, 0], mat: 'wood' });
}
function constructionSite(gb, M, w, d, rng) {
  const A = (g, c, o = {}) => gb.add(g, c, { ...o, m: M });
  A(rbox(w, 0.25, d, 0.04), '#9b8f7f', { p: [0, 0.12, 0], mat: 'std' });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) A(cyl(0.06, 0.06, 3.2, 6), '#c9b28a', { p: [sx * w / 2, 1.6, sz * d / 2], mat: 'wood' });
  for (const sz of [-1, 1]) A(cyl(0.05, 0.05, w, 6), '#c9b28a', { p: [0, 2.8, sz * d / 2], r: [0, 0, Math.PI / 2], mat: 'wood' });
  for (let i = 0; i < 3; i++) A(rbox(0.9, 0.14, 2.2, 0.02), '#c99a63', { p: [rng.range(-w / 3, w / 3), 0.32 + i * 0.15, rng.range(-d / 4, d / 4)], r: [0, rng.range(-0.5, 0.5), 0], mat: 'wood' });
  A(rbox(1.0, 0.8, 1.0, 0.04), '#3f6e8c', { p: [w / 2 - 0.8, 0.65, -d / 2 + 0.8], mat: 'std' });
  // sign: hammer board
  A(rbox(0.08, 1.4, 0.08, 0.02), '#7a5a3c', { p: [0, 0.7, d / 2 + 0.8], mat: 'wood' });
  A(rbox(1.3, 0.7, 0.06, 0.02), '#f2c14e', { p: [0, 1.35, d / 2 + 0.84], mat: 'std' });
  A(rbox(0.9, 0.14, 0.02, 0.01), '#2a2c30', { p: [0, 1.45, d / 2 + 0.88], mat: 'std' });
  A(rbox(0.6, 0.1, 0.02, 0.01), '#2a2c30', { p: [0, 1.22, d / 2 + 0.88], mat: 'std' });
}
function detourSign(gb, M) {
  const A = (g, c, o = {}) => gb.add(g, c, { ...o, m: M });
  for (const x of [-0.9, 0.9]) A(rbox(0.08, 1.4, 0.08, 0.02), '#d9d4c6', { p: [x, 0.7, 0], mat: 'metal' });
  A(rbox(2.2, 0.8, 0.06, 0.04), '#f08a3a', { p: [0, 1.4, 0], mat: 'std' });
  A(rbox(2.0, 0.62, 0.02, 0.03), '#1f2124', { p: [0, 1.4, 0.035], mat: 'std' });
  A(rbox(1.6, 0.1, 0.02, 0.01), '#f08a3a', { p: [-0.05, 1.4, 0.05], mat: 'std' });
  A(extrude([[0, 0.2], [0.22, 0], [0, -0.2]], 0.02, 0, 0), '#f08a3a', { p: [0.72, 1.4, 0.045], mat: 'std' });
}
function snowDriftGeo(seed, w, h, d) {
  const g = new THREE.IcosahedronGeometry(1, 4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = noise3(x * 1.7 + seed, y * 1.7, z * 1.7) * 0.18 + noise3(x * 4 + seed, y * 4, z * 4) * 0.06;
    x *= w * (1 + n); z *= d * (1 + n); y = Math.max(-0.2, y) * h * (1 + n);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  const col = new Float32Array(p.count * 3);
  const a = new THREE.Color('#f4f8fa'), b = new THREE.Color('#bcd2e0');
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { const c = b.clone().lerp(a, smoothstep(-0.2, 0.8, n.getY(i))); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// ---------------------------------------------------------------- breakables
class Breakables {
  constructor(scene) {
    this.scene = scene; this.items = []; this.kinds = {};
    const tpl = { cone: PR.coneMesh(), barricade: PR.barricadeMesh(), crate: PR.crateMesh(), hay: (() => { const gb = new GB(); PR.hayBale(gb, new THREE.Matrix4()); return gb.build(); })() };
    for (const k in tpl) {
      const parts = [];
      tpl[k].updateMatrixWorld(true);
      tpl[k].traverse((o) => { if (o.isMesh) { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); parts.push(new THREE.InstancedMesh(g, o.material, { cone: 400, barricade: 120, crate: 120, hay: 40 }[k])); } });
      for (const m of parts) { m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
      this.kinds[k] = { parts, list: [], radius: { cone: 0.35, barricade: 1.0, crate: 0.65, hay: 0.8 }[k] };
    }
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
  }
  add(kind, x, y, z, rot, o = {}) {
    const K = this.kinds[kind];
    if (K.list.length >= K.parts[0].instanceMatrix.count) {
      // grow
      for (let i = 0; i < K.parts.length; i++) {
        const old = K.parts[i];
        const m = new THREE.InstancedMesh(old.geometry, old.material, old.instanceMatrix.count * 2);
        m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.remove(old); this.scene.add(m); K.parts[i] = m;
      }
      for (const it2 of K.list) it2.dirty = true;
    }
    const it = { kind, idx: K.list.length, x, y, z, rx: 0, ry: rot, rz: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, home: { x, y, z, rot }, awake: false, knocked: false, t: 0, r: K.radius, loot: o.loot || null, scale: o.scale || 1, dirty: true, hidden: false };
    K.list.push(it); this.items.push(it);
    return it;
  }
  hit(it, vx, vz, speed) {
    if (it.hidden) return false;
    const s = Math.max(4, speed);
    it.vx = vx * 1.05 + (Math.random() - 0.5) * 2; it.vz = vz * 1.05 + (Math.random() - 0.5) * 2; it.vy = 2.5 + s * 0.35;
    it.wx = (Math.random() - 0.5) * 12; it.wy = (Math.random() - 0.5) * 8; it.wz = (Math.random() - 0.5) * 12;
    it.awake = true; it.knocked = true; it.t = 0;
    return true;
  }
  near(x, z, r, cb) { for (const it of this.items) { if (it.hidden) continue; const dx = it.x - x, dz = it.z - z; if (dx * dx + dz * dz < (r + it.r) ** 2) cb(it); } }
  update(dt, terrain, focus) {
    for (const it of this.items) {
      if (it.awake) {
        it.vy -= 22 * dt;
        it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt;
        it.rx += it.wx * dt; it.ry += it.wy * dt; it.rz += it.wz * dt;
        const g = terrain.groundAt(it.x, it.z) + 0.05;
        if (it.y < g) {
          it.y = g; it.vy = Math.abs(it.vy) > 2 ? -it.vy * 0.3 : 0;
          it.vx *= 0.72; it.vz *= 0.72; it.wx *= 0.6; it.wy *= 0.6; it.wz *= 0.6;
          // settle onto a side
          if (Math.abs(it.vy) < 0.5 && it.vx * it.vx + it.vz * it.vz < 0.3) {
            it.awake = false;
            it.rx = Math.round(it.rx / (Math.PI / 2)) * (Math.PI / 2); it.rz = Math.round(it.rz / (Math.PI / 2)) * (Math.PI / 2);
          }
        }
        it.dirty = true;
      } else if (it.knocked) {
        it.t += dt;
        if (it.t > 45 && Math.hypot(it.x - focus.x, it.z - focus.z) > 140) {
          Object.assign(it, { x: it.home.x, y: it.home.y, z: it.home.z, rx: 0, ry: it.home.rot, rz: 0, knocked: false, hidden: false, dirty: true });
        }
      }
    }
    for (const k in this.kinds) {
      const K = this.kinds[k];
      let any = false;
      for (const it of K.list) {
        if (!it.dirty) continue;
        it.dirty = false; any = true;
        this._p.set(it.x, it.y, it.z); this._e.set(it.rx, it.ry, it.rz); this._q.setFromEuler(this._e);
        const s = it.hidden ? 0.0001 : it.scale; this._s.set(s, s, s);
        this._m.compose(this._p, this._q, this._s);
        for (const m of K.parts) m.setMatrixAt(it.idx, this._m);
      }
      if (any || K.parts[0].count !== K.list.length) for (const m of K.parts) { m.count = K.list.length; m.instanceMatrix.needsUpdate = true; }
    }
  }
}

// ---------------------------------------------------------------- the world
export class World {
  constructor(scene, terrain, quality) {
    this.scene = scene; this.terrain = terrain; this.quality = quality;
    this.col = new Colliders(16);
    this.interact = [];      // {type, x, z, r, data}
    this.lootSpawns = [];    // {x, z, table, zone}
    this.npcSpots = [];      // {town, x, z, rot}
    this.anim = [];          // fn(dt, t, focus)
    this.gates = [];
    this.relays = [];
    this.projects = {};
    this.towns = {};
    this.catSpots = CAT_SPOTS.map((c) => ({ ...c, x: c.pos[0], z: c.pos[1] }));
    this.lights = [];        // emissive night lights (towns)
    this.group = new THREE.Group();
    scene.add(this.group);
  }

  h(x, z) { return this.terrain.heightAt(x, z); }
  // lowest ground under a footprint (keeps buildings from floating)
  baseY(x, z, r) { let m = this.h(x, z); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; m = Math.min(m, this.h(x + Math.cos(a) * r, z + Math.sin(a) * r)); } return m; }
  M(x, z, rot = 0, r = 0, s = 1, dy = 0) { return placeM(x, (r > 0 ? this.baseY(x, z, r) : this.h(x, z)) + dy, z, rot, s); }
  roadDist(x, z) { return this.terrain.nearestRoad(x, z).dist; }
  addStatic(gb, o) {
    const g = gb.build(o); this.group.add(g);
    // distance culling record (bounding sphere of the merged geometry)
    const sph = new THREE.Sphere(); let first = true;
    g.traverse((m) => { if (m.isMesh) { m.geometry.computeBoundingSphere(); const b = m.geometry.boundingSphere; if (first) { sph.copy(b); first = false; } else sph.union(b); } });
    if (!first) (this.cullList || (this.cullList = [])).push({ g, sph, on: true });
    return g;
  }

  async build(progress = () => {}) {
    this.scatter = new Scatter(this.scene, 40);
    this.breakables = new Breakables(this.scene);
    progress(0.05, 'Raising the Spire');
    this._spire(); await tick();
    progress(0.12, 'Building sector walls');
    this._walls(); await tick();
    progress(0.2, 'Placing gates');
    this._gates(); await tick();
    progress(0.28, 'Populating towns');
    for (const t of TOWNS) { this._town(t); await tick(); }
    progress(0.42, 'Scavenging points of interest');
    for (const p of POIS) this._poi(p);
    await tick();
    progress(0.5, 'Powering relays');
    this._relays(); this._cables(); await tick();
    progress(0.56, 'Spinning turbines');
    this._turbines(); this._canyonArms(); await tick();
    progress(0.62, 'Roadside details');
    this._roadside(); await tick();
    progress(0.68, 'Growing trees');
    await this._vegetation(progress);
    progress(0.92, 'Drawing the map');
    this._roadLoot();
    this.mapImage = this._mapCanvas();
    this.mapBounds = WORLD.half;
  }

  // ---------------------------------------------------------- spire
  _spire() {
    const y0 = this.h(0, 0);
    const sp = AI.buildSpire();
    sp.group.position.set(0, y0 - 0.5, 0);
    this.group.add(sp.group);
    this.spire = sp;
    this.col.circle(0, 0, 26, 'solid');
    this.anim.push((dt, t) => {
      if (sp.halo) sp.halo.rotation.y += dt * 0.15;
      if (sp.halo2) sp.halo2.rotation.y -= dt * 0.1;
    });
    // plaza ring
    const gb = new GB();
    const rng = new RNG(5);
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2;
      const x = Math.cos(a) * 46, z = Math.sin(a) * 46;
      gb.add(rbox(3, 0.4, 7, 0.1), i % 2 ? '#8c877e' : '#a29d93', { m: this.M(x, z, -a + Math.PI / 2, 3), p: [0, 0.1, 0] });
    }
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + 0.2;
      AI.monolith(gb, this.M(Math.cos(a) * 62, Math.sin(a) * 62, -a, 2), { seed: 40 + i, h: rng.range(10, 18) });
      this.col.circle(Math.cos(a) * 62, Math.sin(a) * 62, 2.2);
    }
    this.addStatic(gb);
    this.spirePos = { x: 0, z: 0, y: y0 };
  }

  // ---------------------------------------------------------- sector walls
  _walls() {
    const unit = new THREE.BoxGeometry(1, 1, 1);
    // painted() reads vertex colours: give the bare box a white colour attribute so the instance tint shows
    unit.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(unit.attributes.position.count * 3).fill(1), 3));
    const seamG = new THREE.BoxGeometry(1, 1, 1);
    const recs = [];
    const rng = new RNG(77);
    const addWallLine = (pts, gapTest, thick = 1.4) => {
      // pts: array of [x,z] along the wall line; monoliths every ~4.6 m; colliders per 2 consecutive pts
      for (let i = 0; i < pts.length; i++) {
        const [x, z] = pts[i];
        if (gapTest(x, z)) continue;
        const nx = pts[Math.min(pts.length - 1, i + 1)], px = pts[Math.max(0, i - 1)];
        const rot = faceRot(nx[0] - px[0], nx[1] - px[1]) + Math.PI / 2;
        const h = rng.range(6, 12.5) * (0.8 + 0.4 * noise2(x * 0.02, z * 0.02) * 0.5 + 0.2);
        const w = rng.range(3.4, 4.6), d = rng.range(1.0, 1.8);
        const tilt = rng.range(-0.07, 0.07);
        recs.push({ x, z, y: this.baseY(x, z, 2) - 1.2, rot, w, h, d, tilt, seam: rng.chance(0.45) });
        if (i < pts.length - 1 && !gapTest(nx[0], nx[1])) {
          const mx = (x + nx[0]) / 2, mz = (z + nx[1]) / 2, len = Math.hypot(nx[0] - x, nx[1] - z);
          this.col.box(mx, mz, thick, len / 2 + 0.6, faceRot(nx[0] - x, nx[1] - z), 'wall');
        }
      }
    };
    this.wallLines = [];
    for (const g of GATES) {
      const A = g.angle;
      const pts = [];
      const rRing = ringRadius(A);
      for (let r = WORLD.spireR + 6; r < WORLD.playR + 60; r += 4.6) pts.push(polar(A + Math.sin(r * 0.05) * 0.25, r));
      addWallLine(pts, (x, z) => Math.abs(Math.hypot(x, z) - rRing) < 8.5);
      this.wallLines.push(pts);
    }
    // spire ring wall with gate gap
    const ring = [];
    const R = WORLD.spireR;
    for (let a = 0; a <= 360; a += 2.1) ring.push(polar(a, R + Math.sin(a * D2R * 5) * 1.5));
    addWallLine(ring, (x, z) => Math.abs(angDiff(angleOf(x, z), SPIRE_GATE.angle)) < 4.2);
    this.wallLines.push(ring);
    // instanced monoliths
    const mat = painted({ roughness: 0.55, metalness: 0.25, grunge: 0.22 });
    const inst = new THREE.InstancedMesh(unit, mat, recs.length);
    const seam = new THREE.InstancedMesh(seamG, glow('#ff5a44', 2.4), recs.length);
    inst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(recs.length * 3), 3);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const cA = new THREE.Color('#3a3e45'), cB = new THREE.Color('#474b53'), cC = new THREE.Color('#565a61');
    let ns = 0;
    recs.forEach((r, i) => {
      e.set(0, r.rot, r.tilt); q.setFromEuler(e);
      p.set(r.x, r.y + r.h / 2, r.z); s.set(r.w, r.h, r.d);
      m.compose(p, q, s); inst.setMatrixAt(i, m);
      inst.setColorAt(i, rng.pick([cA, cB, cC]));
      if (r.seam) {
        s.set(0.14, r.h * 0.7, r.d + 0.06); p.set(r.x, r.y + r.h * 0.5, r.z);
        m.compose(p, q, s); seam.setMatrixAt(ns++, m);
      }
    });
    seam.count = ns;
    for (const im of [inst, seam]) { im.castShadow = im === inst; im.receiveShadow = true; im.computeBoundingSphere(); this.group.add(im); }
    // cables draped along wall tops
    for (let wi = 0; wi < GATES.length; wi++) {
      const pts = this.wallLines[wi];
      const rRing = ringRadius(GATES[wi].angle);
      const seg = [];
      const flush = () => {
        if (seg.length > 3) {
          const gbC = AI.cableGeometry(seg, 0.42, 2.2, '#24272b');
          this.addStatic(gbC, { cast: false });
        }
        seg.length = 0;
      };
      for (let i = 0; i < pts.length; i += 3) {
        const [x, z] = pts[i];
        if (Math.abs(Math.hypot(x, z) - rRing) < 14) { flush(); continue; }
        seg.push([x, this.h(x, z) + 5.5 + Math.sin(i * 0.7) * 1.2, z]);
      }
      flush();
    }
  }

  // ---------------------------------------------------------- gates
  _gates() {
    const T = this.terrain;
    for (const g of GATES) {
      const ax = Math.cos(g.dir), az = Math.sin(g.dir);       // along road (towards next sector, clockwise)
      const px = -az, pz = ax;                                // perpendicular
      const rot = faceRot(ax, az);
      const y = this.h(g.x, g.z);
      const gb = new GB();
      // pylons framing the gap
      AI.barrierGate(gb, placeM(g.x, y, g.z, rot, 1), 15);
      for (const s of [-1, 1]) this.col.circle(g.x + Math.cos(rot) * s * 7.5, g.z - Math.sin(rot) * s * 7.5, 1.1);
      const gate = { ...g, state: 'closed', progress: 0, rot, ax, az, px, pz, y, colliders: [] };
      // detour signs + cones on both approaches
      for (const side of [-1, 1]) {
        const sx = g.x - ax * side * 16, sz = g.z - az * side * 16;
        const sr = faceRot(-ax * side, -az * side);
        const sgx = sx + Math.cos(rot) * 5.4, sgz = sz - Math.sin(rot) * 5.4;
        detourSign(gb, placeM(sgx, this.h(sgx, sgz), sgz, sr, 1));
        for (let i = 0; i < 4; i++) {
          const o = -2.6 + i * 1.75;
          const cx = sx + Math.cos(rot) * o + ax * side * 2, cz = sz - Math.sin(rot) * o + az * side * 2;
          this.breakables.add('cone', cx, this.h(cx, cz), cz, Math.random() * 3);
        }
      }
      const obs = new THREE.Group();
      this.group.add(obs);
      gate.obs = obs;
      if (g.type === 'tree') {
        const tree = new THREE.Mesh(treeGeometry('round', 11, 1.3), painted({ wind: 0.0, grunge: 0.18, grungeScale: 2.2, wrap: 0.6 }));
        tree.castShadow = true; tree.receiveShadow = true;
        const pivot = new THREE.Group();
        // root end on the outside verge, trunk lying across the road
        const rx = g.x + Math.cos(rot) * 6.2, rz = g.z - Math.sin(rot) * 6.2;
        pivot.position.set(rx, this.h(rx, rz) + 0.1, rz);
        pivot.rotation.y = rot - Math.PI / 2;
        tree.rotation.set(0, 0, 0);
        tree.rotation.x = Math.PI / 2 - 0.08;
        tree.scale.setScalar(2.0);
        tree.position.y = 0.55;
        pivot.add(tree);
        // stump + root ball
        const sgb = new GB();
        sgb.add(cyl(0.45, 0.62, 0.8, 12), '#6b4f3a', { p: [rx + Math.cos(rot) * 1.4, this.h(rx, rz) + 0.4, rz - Math.sin(rot) * 1.4], mat: 'wood' });
        sgb.add(cyl(0.46, 0.46, 0.04, 12), '#d9b98a', { p: [rx + Math.cos(rot) * 1.4, this.h(rx, rz) + 0.81, rz - Math.sin(rot) * 1.4], mat: 'wood' });
        obs.add(sgb.build());
        obs.add(pivot);
        gate.pivot = pivot;
        gate.colliders.push(this.col.box(g.x, g.z, 6.8, 1.0, rot, 'gate', gate));
      } else if (g.type === 'bridge') {
        const b = T.bridgeG2;
        const by = b.y;
        const broken = new GB(); const rng = new RNG(31);
        PR.bridgeDeck(broken, placeM(g.x - ax * 7.5, by, g.z - az * 7.5, rot, 1), 7, 6.2, rng, { broken: true });
        PR.bridgeDeck(broken, placeM(g.x + ax * 8.5, by - 0.25, g.z + az * 8.5, rot, 1), 5, 6.2, rng, { broken: true });
        for (const side of [-1, 1]) {
          const bx = g.x - ax * side * 12, bz = g.z - az * side * 12;
          const r2 = rot;
          for (let i = -1; i <= 1; i++) { const qx = bx + Math.cos(rot) * i * 2.2, qz = bz - Math.sin(rot) * i * 2.2; this.breakables.add('barricade', qx, this.h(qx, qz), qz, r2); }
          gate.colliders.push(this.col.box(bx - ax * side * 1.5, bz - az * side * 1.5, 4.5, 0.5, rot, 'gate', gate));
        }
        gate.brokenMesh = broken.build(); obs.add(gate.brokenMesh);
        const fixed = new GB();
        PR.bridgeDeck(fixed, placeM(g.x, by, g.z, rot, 1), 23, 6.6, new RNG(32), {});
        gate.fixedMesh = fixed.build(); gate.fixedMesh.visible = false; obs.add(gate.fixedMesh);
        gate.need = { wood: 6, scrap: 4 };
        this.interact.push({ type: 'bridge', x: g.x - ax * 14, z: g.z - az * 14, r: 9, data: gate });
        this.interact.push({ type: 'bridge', x: g.x + ax * 14, z: g.z + az * 14, r: 9, data: gate });
        // bridge railing posts as colliders when fixed
        gate.rails = [];
      } else if (g.type === 'water') {
        // flood markers
        for (const side of [-1, 1]) {
          const sx = g.x - ax * side * 26 + Math.cos(rot) * -5, sz = g.z - az * side * 26 - Math.sin(rot) * -5;
          const A = (geo, c, o = {}) => gb.add(geo, c, { ...o, m: placeM(sx, this.h(sx, sz), sz, rot, 1) });
          A(cyl(0.05, 0.05, 2.4, 6), '#d9d4c6', { p: [0, 1.2, 0], mat: 'metal' });
          for (let i = 0; i < 4; i++) A(rbox(0.3, 0.28, 0.04, 0.02), i % 2 ? '#f2ead7' : '#d9473a', { p: [0, 0.5 + i * 0.3, 0.05], mat: 'std' });
          A(rbox(1.2, 0.6, 0.05, 0.03), '#3f6e8c', { p: [0, 2.3, 0.05], mat: 'std' });
          A(rbox(0.9, 0.1, 0.02, 0.01), '#f2ead7', { p: [0, 2.4, 0.08], mat: 'std' });
          A(rbox(0.7, 0.1, 0.02, 0.01), '#f2ead7', { p: [0, 2.2, 0.08], mat: 'std' });
        }
      } else if (g.type === 'snow') {
        const geo = snowDriftGeo(3, 1, 1, 1);
        const mat = painted({ grunge: 0.05, grungeScale: 0.8, roughness: 0.9, wrap: 0.5 });
        const drift = new THREE.Group();
        const rng = new RNG(8);
        for (let i = 0; i < 6; i++) {
          const m = new THREE.Mesh(geo, mat);
          const o = -6 + i * 2.4;
          m.position.set(Math.cos(rot) * o + rng.range(-1, 1) * ax, 0, -Math.sin(rot) * o + rng.range(-1, 1) * az);
          m.scale.set(rng.range(2.2, 3), rng.range(1.6, 2.6), rng.range(2.2, 3));
          m.rotation.y = rng.next() * 3;
          m.castShadow = true; m.receiveShadow = true;
          drift.add(m);
        }
        // orange snow stakes poking out so the drift reads against the snowfield
        const sgb = new GB();
        for (let i = 0; i < 7; i++) {
          const o = -7.2 + i * 2.4 + rng.range(-0.4, 0.4);
          const sx = Math.cos(rot) * o, sz = -Math.sin(rot) * o;
          const lean = [rng.range(-0.25, 0.25), 0, rng.range(-0.25, 0.25)];
          sgb.add(cyl(0.05, 0.05, 3.2, 6), '#2f3236', { p: [sx, 2.6, sz], r: lean, mat: 'std' });
          sgb.add(cyl(0.055, 0.055, 0.9, 6), '#ff7a2a', { p: [sx, 3.9, sz], r: lean, mat: 'std' });
        }
        const stakes = sgb.build(); stakes.traverse((m) => { if (m.isMesh) m.castShadow = true; });
        drift.add(stakes);
        drift.position.set(g.x, y - 0.2, g.z);
        obs.add(drift);
        gate.drift = drift;
        gate.colliders.push(this.col.box(g.x, g.z, 7.5, 2.6, rot, 'gate', gate));
      } else if (g.type === 'laser') {
        const beams = AI.laserBeams(15);
        beams.position.set(g.x, y, g.z);
        beams.rotation.y = rot;
        obs.add(beams);
        gate.beams = beams;
        gate.colliders.push(this.col.box(g.x, g.z, 7.0, 0.45, rot, 'laser', gate));
      }
      this.addStatic(gb);
      this.gates.push(gate);
    }
    // spire gate (opens with 5 override keys)
    {
      const g = SPIRE_GATE;
      const rot = faceRot(-g.x, -g.z);
      const y = this.h(g.x, g.z);
      const gb = new GB();
      AI.barrierGate(gb, placeM(g.x, y, g.z, rot, 1.4), 12);
      this.addStatic(gb);
      const beams = AI.laserBeams(12);
      beams.scale.set(1, 1.4, 1);
      beams.position.set(g.x, y, g.z); beams.rotation.y = rot;
      // lasers: an 8-key lock display above
      this.group.add(beams);
      const sgate = { type: 'spire', x: g.x, z: g.z, rot, state: 'closed', beams, colliders: [this.col.box(g.x, g.z, 8.8, 0.6, rot, 'laser', null)] };
      sgate.colliders[0].data = sgate;
      const lamps = [];
      for (let i = 0; i < 5; i++) {
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#3a1a16') }));
        const o = (i - 2) * 1.4;
        lamp.position.set(g.x + Math.cos(rot) * o, y + 9.2, g.z - Math.sin(rot) * o);
        this.group.add(lamp); lamps.push(lamp);
      }
      sgate.lamps = lamps;
      this.spireGate = sgate;
      this.interact.push({ type: 'spire', x: g.x - Math.sin(rot) * 10, z: g.z - Math.cos(rot) * 10, r: 12, data: sgate });
    }
    this.anim.push((dt, t, focus, game) => {
      for (const gate of this.gates) {
        if (gate.type === 'laser' && gate.state === 'closed') {
          const jam = game && game.jammerActive && Math.hypot(focus.x - gate.x, focus.z - gate.z) < 28;
          gate.jammed = jam;
          gate.beams.visible = jam ? Math.random() < 0.25 : Math.sin(t * 30) > -0.9;
          for (const c of gate.colliders) c.on = !jam;
        }
        if (gate.type === 'tree' && gate.state === 'opening') {
          gate.progress = Math.min(1, gate.progress + dt * 0.7);
          const e = 1 - Math.pow(1 - gate.progress, 3);
          gate.pivot.rotation.y = gate.rot - Math.PI / 2 - e * 1.35;
          gate.pivot.position.y = this.h(gate.pivot.position.x, gate.pivot.position.z) + 0.1 - e * 0.25;
          if (gate.progress >= 1) gate.state = 'open';
        }
        if (gate.type === 'snow' && gate.state === 'opening') {
          gate.progress = Math.min(1, gate.progress + dt * 1.2);
          gate.drift.children.forEach((m, i) => { if (i >= 6) { m.position.y -= dt * 3; return; } const side = i < 3 ? -1 : 1; m.position.x += Math.cos(gate.rot) * side * dt * 9; m.position.z -= Math.sin(gate.rot) * side * dt * 9; m.scale.multiplyScalar(1 - dt * 0.9); });
          if (gate.progress >= 1) { gate.state = 'open'; gate.drift.visible = false; }
        }
        if (gate.type === 'bridge' && gate.state === 'opening') {
          gate.progress = Math.min(1, gate.progress + dt * 0.5);
          gate.fixedMesh.visible = true;
          gate.fixedMesh.position.y = (1 - gate.progress) * -3;
          gate.brokenMesh.position.y = -gate.progress * 4;
          if (gate.progress >= 1) { gate.state = 'open'; gate.brokenMesh.visible = false; this.terrain.bridgeG2.active = true; }
        }
      }
      const sg = this.spireGate;
      if (sg.state === 'opening') { sg.beams.scale.y = Math.max(0.001, sg.beams.scale.y - dt * 0.8); if (sg.beams.scale.y <= 0.01) { sg.state = 'open'; sg.beams.visible = false; } }
      else if (sg.state === 'closed') sg.beams.visible = Math.sin(t * 25) > -0.9;
    });
  }

  openGate(gate) {
    if (gate.state !== 'closed') return;
    gate.state = 'opening'; gate.progress = 0;
    for (const c of gate.colliders) this.col.remove(c);
    if (gate.type === 'bridge') this.breakables.items.forEach((b) => { if (b.kind === 'barricade' && Math.hypot(b.x - gate.x, b.z - gate.z) < 20) b.hidden = true, b.dirty = true; });
    if (gate.type === 'laser') gate.beams.visible = false;
  }
  // restore a gate instantly (loading a save)
  setGateOpen(gate) {
    for (const c of gate.colliders) this.col.remove(c);
    gate.state = 'open'; gate.progress = 1;
    if (gate.type === 'tree') { gate.pivot.rotation.y = gate.rot - Math.PI / 2 - 1.35; }
    if (gate.type === 'snow') gate.drift.visible = false;
    if (gate.type === 'laser') gate.beams.visible = false;
    if (gate.type === 'bridge') {
      gate.fixedMesh.visible = true; gate.fixedMesh.position.y = 0; gate.brokenMesh.visible = false; this.terrain.bridgeG2.active = true;
      this.breakables.items.forEach((b) => { if (b.kind === 'barricade' && Math.hypot(b.x - gate.x, b.z - gate.z) < 20) { b.hidden = true; b.dirty = true; } });
    }
    if (gate.type === 'spire') { gate.beams.visible = false; }
  }
  setSpireLamps(n) { this.spireGate.lamps.forEach((l, i) => l.material.color.set(i < n ? new THREE.Color('#7dffb0').multiplyScalar(2.2) : new THREE.Color('#3a1a16'))); }

  // ---------------------------------------------------------- towns
  _townSlots(t, rng, reserved) {
    const slots = [];
    for (const [r, n] of [[16, 7], [28, 11], [40, 14]]) {
      const off = rng.next() * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const a = off + i / n * Math.PI * 2;
        const x = t.x + Math.cos(a) * r + rng.range(-1.5, 1.5), z = t.z + Math.sin(a) * r + rng.range(-1.5, 1.5);
        if (this.roadDist(x, z) < 11) continue;
        const hs = [0, 1, 2, 3].map((k) => this.h(x + Math.cos(k * 1.57) * 4, z + Math.sin(k * 1.57) * 4));
        if (Math.max(...hs) - Math.min(...hs) > 1.6) continue;
        if (this.terrain.waterDepthAt(x, z) > 0.05) continue;
        if (reserved.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 6)) continue;
        slots.push({ x, z, rot: faceRot(t.x - x, t.z - z), r });
      }
    }
    return slots;
  }

  _town(t) {
    const rng = new RNG(hashStr(t.id));
    const gb = new GB();
    const inX = -t.x / Math.hypot(t.x, t.z), inZ = -t.z / Math.hypot(t.x, t.z);
    const tanX = -inZ, tanZ = inX;
    const town = { ...t, houses: [], plaza: { x: t.x, z: t.z } };
    this.towns[t.id] = town;
    const reserved = [{ x: t.x, z: t.z, r: 7 }];
    const used = (x, z, r) => reserved.push({ x, z, r });
    // plaza: well, stall (sell point), notice board (requests)
    well(gb, this.M(t.x, t.z, 0, 1.2));
    this.col.circle(t.x, t.z, 1.2);
    const stX = t.x + tanX * 7 - inX * 3, stZ = t.z + tanZ * 7 - inZ * 3;
    stall(gb, this.M(stX, stZ, faceRot(t.x - stX, t.z - stZ), 2), rng);
    this.col.box(stX, stZ, 1.8, 0.8, faceRot(t.x - stX, t.z - stZ));
    used(stX, stZ, 3);
    const nbX = t.x - tanX * 7 - inX * 3, nbZ = t.z - tanZ * 7 - inZ * 3;
    noticeBoard(gb, this.M(nbX, nbZ, faceRot(t.x - nbX, t.z - nbZ)), rng);
    this.col.box(nbX, nbZ, 1.1, 0.3, faceRot(t.x - nbX, t.z - nbZ));
    used(nbX, nbZ, 2);
    this.interact.push({ type: 'shop', x: stX + (t.x - stX) * 0.35, z: stZ + (t.z - stZ) * 0.35, r: 7, data: town });
    this.interact.push({ type: 'board', x: nbX + (t.x - nbX) * 0.35, z: nbZ + (t.z - nbZ) * 0.35, r: 7, data: town });
    town.shop = { x: stX, z: stZ }; town.board = { x: nbX, z: nbZ };
    // hub: garage facing the road
    if (t.hub) {
      const gx = t.x + inX * 4 + tanX * 20, gz = t.z + inZ * 4 + tanZ * 20;
      const grot = faceRot(inX, inZ);
      BL.garage(gb, this.M(gx, gz, grot, 5.5));
      this.col.box(gx, gz, 4.6, 4.1, grot);
      used(gx, gz, 8);
      town.garage = { x: gx + inX * 8, z: gz + inZ * 8, rot: grot, door: { x: gx + inX * 4.5, z: gz + inZ * 4.5 } };
      this.interact.push({ type: 'garage', x: gx + inX * 7.5, z: gz + inZ * 7.5, r: 6.5, data: town });
      this.spawn = { x: gx + inX * 9, z: gz + inZ * 9, rot: faceRot(tanX, tanZ) };
    }
    const slots = this._townSlots(t, rng, reserved);
    // projects at the hub take the first slots
    let si = 0;
    const take = (r) => {
      while (si < slots.length) { const s = slots[si++]; if (!reserved.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < p.r + r)) return s; }
      return null;
    };
    if (t.hub) {
      for (const P of PROJECTS) {
        const s = take(6);
        if (!s) continue;
        used(s.x, s.z, 6.5);
        this._project(P, s);
      }
    }
    const nh = t.hub ? 6 : rng.int(6, 9);
    for (let i = 0; i < nh; i++) {
      const s = take(5.5);
      if (!s) break;
      const floors = rng.chance(0.25) ? 2 : 1;
      const ruined = !t.hub && rng.chance(0.18);
      const dims = BL.house(gb, this.M(s.x, s.z, s.rot, 3.5), { seed: rng.int(1, 9999), floors, ruined });
      this.col.box(s.x, s.z, dims.w / 2 + 0.2, dims.d / 2 + 0.2, s.rot);
      used(s.x, s.z, Math.max(dims.w, dims.d) / 2 + 1.5);
      town.houses.push(s);
      // garden bits
      const fx = s.x + Math.sin(s.rot) * (dims.d / 2 + 3.2), fz = s.z + Math.cos(s.rot) * (dims.d / 2 + 3.2);
      if (rng.chance(0.6)) { PR.mailbox(gb, this.M(fx + Math.cos(s.rot) * 2.2, fz - Math.sin(s.rot) * 2.2, s.rot), rng.pick(['#5fa8a0', '#d9534f', '#3f6e8c', '#e8c14a'])); }
      if (rng.chance(0.5)) { PR.fence(gb, this.M(fx - Math.cos(s.rot) * 2.5, fz + Math.sin(s.rot) * 2.5, s.rot), 4, { rng }); }
      if (rng.chance(0.35)) { const bx = s.x - Math.cos(s.rot) * (dims.w / 2 + 1.6), bz = s.z + Math.sin(s.rot) * (dims.w / 2 + 1.6); PR.barrel(gb, this.M(bx, bz, 0), rng.pick(['#3f6e8c', '#c4442f', '#5a7a4a'])); this.col.circle(bx, bz, 0.45); }
      this.npcSpots.push({ town: t.id, x: fx, z: fz, rot: s.rot });
    }
    // extra: shed / water tower / greenhouse-ish props
    const extra = take(4);
    if (extra) { if (!t.hub && rng.chance(0.5)) { BL.waterTower(gb, this.M(extra.x, extra.z, extra.rot, 2.5)); for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.col.circle(extra.x + sx * 2, extra.z + sz * 2, 0.3); } else { BL.shed(gb, this.M(extra.x, extra.z, extra.rot, 2)); this.col.box(extra.x, extra.z, 1.6, 1.4, extra.rot); } }
    // plaza npc spots
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.5; this.npcSpots.push({ town: t.id, x: t.x + Math.cos(a) * 4.5, z: t.z + Math.sin(a) * 4.5, rot: faceRot(-Math.cos(a), -Math.sin(a)), plaza: true }); }
    // town sign on the ring road
    const signX = t.x + inX * 18 + tanX * 12, signZ = t.z + inZ * 18 + tanZ * 12;
    PR.signpost(gb, this.M(signX, signZ, faceRot(inX, inZ)), 2, rng);
    // loot around town
    for (let i = 0; i < 3; i++) { const s = take(1.5); if (s) this.lootSpawns.push({ x: s.x, z: s.z, table: 'town', zone: t.id }); }
    // street lamps (night glow)
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2 + 0.9;
      const lx = t.x + Math.cos(a) * 10, lz = t.z + Math.sin(a) * 10;
      if (!this.col.free(lx, lz, 0.8)) continue;
      const M = this.M(lx, lz, 0);
      gb.add(cyl(0.06, 0.08, 3.6, 8), '#3a3c40', { m: M, p: [0, 1.8, 0], mat: 'metal' });
      gb.add(rbox(0.5, 0.12, 0.5, 0.04), '#3a3c40', { m: M, p: [0, 3.65, 0], mat: 'metal' });
      gb.add(sphere(0.16, 8, 6), '#ffffff', { m: M, p: [0, 3.48, 0], mat: 'glow:#ffd38a' });
      this.col.circle(lx, lz, 0.2, 'pole');
    }
    this.addStatic(gb);
    // clear scatter later
    town.r = 46;
  }

  _project(P, s) {
    const rng = new RNG(hashStr(P.id));
    const site = new GB(), done = new GB();
    const M = this.M(s.x, s.z, s.rot, 4);
    let colR = [4, 3.5];
    switch (P.id) {
      case 'diner': BL.diner(site, M, { restored: false }); BL.diner(done, M, { restored: true }); colR = [5.2, 3.2]; break;
      case 'greenhouse': BL.greenhouse(site, M, { restored: false }); BL.greenhouse(done, M, { restored: true }); colR = [2.7, 4.1]; break;
      case 'shelter': BL.catShelter(site, M, { restored: false }); BL.catShelter(done, M, { restored: true }); colR = [2.7, 2.2]; break;
      case 'pump': constructionSite(site, M, 5, 5, rng); BL.waterTower(done, M, { color: '#a8c4c9' }); colR = [2.6, 2.6]; break;
      case 'radio': constructionSite(site, M, 4, 4, rng); BL.radioMast(done, M, { lit: true, h: 24 }); colR = [1.6, 1.6]; break;
      case 'windmill': constructionSite(site, M, 4, 4, rng); BL.windmill(done, M); colR = [1.6, 1.6]; break;
      default: constructionSite(site, M, 5, 5, rng);
    }
    const gSite = this.addStatic(site), gDone = this.addStatic(done);
    gDone.visible = false; gDone.userData.hidden = true;
    let fan = null;
    if (P.id === 'windmill') {
      fan = BL.fanMesh(14, 1.8, '#d9d4c6');
      const y = this.h(s.x, s.z) + 8.2;
      fan.position.set(s.x + Math.sin(s.rot) * 0.6, y, s.z + Math.cos(s.rot) * 0.6);
      fan.rotation.y = s.rot;
      fan.visible = false;
      this.group.add(fan);
      this.anim.push((dt) => { if (fan.visible) fan.rotation.z += dt * 2.2; });
    }
    const c = this.col.box(s.x, s.z, colR[0], colR[1], s.rot);
    const front = { x: s.x + Math.sin(s.rot) * (colR[1] + 4), z: s.z + Math.cos(s.rot) * (colR[1] + 4) };
    const proj = { ...P, x: s.x, z: s.z, rot: s.rot, front, site: gSite, done: gDone, fan, built: false };
    this.projects[P.id] = proj;
    this.interact.push({ type: 'project', x: front.x, z: front.z, r: 6, data: proj });
  }
  setProjectBuilt(id, built) {
    const p = this.projects[id]; if (!p) return;
    p.built = built; p.site.visible = !built; p.done.visible = built; p.site.userData.hidden = built; p.done.userData.hidden = !built; if (p.fan) p.fan.visible = built;
  }

  // ---------------------------------------------------------- POIs
  _poi(p) {
    const [cx, cz] = p.pos;
    const rng = new RNG(hashStr(p.id));
    const gb = new GB();
    const spots = [];
    const put = (fn, x, z, rot, r, colR) => {
      fn(this.M(x, z, rot, r || 0));
      if (colR) this.col.circle(x, z, colR);
    };
    const around = (minR, maxR, n, cb) => { for (let i = 0; i < n; i++) { const a = rng.next() * Math.PI * 2, r = rng.range(minR, maxR); const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (this.roadDist(x, z) < 6) continue; cb(x, z, rng.next() * Math.PI * 2, i); } };
    const lootN = (n, minR = 4, maxR = 24, table = p.kind) => { let tries = 0; while (spots.length < n && tries++ < n * 8) { const a = rng.next() * Math.PI * 2, r = rng.range(minR, maxR); const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (!this.col.free(x, z, 1.2)) continue; if (this.terrain.waterDepthAt(x, z) > 0.6) continue; spots.push(1); this.lootSpawns.push({ x, z, table, zone: p.id }); } };
    const face = (x, z) => faceRot(cx - x, cz - z);
    switch (p.kind) {
      case 'farm': {
        const bx = cx + 10, bz = cz - 6;
        BL.barn(gb, this.M(bx, bz, face(bx, bz), 6)); this.col.box(bx, bz, 4.2, 5.7, face(bx, bz));
        BL.silo(gb, this.M(cx - 12, cz - 10, 0, 2.5)); this.col.circle(cx - 12, cz - 10, 2.4);
        BL.silo(gb, this.M(cx - 17, cz - 8, 0, 2.5), { r: 1.6, h: 7, color: '#b9c0c2' }); this.col.circle(cx - 17, cz - 8, 1.8);
        const hx = cx - 4, hz = cz + 15;
        const d = BL.house(gb, this.M(hx, hz, face(hx, hz), 3.5), { seed: 51, floors: 2 }); this.col.box(hx, hz, d.w / 2, d.d / 2, face(hx, hz));
        PR.tractor(gb, this.M(cx + 2, cz - 14, 1.2, 2)); this.col.circle(cx + 2, cz - 14, 1.8);
        PR.scarecrow(gb, this.M(cx + 20, cz + 12, 0.4));
        around(14, 30, 8, (x, z, r) => { PR.fence(gb, this.M(x, z, r), 6, { rng }); });
        for (let i = 0; i < 5; i++) { const a = rng.next() * 6.28; this.breakables.add('hay', cx + Math.cos(a) * rng.range(8, 18), this.h(cx, cz) + 0.0, cz + Math.sin(a) * rng.range(8, 18), rng.next() * 3); }
        for (const b of this.breakables.kinds.hay.list) b.y = this.h(b.x, b.z);
        lootN(10);
        break;
      }
      case 'junkyard': {
        for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28 + rng.range(-0.2, 0.2), r = rng.range(9, 18); const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; PR.junkPile(gb, this.M(x, z, rng.next() * 6), rng); this.col.circle(x, z, 2.2); }
        for (let i = 0; i < 6; i++) { const a = rng.next() * 6.28, r = rng.range(5, 22); const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (!this.col.free(x, z, 2.4)) continue; PR.wreckCar(gb, this.M(x, z, rng.next() * 6, 2), { seed: rng.int(1, 999), rust: true }); this.col.circle(x, z, 2.0); }
        for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; const x = cx + Math.cos(a) * 28, z = cz + Math.sin(a) * 28; if (this.roadDist(x, z) < 8) continue; PR.fence(gb, this.M(x, z, -a), 8, { rng, wire: true }); }
        BL.shed(gb, this.M(cx - 4, cz + 4, 0.6, 2)); this.col.box(cx - 4, cz + 4, 1.6, 1.4, 0.6);
        lootN(14);
        break;
      }
      case 'gas': {
        const rot = faceRot(-cx, -cz);
        BL.gasStation(gb, this.M(cx, cz, rot, 4));
        for (const [x, z] of [[-3, -2], [3, -2], [-3, 2], [3, 2]]) { const c = Math.cos(rot), s = Math.sin(rot); this.col.circle(cx + x * c + z * s, cz - x * s + z * c, 0.3); }
        const c = Math.cos(rot), s = Math.sin(rot);
        this.col.box(cx, cz, 1.6, 0.4, rot);
        this.interact.push({ type: 'fuel', x: cx, z: cz, r: 7, data: { name: 'Fuel Pump' } });
        const shopX = cx - s * -7 + c * 0, shopZ = cz - c * -7;
        const d = BL.house(gb, this.M(cx - Math.sin(rot) * 8, cz - Math.cos(rot) * 8, rot, 3), { seed: 91, w: 6, d: 4.5, roof: '#d9643c', wall: '#f2ead7', porch: false, chimney: false });
        this.col.box(cx - Math.sin(rot) * 8, cz - Math.cos(rot) * 8, d.w / 2, d.d / 2, rot);
        lootN(5, 8, 20, 'road');
        break;
      }
      case 'turbines': {
        BL.shed(gb, this.M(cx + 5, cz + 3, 1, 2)); this.col.box(cx + 5, cz + 3, 1.6, 1.4, 1);
        PR.junkPile(gb, this.M(cx - 6, cz - 4, 0), rng); this.col.circle(cx - 6, cz - 4, 2);
        lootN(10);
        break;
      }
      case 'wrecks': {
        for (let i = 0; i < 9; i++) { const a = rng.next() * 6.28, r = rng.range(3, 22); const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (!this.col.free(x, z, 2.6) || this.roadDist(x, z) < 5) continue; PR.wreckCar(gb, this.M(x, z, rng.next() * 6, 2, 1, i % 3 === 0 ? -0.2 : 0), { seed: rng.int(1, 999) }); this.col.circle(x, z, 2.0); }
        PR.billboard(gb, this.M(cx - 14, cz + 10, face(cx - 14, cz + 10)));
        lootN(12);
        break;
      }
      case 'orchard': {
        const geo = treeGeometry('olive', 3, 1.5);
        for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const x = cx + i * 7 + rng.range(-0.6, 0.6), z = cz + j * 7 + rng.range(-0.6, 0.6); if (Math.abs(i) + Math.abs(j) < 2 || this.roadDist(x, z) < 6) continue; this.scatter.place(rng.chance(0.5) ? 'olive' : 'autumn', x, this.h(x, z) - 0.1, z, rng.next() * 6, rng.range(0.9, 1.15)); this.col.circle(x, z, 0.45, 'tree'); }
        PR.picnic(gb, this.M(cx + 3, cz - 2, 0.3)); this.col.circle(cx + 3, cz - 2, 1.1);
        BL.shed(gb, this.M(cx - 3, cz + 3, 2.1, 2)); this.col.box(cx - 3, cz + 3, 1.6, 1.4, 2.1);
        lootN(10, 3, 22);
        break;
      }
      case 'sunken': {
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * 6.28 + 0.3, r = rng.range(12, 22);
          const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
          if (this.roadDist(x, z) < 8) continue;
          const sink = rng.range(-1.6, -0.6);
          const rot = face(x, z) + rng.range(-0.3, 0.3);
          const d = BL.house(gb, placeM(x, this.h(x, z) + sink, z, rot, 1), { seed: rng.int(1, 999), ruined: rng.chance(0.6), floors: rng.chance(0.4) ? 2 : 1 });
          this.col.box(x, z, d.w / 2, d.d / 2, rot);
        }
        lootN(12, 3, 26);
        break;
      }
      case 'dock': {
        const rot = faceRot(cx, cz);
        PR.bridgeDeck(gb, placeM(cx + Math.sin(rot) * 16, 0.55, cz + Math.cos(rot) * 16, rot, 1), 18, 3.4, rng, {});
        BL.shed(gb, this.M(cx - 6, cz + 2, rot, 2)); this.col.box(cx - 6, cz + 2, 1.6, 1.4, rot);
        for (let i = 0; i < 5; i++) { const x = cx + rng.range(-8, 8), z = cz + rng.range(-8, 8); if (!this.col.free(x, z, 0.8)) continue; PR.barrel(gb, this.M(x, z, 0), rng.pick(['#3f6e8c', '#c4442f'])); this.col.circle(x, z, 0.45); }
        // boat hull
        gb.add(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#c9643c', { m: placeM(cx + Math.sin(rot) * 22 + 3, -0.05, cz + Math.cos(rot) * 22, rot + 0.3, 1), s: [1.3, 0.7, 3.2], mat: 'wood' });
        lootN(10);
        break;
      }
      case 'lake': {
        const hx = cx + 50, hz = cz;
        BL.shed(gb, this.M(cx + 48, cz + 6, 1.2, 2), { color: '#a8563f' }); this.col.box(cx + 48, cz + 6, 1.6, 1.4, 1.2);
        PR.logPile(gb, this.M(cx + 52, cz - 4, 0.4), rng); this.col.circle(cx + 52, cz - 4, 1.6);
        for (let i = 0; i < 6; i++) { const a = rng.next() * 6.28, r = rng.range(5, 36); this.lootSpawns.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, table: 'lake', zone: p.id }); }
        lootN(10, 40, 56);
        break;
      }
      case 'raildepot': {
        const rot = rng.next() * 3;
        for (const o of [-3, 3]) { const x = cx + Math.cos(rot) * o, z = cz - Math.sin(rot) * o; PR.railTrack(gb, this.M(x, z, rot), 50); }
        BL.garage(gb, this.M(cx + Math.cos(rot) * 12, cz - Math.sin(rot) * 12, rot + Math.PI / 2, 5), { wall: '#c9b79a' }); this.col.box(cx + Math.cos(rot) * 12, cz - Math.sin(rot) * 12, 4.6, 4.1, rot + Math.PI / 2);
        BL.waterTower(gb, this.M(cx - Math.cos(rot) * 14, cz + Math.sin(rot) * 14, 0, 2.5), { color: '#8a5a44' }); this.col.circle(cx - Math.cos(rot) * 14, cz + Math.sin(rot) * 14, 2.4);
        for (let i = 0; i < 3; i++) { const o = -14 + i * 11; const x = cx + Math.sin(rot) * o + Math.cos(rot) * 3, z = cz + Math.cos(rot) * o - Math.sin(rot) * 3; gb.add(rbox(2.6, 2.6, 8, 0.1), ['#8a3e30', '#3f6e8c', '#5a7a4a'][i], { m: this.M(x, z, rot, 4), p: [0, 1.9, 0], mat: 'metal' }); this.col.box(x, z, 1.3, 4, rot); }
        lootN(12, 6, 26);
        break;
      }
      case 'canyon': {
        for (let i = 0; i < 5; i++) { const a = rng.next() * 6.28, r = rng.range(8, 24); const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (this.roadDist(x, z) < 6) continue; AI.monolith(gb, this.M(x, z, rng.next() * 3, 2), { seed: 300 + i }); this.col.circle(x, z, 2.0); }
        lootN(12, 4, 26);
        break;
      }
      case 'mine': {
        const rot = faceRot(cx, cz);
        BL.ruinWall(gb, this.M(cx + Math.sin(rot) * 10, cz + Math.cos(rot) * 10, rot), { len: 10, seed: 3 });
        this.col.box(cx + Math.sin(rot) * 10, cz + Math.cos(rot) * 10, 5, 0.6, rot);
        // mine entrance: timber frame in a rock face
        const ex = cx + Math.sin(rot) * 20, ez = cz + Math.cos(rot) * 20;
        const MM = this.M(ex, ez, rot + Math.PI);
        gb.add(new THREE.IcosahedronGeometry(9, 1), '#9a7a58', { m: MM, p: [0, 1, -6], s: [1.4, 0.9, 1], mat: 'flat' });
        for (const s of [-1, 1]) gb.add(rbox(0.5, 4.2, 0.5, 0.05), '#6a4f36', { m: MM, p: [s * 2.2, 2.1, 2.6], mat: 'wood' });
        gb.add(rbox(5.4, 0.5, 0.6, 0.05), '#6a4f36', { m: MM, p: [0, 4.3, 2.6], mat: 'wood' });
        gb.add(rbox(4, 3.9, 0.3, 0.05), '#1d1a17', { m: MM, p: [0, 1.95, 2.3], mat: 'std' });
        this.col.circle(ex, ez, 9);
        PR.railTrack(gb, this.M(cx + Math.sin(rot) * 12, cz + Math.cos(rot) * 12, rot), 12);
        PR.logPile(gb, this.M(cx - 8, cz + 4, rot), rng); this.col.circle(cx - 8, cz + 4, 1.6);
        lootN(12, 4, 20);
        break;
      }
    }
    // supply crates (smash for loot)
    for (let i = 0; i < 3; i++) { const a = rng.next() * 6.28, r = rng.range(6, 20); const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (!this.col.free(x, z, 1.2) || this.terrain.waterDepthAt(x, z) > 0.3) continue; this.breakables.add('crate', x, this.h(x, z), z, rng.next() * 3, { loot: p.kind }); }
    if (gb.lists.size) this.addStatic(gb);
  }

  // ---------------------------------------------------------- relays
  _relays() {
    for (const R of RELAYS) {
      const [x, z] = R.pos;
      // face the incoming road
      let rot = faceRot(-x, -z) + Math.PI;
      for (const rd of this.terrain.roadSamples) {
        const sm = rd.samples, e = sm[sm.length - 1];
        if (Math.hypot(e.x - x, e.z - z) < 12) { const b = sm[Math.max(0, sm.length - 14)]; rot = faceRot(b.x - x, b.z - z); }
      }
      const gb = new GB();
      const y = this.baseY(x, z, 4);
      AI.relayTower(gb, placeM(x, y, z, rot, 1), { h: 16 });
      this.addStatic(gb);
      this.col.box(x, z, 3.6, 3.6, rot);
      const eye = AI.lensMesh(0.9);
      eye.position.set(x, y + 17, z);
      this.group.add(eye);
      const light = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff4a3a').multiplyScalar(2.5), toneMapped: false }));
      light.position.set(x + Math.sin(rot) * 3.0, y + 3.6, z + Math.cos(rot) * 3.0);
      this.group.add(light);
      const relay = { ...R, x, z, y, rot, eye, light, done: false, socket: { x: x + Math.sin(rot) * 6.5, z: z + Math.cos(rot) * 6.5 } };
      this.relays.push(relay);
      this.interact.push({ type: 'relay', x: relay.socket.x, z: relay.socket.z, r: 7.5, data: relay });
      for (let i = 0; i < 4; i++) { const a = i / 4 * 6.28 + 0.4; this.lootSpawns.push({ x: x + Math.cos(a) * 14, z: z + Math.sin(a) * 14, table: 'ai', zone: R.id }); }
    }
    const tmp = new THREE.Vector3();
    this.anim.push((dt, t, focus) => {
      for (const r of this.relays) {
        tmp.set(focus.x, focus.y + 1, focus.z);
        if (!r.done) { r.eye.lookAt(tmp); r.light.material.color.setRGB(2.5 * (0.6 + 0.4 * Math.sin(t * 4)), 0.4, 0.3); }
        else { r.eye.rotation.y += dt * 0.6; }
      }
    });
  }
  setRelayDone(relay) {
    relay.done = true;
    relay.light.material.color.set(new THREE.Color('#7dffb0').multiplyScalar(2.2));
    relay.eye.userData.lens.material.color.set(new THREE.Color('#7dffb0').multiplyScalar(2.2));
  }

  _cables() {
    // giant cables from the Spire to each relay (always visible landmarks)
    for (const r of this.relays) {
      const a = Math.atan2(r.z, r.x);
      const pts = [];
      const sx = Math.cos(a) * 12, sz = Math.sin(a) * 12;
      const top = 62;
      const n = 14;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const x = lerp(sx, r.x, t), z = lerp(sz, r.z, t);
        let y = lerp(top, r.y + 18, t) - Math.sin(t * Math.PI) * 26;
        y = Math.max(y, this.h(x, z) + 14);
        pts.push([x, y, z]);
      }
      pts[n] = [r.x, r.y + 18.2, r.z];
      this.addStatic(AI.cableGeometry(pts, 0.75, 2.4, '#26292e'), { cast: false });
    }
  }

  _turbines() {
    const rng = new RNG(404);
    const placed = [];
    for (let tries = 0; tries < 900 && placed.length < 16; tries++) {
      const a = rng.range(22, 82), r = rng.range(190, 590);
      const [x, z] = polar(a, r);
      if (this.roadDist(x, z) < 18) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < 55)) continue;
      if (TOWNS.some((t) => Math.hypot(t.x - x, t.z - z) < 60) || POIS.some((p) => Math.hypot(p.pos[0] - x, p.pos[1] - z) < 30 && p.kind !== 'turbines')) continue;
      const h = this.h(x, z);
      if (h < 8 && placed.length < 10 && rng.chance(0.7)) continue;
      const tb = AI.windTurbine();
      tb.root.position.set(x, this.baseY(x, z, 1.5) - 0.3, z);
      tb.root.rotation.y = rng.range(-0.4, 0.4) + 2.3;
      tb.root.scale.setScalar(rng.range(0.85, 1.1));
      tb.rotor.rotation.z = rng.next() * 6;
      this.group.add(tb.root);
      tb.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
      this.col.circle(x, z, 1.7);
      const sp = rng.range(0.5, 0.9);
      placed.push({ x, z });
      this.anim.push((dt) => { tb.rotor.rotation.z += dt * sp; });
    }
  }

  _canyonArms() {
    const p = POIS.find((q) => q.kind === 'canyon');
    const [cx, cz] = p.pos;
    const a = Math.atan2(cz, cx);
    const rx = Math.cos(a), rz = Math.sin(a);
    const tx = -rz, tz = rx;
    const gb = new GB();
    const pylon = (x, z) => { const y = this.baseY(x, z, 2); gb.add(rbox(2.4, 36, 2.4, 0.3), '#2c2f34', { p: [x, y + 16, z], mat: 'metal' }); gb.add(rbox(3.4, 1.2, 3.4, 0.2), '#a29d93', { p: [x, y + 34, z], mat: 'std' }); gb.add(sphere(0.5, 10, 8), '#ffffff', { p: [x, y + 35, z], mat: 'glow:#ff5a44' }); this.col.circle(x, z, 1.8); return y + 34; };
    this.arms = [];
    for (const o of [-24, 24]) {
      const A = [cx - rx * 40 + tx * o, 0, cz - rz * 40 + tz * o], Bp = [cx + rx * 40 + tx * o, 0, cz + rz * 40 + tz * o];
      A[1] = pylon(A[0], A[2]); Bp[1] = pylon(Bp[0], Bp[2]);
      const midY = Math.min(A[1], Bp[1]) - 4;
      this.addStatic(AI.cableGeometry([A, [(A[0] + Bp[0]) / 2, midY, (A[2] + Bp[2]) / 2], Bp], 0.7, 2, '#26292e'), { cast: false });
      for (const ro of (o < 0 ? [-12, 10] : [0])) {
        const t = (ro + 40) / 80;
        const x = lerp(A[0], Bp[0], t), z = lerp(A[2], Bp[2], t);
        const y = lerp(lerp(A[1], midY, t * 2), lerp(midY, Bp[1], t * 2 - 1), t > 0.5 ? 1 : 0) - 2.5;
        const arm = AI.aiArm();
        arm.root.position.set(x, y, z);
        arm.root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
        this.group.add(arm.root);
        const ph = this.arms.length * 2.1;
        this.anim.push((dt, tt, focus) => {
          arm.j1.rotation.x = Math.sin(tt * 0.35 + ph) * 0.35;
          arm.j1.rotation.z = Math.sin(tt * 0.27 + ph * 1.3) * 0.25;
          arm.j2.rotation.x = 0.4 + Math.sin(tt * 0.5 + ph) * 0.4;
          arm.claw.rotation.y += dt * 0.4;
          arm.lens.lookAt(focus.x, focus.y, focus.z);
        });
        this.arms.push(arm);
      }
    }
    this.addStatic(gb);
  }

  // ---------------------------------------------------------- roadside
  _roadside() {
    const gb = new GB();
    const wires = [];
    const ring = this.terrain.roadSamples.find((r) => r.id === 'ring');
    const s = ring.samples;
    const rng = new RNG(606);
    let last = null;
    const nearGate = (x, z, d) => GATES.some((g) => Math.hypot(g.x - x, g.z - z) < d) || TOWNS.some((t) => Math.hypot(t.x - x, t.z - z) < 36);
    for (let i = 0; i < s.length; i += 26) {
      const p = s[i];
      const nx = -Math.sin(p.dir), nz = Math.cos(p.dir);
      // outer side: away from the spire
      const side = (p.x * nx + p.z * nz) > 0 ? 1 : -1;
      const x = p.x + nx * side * 6.2, z = p.z + nz * side * 6.2;
      if (nearGate(x, z, 26) || this.terrain.waterDepthAt(x, z) > 0.4) { last = null; continue; }
      const rot = faceRot(Math.cos(p.dir), Math.sin(p.dir));
      PR.powerPole(gb, this.M(x, z, rot));
      this.col.circle(x, z, 0.25, 'pole');
      const top = this.h(x, z) + 7.6;
      const arm = [Math.cos(rot) * 0.75, -Math.sin(rot) * 0.75];
      if (last) for (const k of [-1, 1]) {
        const a = [last.x + last.arm[0] * k, last.top, last.z + last.arm[1] * k], b = [x + arm[0] * k, top, z + arm[1] * k];
        const mid = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 0.9, (a[2] + b[2]) / 2];
        wires.push([a, mid, b]);
      }
      last = { x, z, top, arm };
    }
    // wires: thin tubes merged
    const wgb = new GB();
    for (const w of wires) wgb.add(tube(w, 0.025, 10, 3), '#2a2826', { mat: 'std' });
    this.addStatic(wgb, { cast: false });
    // road signs at curves & junctions, billboards, mailboxes, fences
    for (const road of this.terrain.roadSamples) {
      if (road.closed) continue;
      const p = road.samples[3];
      if (!p) continue;
      const nx = -Math.sin(p.dir), nz = Math.cos(p.dir);
      const x = p.x + nx * (road.width / 2 + 1.6), z = p.z + nz * (road.width / 2 + 1.6);
      PR.signpost(gb, this.M(x, z, rng.next() * 6), 2, rng);
      this.col.circle(x, z, 0.2, 'pole');
    }
    for (let i = 13; i < s.length; i += 90) {
      const p = s[i];
      const nx = -Math.sin(p.dir), nz = Math.cos(p.dir);
      const side = rng.chance(0.5) ? 1 : -1;
      const x = p.x + nx * side * 10, z = p.z + nz * side * 10;
      if (nearGate(x, z, 30) || this.terrain.waterDepthAt(x, z) > 0.2) continue;
      const rot = faceRot(-nx * side, -nz * side);
      if (i % 270 === 13) { PR.billboard(gb, this.M(x, z, rot, 2)); for (const q of [-1, 1]) this.col.circle(x + Math.cos(rot) * q * 2.2, z - Math.sin(rot) * q * 2.2, 0.3, 'pole'); }
      else if (rng.chance(0.5)) { PR.roadSign(gb, this.M(p.x + nx * side * 5, p.z + nz * side * 5, rot), rng.chance(0.5) ? 'left' : 'right'); this.col.circle(p.x + nx * side * 5, p.z + nz * side * 5, 0.15, 'pole'); }
      else {
        // roadworks: cones + a barricade on the shoulder (MAPLE "maintenance")
        for (let k = 0; k < 5; k++) { const o = (k - 2) * 2.2; const cx = p.x + nx * side * 4.6 + Math.cos(p.dir) * o, cz = p.z + nz * side * 4.6 + Math.sin(p.dir) * o; this.breakables.add('cone', cx, this.h(cx, cz), cz, rng.next() * 3); }
        const bx = p.x + nx * side * 6.5, bz = p.z + nz * side * 6.5;
        this.breakables.add('barricade', bx, this.h(bx, bz), bz, rot);
      }
    }
    // farm fences along some dust / turbine stretches
    for (let i = 0; i < s.length; i += 7) {
      const p = s[i];
      const sec = sectorOf(p.x, p.z);
      if ((sec !== 'dust' && sec !== 'turbine') || noise2(p.x * 0.01, p.z * 0.01) < 0.15) continue;
      const nx = -Math.sin(p.dir), nz = Math.cos(p.dir);
      const x = p.x + nx * 9, z = p.z + nz * 9;
      if (nearGate(x, z, 24)) continue;
      PR.fence(gb, this.M(x, z, faceRot(Math.cos(p.dir), Math.sin(p.dir)) + Math.PI / 2), 10.5, { rng });
    }
    this.addStatic(gb);
  }

  // ---------------------------------------------------------- vegetation
  async _vegetation(progress) {
    const sc = this.scatter;
    const q = this.quality;
    const lod0 = q === 'low' ? 2.2 : q === 'medium' ? 1.7 : 1.4, lod1 = 3.6;
    const foliage = painted({ wind: 0.035, grunge: 0.18, grungeScale: 2.2, wrap: 0.6 });
    const treeFar = q === 'low' ? 230 : q === 'medium' ? 300 : 380;
    const treeNear = q === 'low' ? 50 : 75;
    const kinds = [['round', 1], ['round', 2], ['tall', 1], ['wide', 1], ['autumn', 1], ['olive', 1], ['pine', 1], ['pine', 2], ['dead', 1], ['bush', 1], ['bush', 2]];
    let i = 0;
    for (const [k, seed] of kinds) {
      const id = seed === 1 ? k : k + seed;
      sc.addKind(id, { geo: treeGeometry(k, seed, lod0), geoFar: treeGeometry(k, seed, lod1), mat: foliage, near: treeNear, far: treeFar, shadow: true, shadowFar: false, radius: k === 'wide' ? 5 : 4, cap: 1500, capFar: 3000 });
      progress(0.68 + (i++ / kinds.length) * 0.16, 'Growing trees');
      await tick();
    }
    const rockMat = painted({ flat: true, grunge: 0.16, grungeScale: 0.9 });
    for (let s = 1; s <= 3; s++) sc.addKind('rock' + s, { geo: rockMesh(s * 7, '#ffffff', 0.62, 1), mat: rockMat, near: 120, far: treeFar * 0.8, radius: 2, colored: true, shadow: true, cap: 2000, geoFar: rockMesh(s * 7, '#ffffff', 0.62, 0), capFar: 2000 });
    sc.addKind('slab', { geo: slabRock(3, '#ffffff'), mat: rockMat, near: 200, radius: 2, colored: true, shadow: true, cap: 400 });
    const grassMat = painted({ wind: 0.42, grunge: 0.2, grungeScale: 0.7, side: THREE.DoubleSide, wrap: 0.8, noFlip: true });
    const gDist = q === 'low' ? 45 : q === 'medium' ? 65 : 85;
    sc.addKind('grass', { geo: grassTuftGeometry(16, 0.85, ['#7d7d7d', '#ffffff'], 5), mat: grassMat, near: gDist, fade: 18, radius: 1, colored: true, shadow: false, cap: q === 'low' ? 4000 : 14000, noFrustumNear: false });
    sc.addKind('grass2', { geo: grassTuftGeometry(10, 1.25, ['#707070', '#ffffff'], 9), mat: grassMat, near: gDist, fade: 18, radius: 1.3, colored: true, shadow: false, cap: q === 'low' ? 1500 : 5000, noFrustumNear: false });
    sc.addKind('flower', { geo: flowerGeometry('#f2c14e'), mat: grassMat, near: gDist * 0.8, fade: 12, radius: 0.6, shadow: false, cap: 2500, noFrustumNear: false });
    sc.addKind('flower2', { geo: flowerGeometry('#e86f6f'), mat: grassMat, near: gDist * 0.8, fade: 12, radius: 0.6, shadow: false, cap: 2500, noFrustumNear: false });
    sc.addKind('flower3', { geo: flowerGeometry('#f4f1e8'), mat: grassMat, near: gDist * 0.8, fade: 12, radius: 0.6, shadow: false, cap: 2500, noFrustumNear: false });

    const T = this.terrain;
    const rng = new RNG(1234);
    const blockers = [
      ...TOWNS.map((t) => ({ x: t.x, z: t.z, r: 48 })),
      ...POIS.map((p) => ({ x: p.pos[0], z: p.pos[1], r: p.kind === 'lake' ? 60 : 30 })),
      ...RELAYS.map((r) => ({ x: r.pos[0], z: r.pos[1], r: 20 })),
      { x: 0, z: 0, r: WORLD.spireR + 6 },
    ];
    const blocked = (x, z, pad = 0) => blockers.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < (b.r + pad) ** 2);
    const wallNear = (x, z) => { const a = angleOf(x, z), r = Math.hypot(x, z); for (const g of GATES) if (Math.abs(angDiff(a, g.angle)) * D2R * r < 6) return true; return r < WORLD.spireR + 8 && r > WORLD.spireR - 8; };
    const tint = {
      dust: ['#ad9a68', '#c2b06e', '#9c8f5a'], turbine: ['#a9b35e', '#bfc06a', '#9aa955'], flood: ['#7fa35a', '#6e9a52', '#8fb062'],
      frost: ['#c9c2a0', '#b5b495', '#d8d3b8'], rift: ['#b8a05e', '#c8ae6a', '#a8925a'], spire: ['#9a9a88', '#8a8a7a', '#a6a690'],
    };
    const rockTint = { dust: '#c08a64', turbine: '#9c9a8c', flood: '#7c867a', frost: '#9aa2a8', rift: '#bc8c5a', spire: '#77736e' };
    const C = (h) => new THREE.Color(h);
    const domRegion = (w) => { let best = 'dust', bv = -1; for (const k in w) if (w[k] > bv) { bv = w[k]; best = k; } return best; };
    // trees & rocks: jittered grid
    const step = 9;
    for (let gz = -WORLD.playR; gz < WORLD.playR + 40; gz += step) for (let gx = -WORLD.playR; gx < WORLD.playR + 40; gx += step) {
      const x = gx + rng.range(0, step), z = gz + rng.range(0, step);
      const rr = Math.hypot(x, z);
      if (rr > WORLD.playR + 50 || rr < WORLD.spireR + 4) continue;
      const w = regionWeights(x, z);
      const reg = domRegion(w);
      const rd = this.roadDist(x, z);
      const wd = T.waterDepthAt(x, z);
      const y = T.heightAt(x, z);
      const surf = T.surfaceAt(x, z);
      const clump = noise2(x * 0.011 + 5, z * 0.011) * 0.5 + 0.5;
      const near = rr > WORLD.playR - 10;
      if (rd < 8 || blocked(x, z) || wallNear(x, z) || surf === SURF.ICE) continue;
      const roll = rng.next();
      let kind = null, s = rng.range(0.85, 1.25);
      if (wd > 0.4) continue;
      switch (reg) {
        case 'dust': if (roll < 0.05 + clump * 0.06) kind = rng.pick(['dead', 'bush', 'bush2', 'round2', 'olive']); break;
        case 'turbine': if (roll < 0.05 + clump * 0.2) kind = rng.weighted ? rng.pick(['round', 'round2', 'tall', 'wide', 'autumn', 'bush', 'tall']) : 'round'; break;
        case 'flood': if (roll < 0.05 + clump * 0.16) kind = rng.pick(['wide', 'round', 'tall', 'bush', 'bush2', 'round2']); break;
        case 'frost': if (roll < 0.06 + clump * 0.28) kind = rng.pick(['pine', 'pine2', 'pine', 'dead']); break;
        case 'rift': if (roll < 0.03 + clump * 0.05) kind = rng.pick(['olive', 'dead', 'bush', 'bush2']); break;
        default: break;
      }
      if (near) kind = kind || (rng.chance(0.4) ? (reg === 'frost' ? 'pine' : 'round') : null);
      if (kind) {
        sc.place(kind, x, y - 0.15, z, rng.next() * 6.28, s);
        if (!kind.startsWith('bush')) this.col.circle(x, z, 0.42 * s, 'tree');
        continue;
      }
      if (rng.chance(reg === 'rift' || reg === 'frost' ? 0.09 : 0.04)) {
        const rs = rng.range(0.5, 1.8) * (reg === 'rift' ? 1.4 : 1);
        const rk = rng.chance(0.15) ? 'slab' : 'rock' + rng.int(1, 3);
        sc.place(rk, x, y - rs * 0.25, z, rng.next() * 6.28, rk === 'slab' ? rs * 1.4 : rs, C(rockTint[reg]).multiplyScalar(rng.range(0.85, 1.1)));
        if (rs > 0.9) this.col.circle(x, z, rs * 0.75, 'rock');
      }
    }
    // canyon & edge boulders
    for (let i = 0; i < 260; i++) {
      const a = rng.range(-215, -118), r = 285 + rng.range(-30, 30) + 14 * Math.sin(a * D2R * 5);
      const [x, z] = polar(a, r);
      if (this.roadDist(x, z) < 7 || blocked(x, z)) continue;
      const rs = rng.range(1, 3.6);
      sc.place('rock' + rng.int(1, 3), x, T.heightAt(x, z) - rs * 0.3, z, rng.next() * 6, rs, C(rockTint.rift).multiplyScalar(rng.range(0.8, 1.05)));
      this.col.circle(x, z, rs * 0.8, 'rock');
    }
    // lazy grass / flowers
    const gRng = new RNG(99);
    const density = q === 'low' ? 0.45 : q === 'medium' ? 0.75 : 1;
    sc.generator = (x0, z0, B, scat) => {
      const st = 1.7;
      for (let z = z0; z < z0 + B; z += st) for (let x = x0; x < x0 + B; x += st) {
        const px = x + gRng.range(0, st), pz = z + gRng.range(0, st);
        const r = Math.hypot(px, pz);
        if (r > WORLD.playR + 40 || r < WORLD.spireR + 20) continue;
        const nr = T.nearestRoad(px, pz);
        if (nr.dist < nr.halfW + 0.8) continue;
        const surf = T.surfaceAt(px, pz);
        if (surf === SURF.ICE || surf === SURF.ASPHALT || surf === SURF.CONCRETE || surf === SURF.DIRTROAD) continue;
        const w = regionWeights(px, pz);
        const reg = domRegion(w);
        const wd = T.waterDepthAt(px, pz);
        const n = noise2(px * 0.045, pz * 0.045) * 0.5 + 0.5;
        let p = { dust: 0.22 + n * 0.35, turbine: 0.45 + n * 0.5, flood: 0.4 + n * 0.5, frost: 0.06 + n * 0.12, rift: 0.15 + n * 0.25, spire: 0.05 }[reg];
        if (surf === SURF.SAND) p *= 0.35;
        if (surf === SURF.ROCK) p *= 0.3;
        if (wd > 0.05) { if (wd < 0.7 && reg === 'flood') p = 0.6; else continue; }
        if (nr.dist < nr.halfW + 3) p *= 0.6;
        if (gRng.next() > p * density) continue;
        const y = T.heightAt(px, pz);
        const tcol = C(tint[reg][gRng.int(0, 2)]).multiplyScalar(gRng.range(0.85, 1.1));
        if (wd > 0.05) { scat.place('grass2', px, y, pz, gRng.next() * 6, gRng.range(1.1, 1.6), C('#6f8f4a')); continue; }
        const fl = gRng.next();
        if ((reg === 'turbine' || reg === 'flood') && fl < 0.07) scat.place(fl < 0.03 ? 'flower' : fl < 0.05 ? 'flower2' : 'flower3', px, y, pz, gRng.next() * 6, gRng.range(0.9, 1.4));
        else scat.place(gRng.chance(0.2) ? 'grass2' : 'grass', px, y - 0.05, pz, gRng.next() * 6, gRng.range(0.75, 1.3), tcol);
      }
    };
  }

  _roadLoot() {
    const rng = new RNG(808);
    for (const road of this.terrain.roadSamples) {
      const s = road.samples;
      for (let i = 20; i < s.length; i += road.closed ? 44 : 30) {
        if (!rng.chance(0.55)) continue;
        const p = s[i];
        const nx = -Math.sin(p.dir), nz = Math.cos(p.dir);
        const side = rng.chance(0.5) ? 1 : -1;
        const off = road.width / 2 + rng.range(1.5, 5);
        const x = p.x + nx * side * off, z = p.z + nz * side * off;
        if (!this.col.free(x, z, 1.2) || this.terrain.waterDepthAt(x, z) > 0.5) continue;
        if (GATES.some((g) => Math.hypot(g.x - x, g.z - z) < 20)) continue;
        this.lootSpawns.push({ x, z, table: 'road', zone: sectorOf(x, z) });
      }
    }
    for (const l of this.lootSpawns) l.sector = sectorOf(l.x, l.z);
  }

  // ---------------------------------------------------------- map image
  _mapCanvas() {
    const S = 512;
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(S, S);
    const T = this.terrain;
    const V = T.N + 1;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = -T.half + (i + 0.5) / S * T.half * 2, z = -T.half + (j + 0.5) / S * T.half * 2;
      const gi = Math.round((x + T.half) / T.cell), gj = Math.round((z + T.half) / T.cell);
      const k = Math.min(V - 1, gi) + Math.min(V - 1, gj) * V;
      let r = T.col[k * 3], g = T.col[k * 3 + 1], b = T.col[k * 3 + 2];
      const hx = T.heightAt(x + 3, z) - T.heightAt(x - 3, z), hz = T.heightAt(x, z + 3) - T.heightAt(x, z - 3);
      const shade = clamp(1 + (-hx - hz) * 0.06, 0.7, 1.25);
      r *= shade; g *= shade; b *= shade;
      const wd = T.waterDepthAt(x, z);
      if (wd > 0.02) { const t = clamp(wd / 2.5, 0, 1); r = lerp(0.42, 0.18, t); g = lerp(0.72, 0.42, t); b = lerp(0.68, 0.5, t); }
      const o = (i + j * S) * 4;
      // painterly paper tone
      img.data[o] = clamp(Math.pow(r, 1 / 2.2) * 255 * 0.92 + 14, 0, 255);
      img.data[o + 1] = clamp(Math.pow(g, 1 / 2.2) * 255 * 0.92 + 12, 0, 255);
      img.data[o + 2] = clamp(Math.pow(b, 1 / 2.2) * 255 * 0.92 + 8, 0, 255);
      img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const toPx = (x, z) => [(x + T.half) / (T.half * 2) * S, (z + T.half) / (T.half * 2) * S];
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const road of T.roadSamples) {
      ctx.beginPath();
      road.samples.forEach((p, i) => { const [px, py] = toPx(p.x, p.z); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
      if (road.closed) ctx.closePath();
      ctx.strokeStyle = road.type === 'asphalt' ? 'rgba(60,58,56,0.95)' : 'rgba(140,105,70,0.9)';
      ctx.lineWidth = road.type === 'asphalt' ? 3.2 : 2;
      ctx.stroke();
    }
    // sector walls
    ctx.strokeStyle = 'rgba(40,42,46,0.85)'; ctx.lineWidth = 2.2;
    for (const line of this.wallLines) { ctx.beginPath(); line.forEach((p, i) => { const [px, py] = toPx(p[0], p[1]); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }); ctx.stroke(); }
    // spire
    const [sx, sy] = toPx(0, 0);
    ctx.fillStyle = '#2c2f34'; ctx.beginPath(); ctx.arc(sx, sy, 9, 0, 6.28); ctx.fill();
    ctx.fillStyle = '#ff5a44'; ctx.beginPath(); ctx.arc(sx, sy, 3.5, 0, 6.28); ctx.fill();
    // vignette paper edge
    const grd = ctx.createRadialGradient(S / 2, S / 2, S * 0.3, S / 2, S / 2, S * 0.72);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(60,40,20,0.35)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, S, S);
    return cv;
  }

  // ---------------------------------------------------------- per frame
  update(dt, t, focus, camera, game) {
    for (const f of this.anim) f(dt, t, focus, game);
    // hide far static groups (fog hides them anyway)
    this._cullT = (this._cullT || 0) - dt;
    if (this._cullT <= 0 && this.cullList) {
      this._cullT = 0.4;
      const R = this.quality === 'low' ? 230 : this.quality === 'high' ? 460 : 330;
      for (const c of this.cullList) {
        const d = Math.hypot(c.sph.center.x - focus.x, c.sph.center.z - focus.z) - c.sph.radius;
        const on = d < R;
        if (on !== c.on) { c.on = on; if (c.g.userData.keep !== true) c.g.visible = on && c.g.userData.hidden !== true; }
      }
    }
    this.breakables.update(dt, this.terrain, focus);
    this.scatter.update(dt, camera, focus);
  }

  // collision helpers
  nearestInteract(x, z, filter) {
    let best = null, bd = 1e9;
    for (const it of this.interact) {
      if (filter && !filter(it)) continue;
      const d = Math.hypot(it.x - x, it.z - z);
      if (d < it.r && d < bd) { bd = d; best = it; }
    }
    return best;
  }
}
