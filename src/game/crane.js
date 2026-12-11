// Crane controller: 2-bone IK with a telescoping upper boom, keyframed grab /
// store / unload sequences, magnetic pull for upgraded reach, claw and item
// hand-off between the world and the truck bed.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, damp, dampAngle, wrapAngle } from '../core/util.js';
import { ITEMS } from './data.js';
import { itemModel } from '../models/props.js';
import { bedScale } from './inventory.js';

const SHOULDER_Y = 0.30;
const CLAW = 0.36;
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class CraneCtl {
  constructor(truck, vehicle) {
    this.truck = truck; this.crane = truck.crane; this.v = vehicle;
    this.state = 'idle';
    this.t = 0; this.keys = []; this.held = null; this.cb = null;
    this.level = 0;
    this.yaw = 0; this.a1 = -0.35; this.a2 = 2.25; this.ext = 0.05; this.claw = 0.2;
    this.tip = new THREE.Vector3(0, 1.0, 0.6);   // current wrist target (root frame)
    this.rest();
  }
  get physReach() { return 2.55; }
  get reach() { return 2.65 + this.level * 0.65; }
  get speed() { return 1 + this.level * 0.18 + (this.speedBonus || 0); }
  busy() { return this.state !== 'idle'; }

  rest() { this.state = 'idle'; this.keys = []; }

  // world -> crane-root frame
  toRoot(world, out = new THREE.Vector3()) {
    this.truck.body.updateMatrixWorld();
    out.copy(world);
    this.truck.body.worldToLocal(out);
    out.sub(this.crane.root.position);
    return out;
  }
  rootToWorld(local, out = new THREE.Vector3()) {
    out.copy(local).add(this.crane.root.position);
    this.truck.body.updateMatrixWorld();
    return this.truck.body.localToWorld(out);
  }
  turretWorld() { return this.rootToWorld(new THREE.Vector3(0, SHOULDER_Y, 0)); }

  // solve joint angles for a wrist point in root frame
  solve(p) {
    const yaw = Math.atan2(p.x, p.z);
    let h = Math.hypot(p.x, p.z), y = p.y - SHOULDER_Y;
    const L1 = this.crane.L1;
    let d = Math.hypot(h, y);
    // telescoping: extend only when needed
    const ext = clamp(d - L1 - 0.9 + 0.12, 0, 0.78);
    const L2 = 0.9 + ext;
    d = clamp(d, Math.abs(L1 - L2) + 0.02, L1 + L2 - 0.005);
    const alpha = Math.atan2(h, y);
    const cb = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const beta = Math.acos(cb);
    const a1 = alpha - beta;
    const ex = L1 * Math.sin(a1), ey = L1 * Math.cos(a1);
    const tx = Math.sin(alpha) * d, ty = Math.cos(alpha) * d;
    const g = Math.atan2(tx - ex, ty - ey);
    return { yaw, a1, a2: g - a1, ext };
  }

  apply(dt, sharp = false) {
    const c = this.crane;
    const k = sharp ? 40 : 16;
    c.turret.rotation.y = dampAngle(c.turret.rotation.y, this.yaw, k, dt);
    c.shoulder.rotation.x = damp(c.shoulder.rotation.x, this.a1, k, dt);
    c.elbow.rotation.x = damp(c.elbow.rotation.x, this.a2, k, dt);
    c.inner.position.y = damp(c.inner.position.y, this.ext, k, dt);
    c.wrist.rotation.x = Math.PI - c.shoulder.rotation.x - c.elbow.rotation.x;
    c.setClaw(this.claw);
  }

  // ------------------------------------------------------------- sequences
  // grab a world pickup and store it into the bed at `slot`
  grabToBed(pickup, bed, slot, onDone, onFail) {
    if (this.busy()) return false;
    const P = this.toRoot(new THREE.Vector3(pickup.x, pickup.y, pickup.z));
    const horiz = Math.hypot(P.x, P.z);
    pickup.held = true;
    this.held = { pickup, id: pickup.id, mesh: pickup.mesh || null, scale: 1, bed, slot };
    if (!this.held.mesh) { this.held.mesh = itemModel(pickup.id); pickup.mesh = this.held.mesh; this.truck.root.parent.add(this.held.mesh); }
    const top = 1.25;
    const itemH = 0.25;
    this.state = 'grab';
    this.cb = onDone; this.fail = onFail;
    // magnetic pull when beyond the physical reach
    let pull = null;
    if (horiz > this.physReach) {
      const f = (this.physReach - 0.15) / horiz;
      pull = new THREE.Vector3(P.x * f, P.y, P.z * f);
    }
    const grabAt = pull || P;
    const [w, l] = bed.dims(pickup.id, slot.rot);
    const slotC = bed.cellCenter(slot.col, slot.row, slot.layer, w, l);
    const slotRoot = new THREE.Vector3(slotC.x + bed.anchor.position.x - this.crane.root.position.x, slotC.y + bed.anchor.position.y - this.crane.root.position.y, slotC.z + bed.anchor.position.z - this.crane.root.position.z);
    const s = this.speed;
    const start = this.currentTip();
    this.keys = [
      { d: 0.42 / s, p: new THREE.Vector3(grabAt.x * 0.9, top + 0.3, grabAt.z * 0.9), claw: 0.9, pull: !!pull },
      { d: (pull ? 0.55 : 0.05) / s, p: new THREE.Vector3(grabAt.x, top, grabAt.z), claw: 1.0, pullItem: pull },
      { d: 0.28 / s, p: new THREE.Vector3(grabAt.x, grabAt.y + itemH + CLAW, grabAt.z), claw: 1.0 },
      { d: 0.16 / s, p: null, claw: 0.05, attach: true },
      { d: 0.3 / s, p: new THREE.Vector3(grabAt.x * 0.8, top + 0.45, grabAt.z * 0.8), claw: 0.05 },
      { d: 0.5 / s, p: new THREE.Vector3(slotRoot.x, Math.max(slotRoot.y, 0) + 0.9, slotRoot.z), claw: 0.05 },
      { d: 0.24 / s, p: new THREE.Vector3(slotRoot.x, slotRoot.y + itemH * 0.6 + CLAW, slotRoot.z), claw: 0.05 },
      { d: 0.14 / s, p: null, claw: 0.8, release: true },
      { d: 0.35 / s, p: null, claw: 0.3, home: true },
    ];
    this._start = start; this.ki = 0; this.t = 0;
    this._pickStart = new THREE.Vector3(pickup.x, pickup.y, pickup.z);
    return true;
  }

  // take an item from the bed and set it on the ground beside the truck
  unloadFromBed(bedItem, bed, onDone) {
    if (this.busy()) return false;
    const [w, l] = bed.dims(bedItem.id, bedItem.rot);
    const c = bed.cellCenter(bedItem.col, bedItem.row, bedItem.layer, w, l);
    const slotRoot = new THREE.Vector3(c.x + bed.anchor.position.x - this.crane.root.position.x, c.y + bed.anchor.position.y - this.crane.root.position.y, c.z + bed.anchor.position.z - this.crane.root.position.z);
    const side = Math.random() < 0.5 ? -1 : 1;
    const drop = new THREE.Vector3(side * 2.2, -0.7, -0.6);
    this.state = 'unload'; this.cb = onDone;
    this.held = { bedItem, bed, id: bedItem.id, mesh: null };
    const s = this.speed;
    this.keys = [
      { d: 0.4 / s, p: new THREE.Vector3(slotRoot.x, slotRoot.y + 1.0, slotRoot.z), claw: 0.9 },
      { d: 0.22 / s, p: new THREE.Vector3(slotRoot.x, slotRoot.y + 0.2 + CLAW, slotRoot.z), claw: 0.9 },
      { d: 0.14 / s, p: null, claw: 0.05, attachBed: true },
      { d: 0.3 / s, p: new THREE.Vector3(slotRoot.x, slotRoot.y + 1.1, slotRoot.z), claw: 0.05 },
      { d: 0.5 / s, p: new THREE.Vector3(drop.x, 0.9, drop.z), claw: 0.05 },
      { d: 0.25 / s, p: new THREE.Vector3(drop.x, drop.y + 0.25 + CLAW, drop.z), claw: 0.05 },
      { d: 0.12 / s, p: null, claw: 0.85, dropWorld: true },
      { d: 0.35 / s, p: null, claw: 0.3, home: true },
    ];
    this._start = this.currentTip(); this.ki = 0; this.t = 0;
    return true;
  }

  // a quick "wave"/point gesture (e.g. to greet villagers, or idle fidget)
  wave() {
    if (this.busy()) return;
    this.state = 'wave';
    this.keys = [
      { d: 0.5, p: new THREE.Vector3(0.6, 2.3, 0.9), claw: 0.9 },
      { d: 0.3, p: new THREE.Vector3(-0.6, 2.2, 0.9), claw: 0.2 },
      { d: 0.3, p: new THREE.Vector3(0.6, 2.3, 0.9), claw: 0.9 },
      { d: 0.4, p: null, claw: 0.3, home: true },
    ];
    this._start = this.currentTip(); this.ki = 0; this.t = 0;
  }

  currentTip() {
    // forward kinematics of the current pose (approx, root frame)
    const c = this.crane;
    const a1 = c.shoulder.rotation.x, a2 = c.elbow.rotation.x, yaw = c.turret.rotation.y;
    const L2 = 0.9 + c.inner.position.y;
    const h = this.crane.L1 * Math.sin(a1) + L2 * Math.sin(a1 + a2);
    const y = SHOULDER_Y + this.crane.L1 * Math.cos(a1) + L2 * Math.cos(a1 + a2);
    return new THREE.Vector3(Math.sin(yaw) * h, y, Math.cos(yaw) * h);
  }

  cancel(world) {
    if (!this.held) { this.rest(); return; }
    const h = this.held;
    if (h.pickup) {
      h.pickup.held = false;
      const wp = h.mesh ? h.mesh.position : null;
      if (wp) { h.pickup.x = wp.x; h.pickup.y = wp.y; h.pickup.z = wp.z; h.pickup.flying = true; h.pickup.vx = this.v.vel.x * 0.8; h.pickup.vz = this.v.vel.z * 0.8; h.pickup.vy = 1; }
    }
    this.held = null;
    this.rest();
    if (this.fail) this.fail();
  }

  update(dt, scene, onWorldDrop) {
    if (this.state === 'idle') {
      // rest pose, gentle idle sway
      const t = performance.now() * 0.001;
      this.yaw = Math.sin(t * 0.3) * 0.05; this.a1 = -0.34; this.a2 = 2.26; this.ext = 0.02; this.claw = 0.25 + Math.sin(t * 0.8) * 0.05;
      this.apply(dt);
      return;
    }
    const k = this.keys[this.ki];
    if (!k) { this.state = 'idle'; return; }
    this.t += dt;
    const u = smoothstep(0, 1, Math.min(1, this.t / k.d));
    const from = this._start;
    let target;
    if (k.home) {
      const restTip = new THREE.Vector3(0, SHOULDER_Y + 1.05 * Math.cos(-0.34) + 0.92 * Math.cos(-0.34 + 2.26), 1.05 * Math.sin(-0.34) + 0.92 * Math.sin(-0.34 + 2.26));
      target = from.clone().lerp(restTip, u);
    } else if (k.p) {
      target = from.clone().lerp(k.p, u);
      // arc: lift in the middle of long swings
      target.y += Math.sin(u * Math.PI) * Math.min(0.5, from.distanceTo(k.p) * 0.18);
    } else target = from.clone();
    const sol = this.solve(target);
    this.yaw = sol.yaw; this.a1 = sol.a1; this.a2 = sol.a2; this.ext = sol.ext;
    this.claw = lerp(this._clawFrom ?? this.claw, k.claw, u);
    this.apply(dt, true);
    // magnetic pull of the item towards the reach circle
    if (k.pullItem && this.held && this.held.pickup) {
      const pw = this.rootToWorld(new THREE.Vector3(k.pullItem.x, k.pullItem.y, k.pullItem.z));
      const p = this.held.pickup;
      p.x = lerp(this._pickStart.x, pw.x, u); p.z = lerp(this._pickStart.z, pw.z, u);
      p.y = this.v.terrain.groundAt(p.x, p.z);
      if (p.mesh) p.mesh.position.set(p.x, p.y, p.z);
      this.pulling = true;
    } else this.pulling = false;
    // held item follows the claw
    if (this.held && this.held.attached && this.held.mesh) {
      const hp = new THREE.Vector3();
      this.crane.holdPoint.getWorldPosition(hp);
      const m = this.held.mesh;
      m.position.copy(hp);
      m.position.y -= 0.22 * (m.scale.x);
      m.rotation.set(0, this.v.yaw + (this.held.slot && this.held.slot.rot ? Math.PI / 2 : 0), 0);
      const targetScale = this.held.slot ? bedScale(this.held.id) : 1;
      m.scale.setScalar(damp(m.scale.x, targetScale, 4, dt));
    }
    if (this.t >= k.d) {
      // keyframe events
      if (k.attach && this.held) { this.held.attached = true; this.held.pickup.held = true; if (this.onEvent) this.onEvent('grip'); }
      if (k.attachBed && this.held) {
        const bi = this.held.bedItem;
        const mesh = bi.mesh; // keep visual, detach from bed
        if (mesh) { const wp = new THREE.Vector3(); mesh.getWorldPosition(wp); scene.add(mesh); mesh.position.copy(wp); }
        bi.mesh = null;
        this.held.bed.remove(bi);
        this.held.mesh = mesh || itemModel(bi.id);
        if (!mesh) scene.add(this.held.mesh);
        this.held.attached = true;
        if (this.onEvent) this.onEvent('grip');
      }
      if (k.release && this.held) {
        const h = this.held;
        if (h.mesh && h.mesh.parent) h.mesh.parent.remove(h.mesh);
        h.pickup.mesh = null; h.pickup.ring && h.pickup.ring.parent && h.pickup.ring.parent.remove(h.pickup.ring); h.pickup.ring = null;
        this.held = null;
        if (this.onEvent) this.onEvent('release');
        if (this.cb) this.cb(h);
      }
      if (k.dropWorld && this.held) {
        const h = this.held;
        const wp = h.mesh.position.clone();
        if (h.mesh.parent) h.mesh.parent.remove(h.mesh);
        this.held = null;
        if (onWorldDrop) onWorldDrop(h, wp);
        if (this.cb) this.cb(h);
        if (this.onEvent) this.onEvent('release');
      }
      this._start = target.clone();
      this._clawFrom = k.claw;
      this.ki++; this.t = 0;
      if (this.ki >= this.keys.length) { this.state = 'idle'; this._clawFrom = undefined; }
    }
  }
}
