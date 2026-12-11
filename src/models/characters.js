// Loveable little humans and cats, each sculpted as ONE smooth skinned mesh
// (SDF smooth-unions, so limbs flow into the body), with crisp face parts and
// procedural animation (idle, walk, wave, cheer, sit, drive).
import * as THREE from 'three';
import { Sculpt, P, recolorZones } from './sdf.js';
import { painted } from '../render/materials.js';
import { noise3, clamp, lerp } from '../core/util.js';

// zone markers for recolouring: skin, shirt, pants, shoes, hair, hat, accent, blush
const HZ = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', '#ff8000', '#80ff80'];

// Bones: 0 hips, 1 spine, 2 head, 3 lShoulder, 4 lElbow, 5 rShoulder, 6 rElbow, 7 lHip, 8 lKnee, 9 rHip, 10 rKnee
const BONE_POS = [
  [0, 0.48, 0], [0, 0.62, 0], [0, 0.78, 0],
  [0.12, 0.72, 0], [0.18, 0.57, 0.02], [-0.12, 0.72, 0], [-0.18, 0.57, 0.02],
  [0.065, 0.46, 0], [0.07, 0.27, 0.01], [-0.065, 0.46, 0], [-0.07, 0.27, 0.01],
];
const BONE_PARENT = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9];

const geoCache = new Map();

