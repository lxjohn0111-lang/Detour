// Truck-bed cargo grid: items have footprints (cells), weight, fragility and
// condition; they stack in layers, can be rotated, auto-packed, shaken loose
// on bumps (unless the cargo net is fitted) and are rendered on the bed.
import * as THREE from 'three';
import { ITEMS, CELL } from './data.js';
import { itemModel } from '../models/props.js';

let UID = 1;
const fitCache = new Map();
function fitInfo(id) {
  if (fitCache.has(id)) return fitCache.get(id);
  const m = itemModel(id);
  const box = new THREE.Box3().setFromObject(m);
  const size = box.getSize(new THREE.Vector3());
  const info = { size, minY: box.min.y, cx: (box.min.x + box.max.x) / 2, cz: (box.min.z + box.max.z) / 2 };
  fitCache.set(id, info);
  return info;
}
export function bedScale(id, rot = 0) {
  const def = ITEMS[id];
  const fi = fitInfo(id);
  const w = def.shape[0] * CELL * 0.92, l = def.shape[1] * CELL * 0.92;
  const s = Math.min(w / Math.max(fi.size.x, 0.05), l / Math.max(fi.size.z, 0.05), (CELL * 1.15) / Math.max(fi.size.y, 0.05), 1.6);
  return s;
}

