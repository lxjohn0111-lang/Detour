// Instanced scatter with distance LOD, per-instance frustum culling, distance
// fade (scale-in) and lazily generated buckets (grass is produced on demand).
import * as THREE from 'three';

const _frustum = new THREE.Frustum();
const _m = new THREE.Matrix4();
const _sph = new THREE.Sphere();

export class Scatter {
  constructor(scene, bucket = 40) {
    this.scene = scene;
    this.bucket = bucket;
    this.kinds = [];
    this.byId = new Map();
    this.buckets = new Map();
    this.generator = null;
    this.maxFar = 0;
    this._last = new THREE.Vector3(1e9, 0, 0);
    this._lastDir = new THREE.Vector3();
    this._timer = 0;
  }

  addKind(id, o) {
    const k = {
      id, index: this.kinds.length, near: o.near ?? 80, far: o.far ?? 0, fade: o.fade ?? 0, radius: o.radius ?? 3,
      noFrustumNear: o.noFrustumNear ?? true,
    };
    const mk = (geo, cap, shadow) => {
      const m = new THREE.InstancedMesh(geo, o.mat, cap);
      m.count = 0; m.frustumCulled = false; m.castShadow = !!shadow; m.receiveShadow = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (o.colored) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage); }
      this.scene.add(m);
      return m;
    };
    k.meshNear = mk(o.geo, o.cap ?? 2000, o.shadow);
    k.meshFar = o.geoFar && k.far > k.near ? mk(o.geoFar, o.capFar ?? 4000, o.shadowFar) : null;
    k.colored = !!o.colored;
    this.maxFar = Math.max(this.maxFar, k.far || k.near);
    this.kinds.push(k);
    this.byId.set(id, k);
    return k;
  }

  _key(bx, bz) { return (bx + 512) * 1024 + (bz + 512); }

  place(id, x, y, z, rot = 0, s = 1, color = null) {
    const k = this.byId.get(id);
    if (!k) return;
    const bx = Math.floor(x / this.bucket), bz = Math.floor(z / this.bucket);
    const key = this._key(bx, bz);
    let b = this.buckets.get(key);
    if (!b) { b = { items: [], gen: false }; this.buckets.set(key, b); }
    b.items.push({ k: k.index, x, y, z, c: Math.cos(rot), s: Math.sin(rot), sc: s, col: color });
  }

  update(dt, camera, focus) {
    this._timer -= dt;
    const pos = focus || camera.position;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const moved = pos.distanceToSquared(this._last) > 9 || dir.dot(this._lastDir) < 0.985;
    if (!moved && this._timer > 0) return;
    this._timer = 0.35;
    this._last.copy(pos); this._lastDir.copy(dir);
    camera.updateMatrixWorld();
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_m);
    const counts = this.kinds.map(() => [0, 0]);
    const B = this.bucket;
    const r = Math.ceil(this.maxFar / B) + 1;
    const cbx = Math.floor(pos.x / B), cbz = Math.floor(pos.z / B);
    const camX = camera.position.x, camZ = camera.position.z;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const bx = cbx + dx, bz = cbz + dz;
      const bcx = (bx + 0.5) * B, bcz = (bz + 0.5) * B;
      const bd = Math.hypot(bcx - pos.x, bcz - pos.z) - B * 0.75;
      if (bd > this.maxFar) continue;
      const key = this._key(bx, bz);
      let b = this.buckets.get(key);
      if (!b) { b = { items: [], gen: false }; this.buckets.set(key, b); }
      if (!b.gen && this.generator) { b.gen = true; this.generator(bx * B, bz * B, B, this); b = this.buckets.get(key); }
      // whole-bucket frustum reject for far content
      _sph.center.set(bcx, pos.y, bcz); _sph.radius = B * 0.75 + 40;
      const bucketVisible = _frustum.intersectsSphere(_sph);
      for (const it of b.items) {
        const k = this.kinds[it.k];
        const ddx = it.x - pos.x, ddz = it.z - pos.z;
        const d2 = ddx * ddx + ddz * ddz;
        const farD = k.far || k.near;
        if (d2 > farD * farD) continue;
        const d = Math.sqrt(d2);
        const isNear = d < k.near;
        if (!isNear || !k.noFrustumNear) {
          if (!bucketVisible) continue;
          _sph.center.set(it.x, it.y + k.radius * it.sc * 0.5, it.z); _sph.radius = k.radius * it.sc;
          if (!_frustum.intersectsSphere(_sph)) continue;
        }
        const mesh = isNear ? k.meshNear : k.meshFar;
        if (!mesh) continue;
        const ci = isNear ? 0 : 1;
        const n = counts[it.k][ci];
        if (n >= mesh.instanceMatrix.count) continue;
        let sc = it.sc;
        if (k.fade > 0) { const f = Math.min(1, (farD - d) / k.fade); sc *= f < 0 ? 0 : f; }
        const e = mesh.instanceMatrix.array, o = n * 16;
        e[o] = sc * it.c; e[o + 1] = 0; e[o + 2] = -sc * it.s; e[o + 3] = 0;
        e[o + 4] = 0; e[o + 5] = sc; e[o + 6] = 0; e[o + 7] = 0;
        e[o + 8] = sc * it.s; e[o + 9] = 0; e[o + 10] = sc * it.c; e[o + 11] = 0;
        e[o + 12] = it.x; e[o + 13] = it.y; e[o + 14] = it.z; e[o + 15] = 1;
        if (k.colored && it.col) { const ca = mesh.instanceColor.array; ca[n * 3] = it.col.r; ca[n * 3 + 1] = it.col.g; ca[n * 3 + 2] = it.col.b; }
        counts[it.k][ci] = n + 1;
      }
    }
    this.kinds.forEach((k, i) => {
      for (const [mesh, n] of [[k.meshNear, counts[i][0]], [k.meshFar, counts[i][1]]]) {
        if (!mesh) continue;
        mesh.count = n;
        mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) { mesh.instanceColor.clearUpdateRanges(); mesh.instanceColor.addUpdateRange(0, n * 3); mesh.instanceColor.needsUpdate = true; }
      }
    });
  }

  // remove items near a point (e.g. when something is built there)
  clearAround(x, z, r, filter = null) {
    const B = this.bucket;
    for (let bz = Math.floor((z - r) / B); bz <= Math.floor((z + r) / B); bz++) for (let bx = Math.floor((x - r) / B); bx <= Math.floor((x + r) / B); bx++) {
      const b = this.buckets.get(this._key(bx, bz));
      if (!b) continue;
      b.items = b.items.filter((it) => (filter && !filter(this.kinds[it.k].id)) || (it.x - x) ** 2 + (it.z - z) ** 2 > r * r);
    }
    this._timer = 0;
  }
}