function humanSculpt(style) {
  const s = new Sculpt(HZ);
  const B = (b, k = 0.035) => ({ bone: b, k });
  // torso: soft bean
  s.add(P.ellipsoid([0, 0.555, 0.0], [0.13, 0.13, 0.105]), HZ[1], B(0, 0.04));
  s.add(P.ellipsoid([0, 0.66, 0.0], [0.125, 0.09, 0.1]), HZ[1], B(1, 0.06));
  // neck + head
  s.add(P.capsule([0, 0.72, 0], [0, 0.8, 0.005], 0.042), HZ[0], B(2, 0.04));
  s.add(P.ellipsoid([0, 0.93, 0.005], [0.165, 0.158, 0.155]), HZ[0], B(2, 0.05));
  s.add(P.sphere([0, 0.9, 0.158], 0.026), HZ[0], B(2, 0.025)); // nose
  for (const sx of [-1, 1]) s.add(P.ellipsoid([sx * 0.162, 0.925, 0.0], [0.028, 0.042, 0.022]), HZ[0], B(2, 0.02)); // ears
  // arms (upper -> shoulder bone, forearm+hand -> elbow bone)
  for (const sx of [-1, 1]) {
    const sb = sx > 0 ? 3 : 5, eb = sx > 0 ? 4 : 6;
    s.add(P.cone([sx * 0.115, 0.715, 0], [sx * 0.18, 0.57, 0.02], 0.043, 0.037), HZ[1], B(sb, 0.04));
    s.add(P.cone([sx * 0.18, 0.57, 0.02], [sx * 0.2, 0.445, 0.05], 0.036, 0.032), HZ[0], B(eb, 0.025));
    s.add(P.sphere([sx * 0.203, 0.415, 0.06], 0.043), HZ[0], B(eb, 0.025)); // hand
    s.add(P.capsule([sx * 0.19, 0.43, 0.08], [sx * 0.18, 0.43, 0.095], 0.016), HZ[0], B(eb, 0.015)); // thumb
  }
  // legs
  for (const sx of [-1, 1]) {
    const hb = sx > 0 ? 7 : 9, kb = sx > 0 ? 8 : 10;
    s.add(P.cone([sx * 0.065, 0.47, 0], [sx * 0.07, 0.27, 0.01], 0.058, 0.048), HZ[2], B(hb, 0.04));
    s.add(P.cone([sx * 0.07, 0.27, 0.01], [sx * 0.07, 0.1, 0.0], 0.046, 0.042), HZ[2], B(kb, 0.03));
    s.add(P.ellipsoid([sx * 0.072, 0.05, 0.035], [0.058, 0.048, 0.088]), HZ[3], B(kb, 0.025)); // shoe
  }
  // flatten shoe soles
  s.sub(P.box([0, -0.05, 0], [0.4, 0.05, 0.4]), { k: 0.01 });
  // clothing paint zones: shirt hem / sleeves, pants waist
  s.paint(P.box([0, 0.47, 0], [0.135, 0.035, 0.2]), HZ[2]);
  s.paint(P.box([0, 0.34, 0], [0.135, 0.13, 0.2]), HZ[2]);
  for (const sx of [-1, 1]) s.paint(P.sphere([sx * 0.2, 0.42, 0.06], 0.075), HZ[0]);
  // blush
  for (const sx of [-1, 1]) s.paint(P.sphere([sx * 0.095, 0.875, 0.13], 0.035), HZ[7], { soft: 0.025 });
  // belt / accent
  s.paint(P.box([0, 0.485, 0], [0.138, 0.012, 0.2]), HZ[6]);

  // ---- styles ----
  if (style === 'shorthair' || style === 'beard') {
    s.add(P.ellipsoid([0, 0.995, -0.035], [0.172, 0.12, 0.165]), HZ[4], B(2, 0.03));
    s.add(P.ellipsoid([0.02, 1.04, 0.08], [0.12, 0.06, 0.08], { rot: [0.3, 0, 0.2] }), HZ[4], B(2, 0.03)); // fringe tuft
    s.add(P.ellipsoid([0, 0.93, 0.005], [0.165, 0.158, 0.155]), HZ[0], B(2, 0.0)); // re-add face
    s.add(P.sphere([0, 0.9, 0.158], 0.026), HZ[0], B(2, 0.025));
  }
  if (style === 'beard') {
    s.add(P.ellipsoid([0, 0.84, 0.09], [0.13, 0.08, 0.08]), HZ[4], B(2, 0.04));
    s.add(P.ellipsoid([0, 0.875, 0.14], [0.07, 0.02, 0.03]), HZ[4], B(2, 0.02)); // moustache
  }
  if (style === 'bun') {
    s.add(P.ellipsoid([0, 0.975, -0.025], [0.175, 0.135, 0.17]), HZ[4], B(2, 0.03));
    s.add(P.sphere([0, 1.1, -0.08], 0.075), HZ[4], B(2, 0.04));
    s.add(P.ellipsoid([0, 0.87, -0.1], [0.14, 0.12, 0.08]), HZ[4], B(2, 0.04));
    s.add(P.ellipsoid([0, 0.93, 0.005], [0.165, 0.158, 0.155]), HZ[0], B(2, 0.0));
    s.add(P.sphere([0, 0.9, 0.158], 0.026), HZ[0], B(2, 0.025));
  }
  if (style === 'strawhat') {
    s.add(P.ellipsoid([0, 0.96, -0.03], [0.17, 0.11, 0.16]), HZ[4], B(2, 0.03));
    s.add(P.ellipsoid([0, 0.93, 0.005], [0.165, 0.158, 0.155]), HZ[0], B(2, 0.0));
    s.add(P.sphere([0, 0.9, 0.158], 0.026), HZ[0], B(2, 0.025));
    s.add(P.cyl([0, 1.04, 0], 0.012, 0.29, { r: 0.01 }), HZ[5], B(2, 0.02));
    s.add(P.cyl([0, 1.09, 0], 0.055, 0.15, { r: 0.04 }), HZ[5], B(2, 0.03));
    s.paint(P.cyl([0, 1.06, 0], 0.016, 0.16), HZ[6]);
  }
  if (style === 'cap') {
    s.add(P.ellipsoid([0, 1.0, -0.01], [0.172, 0.11, 0.168]), HZ[5], B(2, 0.02));
    s.add(P.box([0, 0.99, 0.19], [0.13, 0.012, 0.08], { r: 0.012, rot: [-0.15, 0, 0] }), HZ[5], B(2, 0.02));
    s.add(P.ellipsoid([0, 0.93, 0.005], [0.165, 0.158, 0.155]), HZ[0], B(2, 0.0));
    s.add(P.sphere([0, 0.9, 0.158], 0.026), HZ[0], B(2, 0.025));
    s.add(P.sphere([0, 1.105, 0], 0.02), HZ[6], B(2, 0.01));
  }
  if (style === 'beanie') {
    s.add(P.ellipsoid([0, 1.0, -0.01], [0.178, 0.13, 0.172]), HZ[5], B(2, 0.02));
    s.add(P.torus([0, 0.95, -0.005], 0.165, 0.025), HZ[6], B(2, 0.02));
    s.add(P.sphere([0, 1.14, -0.01], 0.045), HZ[6], B(2, 0.03));
    s.add(P.ellipsoid([0, 0.93, 0.005], [0.165, 0.158, 0.155]), HZ[0], B(2, 0.0));
    s.add(P.sphere([0, 0.9, 0.158], 0.026), HZ[0], B(2, 0.025));
  }
  if (style === 'overalls') {
    s.add(P.ellipsoid([0, 0.985, -0.02], [0.172, 0.115, 0.165]), HZ[4], B(2, 0.03));
    s.add(P.ellipsoid([0, 0.93, 0.005], [0.165, 0.158, 0.155]), HZ[0], B(2, 0.0));
    s.add(P.sphere([0, 0.9, 0.158], 0.026), HZ[0], B(2, 0.025));
    s.paint(P.box([0, 0.6, 0.04], [0.09, 0.09, 0.2]), HZ[2]);
    for (const sx of [-1, 1]) s.paint(P.box([sx * 0.065, 0.66, 0], [0.018, 0.08, 0.2]), HZ[2]);
    s.paint(P.box([0, 0.555, 0.05], [0.14, 0.06, 0.2]), HZ[2]);
  }
  // re-paint blush (face re-added)
  for (const sx of [-1, 1]) s.paint(P.sphere([sx * 0.095, 0.875, 0.13], 0.035), HZ[7], { soft: 0.025 });
  return s;
}

