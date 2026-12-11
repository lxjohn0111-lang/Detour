// Vegetation and rocks. Trees/bushes are SDF-sculpted (trunk flows into
// branches, lumpy clustered canopies); rocks are faceted; grass are bent blades.
import * as THREE from 'three';
import { Sculpt, P, lumpy } from './sdf.js';
import { rockGeo, prep } from './geo.js';
import { RNG, noise3 } from '../core/util.js';

const cache = new Map();

export function treeGeometry(kind, seed = 1, q = 1) {
  const key = kind + ':' + seed + ':' + q;
  if (cache.has(key)) return cache.get(key);
  const rng = new RNG(seed * 31 + kind.length);
  const s = new Sculpt();
  const bark = '#6b4f3a', barkDark = '#55402f';
  let cell = 0.1;
  const leafPal = {
    round: ['#5f7a3a', '#6f8a42', '#56702f', '#7a9448'],
    tall: ['#4f6e34', '#5b7a3a', '#47632d'],
    wide: ['#6a7f3c', '#7c9048', '#5d7334'],
    autumn: ['#c99a3a', '#d9ae4a', '#b8872f', '#e0bc5a'],
    olive: ['#7d8a52', '#8e9a5e', '#6e7b48'],
  };
  if (kind === 'pine') {
    s.add(P.cone([0, 0, 0], [0, 6.5, 0], 0.22, 0.05), bark, { k: 0.05 });
    const tiers = 5;
    for (let i = 0; i < tiers; i++) {
      const y = 1.4 + i * 1.05, r = 1.7 - i * 0.3;
      const c = P.cone([0, y, 0], [0, y + 1.5, 0], r, 0.08);
      lumpy(c, 0.12, 2.2, seed + i);
      s.add(c, i % 2 ? '#3f5f45' : '#4a6b4d', { k: 0.15 });
    }
    // snow caps
    s.paint(P.custom([0, 4, 0], 5, (x, y, z) => 0.28 - noise3(x * 1.5, y * 3, z * 1.5) * 0.35 - ((y % 1.05) / 1.05) * 0.6 + 0.2), '#eef5f7', { soft: 0.0 });
    cell = 0.1;
  } else if (kind === 'dead') {
    s.add(P.cone([0, 0, 0], [0.1, 3.2, 0], 0.18, 0.08), barkDark, { k: 0.05 });
    const n = rng.int(4, 6);
    for (let i = 0; i < n; i++) {
      const a = rng.next() * Math.PI * 2, y0 = rng.range(1.4, 3.0), l = rng.range(0.9, 1.7);
      const end = [Math.cos(a) * l, y0 + l * rng.range(0.4, 0.9), Math.sin(a) * l];
      s.add(P.cone([0.05, y0, 0], end, 0.08, 0.03), barkDark, { k: 0.06 });
      const a2 = a + rng.range(-0.8, 0.8);
      s.add(P.cone(end, [end[0] + Math.cos(a2) * 0.5, end[1] + 0.45, end[2] + Math.sin(a2) * 0.5], 0.03, 0.015), barkDark, { k: 0.03 });
    }
    cell = 0.05;
  } else if (kind === 'bush') {
    const pal = ['#6a7f3c', '#7c9048', '#5d7334', '#8a9a4a'];
    const n = rng.int(4, 6);
    for (let i = 0; i < n; i++) {
      const a = rng.next() * Math.PI * 2, r = rng.range(0.2, 0.6);
      const sph = P.ellipsoid([Math.cos(a) * r, rng.range(0.35, 0.6), Math.sin(a) * r], [rng.range(0.45, 0.7), rng.range(0.38, 0.55), rng.range(0.45, 0.7)]);
      lumpy(sph, 0.08, 3.5, seed * 3 + i);
      s.add(sph, rng.pick(pal), { k: 0.18 });
    }
    s.sub(P.box([0, -0.5, 0], [3, 0.5, 3]), { k: 0.05 });
    cell = 0.06;
  } else {
    const pal = leafPal[kind] || leafPal.round;
    const tall = kind === 'tall', wide = kind === 'wide';
    const th = tall ? 3.6 : wide ? 2.2 : 2.6;
    const lean = [rng.range(-0.3, 0.3), 0, rng.range(-0.3, 0.3)];
    const top = [lean[0], th, lean[2]];
    s.add(P.cone([0, -0.2, 0], top, 0.24, 0.12), bark, { k: 0.1 });
    s.add(P.cone([0, -0.1, 0], [0, 0.3, 0], 0.36, 0.22), bark, { k: 0.15 }); // root flare
    const nb = wide ? 4 : 3;
    const blobs = [];
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * Math.PI * 2 + rng.next();
      const l = wide ? rng.range(1.4, 2.0) : rng.range(0.7, 1.2);
      const by = th * rng.range(0.55, 0.9);
      const end = [lean[0] * by / th + Math.cos(a) * l, by + l * (wide ? 0.45 : 0.9), lean[2] * by / th + Math.sin(a) * l];
      s.add(P.cone([lean[0] * by / th, by, lean[2] * by / th], end, 0.11, 0.06), bark, { k: 0.08 });
      blobs.push(end);
    }
    blobs.push([top[0], top[1] + 0.9, top[2]]);
    for (let i = 0; i < blobs.length; i++) {
      const b = blobs[i];
      const r = (wide ? 1.15 : 1.0) * rng.range(0.85, 1.2);
      const e = P.ellipsoid([b[0], b[1] + 0.3, b[2]], [r * (wide ? 1.35 : 1.05), r * (wide ? 0.7 : 0.9), r * (wide ? 1.35 : 1.05)]);
      lumpy(e, 0.16, 1.6, seed * 7 + i);
      s.add(e, rng.pick(pal), { k: 0.35 });
      // small satellite clumps for silhouette detail
      for (let j = 0; j < 2; j++) {
        const a = rng.next() * Math.PI * 2;
        const sc = P.sphere([b[0] + Math.cos(a) * r * 0.85, b[1] + rng.range(-0.1, 0.6), b[2] + Math.sin(a) * r * 0.85], r * 0.48);
        lumpy(sc, 0.1, 2.4, seed * 13 + i * 3 + j);
        s.add(sc, rng.pick(pal), { k: 0.25 });
      }
    }
    // sun-kissed tops
    const hl = new THREE.Color(pal[0]).lerp(new THREE.Color('#f2e29a'), 0.28);
    s.paint(P.custom([0, th + 1, 0], 5, (x, y, z) => (th + 1.15 - y) + noise3(x * 1.2, y * 1.2, z * 1.2) * 0.4), hl, { soft: 0.6 });
    cell = 0.11;
  }
  cell *= q;
  const geo = s.mesh({ cell, ao: 0.7, aoDist: Math.min(cell, 0.12) * 2.2, topLight: true });
  cache.set(key, geo);
  return geo;
}

