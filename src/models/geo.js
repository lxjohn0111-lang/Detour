// Geometry building helpers: colour-baked parts merged per material.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { painted, glow } from '../render/materials.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

export function prep(geo) {
  // normalise attributes so geometries can be merged
  let g = geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.index) {
    const n = g.attributes.position.count;
    const idx = new (n > 65535 ? Uint32Array : Uint16Array)(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  return g;
}

export function colorize(geo, color, jitter = 0, rng = Math.random, shadeY = 0) {
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  const c = new THREE.Color(color);
  const pos = geo.attributes.position;
  let ymin = 0, ymax = 1;
  if (shadeY) { geo.computeBoundingBox(); ymin = geo.boundingBox.min.y; ymax = geo.boundingBox.max.y; }
  const j = jitter ? 1 + (rng() - 0.5) * jitter : 1;
  for (let i = 0; i < n; i++) {
    let f = j;
    if (shadeY) f *= 1 - shadeY + shadeY * ((pos.getY(i) - ymin) / (ymax - ymin + 1e-6));
    arr[i * 3] = c.r * f; arr[i * 3 + 1] = c.g * f; arr[i * 3 + 2] = c.b * f;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

export function xform(geo, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  _e.set(rot[0] || 0, rot[1] || 0, rot[2] || 0, 'XYZ');
  _q.setFromEuler(_e);
  _s.set(scale[0] ?? 1, scale[1] ?? 1, scale[2] ?? 1);
  _p.set(pos[0] || 0, pos[1] || 0, pos[2] || 0);
  _m.compose(_p, _q, _s);
  geo.applyMatrix4(_m);
  return geo;
}

export class GB {
  constructor() { this.lists = new Map(); }
  add(geo, color, o = {}) {
    const g = prep(geo.clone ? geo.clone() : geo);
    if (color !== null && color !== undefined) colorize(g, color, o.jitter || 0, o.rng || Math.random, o.shadeY || 0);
    else if (!g.attributes.color) colorize(g, '#ffffff');
    xform(g, o.p, o.r, o.s);
    if (o.m) g.applyMatrix4(o.m);
    const key = o.mat || 'std';
    if (!this.lists.has(key)) this.lists.set(key, []);
    this.lists.get(key).push(g);
    return g;
  }
  merged(key) {
    const list = this.lists.get(key);
    if (!list || !list.length) return null;
    const g = mergeGeometries(list, false);
    g.computeBoundingSphere();
    return g;
  }
  build(o = {}) {
    const group = new THREE.Group();
    for (const [key] of this.lists) {
      const g = this.merged(key);
      if (!g) continue;
      const mesh = new THREE.Mesh(g, matFor(key));
      mesh.castShadow = o.cast ?? true;
      mesh.receiveShadow = o.receive ?? true;
      mesh.name = key;
      group.add(mesh);
    }
    return group;
  }
}

export function matFor(key) {
  if (key.startsWith('glow:')) return glow(key.slice(5), 2.2);
  switch (key) {
    case 'metal': return painted({ roughness: 0.42, metalness: 0.55, grunge: 0.22 });
    case 'chrome': return painted({ roughness: 0.25, metalness: 0.85, grunge: 0.12 });
    case 'glass': return painted({ roughness: 0.12, metalness: 0.3, grunge: 0.03 });
    case 'rubber': return painted({ roughness: 0.96, grunge: 0.1 });
    case 'foliage': return painted({ wind: 0.035, grunge: 0.18, grungeScale: 2.2, wrap: 0.6 });
    case 'flat': return painted({ flat: true, grunge: 0.16, grungeScale: 0.9 });
    case 'wood': return painted({ roughness: 0.9, grunge: 0.28, grungeScale: 3.0 });
    case 'emissiveRed': return glow('#ff3b2f', 3);
    default: return painted({});
  }
}

// ---- shape helpers ----
export let RBOX_SEG = 2;
export function setRboxSeg(n) { RBOX_SEG = n; }
export const rbox = (w, h, d, r = 0.04, seg = RBOX_SEG) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt, rb, h, seg = 16, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
export const sphere = (r, ws = 12, hs = 8) => new THREE.SphereGeometry(r, ws, hs);
export const torus = (R, r, rs = 8, ts = 20, arc = Math.PI * 2) => new THREE.TorusGeometry(R, r, rs, ts, arc);
export const cone = (r, h, seg = 12) => new THREE.ConeGeometry(r, h, seg);
export function lathe(pts, seg = 20) {
  return new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg);
}
export function tube(points, r, seg = 24, rseg = 8, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), closed);
  return new THREE.TubeGeometry(curve, seg, r, rseg, closed);
}
export function extrude(shapePts, depth, bevel = 0.02, bevelSeg = 2, curveSeg = 8) {
  const s = new THREE.Shape();
  shapePts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: bevelSeg, curveSegments: curveSeg });
  g.translate(0, 0, -depth / 2);
  return g;
}
export function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
export function extrudeShape(shape, depth, bevel = 0.02, bevelSeg = 2, curveSeg = 8) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: bevelSeg, curveSegments: curveSeg });
  g.translate(0, 0, -depth / 2);
  return g;
}