export const HUMAN_STYLES = ['shorthair', 'bun', 'strawhat', 'cap', 'beanie', 'beard', 'overalls'];

export function humanGeometry(style) {
  if (geoCache.has('h:' + style)) return geoCache.get('h:' + style);
  const s = humanSculpt(style);
  const geo = s.mesh({ cell: 0.0125, bones: BONE_POS.length, falloff: 0.018, keep: true, ao: 0.5, aoDist: 0.02 });
  geoCache.set('h:' + style, geo);
  return geo;
}

const SKIN = ['#f3c9a5', '#e6b089', '#c98d63', '#a8714c', '#7e5236', '#f7d7bd'];
const HAIR = ['#3a2a20', '#6b4426', '#b07a3c', '#e0c27a', '#2a2a2e', '#c4c0b8', '#a0442a'];
const SHIRT = ['#d9644a', '#5f8fb3', '#e6c05a', '#7aa36b', '#c77d9f', '#f0ead6', '#4c6e7a', '#e48a3c'];
const PANTS = ['#4a5a7a', '#6e5a44', '#3d4a3f', '#7a6a58', '#2f3640', '#8b5e3c'];
const SHOES = ['#3b2e26', '#5a3d2b', '#2a2a2a', '#7a2f2a'];
const HATS = ['#e3c47a', '#c44a3a', '#3f6e8c', '#5c8a4f', '#e8e0cc'];

export function randomLook(rng) {
  return {
    skin: rng.pick(SKIN), hair: rng.pick(HAIR), shirt: rng.pick(SHIRT), pants: rng.pick(PANTS), shoes: rng.pick(SHOES), hat: rng.pick(HATS), accent: rng.pick(['#3b2e26', '#f0d060', '#e05a4a', '#ffffff']),
  };
}

function makeSkeleton() {
  const bones = BONE_POS.map(() => new THREE.Bone());
  bones.forEach((b, i) => {
    const p = BONE_POS[i], par = BONE_PARENT[i];
    if (par < 0) b.position.set(p[0], p[1], p[2]);
    else { const q = BONE_POS[par]; b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); bones[par].add(b); }
  });
  return bones;
}

const faceMats = {
  eye: new THREE.MeshStandardMaterial({ color: 0x1b1714, roughness: 0.15, metalness: 0.0 }),
  shine: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  mouth: new THREE.MeshStandardMaterial({ color: 0x5a2a22, roughness: 0.6 }),
  brow: new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.8 }),
};
const faceGeo = {
  eye: new THREE.SphereGeometry(1, 12, 10),
  mouth: new THREE.TorusGeometry(0.03, 0.007, 6, 12, Math.PI * 0.8),
  brow: new THREE.CapsuleGeometry(0.006, 0.03, 3, 6),
};

