// 2D collider spatial hash: circles and oriented boxes (in the XZ plane).
// Used by the truck (several probe circles), drones and NPCs.

export class Colliders {
  constructor(cell = 16) { this.cell = cell; this.map = new Map(); this.list = []; this._q = 0; }
  _key(i, j) { return (i + 2048) * 4096 + (j + 2048); }
  _bounds(c) {
    if (c.t === 'c') return [c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r];
    const ex = Math.abs(c.cos) * c.hw + Math.abs(c.sin) * c.hd, ez = Math.abs(c.sin) * c.hw + Math.abs(c.cos) * c.hd;
    return [c.x - ex, c.z - ez, c.x + ex, c.z + ez];
  }
  _insert(c) {
    const [x0, z0, x1, z1] = this._bounds(c);
    const C = this.cell;
    c._cells = [];
    for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) {
      const k = this._key(i, j);
      let arr = this.map.get(k);
      if (!arr) { arr = []; this.map.set(k, arr); }
      arr.push(c); c._cells.push(k);
    }
  }
  circle(x, z, r, tag = 'solid', data = null) { const c = { t: 'c', x, z, r, tag, data, on: true }; this._insert(c); this.list.push(c); return c; }
  // rot: three.js Y rotation of the box (local +Z -> (sin, cos))
  box(x, z, hw, hd, rot, tag = 'solid', data = null) {
    const c = { t: 'b', x, z, hw, hd, rot, cos: Math.cos(rot), sin: Math.sin(rot), tag, data, on: true };
    this._insert(c); this.list.push(c); return c;
  }
  remove(c) {
    if (!c || !c._cells) return;
    for (const k of c._cells) { const arr = this.map.get(k); if (arr) { const i = arr.indexOf(c); if (i >= 0) arr.splice(i, 1); } }
    c._cells = null; c.on = false;
  }
  // iterate colliders overlapping the circle; cb(c, nx, nz, depth)
  query(x, z, r, cb) {
    const C = this.cell;
    const q = ++this._q;
    for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) {
      const arr = this.map.get(this._key(i, j));
      if (!arr) continue;
      for (const c of arr) {
        if (c._q === q || !c.on) continue;
        c._q = q;
        const res = this.test(c, x, z, r);
        if (res) cb(c, res[0], res[1], res[2]);
      }
    }
  }
  test(c, x, z, r) {
    if (c.t === 'c') {
      const dx = x - c.x, dz = z - c.z, d2 = dx * dx + dz * dz, rr = c.r + r;
      if (d2 >= rr * rr) return null;
      const d = Math.sqrt(d2) || 1e-4;
      return [dx / d, dz / d, rr - d];
    }
    const dx = x - c.x, dz = z - c.z;
    // local coords: X axis (cos, -sin), Z axis (sin, cos)
    const lx = dx * c.cos - dz * c.sin, lz = dx * c.sin + dz * c.cos;
    const cx = Math.max(-c.hw, Math.min(c.hw, lx)), cz = Math.max(-c.hd, Math.min(c.hd, lz));
    let nlx, nlz, depth;
    if (cx === lx && cz === lz) {
      // inside: push out along the shallowest axis
      const px = c.hw - Math.abs(lx), pz = c.hd - Math.abs(lz);
      if (px < pz) { nlx = Math.sign(lx) || 1; nlz = 0; depth = px + r; } else { nlx = 0; nlz = Math.sign(lz) || 1; depth = pz + r; }
    } else {
      const ex = lx - cx, ez = lz - cz, d2 = ex * ex + ez * ez;
      if (d2 >= r * r) return null;
      const d = Math.sqrt(d2) || 1e-4;
      nlx = ex / d; nlz = ez / d; depth = r - d;
    }
    return [nlx * c.cos + nlz * c.sin, -nlx * c.sin + nlz * c.cos, depth];
  }
  // is a circle free of solid colliders?
  free(x, z, r) { let ok = true; this.query(x, z, r, () => { ok = false; }); return ok; }
}
