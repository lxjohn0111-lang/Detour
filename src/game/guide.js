// Wordless guidance: a chunky arrow floating over the truck that always points
// at the current goal, plus a beacon at the goal itself (light pillar, ground
// ring and a bouncing arrow). Together they answer "where do I go?" without text.
import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../core/util.js';

const ORANGE = new THREE.Color('#ff8a2a');
const RIM = new THREE.Color('#5a2a0c');
const UP = new THREE.Vector3(0, 1, 0);

// flat arrow outline in the XY plane, tip towards +Y; m grows it for the outline shell
function arrowShape(m = 0) {
  const s = new THREE.Shape();
  s.moveTo(0, 0.85 + m * 1.9);
  s.lineTo(0.64 + m * 1.6, 0.05 - m);
  s.lineTo(0.25 + m, 0.05 - m);
  s.lineTo(0.25 + m, -0.75 - m);
  s.lineTo(-0.25 - m, -0.75 - m);
  s.lineTo(-0.25 - m, 0.05 - m);
  s.lineTo(-0.64 - m * 1.6, 0.05 - m);
  s.closePath();
  return s;
}

function arrowMesh(fill, rim) {
  const g = new THREE.Group();
  const body = new THREE.ExtrudeGeometry(arrowShape(0), { depth: 0.22, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
  body.translate(0, 0, -0.11);
  // outline: a slightly bigger but thinner slab, so the fill's faces sit in front of it
  const shell = new THREE.ExtrudeGeometry(arrowShape(0.1), { depth: 0.16, bevelEnabled: false });
  shell.translate(0, 0, -0.08);
  const a = new THREE.Mesh(body, fill), b = new THREE.Mesh(shell, rim);
  a.renderOrder = 6; b.renderOrder = 5;
  g.add(b, a);
  return g;
}

const PILLAR_VERT = `varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const PILLAR_FRAG = `uniform vec3 uColor; uniform float uAlpha; varying float vY;
void main(){ float a = pow(1.0 - vY, 2.2) * uAlpha; gl_FragColor = vec4(uColor * 1.6, a); }`;

export class Guide {
  constructor(g) {
    this.g = g;
    const fill = new THREE.MeshStandardMaterial({ color: ORANGE, emissive: ORANGE, emissiveIntensity: 0.45, roughness: 0.45, metalness: 0, fog: false });
    const rim = new THREE.MeshBasicMaterial({ color: RIM, fog: false });
    this.fill = fill;
    // arrow over the truck
    this.arrow = arrowMesh(fill, rim);
    this.arrow.scale.setScalar(0.001);
    g.scene.add(this.arrow);
    // beacon at the goal
    this.beacon = new THREE.Group();
    this.chev = arrowMesh(fill, rim);
    this.chev.rotation.x = Math.PI;               // tip down
    this.chevHold = new THREE.Group(); this.chevHold.add(this.chev);
    this.beacon.add(this.chevHold);
    this.ringMat = new THREE.MeshBasicMaterial({ color: ORANGE, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring2 = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), this.ringMat);
    this.ring2.rotation.x = -Math.PI / 2;
    this.beacon.add(this.ring, this.ring2);
    this.pillarU = { uColor: { value: ORANGE.clone() }, uAlpha: { value: 0.4 } };
    this.pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 46, 16, 1, true),
      new THREE.ShaderMaterial({ uniforms: this.pillarU, vertexShader: PILLAR_VERT, fragmentShader: PILLAR_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    this.pillar.position.y = 23;
    this.beacon.add(this.pillar);
    this.beacon.visible = false;
    g.scene.add(this.beacon);
    this.show = 0; this.t = 0;
    this._tmp = new THREE.Vector3(); this._n = new THREE.Vector3(); this._d = new THREE.Vector3();
    this._x = new THREE.Vector3(); this._m = new THREE.Matrix4();
  }

  update(dt, hidden) {
    const g = this.g, v = g.vehicle;
    this.t += dt;
    const goal = hidden ? null : g.guideTarget();
    const root = v.rootPos(this._tmp);
    let dist = 0;
    if (goal) dist = Math.hypot(goal.x - root.x, goal.z - root.z);
    // ---------------------------------------------------------- arrow over truck
    const want = goal && dist > 16 ? 1 : 0;
    this.show = damp(this.show, want, want ? 5 : 9, dt);
    const a = this.arrow;
    a.visible = this.show > 0.02;
    if (a.visible && goal) {
      const cam = g.camera.position;
      a.position.set(root.x, root.y + 3.4 + Math.sin(this.t * 3.2) * 0.1, root.z);
      // face plane leans towards the camera so the arrow always reads, tip points at the goal
      const toCam = this._n.set(cam.x - a.position.x, cam.y - a.position.y, cam.z - a.position.z).normalize();
      const n = toCam.lerp(UP, 0.5).normalize();
      const d = this._d.set(goal.x - root.x, 0, goal.z - root.z).normalize();
      d.addScaledVector(n, -d.dot(n)).normalize();
      if (!this._dir) this._dir = d.clone(); else this._dir.lerp(d, 1 - Math.exp(-8 * dt)).normalize();
      const y = this._dir, z = n, x = this._x.crossVectors(y, z).normalize();
      this._m.makeBasis(x, y, z);
      a.quaternion.setFromRotationMatrix(this._m);
      const pulse = 1 + Math.sin(this.t * 6) * 0.04;
      a.scale.setScalar(this.show * 0.95 * pulse);
    }
    // ---------------------------------------------------------- beacon at goal
    const b = this.beacon;
    b.visible = !!goal;
    if (!goal) return;
    const small = goal.kind === 'item';
    const gy = g.terrain.groundAt(goal.x, goal.z);
    b.position.set(goal.x, gy, goal.z);
    const r = small ? 1.6 : 5;
    const k = (this.t * 0.8) % 1;
    this.ring.scale.setScalar(r);
    this.ring2.scale.setScalar(r * (0.4 + k * 0.9));
    this.ringMat.opacity = 0.5;
    this.ring.position.y = this.ring2.position.y = 0.18;
    this.chevHold.position.y = (small ? 2.4 : 5.2) + Math.abs(Math.sin(this.t * 3.4)) * 0.8;
    this.chevHold.rotation.y += dt * 1.8;
    this.chevHold.scale.setScalar(small ? 0.9 : 1.6);
    this.pillarU.uAlpha.value = 0.42 * smoothstep(18, 70, dist);
    this.pillar.visible = this.pillarU.uAlpha.value > 0.01;
    this.pillar.scale.set(small ? 0.7 : 1.2, 1, small ? 0.7 : 1.2);
    // keep it readable at night
    this.fill.emissiveIntensity = 0.45 + (g.atm.night || 0) * 0.8;
  }
}