export class Human {
  constructor(style, look, opts = {}) {
    const base = humanGeometry(style);
    const geo = base.clone();
    geo.userData = base.userData;
    recolorZones(geo, HZ, [look.skin, look.shirt, look.pants, look.shoes, look.hair, look.hat, look.accent, new THREE.Color(look.skin).lerp(new THREE.Color('#ff8a80'), 0.45).getStyle()]);
    this.bones = makeSkeleton();
    const mat = painted({ roughness: 0.75, grunge: 0.05, grungeScale: 6, wrap: 0.5 });
    this.mesh = new THREE.SkinnedMesh(geo, mat);
    this.mesh.add(this.bones[0]);
    this.mesh.bind(new THREE.Skeleton(this.bones));
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.root = new THREE.Group();
    this.root.add(this.mesh);
    // face parts on head bone (positions relative to head bone at y=0.78)
    const head = this.bones[2];
    const hy = 0.78;
    this.eyes = [];
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(faceGeo.eye, faceMats.eye);
      e.scale.set(0.021, 0.029, 0.012);
      e.position.set(sx * 0.058, 0.942 - hy, 0.148);
      e.rotation.y = sx * 0.35;
      head.add(e);
      const sh = new THREE.Mesh(faceGeo.eye, faceMats.shine);
      sh.scale.setScalar(0.0065);
      sh.position.set(sx * 0.058 + 0.007, 0.952 - hy, 0.158);
      head.add(sh);
      this.eyes.push(e, sh);
      const b = new THREE.Mesh(faceGeo.brow, new THREE.MeshStandardMaterial({ color: new THREE.Color(look.hair).multiplyScalar(0.8), roughness: 0.8 }));
      b.position.set(sx * 0.06, 0.985 - hy, 0.142);
      b.rotation.set(0.2, sx * 0.3, Math.PI / 2 + sx * 0.12);
      head.add(b);
      this.eyes.push(b);
    }
    this.mouth = new THREE.Mesh(faceGeo.mouth, faceMats.mouth);
    this.mouth.position.set(0, 0.862 - hy, 0.154);
    this.mouth.rotation.set(0.25, 0, Math.PI + Math.PI * 0.1);
    this.mouth.rotation.z = Math.PI * 1.1;
    head.add(this.mouth);
    this.t = Math.random() * 10;
    this.blink = 2 + Math.random() * 3;
    this.state = opts.state || 'idle';
    this.speed = 0;
    this.lookYaw = 0;
    this.scale = opts.scale || 1;
    this.root.scale.setScalar(this.scale);
  }

  // states: idle, walk, wave, cheer, sit, drive, talk
  update(dt) {
    this.t += dt;
    const t = this.t, b = this.bones;
    const st = this.state;
    for (const bn of b) bn.rotation.set(0, 0, 0);
    b[0].position.set(0, 0.48, 0);
    // blink
    this.blink -= dt;
    const blinking = this.blink < 0.12;
    if (this.blink < 0) this.blink = 2 + Math.random() * 4;
    for (let i = 0; i < this.eyes.length; i += 3) this.eyes[i].scale.y = blinking ? 0.004 : 0.029;
    const breath = Math.sin(t * 2.2) * 0.02;
    b[1].rotation.x = breath;
    b[2].rotation.y = this.lookYaw + Math.sin(t * 0.7) * 0.15;
    b[2].rotation.x = Math.sin(t * 0.9) * 0.05;
    b[3].rotation.z = 0.12; b[5].rotation.z = -0.12;
    if (st === 'walk' || st === 'run') {
      const f = st === 'run' ? 11 : 7.5, a = st === 'run' ? 0.8 : 0.55;
      const s = Math.sin(t * f);
      b[7].rotation.x = s * a; b[9].rotation.x = -s * a;
      b[8].rotation.x = Math.max(0, -Math.cos(t * f)) * a * 1.4; b[10].rotation.x = Math.max(0, Math.cos(t * f)) * a * 1.4;
      b[3].rotation.x = -s * a * 0.8; b[5].rotation.x = s * a * 0.8;
      b[4].rotation.x = -0.3; b[6].rotation.x = -0.3;
      b[0].position.y = 0.48 + Math.abs(Math.cos(t * f)) * 0.025;
      b[0].rotation.y = s * 0.08;
      b[1].rotation.x = 0.06;
    } else if (st === 'wave') {
      b[5].rotation.z = -2.5; b[5].rotation.x = -0.2;
      b[6].rotation.z = Math.sin(t * 9) * 0.45 - 0.2;
      b[2].rotation.z = Math.sin(t * 2) * 0.08;
    } else if (st === 'cheer') {
      const j = Math.abs(Math.sin(t * 6));
      b[0].position.y = 0.48 + j * 0.08;
      b[3].rotation.z = 2.6 + Math.sin(t * 12) * 0.2; b[5].rotation.z = -2.6 - Math.sin(t * 12) * 0.2;
      b[7].rotation.x = -j * 0.3; b[9].rotation.x = -j * 0.3; b[8].rotation.x = j * 0.6; b[10].rotation.x = j * 0.6;
    } else if (st === 'sit' || st === 'drive') {
      b[0].position.y = 0.42;
      b[7].rotation.x = -1.45; b[9].rotation.x = -1.45; b[8].rotation.x = 1.45; b[10].rotation.x = 1.45;
      if (st === 'drive') {
        b[3].rotation.x = -1.0; b[5].rotation.x = -1.0; b[4].rotation.x = -0.6; b[6].rotation.x = -0.6;
        b[3].rotation.z = 0.25 + Math.sin(t * 1.3) * 0.05; b[5].rotation.z = -0.25 + Math.sin(t * 1.3) * 0.05;
        b[2].rotation.y = this.lookYaw;
      } else { b[3].rotation.x = -0.3; b[5].rotation.x = -0.3; b[4].rotation.x = -0.8; b[6].rotation.x = -0.8; }
    } else if (st === 'talk') {
      b[5].rotation.x = -0.6 + Math.sin(t * 3) * 0.3; b[6].rotation.x = -0.8; b[5].rotation.z = -0.3;
      b[2].rotation.x = Math.sin(t * 5) * 0.08;
      this.mouth.scale.y = 1 + Math.abs(Math.sin(t * 12)) * 0.8;
    } else if (st === 'shrug') {
      b[3].rotation.z = 0.9; b[5].rotation.z = -0.9; b[4].rotation.y = -1.2; b[6].rotation.y = 1.2; b[4].rotation.x = -1.2; b[6].rotation.x = -1.2;
      b[2].rotation.z = 0.15;
    } else {
      // idle sway
      b[0].rotation.y = Math.sin(t * 0.5) * 0.05;
      b[3].rotation.x = Math.sin(t * 1.1) * 0.05; b[5].rotation.x = -Math.sin(t * 1.1) * 0.05;
    }
    if (st !== 'talk') this.mouth.scale.y = 1;
  }
}