// Faceted low-poly rock (displaced icosahedron, flat-shaded)
export function rockGeo(r, detail = 1, seed = 1, squash = 0.7) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const pos = g.attributes.position;
  const rnd = (i) => { const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453; return x - Math.floor(x); };
  const map = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    if (!map.has(key)) map.set(key, 0.78 + rnd(map.size + 1) * 0.42);
    const f = map.get(key);
    pos.setXYZ(i, pos.getX(i) * f, pos.getY(i) * f * squash, pos.getZ(i) * f);
  }
  const ng = g.index ? g.toNonIndexed() : g;
  ng.computeVertexNormals();
  return ng;
}

export function wheelGeos(radius = 0.42, width = 0.3, knobby = true) {
  // tyre: lathe profile around Y then rotated so axle = X
  const r0 = radius * 0.62, w = width / 2;
  const prof = [
    [r0, -w * 0.9], [radius * 0.86, -w], [radius * 0.96, -w * 0.92], [radius, -w * 0.6], [radius, w * 0.6], [radius * 0.96, w * 0.92], [radius * 0.86, w], [r0, w * 0.9],
  ];
  const tyre = lathe(prof, 28);
  tyre.rotateZ(Math.PI / 2);
  const parts = [prep(tyre)];
  if (knobby) {
    const lugs = 16;
    for (let i = 0; i < lugs; i++) {
      for (const side of [-1, 1]) {
        const a = (i + (side > 0 ? 0.5 : 0)) / lugs * Math.PI * 2;
        const lg = rbox(width * 0.46, radius * 0.12, radius * 0.2, 0.02, 1);
        const m = new THREE.Matrix4().makeRotationX(a);
        lg.translate(side * width * 0.24, radius * 0.99, 0);
        lg.applyMatrix4(m);
        parts.push(prep(lg));
      }
    }
  }
  const tyreG = mergeGeometries(parts.map((p) => { const q = p.clone(); for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q; }));
  // rim: dish with hub and lug nuts
  const rimProf = [[0.0, w * 0.55], [r0 * 0.35, w * 0.6], [r0 * 0.45, w * 0.35], [r0 * 0.85, w * 0.3], [r0 * 1.0, w * 0.55], [r0 * 1.04, w * 0.7], [r0 * 1.02, -w * 0.6], [r0 * 0.9, -w * 0.4]];
  const rim = lathe(rimProf, 22);
  rim.rotateZ(-Math.PI / 2);
  const rimParts = [prep(rim)];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    const nut = cyl(0.025, 0.025, 0.04, 6);
    nut.rotateZ(Math.PI / 2);
    nut.translate(w * 0.62, Math.cos(a) * r0 * 0.25, Math.sin(a) * r0 * 0.25);
    rimParts.push(prep(nut));
  }
  const rimG = mergeGeometries(rimParts.map((p) => { const q = p.clone(); for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q; }));
  return { tyre: tyreG, rim: rimG };
}
