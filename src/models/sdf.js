// Signed-distance-field sculpting + surface-nets mesher.
// Lets us build cohesive, smoothly blended organic models (characters, cats,
// sculpted truck body) as ONE continuous surface, with baked AO, vertex colors
// and optional soft skinning weights.
import * as THREE from 'three';
import { clamp, noise3 } from '../core/util.js';

const _v = new THREE.Vector3();

function makeInvRot(rot) {
  // rot: [x,y,z] euler radians or null -> returns 3x3 inverse rotation as array
  if (!rot) return null;
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0] || 0, rot[1] || 0, rot[2] || 0, 'XYZ'));
  m.invert();
  const e = m.elements;
  return [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]];
}

// --- primitive distance functions in local space ---
function sdSphere(x, y, z, r) { return Math.sqrt(x * x + y * y + z * z) - r; }
function sdEllipsoid(x, y, z, rx, ry, rz) {
  const k0 = Math.sqrt((x / rx) ** 2 + (y / ry) ** 2 + (z / rz) ** 2);
  const k1 = Math.sqrt((x / (rx * rx)) ** 2 + (y / (ry * ry)) ** 2 + (z / (rz * rz)) ** 2);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
}
function sdBox(x, y, z, hx, hy, hz, r) {
  const qx = Math.abs(x) - hx + r, qy = Math.abs(y) - hy + r, qz = Math.abs(z) - hz + r;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
}
function sdCylY(x, y, z, h, r, rr) {
  // capped cylinder along Y, half height h, radius r, rounding rr
  const dx = Math.sqrt(x * x + z * z) - r + rr, dy = Math.abs(y) - h + rr;
  const ox = Math.max(dx, 0), oy = Math.max(dy, 0);
  return Math.min(Math.max(dx, dy), 0) + Math.sqrt(ox * ox + oy * oy) - rr;
}
function sdTorusY(x, y, z, R, r) { const q = Math.sqrt(x * x + z * z) - R; return Math.sqrt(q * q + y * y) - r; }
function sdRoundCone(px, py, pz, ax, ay, az, bx, by, bz, r1, r2) {
  // round cone between points a (r1) and b (r2)
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const l2 = bax * bax + bay * bay + baz * baz;
  if (l2 < 1e-10) return Math.sqrt((px - ax) ** 2 + (py - ay) ** 2 + (pz - az) ** 2) - Math.max(r1, r2);
  const rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const y = pax * bax + pay * bay + paz * baz;
  const z = y - l2;
  const xx = pax * l2 - bax * y, xy = pay * l2 - bay * y, xz = paz * l2 - baz * y;
  const x2 = xx * xx + xy * xy + xz * xz;
  const y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

// Build a primitive record. All prims expose d(x,y,z) in model space plus a bounding sphere.
export const P = {
  sphere(c, r, o = {}) { return prim({ type: 'sphere', c, r, ...o }, (x, y, z) => sdSphere(x - c[0], y - c[1], z - c[2], r), c, r); },
  ellipsoid(c, rad, o = {}) {
    const inv = makeInvRot(o.rot);
    return prim({ type: 'ell', ...o }, (x, y, z) => {
      let lx = x - c[0], ly = y - c[1], lz = z - c[2];
      if (inv) { const tx = inv[0] * lx + inv[1] * ly + inv[2] * lz, ty = inv[3] * lx + inv[4] * ly + inv[5] * lz, tz = inv[6] * lx + inv[7] * ly + inv[8] * lz; lx = tx; ly = ty; lz = tz; }
      return sdEllipsoid(lx, ly, lz, rad[0], rad[1], rad[2]);
    }, c, Math.max(rad[0], rad[1], rad[2]));
  },
  box(c, half, o = {}) {
    const inv = makeInvRot(o.rot); const r = o.r || 0;
    return prim({ type: 'box', ...o }, (x, y, z) => {
      let lx = x - c[0], ly = y - c[1], lz = z - c[2];
      if (inv) { const tx = inv[0] * lx + inv[1] * ly + inv[2] * lz, ty = inv[3] * lx + inv[4] * ly + inv[5] * lz, tz = inv[6] * lx + inv[7] * ly + inv[8] * lz; lx = tx; ly = ty; lz = tz; }
      return sdBox(lx, ly, lz, half[0], half[1], half[2], r);
    }, c, Math.sqrt(half[0] ** 2 + half[1] ** 2 + half[2] ** 2));
  },
  cyl(c, h, r, o = {}) {
    const inv = makeInvRot(o.rot); const rr = o.r || 0;
    return prim({ type: 'cyl', ...o }, (x, y, z) => {
      let lx = x - c[0], ly = y - c[1], lz = z - c[2];
      if (inv) { const tx = inv[0] * lx + inv[1] * ly + inv[2] * lz, ty = inv[3] * lx + inv[4] * ly + inv[5] * lz, tz = inv[6] * lx + inv[7] * ly + inv[8] * lz; lx = tx; ly = ty; lz = tz; }
      return sdCylY(lx, ly, lz, h, r, rr);
    }, c, Math.sqrt(h * h + r * r));
  },
  torus(c, R, r, o = {}) {
    const inv = makeInvRot(o.rot);
    return prim({ type: 'torus', ...o }, (x, y, z) => {
      let lx = x - c[0], ly = y - c[1], lz = z - c[2];
      if (inv) { const tx = inv[0] * lx + inv[1] * ly + inv[2] * lz, ty = inv[3] * lx + inv[4] * ly + inv[5] * lz, tz = inv[6] * lx + inv[7] * ly + inv[8] * lz; lx = tx; ly = ty; lz = tz; }
      return sdTorusY(lx, ly, lz, R, r);
    }, c, R + r);
  },
  // tapered capsule a->b
  cone(a, b, r1, r2, o = {}) {
    const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const half = Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2) / 2;
    return prim({ type: 'cone', a, b, ...o }, (x, y, z) => sdRoundCone(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], r1, r2), c, half + Math.max(r1, r2));
  },
  capsule(a, b, r, o = {}) { return P.cone(a, b, r, r, o); },
  // smooth chain of capsules through points with radii
  chain(points, radii, o = {}) {
    const parts = [];
    for (let i = 0; i < points.length - 1; i++) parts.push(P.cone(points[i], points[i + 1], radii[i], radii[i + 1], o));
    return parts;
  },
  custom(c, R, fn, o = {}) { return prim({ type: 'custom', ...o }, fn, c, R); },
};