// ======================================================================
// Cats
const CZ = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff'];
// zones: 0 base fur, 1 secondary (stripes/patches), 2 white, 3 pink (nose/ears inner), 4 dark points, 5 collar
// bones: 0 body, 1 chest, 2 head, 3 tail1, 4 tail2, 5 tail3, 6 FL, 7 FR, 8 BL, 9 BR
const CAT_BONES = [[0, 0.2, -0.05], [0, 0.22, 0.1], [0, 0.3, 0.17], [0, 0.24, -0.17], [0, 0.3, -0.27], [0, 0.4, -0.32], [0.06, 0.17, 0.12], [-0.06, 0.17, 0.12], [0.06, 0.17, -0.1], [-0.06, 0.17, -0.1]];
const CAT_PARENT = [-1, 0, 1, 0, 3, 4, 1, 1, 0, 0];

function catSculpt(pattern, fluffy) {
  const s = new Sculpt(CZ);
  const B = (b, k = 0.03) => ({ bone: b, k });
  const f = fluffy ? 1.18 : 1;
  s.add(P.ellipsoid([0, 0.2, -0.04], [0.085 * f, 0.08 * f, 0.15]), CZ[0], B(0, 0.04));
  s.add(P.ellipsoid([0, 0.215, 0.08], [0.08 * f, 0.085 * f, 0.08]), CZ[0], B(1, 0.05));
  // head
  s.add(P.ellipsoid([0, 0.32, 0.18], [0.085 * f, 0.075 * f, 0.07 * f]), CZ[0], B(2, 0.04));
  const fz = (f - 1) * 0.07;
  for (const sx of [-1, 1]) s.add(P.ellipsoid([sx * 0.04 * f, 0.3, 0.225 + fz], [0.04, 0.032, 0.03]), CZ[0], B(2, 0.02)); // cheeks
  s.add(P.ellipsoid([0, 0.296, 0.238 + fz], [0.028, 0.02, 0.02]), CZ[2], B(2, 0.015)); // muzzle
  // ears
  for (const sx of [-1, 1]) {
    s.add(P.cone([sx * 0.048, 0.36, 0.17], [sx * 0.062, 0.415, 0.165], 0.026, 0.006), CZ[0], B(2, 0.012));
    s.paint(P.cone([sx * 0.05, 0.37, 0.185], [sx * 0.06, 0.41, 0.18], 0.014, 0.003), CZ[3]);
  }
  // legs
  const legs = [[0.05, 0.12, 6], [-0.05, 0.12, 7], [0.055, -0.12, 8], [-0.055, -0.12, 9]];
  for (const [x, z, bn] of legs) {
    s.add(P.cone([x, 0.18, z], [x, 0.03, z + 0.01], 0.032, 0.024), CZ[0], B(bn, 0.03));
    s.add(P.ellipsoid([x, 0.022, z + 0.022], [0.026, 0.02, 0.033]), CZ[0], B(bn, 0.02));
  }
  s.sub(P.box([0, -0.05, 0], [0.4, 0.05, 0.5]), { k: 0.005 });
  // tail
  s.add(P.cone([0, 0.22, -0.16], [0, 0.27, -0.26], 0.026 * f, 0.023 * f), CZ[0], B(3, 0.02));
  s.add(P.cone([0, 0.27, -0.26], [0, 0.36, -0.31], 0.023 * f, 0.021 * f), CZ[0], B(4, 0.02));
  s.add(P.cone([0, 0.36, -0.31], [0, 0.45, -0.3], 0.021 * f, 0.018 * f), CZ[0], B(5, 0.02));
  // nose
  s.paint(P.sphere([0, 0.305, 0.257 + fz], 0.009), CZ[3]);
  // patterns
  if (pattern === 'tabby') {
    s.paint(P.custom([0, 0.25, 0], 0.5, (x, y, z) => Math.abs(Math.sin(z * 55 + noise3(x * 8, y * 8, z * 8) * 2.0)) - 0.35 + (0.2 - y) * 2.5), CZ[1]);
    s.paint(P.ellipsoid([0, 0.2, 0.12], [0.06, 0.06, 0.06]), CZ[2]);
  } else if (pattern === 'tuxedo' || pattern === 'socks') {
    s.paint(P.ellipsoid([0, 0.2, 0.15], [0.06, 0.09, 0.07]), CZ[2]);
    for (const [x, z] of legs) s.paint(P.box([x, 0.03, z + 0.02], [0.035, 0.04, 0.04]), CZ[2]);
    if (pattern === 'tuxedo') s.paint(P.ellipsoid([0, 0.28, 0.24], [0.04, 0.03, 0.03]), CZ[2]);
  } else if (pattern === 'calico') {
    s.paint(P.custom([0, 0.25, 0], 0.5, (x, y, z) => 0.12 - noise3(x * 9 + 1, y * 9, z * 9)), CZ[1]);
    s.paint(P.custom([0, 0.25, 0], 0.5, (x, y, z) => 0.38 - noise3(x * 8 - 5, y * 8 + 2, z * 8)), CZ[4]);
    s.paint(P.ellipsoid([0, 0.17, 0.05], [0.07, 0.05, 0.12]), CZ[2]);
  } else if (pattern === 'points') {
    s.paint(P.ellipsoid([0, 0.3, 0.24], [0.05, 0.045, 0.04]), CZ[4], { soft: 0.03 });
    for (const sx of [-1, 1]) s.paint(P.sphere([sx * 0.055, 0.4, 0.168], 0.035), CZ[4]);
    for (const [x, z] of legs) s.paint(P.box([x, 0.04, z + 0.02], [0.035, 0.06, 0.04]), CZ[4], { soft: 0.02 });
    s.paint(P.box([0, 0.35, -0.3], [0.05, 0.1, 0.05]), CZ[4], { soft: 0.04 });
  }
  if (pattern !== 'points') s.paint(P.sphere([0, 0.305, 0.257 + fz], 0.009), CZ[3]);
  return s;
}