export function rockMesh(seed = 1, color = '#8a7a66', squash = 0.65, detail = 1) {
  const g = rockGeo(1, detail, seed, squash);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const base = new THREE.Color(color);
  const rng = new RNG(seed);
  for (let t = 0; t < n; t += 3) {
    const f = 0.86 + rng.next() * 0.22;
    const ny = (g.attributes.normal.getY(t) + 1) * 0.5;
    const c = base.clone().multiplyScalar(f * (0.85 + ny * 0.25));
    for (let k = 0; k < 3; k++) { col[(t + k) * 3] = c.r; col[(t + k) * 3 + 1] = c.g; col[(t + k) * 3 + 2] = c.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return prep(g);
}

// Slab rock (angular monolith-like boulder seen half-buried in fields)
export function slabRock(seed = 1, color = '#5a5f5a') {
  const g = new THREE.BoxGeometry(1, 1, 1, 1, 1, 1).toNonIndexed();
  const pos = g.attributes.position;
  const rng = new RNG(seed);
  const off = {};
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i)},${pos.getY(i)},${pos.getZ(i)}`;
    if (!off[k]) off[k] = [rng.range(-0.18, 0.18), rng.range(-0.12, 0.12), rng.range(-0.18, 0.18)];
    pos.setXYZ(i, pos.getX(i) + off[k][0], pos.getY(i) + off[k][1], pos.getZ(i) + off[k][2]);
  }
  g.computeVertexNormals();
  const n = pos.count; const col = new Float32Array(n * 3); const base = new THREE.Color(color);
  for (let t = 0; t < n; t += 3) { const f = 0.85 + rng.next() * 0.25; for (let k = 0; k < 3; k++) { col[(t + k) * 3] = base.r * f; col[(t + k) * 3 + 1] = base.g * f; col[(t + k) * 3 + 2] = base.b * f; } }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return prep(g);
}

export function grassTuftGeometry(blades = 7, height = 0.7, colors = ['#b49a52', '#d9c070'], seed = 1) {
  const rng = new RNG(seed);
  const pos = [], col = [], idx = [];
  const c0 = new THREE.Color(colors[0]), c1 = new THREE.Color(colors[1]);
  for (let b = 0; b < blades; b++) {
    const a = rng.next() * Math.PI * 2;
    const h = height * rng.range(0.6, 1.15);
    const w = 0.035 * rng.range(0.7, 1.3);
    const lean = rng.range(0.1, 0.45);
    const ox = Math.cos(a) * rng.range(0, 0.12), oz = Math.sin(a) * rng.range(0, 0.12);
    const dx = Math.cos(a) * lean, dz = Math.sin(a) * lean;
    const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    const base = pos.length / 3;
    const segs = 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const bend = t * t;
      const cx = ox + dx * bend * h, cz = oz + dz * bend * h, cy = t * h;
      const ww = 1 - t * 0.92;
      pos.push(cx - px * ww, cy, cz - pz * ww, cx + px * ww, cy, cz + pz * ww);
      const c = c0.clone().lerp(c1, t).multiplyScalar(0.75 + 0.25 * t + rng.range(-0.05, 0.05));
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    for (let s = 0; s < segs; s++) {
      const i0 = base + s * 2;
      idx.push(i0, i0 + 1, i0 + 3, i0, i0 + 3, i0 + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // point normals upward-ish for soft lighting
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) { n.setXYZ(i, n.getX(i) * 0.3, 1, n.getZ(i) * 0.3); }
  n.needsUpdate = true;
  return g;
}

export function flowerGeometry(color = '#f2c14e') {
  const g = grassTuftGeometry(4, 0.35, ['#6a8a4a', '#8aaa5a'], 3);
  const head = new THREE.IcosahedronGeometry(0.05, 0);
  const pos = [...g.attributes.position.array], col = [...g.attributes.color.array], idx = [...g.index.array];
  const c = new THREE.Color(color);
  const hp = head.attributes.position;
  for (let k = 0; k < 3; k++) {
    const base = pos.length / 3;
    const ox = (k - 1) * 0.08, oz = (k % 2) * 0.06, oy = 0.32 + k * 0.03;
    for (let i = 0; i < hp.count; i++) { pos.push(hp.getX(i) + ox, hp.getY(i) + oy, hp.getZ(i) + oz); col.push(c.r, c.g, c.b); }
    for (let i = 0; i < hp.count; i++) idx.push(base + i);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  out.computeVertexNormals();
  return out;
}