export class Bed {
  constructor(anchor, size, origin = { x: -0.72, z: -1.05 }, name = 'Bed') {
    this.anchor = anchor; this.origin = origin; this.name = name;
    this.items = [];
    this.setSize(size);
  }
  setSize([cols, rows, layers]) {
    const old = this.items.slice();
    this.cols = cols; this.rows = rows; this.layers = layers;
    this.grid = [];
    for (let l = 0; l < layers; l++) { const L = []; for (let r = 0; r < rows; r++) L.push(new Array(cols).fill(0)); this.grid.push(L); }
    // re-place existing items
    for (const it of old) { it.placed = false; }
    this.items = [];
    for (const it of old) { const sp = this.findSpot(it.id); if (sp) { Object.assign(it, sp); this._mark(it, it.uid); this.items.push(it); this._layout(it); } else this._dispose(it); }
  }
  get capacity() { return this.cols * this.rows * this.layers; }
  get used() { let n = 0; for (const it of this.items) n += ITEMS[it.id].shape[0] * ITEMS[it.id].shape[1]; return n; }
  dims(id, rot) { const s = ITEMS[id].shape; return rot ? [s[1], s[0]] : [s[0], s[1]]; }
  fits(id, col, row, layer, rot, ignore = 0) {
    const [w, l] = this.dims(id, rot);
    if (col < 0 || row < 0 || layer < 0 || col + w > this.cols || row + l > this.rows || layer >= this.layers) return false;
    for (let r = row; r < row + l; r++) for (let c = col; c < col + w; c++) {
      const v = this.grid[layer][r][c];
      if (v && v !== ignore) return false;
      // needs support underneath
      if (layer > 0) { const u = this.grid[layer - 1][r][c]; if (!u || u === ignore) return false; }
    }
    return true;
  }
  findSpot(id) {
    for (let l = 0; l < this.layers; l++) for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) for (const rot of [0, 1]) {
      if (this.fits(id, c, r, l, rot)) return { col: c, row: r, layer: l, rot };
    }
    return null;
  }
  _mark(it, v) {
    const [w, l] = this.dims(it.id, it.rot);
    for (let r = it.row; r < it.row + l; r++) for (let c = it.col; c < it.col + w; c++) this.grid[it.layer][r][c] = v;
  }
  add(id, cond = 1, spot = null, extra = {}) {
    const sp = spot || this.findSpot(id);
    if (!sp) return null;
    const it = { uid: UID++, id, cond, ...sp, ...extra };
    this._mark(it, it.uid);
    this.items.push(it);
    this._layout(it, true);
    return it;
  }
  move(it, col, row, layer, rot) {
    if (!this.fits(it.id, col, row, layer, rot, it.uid)) return false;
    // also refuse if items rest on top of it and it moves away
    this._mark(it, 0);
    Object.assign(it, { col, row, layer, rot });
    this._mark(it, it.uid);
    this._layout(it);
    this.settle();
    return true;
  }
  remove(it) {
    const i = this.items.indexOf(it);
    if (i < 0) return null;
    this._mark(it, 0);
    this.items.splice(i, 1);
    this._dispose(it);
    this.settle();
    return it;
  }
  // drop unsupported items down a layer
  settle() {
    let moved = true, guard = 0;
    while (moved && guard++ < 20) {
      moved = false;
      for (const it of this.items.slice().sort((a, b) => a.layer - b.layer)) {
        if (it.layer === 0) continue;
        if (!this.fits(it.id, it.col, it.row, it.layer, it.rot, it.uid)) {
          this._mark(it, 0);
          let placed = false;
          for (let l = it.layer - 1; l >= 0 && !placed; l--) if (this.fits(it.id, it.col, it.row, l, it.rot)) { it.layer = l; placed = true; }
          if (!placed) { const sp = this.findSpot(it.id); if (sp) { Object.assign(it, sp); placed = true; } }
          if (placed) { this._mark(it, it.uid); this._layout(it); moved = true; }
          else { this._mark(it, it.uid); }
        }
      }
    }
  }
  count(id) { return this.items.filter((it) => it.id === id).length; }
  has(needs) { for (const k in needs) if (this.count(k) < needs[k]) return false; return true; }
  take(needs) {
    const out = [];
    for (const k in needs) {
      let n = needs[k];
      // take from the top first
      const list = this.items.filter((it) => it.id === k).sort((a, b) => b.layer - a.layer);
      for (const it of list) { if (n <= 0) break; this.remove(it); out.push(it); n--; }
    }
    return out;
  }
  weight() { let w = 0; for (const it of this.items) w += ITEMS[it.id].weight; return w; }
  value() { let v = 0; for (const it of this.items) v += Math.round(ITEMS[it.id].value * (0.4 + 0.6 * it.cond)); return v; }
  topItem() { let best = null; for (const it of this.items) if (!best || it.layer > best.layer) best = it; return best; }
  hasContraband() { return this.items.some((it) => ITEMS[it.id].contraband); }

  cellCenter(col, row, layer, w = 1, l = 1) {
    return new THREE.Vector3(this.origin.x + (col + w / 2) * CELL, layer * CELL, this.origin.z + (row + l / 2) * CELL);
  }
  _layout(it, fresh = false) {
    if (!this.anchor) return;
    if (!it.mesh) {
      it.mesh = itemModel(it.id);
      this.anchor.add(it.mesh);
    }
    const [w, l] = this.dims(it.id, it.rot);
    const c = this.cellCenter(it.col, it.row, it.layer, w, l);
    const fi = fitInfo(it.id);
    const s = bedScale(it.id);
    it.mesh.scale.setScalar(s);
    it.mesh.rotation.set(0, it.rot ? Math.PI / 2 : 0, 0);
    const ox = fi.cx * s, oz = fi.cz * s;
    const rx = it.rot ? -oz : -ox, rz = it.rot ? ox : -oz;
    it.mesh.position.set(c.x + rx, c.y - fi.minY * s + 0.01, c.z + rz);
    it.target = it.mesh.position.clone();
    if (fresh) { it.pop = 0; }
  }
  // per-frame: pop-in animation and wobble
  update(dt, shake = 0) {
    for (const it of this.items) {
      if (!it.mesh) continue;
      if (it.pop !== undefined && it.pop < 1) {
        it.pop = Math.min(1, it.pop + dt * 3.5);
        const e = 1 + Math.sin(it.pop * Math.PI) * 0.18;
        const s = bedScale(it.id) * e;
        it.mesh.scale.setScalar(s);
      }
      if (shake > 0.01 && it.target) {
        it.mesh.position.y = it.target.y + Math.abs(Math.sin(performance.now() * 0.03 + it.uid)) * shake * 0.05 * (1 + it.layer);
      }
    }
  }
  _dispose(it) { if (it.mesh && it.mesh.parent) it.mesh.parent.remove(it.mesh); it.mesh = null; }
  clear() { for (const it of this.items) this._dispose(it); this.items = []; this.setSize([this.cols, this.rows, this.layers]); }
  serialize() { return this.items.map((it) => [it.id, +it.cond.toFixed(2), it.col, it.row, it.layer, it.rot]); }
  load(arr) {
    this.clear();
    for (const [id, cond, col, row, layer, rot] of arr || []) {
      if (!ITEMS[id]) continue;
      const spot = this.fits(id, col, row, layer, rot) ? { col, row, layer, rot } : null;
      this.add(id, cond, spot);
    }
  }
}