export const CAT_DEFS = [
  { id: 'biscuit', name: 'Biscuit', pattern: 'tabby', fur: '#e59a4c', sec: '#b8652a', white: '#fbf1e2', bio: 'Orange, loud, believes the truck is hers.', perk: 'luck', eyes: '#7bc043' },
  { id: 'pixel', name: 'Pixel', pattern: 'socks', fur: '#2a2829', sec: '#2a2829', white: '#f5f1ea', bio: 'Black cat with white socks. Chews cables.', perk: 'scrap', eyes: '#e8c547' },
  { id: 'mochi', name: 'Mochi', pattern: 'plain', fur: '#f6f0e6', sec: '#f6f0e6', white: '#ffffff', bio: 'Soft, round, mostly asleep.', perk: 'fuel', eyes: '#6ab7d8' },
  { id: 'captain', name: 'Captain Whiskers', pattern: 'tabby', fur: '#9a9a96', sec: '#5d5d5a', white: '#ecebe6', bio: 'Rides on the roof. Salutes no one.', perk: 'speed', eyes: '#c8d04c' },
  { id: 'pumpkin', name: 'Pumpkin', pattern: 'calico', fur: '#f2ebe0', sec: '#d9822b', white: '#fffaf2', dark: '#3a302a', bio: 'Calico chaos agent.', perk: 'bolts', eyes: '#d79a2b' },
  { id: 'noodle', name: 'Noodle', pattern: 'points', fur: '#efe2cc', sec: '#efe2cc', white: '#f7efe2', dark: '#5a4436', bio: 'Siamese. Yells at drones.', perk: 'jammer', eyes: '#5fa8e8' },
  { id: 'sirfluff', name: 'Sir Fluff', pattern: 'plain', fur: '#b8b4ad', sec: '#b8b4ad', white: '#e6e3dc', bio: 'Enormous. Majestic. Sheds.', perk: 'armor', fluffy: true, eyes: '#e0a33a' },
  { id: 'toast', name: 'Toast', pattern: 'tabby', fur: '#e9cf9f', sec: '#c9a26b', white: '#fff6e6', bio: 'Warm, golden, slightly crispy.', perk: 'crane', eyes: '#8bbf4a' },
  { id: 'gizmo', name: 'Gizmo', pattern: 'tuxedo', fur: '#2e2d30', sec: '#2e2d30', white: '#f4f2ee', bio: 'Wears a tiny AI collar. Knows things.', perk: 'xp', eyes: '#3fe0c8', collar: true },
];