function prim(meta, d, c, R) {
  return { ...meta, d, bc: [c[0], c[1], c[2]], br: R };
}

// Displace a primitive's distance with 3D noise for organic lumpiness.
export function lumpy(p, amp, freq, seed = 0) {
  const base = p.d;
  p.d = (x, y, z) => base(x, y, z) + amp * noise3(x * freq + seed, y * freq - seed * 0.7, z * freq + seed * 1.3);
  p.br += amp;
  return p;
}

// ------------------------------------------------------------------
// SDF scene: ordered ops. Each op: { op:'add'|'sub'|'paint'|'inter', prim, k, color, bone, cb }
export class Sculpt {
  constructor(markers = null) { this.ops = []; this.boneNames = []; this.markers = markers ? markers.map((m) => new THREE.Color(m).getHexString()) : null; }
  add(p, color, o = {}) { this._push('add', p, color, o); return this; }
  sub(p, o = {}) { this._push('sub', p, null, o); return this; }
  paint(p, color, o = {}) { this._push('paint', p, color, o); return this; }
  _push(op, p, color, o) {
    const list = Array.isArray(p) ? p : [p];
    const c = color ? new THREE.Color(color) : null;
    const zone = c && this.markers ? this.markers.indexOf(c.getHexString()) : -1;
    for (const pr of list) this.ops.push({ op, p: pr, k: o.k ?? 0.02, color: c, zone, bone: o.bone ?? -1, cb: o.cb ?? 0.006, soft: o.soft ?? 0 });
  }

