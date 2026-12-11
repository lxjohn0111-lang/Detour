// World salvage: items lying in the world (from loot spawns, smashed crates,
// gifts, scrap rain, things bouncing out of the bed). Meshes are only created
// near the player; items can fly, bounce and settle.
import * as THREE from 'three';
import { ITEMS, LOOT_TABLES } from './data.js';
import { itemModel } from '../models/props.js';
import { RNG } from '../core/util.js';

let PID = 1;
const ringGeo = new THREE.RingGeometry(0.55, 0.7, 28).rotateX(-Math.PI / 2);
const ringMats = {};
function ringMat(color) {
  if (!ringMats[color]) ringMats[color] = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
  return ringMats[color];
}
const CAT_COLOR = { Resource: '#ffd27a', Tech: '#7af0ff', Supply: '#ffb070', Heavy: '#cfd6da', Contraband: '#ff6a5a', Cargo: '#ffe0a0', Valuable: '#ffd84a', Gift: '#ffe96a' };

export class Pickups {
  constructor(scene, terrain, world) {
    this.scene = scene; this.terrain = terrain; this.world = world;
    this.list = [];
    this.rng = new RNG(4242);
    this.group = new THREE.Group();
    scene.add(this.group);
    this.showDist = 110;
    this.luck = 0;
  }
  roll(table) {
    const t = LOOT_TABLES[table] || LOOT_TABLES.road;
    const luck = this.luck;
    const weighted = t.map(([id, w]) => [id, ITEMS[id].value > 30 ? w * (1 + luck) : w]);
    let tot = 0; for (const [, w] of weighted) tot += w;
    let r = this.rng.next() * tot;
    for (const [id, w] of weighted) { r -= w; if (r <= 0) return id; }
    return weighted[0][0];
  }
  spawn(id, x, z, o = {}) {
    const y = o.y ?? this.terrain.groundAt(x, z);
    const p = { pid: PID++, id, x, y, z, rot: o.rot ?? this.rng.next() * 6.28, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, wy: o.wy || 0, tumble: 0, flying: !!o.flying, mesh: null, ring: null, spawnRef: o.spawn || null, cond: o.cond ?? 1, born: performance.now(), tag: o.tag || null };
    this.list.push(p);
    return p;
  }
  fillSpawns(spawns, sectorsOpen, fraction = 0.65) {
    for (const s of spawns) {
      if (s.item || (s.respawnAt && s.respawnAt > Date.now())) continue;
      if (this.rng.next() > fraction) { s.respawnAt = Date.now() + 30000 + this.rng.next() * 120000; continue; }
      const id = this.roll(s.table);
      s.item = this.spawn(id, s.x + this.rng.range(-0.8, 0.8), s.z + this.rng.range(-0.8, 0.8), { spawn: s });
    }
  }
  respawnTick(spawns) {
    const now = Date.now();
    for (const s of spawns) {
      if (s.item || !s.respawnAt || s.respawnAt > now) continue;
      s.respawnAt = 0;
      s.item = this.spawn(this.roll(s.table), s.x, s.z, { spawn: s });
    }
  }
  remove(p) {
    const i = this.list.indexOf(p);
    if (i >= 0) this.list.splice(i, 1);
    this._hide(p);
    if (p.spawnRef) { p.spawnRef.item = null; p.spawnRef.respawnAt = Date.now() + 150000 + Math.random() * 150000; }
  }
  _show(p) {
    if (p.mesh) return;
    p.mesh = itemModel(p.id);
    this.group.add(p.mesh);
    const c = CAT_COLOR[ITEMS[p.id].cat] || '#ffffff';
    p.ring = new THREE.Mesh(ringGeo, ringMat(c));
    p.ring.renderOrder = 1;
    this.group.add(p.ring);
  }
  _hide(p) { if (p.mesh) { this.group.remove(p.mesh); this.group.remove(p.ring); p.mesh = null; p.ring = null; } }
  nearest(x, z, r, filter) {
    let best = null, bd = r * r;
    for (const p of this.list) {
      if (p.held || p.flying) continue;
      if (filter && !filter(p)) continue;
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  update(dt, focus, t, particles) {
    const sd2 = this.showDist * this.showDist;
    for (const p of this.list) {
      if (p.held) continue;
      if (p.flying) {
        p.vy -= 20 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.wy * dt; p.tumble += dt * 6;
        const g = this.terrain.groundAt(p.x, p.z);
        const wd = this.terrain.waterDepthAt(p.x, p.z);
        const floor = wd > 0.3 ? 0 - 0.15 : g;
        if (p.y <= floor) {
          p.y = floor;
          if (Math.abs(p.vy) > 3) { p.vy = -p.vy * 0.35; p.vx *= 0.6; p.vz *= 0.6; if (particles) particles.dust(new THREE.Vector3(p.x, p.y + 0.1, p.z), { x: 0, y: 0.8, z: 0 }, { r: 0.75, g: 0.65, b: 0.5 }, 0.8, 0.8); }
          else { p.flying = false; p.vx = p.vy = p.vz = 0; p.tumble = 0; }
        }
      }
      const d2 = (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2;
      if (d2 < sd2) {
        this._show(p);
        p.mesh.position.set(p.x, p.y + (p.flying ? 0 : Math.sin(t * 2 + p.pid) * 0.0), p.z);
        p.mesh.rotation.set(p.flying ? p.tumble : 0, p.rot, p.flying ? p.tumble * 0.7 : 0);
        p.ring.position.set(p.x, p.y + 0.06, p.z);
        p.ring.visible = !p.flying;
        const pulse = 0.85 + Math.sin(t * 3 + p.pid) * 0.15;
        p.ring.scale.setScalar(pulse);
        if (particles && !p.flying && d2 < 900 && Math.random() < dt * 1.2) particles.sparkle(new THREE.Vector3(p.x + (Math.random() - 0.5) * 0.6, p.y + 0.4 + Math.random() * 0.5, p.z + (Math.random() - 0.5) * 0.6), { r: 2.2, g: 1.9, b: 1.0 }, 0.45);
      } else this._hide(p);
    }
  }
  serialize() { return this.list.filter((p) => !p.spawnRef && !p.held).slice(-60).map((p) => [p.id, +p.x.toFixed(1), +p.z.toFixed(1)]); }
}