export function catGeometry(def) {
  const key = 'c:' + def.pattern + (def.fluffy ? 'f' : '');
  let base = geoCache.get(key);
  if (!base) {
    base = catSculpt(def.pattern, def.fluffy).mesh({ cell: 0.0075, bones: CAT_BONES.length, falloff: 0.012, keep: true, ao: 0.45, aoDist: 0.012 });
    geoCache.set(key, base);
  }
  const geo = base.clone();
  geo.userData = base.userData;
  recolorZones(geo, CZ, [def.fur, def.sec, def.white, '#f2a3a8', def.dark || '#4a3a30', '#3fe0c8']);
  return geo;
}

export class Cat {
  constructor(def) {
    this.def = def;
    const geo = catGeometry(def);
    this.bones = CAT_BONES.map(() => new THREE.Bone());
    this.bones.forEach((b, i) => {
      const p = CAT_BONES[i], par = CAT_PARENT[i];
      if (par < 0) b.position.set(p[0], p[1], p[2]);
      else { const q = CAT_BONES[par]; b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); this.bones[par].add(b); }
    });
    this.mesh = new THREE.SkinnedMesh(geo, painted({ roughness: 0.9, grunge: 0.06, grungeScale: 12, wrap: 0.6 }));
    this.mesh.add(this.bones[0]);
    this.mesh.bind(new THREE.Skeleton(this.bones));
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.root = new THREE.Group();
    this.root.add(this.mesh);
    const head = this.bones[2];
    const hp = CAT_BONES[2];
    const irisMat = new THREE.MeshStandardMaterial({ color: def.eyes, roughness: 0.2, emissive: def.eyes, emissiveIntensity: 0.15 });
    const ff = def.fluffy ? 1.18 : 1;
    const ez = (ff - 1) * 0.07, ex = (ff - 1) * 0.06;
    this.eyes = [];
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(faceGeo.eye, irisMat);
      e.scale.set(0.019, 0.021, 0.01);
      e.position.set(sx * (0.034 + ex) - hp[0], 0.328 - hp[1], 0.236 + ez - hp[2]);
      e.rotation.y = sx * 0.45;
      head.add(e);
      const pu = new THREE.Mesh(faceGeo.eye, faceMats.eye);
      pu.scale.set(0.006, 0.017, 0.006);
      pu.position.set(sx * (0.036 + ex) - hp[0], 0.328 - hp[1], 0.243 + ez - hp[2]);
      head.add(pu);
      const sh = new THREE.Mesh(faceGeo.eye, faceMats.shine);
      sh.scale.setScalar(0.0045);
      sh.position.set(sx * (0.036 + ex) + 0.006 - hp[0], 0.334 - hp[1], 0.247 + ez - hp[2]);
      head.add(sh);
      this.eyes.push(e, pu, sh);
    }
    if (def.collar) {
      const c = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.01, 6, 16), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.5 }));
      c.rotation.x = Math.PI / 2 - 0.4; c.position.set(0, 0.27 - CAT_BONES[1][1], 0.15 - CAT_BONES[1][2]);
      this.bones[1].add(c);
      const tag = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#3fe0c8').multiplyScalar(2.5), toneMapped: false }));
      tag.position.set(0, 0.245 - CAT_BONES[1][1], 0.19 - CAT_BONES[1][2]);
      this.bones[1].add(tag);
    }
    this.t = Math.random() * 10;
    this.blink = 3;
    this.state = 'sit';
    this.root.scale.setScalar(def.fluffy ? 1.25 : 1.1);
  }
  // states: sit, loaf, walk, stand, sleep
  update(dt) {
    this.t += dt;
    const t = this.t, b = this.bones, st = this.state;
    for (const bn of b) bn.rotation.set(0, 0, 0);
    b[0].position.set(CAT_BONES[0][0], CAT_BONES[0][1], CAT_BONES[0][2]);
    this.blink -= dt;
    const blink = this.blink < 0.15 || st === 'sleep';
    if (this.blink < 0) this.blink = 2.5 + Math.random() * 5;
    for (let i = 0; i < this.eyes.length; i += 3) { this.eyes[i].scale.y = blink ? 0.003 : 0.021; this.eyes[i + 1].visible = !blink; this.eyes[i + 2].visible = !blink; }
    // tail wag
    const wag = Math.sin(t * 2.3);
    b[3].rotation.y = wag * 0.25; b[4].rotation.y = wag * 0.35; b[5].rotation.y = wag * 0.45;
    b[4].rotation.x = Math.sin(t * 1.7) * 0.15;
    b[2].rotation.y = Math.sin(t * 0.6) * 0.3;
    b[2].rotation.z = Math.sin(t * 0.43) * 0.12;
    if (st === 'sit') {
      b[0].rotation.x = -0.65; b[0].position.y = 0.17; b[0].position.z = -0.02;
      b[2].rotation.x = 0.55;
      b[6].rotation.x = 0.62; b[7].rotation.x = 0.62;
      b[8].rotation.x = -0.9; b[9].rotation.x = -0.9;
      b[3].rotation.x = 1.0; b[4].rotation.x = 0.6;
    } else if (st === 'loaf' || st === 'sleep') {
      b[0].position.y = 0.09;
      b[6].rotation.x = -1.3; b[7].rotation.x = -1.3; b[8].rotation.x = -1.25; b[9].rotation.x = -1.25;
      b[3].rotation.x = 1.2; b[3].rotation.y = 1.0; b[4].rotation.y = 0.9;
      if (st === 'sleep') { b[2].rotation.x = 0.4; b[2].rotation.y = 0.5; }
      b[0].scale.setScalar(1 + Math.sin(t * 1.5) * 0.01);
    } else if (st === 'walk') {
      const s = Math.sin(t * 9);
      b[6].rotation.x = s * 0.5; b[9].rotation.x = s * 0.5; b[7].rotation.x = -s * 0.5; b[8].rotation.x = -s * 0.5;
      b[0].position.y = CAT_BONES[0][1] + Math.abs(Math.cos(t * 9)) * 0.01;
      b[3].rotation.x = -0.5;
    }
  }
}