  // Returns distance; fills out.color (THREE.Color) if out provided.
  eval(x, y, z, out) {
    let d = 1e9;
    let r = 0.5, g = 0.5, b = 0.5;
    const ops = this.ops;
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i];
      const p = o.p;
      const dx = x - p.bc[0], dy = y - p.bc[1], dz = z - p.bc[2];
      const lb = Math.sqrt(dx * dx + dy * dy + dz * dz) - p.br; // lower bound of prim distance
      if (o.op === 'add') {
        if (lb > d + o.k) continue;
        const pd = p.d(x, y, z);
        const k = o.k;
        if (k > 0) {
          const h = clamp(0.5 + 0.5 * (pd - d) / k, 0, 1); // h=1 -> keep current
          d = pd + (d - pd) * h - k * h * (1 - h);
        } else d = Math.min(d, pd);
        if (out && out.w && o.zone >= 0) {
          const cb = o.cb;
          const t = clamp(0.5 + 0.5 * (pd - (out._cd ?? 1e9)) / cb, 0, 1);
          const w = out.w;
          for (let q = 0; q < w.length; q++) w[q] *= t;
          w[o.zone] += 1 - t;
          out._cd = Math.min(out._cd ?? 1e9, pd);
        } else if (out && o.color) {
          // color: sharper blend than the shape blend
          const cb = o.cb;
          const t = clamp(0.5 + 0.5 * (pd - (out._cd ?? 1e9)) / cb, 0, 1);
          if (out._cd === undefined || pd < out._cd + cb) {
            r = o.color.r + (r - o.color.r) * t; g = o.color.g + (g - o.color.g) * t; b = o.color.b + (b - o.color.b) * t;
          }
          out._cd = Math.min(out._cd ?? 1e9, pd);
        }
      } else if (o.op === 'sub') {
        if (lb > o.k) continue;
        const pd = p.d(x, y, z);
        const k = o.k;
        if (k > 0) {
          const h = clamp(0.5 - 0.5 * (d + pd) / k, 0, 1);
          d = d + (-pd - d) * h + k * h * (1 - h);
        } else d = Math.max(d, -pd);
      } else if (o.op === 'inter') {
        const pd = p.d(x, y, z);
        d = Math.max(d, pd);
      } else if (o.op === 'paint') {
        if (!out || lb > o.soft) continue;
        const pd = p.d(x, y, z);
        if (out.w && o.zone >= 0) {
          const t = o.soft > 0 ? clamp(0.5 - pd / o.soft, 0, 1) : (pd < 0 ? 1 : 0);
          if (t > 0) { const w = out.w; for (let q = 0; q < w.length; q++) w[q] *= 1 - t; w[o.zone] += t; }
        } else if (o.soft > 0) {
          const t = clamp(0.5 - pd / o.soft, 0, 1);
          if (t > 0) { r += (o.color.r - r) * t; g += (o.color.g - g) * t; b += (o.color.b - b) * t; }
        } else if (pd < 0) { r = o.color.r; g = o.color.g; b = o.color.b; }
      }
    }
    if (out) { out.r = r; out.g = g; out.b = b; out._cd = undefined; }
    return d;
  }

  evalZones(x, y, z, w) {
    w.fill(0);
    const out = { w, r: 0, g: 0, b: 0 };
    this.eval(x, y, z, out);
    return w;
  }

  // distance per bone (min of raw prim distances for prims tagged with that bone)
  boneDistances(x, y, z, nb, outArr) {
    for (let i = 0; i < nb; i++) outArr[i] = 1e9;
    for (const o of this.ops) {
      if (o.op !== 'add' || o.bone < 0) continue;
      const pd = o.p.d(x, y, z);
      if (pd < outArr[o.bone]) outArr[o.bone] = pd;
    }
  }

  bounds(margin = 0.05) {
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (const o of this.ops) {
      if (o.op !== 'add') continue;
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a], o.p.bc[a] - o.p.br - o.k);
        max[a] = Math.max(max[a], o.p.bc[a] + o.p.br + o.k);
      }
    }
    for (let a = 0; a < 3; a++) { min[a] -= margin; max[a] += margin; }
    return { min, max };
  }

  // Surface-nets polygonization.
  mesh(opts = {}) {
    const cell = opts.cell ?? 0.02;
    const bb = opts.bounds ?? this.bounds(cell * 2);
    const nx = Math.ceil((bb.max[0] - bb.min[0]) / cell) + 1;
    const ny = Math.ceil((bb.max[1] - bb.min[1]) / cell) + 1;
    const nz = Math.ceil((bb.max[2] - bb.min[2]) / cell) + 1;
    const ox = bb.min[0], oy = bb.min[1], oz = bb.min[2];
    const N = nx * ny * nz;
    const field = new Float32Array(N);
    const idx = (i, j, k) => i + nx * (j + ny * k);

    // coarse pass for speed
    const C = 4;
    const cnx = Math.ceil(nx / C) + 1, cny = Math.ceil(ny / C) + 1, cnz = Math.ceil(nz / C) + 1;
    const coarse = new Float32Array(cnx * cny * cnz);
    for (let k = 0; k < cnz; k++) for (let j = 0; j < cny; j++) for (let i = 0; i < cnx; i++) {
      coarse[i + cnx * (j + cny * k)] = this.eval(ox + i * C * cell, oy + j * C * cell, oz + k * C * cell);
    }
    const thr = C * cell * 1.9;
    for (let k = 0; k < nz; k++) {
      const ck = Math.min(Math.floor(k / C), cnz - 2), fk = k / C - ck;
      for (let j = 0; j < ny; j++) {
        const cj = Math.min(Math.floor(j / C), cny - 2), fj = j / C - cj;
        for (let i = 0; i < nx; i++) {
          const ci = Math.min(Math.floor(i / C), cnx - 2), fi = i / C - ci;
          const c000 = coarse[ci + cnx * (cj + cny * ck)], c100 = coarse[ci + 1 + cnx * (cj + cny * ck)];
          const c010 = coarse[ci + cnx * (cj + 1 + cny * ck)], c110 = coarse[ci + 1 + cnx * (cj + 1 + cny * ck)];
          const c001 = coarse[ci + cnx * (cj + cny * (ck + 1))], c101 = coarse[ci + 1 + cnx * (cj + cny * (ck + 1))];
          const c011 = coarse[ci + cnx * (cj + 1 + cny * (ck + 1))], c111 = coarse[ci + 1 + cnx * (cj + 1 + cny * (ck + 1))];
          const x00 = c000 + (c100 - c000) * fi, x10 = c010 + (c110 - c010) * fi;
          const x01 = c001 + (c101 - c001) * fi, x11 = c011 + (c111 - c011) * fi;
          const y0 = x00 + (x10 - x00) * fj, y1 = x01 + (x11 - x01) * fj;
          const v = y0 + (y1 - y0) * fk;
          field[idx(i, j, k)] = Math.abs(v) > thr ? v : this.eval(ox + i * cell, oy + j * cell, oz + k * cell);
        }
      }
    }

    // vertices per cell
    const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
    const cidx = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
    const pos = [];
    const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const cornerOff = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    const cv = new Float32Array(8);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let mask = 0;
      for (let c = 0; c < 8; c++) {
        const o = cornerOff[c];
        cv[c] = field[idx(i + o[0], j + o[1], k + o[2])];
        if (cv[c] < 0) mask |= 1 << c;
      }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const [a, b] of edges) {
        const va = cv[a], vb = cv[b];
        if ((va < 0) === (vb < 0)) continue;
        const t = va / (va - vb);
        const oa = cornerOff[a], ob = cornerOff[b];
        sx += oa[0] + (ob[0] - oa[0]) * t; sy += oa[1] + (ob[1] - oa[1]) * t; sz += oa[2] + (ob[2] - oa[2]) * t; n++;
      }
      cellVert[cidx(i, j, k)] = pos.length / 3;
      pos.push(ox + (i + sx / n) * cell, oy + (j + sy / n) * cell, oz + (k + sz / n) * cell);
    }

    // faces
    const indices = [];
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const v0 = field[idx(i, j, k)];
      // x-edge
      if (i < nx - 1 && j > 0 && k > 0 && j < ny - 1 + 1 && k < nz) {
        const v1 = field[idx(i + 1, j, k)];
        if ((v0 < 0) !== (v1 < 0) && j <= ny - 1 && k <= nz - 1) {
          const a = cellVert[cidx(i, j - 1, k - 1)], b = cellVert[cidx(i, j, k - 1)], c = cellVert[cidx(i, j, k)], d = cellVert[cidx(i, j - 1, k)];
          if (j < ny - 1 && k < nz - 1 && a >= 0 && b >= 0 && c >= 0 && d >= 0) pushQuad(indices, a, b, c, d, v0 < 0);
        }
      }
      if (j < ny - 1 && i > 0 && k > 0 && i < nx - 1 && k < nz - 1) {
        const v1 = field[idx(i, j + 1, k)];
        if ((v0 < 0) !== (v1 < 0)) {
          const a = cellVert[cidx(i - 1, j, k - 1)], b = cellVert[cidx(i - 1, j, k)], c = cellVert[cidx(i, j, k)], d = cellVert[cidx(i, j, k - 1)];
          if (a >= 0 && b >= 0 && c >= 0 && d >= 0) pushQuad(indices, a, b, c, d, v0 < 0);
        }
      }
      if (k < nz - 1 && i > 0 && j > 0 && i < nx - 1 && j < ny - 1) {
        const v1 = field[idx(i, j, k + 1)];
        if ((v0 < 0) !== (v1 < 0)) {
          const a = cellVert[cidx(i - 1, j - 1, k)], b = cellVert[cidx(i, j - 1, k)], c = cellVert[cidx(i, j, k)], d = cellVert[cidx(i - 1, j, k)];
          if (a >= 0 && b >= 0 && c >= 0 && d >= 0) pushQuad(indices, a, b, c, d, v0 < 0);
        }
      }
    }

    // refine vertices onto surface, compute normals, colors, AO
    const vc = pos.length / 3;
    const position = new Float32Array(pos);
    const normal = new Float32Array(vc * 3);
    const color = new Float32Array(vc * 3);
    const col = new THREE.Color();
    const e = cell * 0.5;
    const aoStrength = opts.ao ?? 0.55;
    const keep = !!opts.keep;
    const baseArr = keep ? new Float32Array(vc * 3) : null;
    const nZ = this.markers ? this.markers.length : 0;
    const wArr = keep && nZ ? new Float32Array(vc * nZ) : null;
    const wTmp = nZ ? new Float32Array(nZ) : null;
    const aoArr = keep ? new Float32Array(vc) : null;
    const aoDist = opts.aoDist ?? cell * 3;
    for (let v = 0; v < vc; v++) {
      let x = position[v * 3], y = position[v * 3 + 1], z = position[v * 3 + 2];
      let nxv = 0, nyv = 0, nzv = 0;
      for (let it = 0; it < 2; it++) {
        const d = this.eval(x, y, z);
        nxv = this.eval(x + e, y, z) - this.eval(x - e, y, z);
        nyv = this.eval(x, y + e, z) - this.eval(x, y - e, z);
        nzv = this.eval(x, y, z + e) - this.eval(x, y, z - e);
        const l = Math.sqrt(nxv * nxv + nyv * nyv + nzv * nzv) || 1;
        nxv /= l; nyv /= l; nzv /= l;
        const step = clamp(d, -cell, cell);
        x -= nxv * step; y -= nyv * step; z -= nzv * step;
      }
      position[v * 3] = x; position[v * 3 + 1] = y; position[v * 3 + 2] = z;
      normal[v * 3] = nxv; normal[v * 3 + 1] = nyv; normal[v * 3 + 2] = nzv;
      this.eval(x - nxv * cell * 0.25, y - nyv * cell * 0.25, z - nzv * cell * 0.25, col);
      // AO: classic SDF occlusion
      let occ = 0, w = 0.5;
      for (let s = 1; s <= 4; s++) {
        const h = aoDist * s * s * 0.35;
        const dd = this.eval(x + nxv * h, y + nyv * h, z + nzv * h);
        occ += (h - Math.max(dd, 0)) * w / h;
        w *= 0.6;
      }
      const ao = 1 - clamp(occ, 0, 1) * aoStrength;
      const top = opts.topLight ? 0.92 + 0.08 * nyv : 1;
      if (keep) { baseArr[v * 3] = col.r; baseArr[v * 3 + 1] = col.g; baseArr[v * 3 + 2] = col.b; aoArr[v] = ao * top; }
      if (wArr) {
        this.evalZones(x - nxv * cell * 0.25, y - nyv * cell * 0.25, z - nzv * cell * 0.25, wTmp);
        let tot = 0; for (let q = 0; q < nZ; q++) tot += wTmp[q];
        for (let q = 0; q < nZ; q++) wArr[v * nZ + q] = tot > 0 ? wTmp[q] / tot : (q === 0 ? 1 : 0);
      }
      color[v * 3] = col.r * ao * top; color[v * 3 + 1] = col.g * ao * top; color[v * 3 + 2] = col.b * ao * top;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geo.setIndex(vc > 65535 ? new THREE.Uint32BufferAttribute(indices, 1) : new THREE.Uint16BufferAttribute(indices, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();

    if (opts.bones) this._skin(geo, opts.bones, opts.falloff ?? cell * 0.9);
    if (keep) { geo.userData.base = baseArr; geo.userData.ao = aoArr; if (wArr) { geo.userData.w = wArr; geo.userData.nz = nZ; } }
    return geo;
  }

  _skin(geo, nb, falloff) {
    const pos = geo.attributes.position.array;
    const vc = pos.length / 3;
    const si = new Uint16Array(vc * 4), sw = new Float32Array(vc * 4);
    const dist = new Float32Array(nb);
    const order = new Int32Array(nb);
    for (let v = 0; v < vc; v++) {
      this.boneDistances(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], nb, dist);
      let dmin = 1e9; for (let b = 0; b < nb; b++) if (dist[b] < dmin) dmin = dist[b];
      for (let b = 0; b < nb; b++) order[b] = b;
      const arr = Array.from(order).sort((a, b) => dist[a] - dist[b]).slice(0, 4);
      let tot = 0; const ws = [];
      for (const b of arr) { const w = dist[b] > 1e8 ? 0 : Math.exp(-(dist[b] - dmin) / falloff); ws.push(w); tot += w; }
      for (let q = 0; q < 4; q++) { si[v * 4 + q] = arr[q] ?? 0; sw[v * 4 + q] = tot > 0 ? (ws[q] ?? 0) / tot : (q === 0 ? 1 : 0); }
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  }
}

function pushQuad(ind, a, b, c, d, flip) {
  if (flip) ind.push(a, b, c, a, c, d);
  else ind.push(a, c, b, a, d, c);
}

// Utility: bake a geometry's vertex colors with a simple hemispherical darkening
export function tintGeometry(geo, color) {
  const n = geo.attributes.position.count;
  const c = new Float32Array(n * 3);
  const col = new THREE.Color(color);
  for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo;
}

// Recolour a kept SDF mesh: base colours are classified to the nearest marker
// colour and replaced with the palette colour (times baked AO).
export function recolorZones(geo, markers, palette, extra) {
  const base = geo.userData.base, ao = geo.userData.ao;
  if (!base) return;
  const col = geo.attributes.color.array;
  const pos = geo.attributes.position.array;
  const mk = markers.map((m) => new THREE.Color(m));
  const pal = palette.map((m) => new THREE.Color(m));
  const n = ao.length;
  if (geo.userData.w) {
    const W = geo.userData.w, nz = geo.userData.nz;
    for (let v = 0; v < n; v++) {
      let cr = 0, cg = 0, cb = 0, bestW = 0, best = 0;
      for (let q = 0; q < nz; q++) { const w = W[v * nz + q]; if (w > bestW) { bestW = w; best = q; } if (w > 0) { cr += pal[q].r * w; cg += pal[q].g * w; cb += pal[q].b * w; } }
      if (extra) { const o = extra(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], best); if (o) { cr = cr * (1 - o.t) + o.c.r * o.t; cg = cg * (1 - o.t) + o.c.g * o.t; cb = cb * (1 - o.t) + o.c.b * o.t; } }
      const f = ao[v];
      col[v * 3] = cr * f; col[v * 3 + 1] = cg * f; col[v * 3 + 2] = cb * f;
    }
    geo.attributes.color.needsUpdate = true;
    return;
  }
  for (let v = 0; v < n; v++) {
    const r = base[v * 3], g = base[v * 3 + 1], b = base[v * 3 + 2];
    let best = 0, bd = 1e9;
    for (let i = 0; i < mk.length; i++) { const d = (mk[i].r - r) ** 2 + (mk[i].g - g) ** 2 + (mk[i].b - b) ** 2; if (d < bd) { bd = d; best = i; } }
    let f = ao[v];
    let cr = pal[best].r, cg = pal[best].g, cb = pal[best].b;
    if (extra) { const o = extra(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], best); if (o) { cr = cr * (1 - o.t) + o.c.r * o.t; cg = cg * (1 - o.t) + o.c.g * o.t; cb = cb * (1 - o.t) + o.c.b * o.t; } }
    col[v * 3] = cr * f; col[v * 3 + 1] = cg * f; col[v * 3 + 2] = cb * f;
  }
  geo.attributes.color.needsUpdate = true;
}
