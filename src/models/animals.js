// Small sculpted birds for roadside events: chickens and a mischievous goose.
// Body and head are separate SDF meshes (smoothly blended necks) so they can
// bob and peck; legs swing while walking.
import * as THREE from 'three';
import { Sculpt, P } from './sdf.js';
import { painted } from '../render/materials.js';

const cache = {};
function birdParts(kind) {
  if (cache[kind]) return cache[kind];
  const goose = kind === 'goose';
  const white = goose ? '#f4f1ea' : '#f2e6cf', wing = goose ? '#dcd8cf' : '#d9b98a', beak = '#f0a030';
  const s = new Sculpt();
  s.add(P.ellipsoid([0, 0.32, 0], goose ? [0.2, 0.2, 0.33] : [0.17, 0.17, 0.22]), white, { k: 0.05 });
  s.add(P.ellipsoid([0, 0.42, -0.2], goose ? [0.1, 0.12, 0.12] : [0.08, 0.14, 0.08], { rot: [0.6, 0, 0] }), white, { k: 0.08 }); // tail
  for (const sx of [-1, 1]) s.add(P.ellipsoid([sx * (goose ? 0.17 : 0.14), 0.35, -0.02], [0.05, 0.12, goose ? 0.24 : 0.17], { rot: [0.2, 0, 0] }), wing, { k: 0.04 });
  // neck base flows into the body
  s.add(P.capsule([0, 0.4, goose ? 0.2 : 0.12], [0, goose ? 0.62 : 0.5, goose ? 0.26 : 0.16], goose ? 0.06 : 0.07), white, { k: 0.08 });
  const body = s.mesh({ cell: 0.016, ao: 0.6, aoDist: 0.04 });
  const h = new Sculpt();
  h.add(P.sphere([0, 0, 0], goose ? 0.075 : 0.085), white);
  h.add(P.capsule([0, -0.02, 0], [0, -0.14, -0.02], goose ? 0.05 : 0.055), white, { k: 0.04 });
  h.add(P.cone([0, -0.005, 0.06], [0, -0.02, goose ? 0.17 : 0.13], goose ? 0.035 : 0.03, 0.006), beak, { k: 0.01 });
  if (!goose) {
    for (let i = 0; i < 3; i++) h.add(P.sphere([0, 0.08 + (i === 1 ? 0.015 : 0), -0.03 + i * 0.03], 0.025), '#d9473a', { k: 0.02 }); // comb
    h.add(P.ellipsoid([0, -0.06, 0.05], [0.015, 0.03, 0.015]), '#d9473a', { k: 0.02 }); // wattle
  }
  for (const sx of [-1, 1]) h.add(P.sphere([sx * 0.05, 0.015, 0.035], 0.017), '#1a1a1a', { k: 0.0 });
  const head = h.mesh({ cell: 0.008, ao: 0.4, aoDist: 0.02 });
  cache[kind] = { body, head };
  return cache[kind];
}

export class Bird {
  constructor(kind = 'chicken') {
    const { body, head } = birdParts(kind);
    this.kind = kind;
    const mat = painted({ grunge: 0.06, roughness: 0.9 });
    this.root = new THREE.Group();
    this.bodyM = new THREE.Mesh(body, mat); this.bodyM.castShadow = true;
    this.root.add(this.bodyM);
    this.head = new THREE.Group();
    const goose = kind === 'goose';
    this.head.position.set(0, goose ? 0.72 : 0.6, goose ? 0.28 : 0.17);
    const hm = new THREE.Mesh(head, mat); hm.castShadow = true;
    this.head.add(hm);
    this.bodyM.add(this.head);
    const legMat = new THREE.MeshStandardMaterial({ color: 0xe0962e, roughness: 0.7 });
    this.legs = [];
    for (const sx of [-1, 1]) {
      const leg = new THREE.Group(); leg.position.set(sx * 0.06, 0.2, 0.02);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 5), legMat); m.position.y = -0.1; leg.add(m);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 0.07), legMat); foot.position.set(0, -0.2, 0.02); leg.add(foot);
      this.root.add(leg); this.legs.push(leg);
    }
    this.state = 'idle'; this.t = Math.random() * 10; this.speed = 0;
    this.carry = null;
  }
  update(dt) {
    this.t += dt;
    const walk = this.speed > 0.05;
    const f = walk ? 9 + this.speed * 2 : 0;
    for (let i = 0; i < 2; i++) this.legs[i].rotation.x = walk ? Math.sin(this.t * f + i * Math.PI) * 0.7 : 0;
    this.bodyM.position.y = walk ? Math.abs(Math.sin(this.t * f)) * 0.04 : 0;
    this.bodyM.rotation.z = walk ? Math.sin(this.t * f) * 0.08 : 0;
    // peck / look around
    if (!walk && this.state === 'idle') {
      const p = Math.max(0, Math.sin(this.t * 1.7) * 3 - 2);
      this.head.rotation.x = p * 0.9;
      this.head.rotation.y = Math.sin(this.t * 0.9) * 0.6;
    } else { this.head.rotation.x = Math.sin(this.t * f) * 0.15; this.head.rotation.y = 0; }
    if (this.state === 'honk') { this.head.rotation.x = -0.5; this.bodyM.rotation.x = -0.2; } else this.bodyM.rotation.x = 0;
  }
}
