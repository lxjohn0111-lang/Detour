// Raycast-suspension rigid-body truck: fixed 120 Hz substeps, spring/damper
// struts, friction-circle tyres with surface grip, anti-roll bars, gentle
// arcade assists (speed-sensitive steering, yaw damping, air control,
// self-righting), water wading/stalling, 2D obstacle collisions and a
// kinematic trailer.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, damp } from '../core/util.js';
import { SURF, SURF_GRIP } from '../world/terrain.js';

const G = 9.81;
const STEP = 1 / 120;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _n = new THREE.Vector3();
const _q = new THREE.Quaternion(), _m3 = new THREE.Matrix3(), _m4 = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

export class Vehicle {
  constructor(truck, terrain, world) {
    this.truck = truck; this.terrain = terrain; this.world = world;
    this.baseMass = 1350;
    this.mass = this.baseMass;
    this.com = new THREE.Vector3(0, 0.62, 0.05);              // body-local COM (root origin = ground between axles)
    this.pos = new THREE.Vector3();                          // world COM
    this.vel = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.w = new THREE.Vector3();
    this.invI = new THREE.Vector3();
    this.force = new THREE.Vector3(); this.torque = new THREE.Vector3();
    this.wheels = truck.wheels.map((w, i) => ({
      i, def: w.def, front: w.def.front, left: w.def.x < 0,
      hp: new THREE.Vector3(w.def.x, 0.92, w.def.z),         // hardpoint (root-local)
      radius: 0.42, rest: 0.56, comp: 0, prevComp: 0, contact: false, grounded: 0,
      spin: 0, spinVel: 0, steer: 0, slip: 0, surf: SURF.GRASS, load: 0, cp: new THREE.Vector3(), skid: 0,
    }));
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: false, pitch: 0 };
    this.steer = 0;
    this.stats = { power: 85000, maxSpeed: 21, grip: 1, susp: 1, armor: 0, reverse: 8 };
    this.speed = 0; this.fwdSpeed = 0; this.rpm = 900; this.gear = 1; this.shiftT = 0;
    this.airTime = 0; this.grounded = 0; this.flippedT = 0;
    this.stalled = false; this.waterDepth = 0; this.inWater = 0;
    this.fuel = 100; this.fuelMax = 100; this.outOfFuel = false;
    this.snorkel = false;
    this.events = [];   // {type:'impact', speed, x,z} | {type:'land', v} | {type:'bump', v}
    this.acc = 0;
    this.odometer = 0;
    this.lastVy = 0;
    this.trailer = null;
    this.frozen = false;
    this._prevPos = new THREE.Vector3();
    this.cargoMass = 0;
    this.setMass(this.baseMass);
  }

  setMass(m) {
    this.mass = m;
    // inertia of a box ~ 2 x 1.7 x 4.4 m, with extra roll/pitch inertia for stability
    const Ix = m / 12 * (1.7 * 1.7 + 4.4 * 4.4) * 1.1, Iy = m / 12 * (2 * 2 + 4.4 * 4.4), Iz = m / 12 * (2 * 2 + 1.7 * 1.7) * 2.2;
    this.invI.set(1 / Ix, 1 / Iy, 1 / Iz);
  }

  place(x, z, yaw) {
    const y = this.terrain.groundAt(x, z);
    this.q.setFromAxisAngle(UP, yaw);
    this.pos.set(x, y + this.com.y + 0.25, z);
    this.vel.set(0, 0, 0); this.w.set(0, 0, 0);
    for (const wh of this.wheels) { wh.comp = 0.12; wh.prevComp = 0.12; }
    this._prevPos.copy(this.pos);
    this.sync();
    if (this.trailer) this.trailer.reset(this);
  }

  get yaw() { _v.set(0, 0, 1).applyQuaternion(this.q); return Math.atan2(_v.x, _v.z); }
  forward(out = new THREE.Vector3()) { return out.set(0, 0, 1).applyQuaternion(this.q); }
  up(out = new THREE.Vector3()) { return out.set(0, 1, 0).applyQuaternion(this.q); }
  right(out = new THREE.Vector3()) { return out.set(1, 0, 0).applyQuaternion(this.q); }
  // world position of a root-local point
  toWorld(local, out = new THREE.Vector3()) { return out.copy(local).sub(this.com).applyQuaternion(this.q).add(this.pos); }
  rootPos(out = new THREE.Vector3()) { return this.toWorld(_v3.set(0, 0, 0), out); }

  addForceAt(f, p) {
    this.force.add(f);
    _v2.subVectors(p, this.pos).cross(f);
    this.torque.add(_v2);
  }

  // world inverse inertia applied to a vector
  applyInvI(t, out) {
    _q.copy(this.q).invert();
    out.copy(t).applyQuaternion(_q);
    out.x *= this.invI.x; out.y *= this.invI.y; out.z *= this.invI.z;
    return out.applyQuaternion(this.q);
  }

  update(dt) {
    if (this.frozen) { this.sync(); return; }
    this.acc += Math.min(dt, 0.1);
    let n = 0;
    while (this.acc >= STEP && n < 14) { this._step(STEP); this.acc -= STEP; n++; }
    if (n >= 14) this.acc = 0;
    this.sync(dt);
  }

  _step(dt) {
    const T = this.terrain;
    const inp = this.input;
    this.force.set(0, -G * this.mass, 0);
    this.torque.set(0, 0, 0);
    const fwd = this.forward(new THREE.Vector3());
    const up = this.up(new THREE.Vector3());
    const right = this.right(new THREE.Vector3());
    this.fwdSpeed = this.vel.dot(fwd);
    this.speed = this.vel.length();
    const absV = Math.abs(this.fwdSpeed);

    // ---------------- steering (speed sensitive, smoothed)
    const maxSteer = lerp(0.62, 0.17, smoothstep(2, 30, absV));
    const target = inp.steer * maxSteer;
    const rate = (Math.abs(target) < Math.abs(this.steer) ? 5.5 : 3.6);
    this.steer += clamp(target - this.steer, -rate * dt, rate * dt);

    // ---------------- engine / drive
    const engineOn = !this.stalled && !this.outOfFuel;
    let drive = 0;
    const wantFwd = inp.throttle > 0.05, wantRev = inp.brake > 0.05;
    let braking = 0;
    if (wantFwd) {
      if (this.fwdSpeed < -0.8) braking = inp.throttle; else drive = inp.throttle;
    } else if (wantRev) {
      if (this.fwdSpeed > 0.8) braking = inp.brake; else drive = -inp.brake;
    }
    const st = this.stats;
    let Fengine = 0;
    if (drive !== 0) {
      const vmax = drive > 0 ? st.maxSpeed : st.reverse;
      const v = Math.max(absV, 3.2);
      Fengine = Math.min(this.mass * 6.2, st.power / v) * drive;
      Fengine *= 1 - smoothstep(vmax * 0.86, vmax, absV);
      if (!engineOn) Fengine *= this.outOfFuel ? 0.22 : 0.0;
      if (this.shiftT > 0) Fengine *= 0.35;
    }
    // ---------------- wheels
    let groundedCount = 0;
    const comps = [];
    for (const wh of this.wheels) {
      const hp = this.toWorld(wh.hp, new THREE.Vector3());
      const g = T.groundAt(hp.x, hp.z);
      const uy = Math.max(up.y, 0.25);
      const dist = (hp.y - g) / uy;                       // along -up to ground
      const maxLen = wh.rest + wh.radius;
      wh.prevComp = wh.comp;
      wh.steer = wh.front ? this.steer : 0;
      if (dist < maxLen) {
        wh.comp = Math.min(maxLen - dist, 0.5);
        wh.contact = true; groundedCount++;
        wh.cp.copy(hp).addScaledVector(up, -dist);
        T.normalAt(wh.cp.x, wh.cp.z, _n);
        wh.surf = T.surfaceAt(wh.cp.x, wh.cp.z);
        // spring + damper
        const k = 36000 * st.susp, c = 4200;
        const compVel = (wh.comp - wh.prevComp) / dt;
        let Fs = k * wh.comp + c * compVel;
        if (wh.comp > 0.42) Fs += (wh.comp - 0.42) * 260000; // bump stop
        Fs = Math.max(0, Fs);
        wh.load = Fs;
        this.addForceAt(_v.copy(up).multiplyScalar(Fs), wh.cp);
        // tyre frame on the ground plane
        const cs = Math.cos(wh.steer), sn = Math.sin(wh.steer);
        const wf = new THREE.Vector3().copy(fwd).multiplyScalar(cs).addScaledVector(right, sn);
        wf.addScaledVector(_n, -wf.dot(_n)).normalize();
        const ws = new THREE.Vector3().crossVectors(_n, wf).normalize();
        // contact point velocity
        const rp = _v2.subVectors(wh.cp, this.pos);
        const vcp = _v3.crossVectors(this.w, rp).add(this.vel);
        const vLong = vcp.dot(wf), vLat = vcp.dot(ws);
        let grip = SURF_GRIP[wh.surf] * st.grip;
        if (this.waterDepth > 0.3) grip *= 0.8;
        const mu = 1.05 * grip;
        const Nmax = Math.min(Fs, this.mass * G * 0.9);
        // lateral
        let latK = 9000 * (0.5 + grip * 0.5);
        const rearHB = inp.handbrake && !wh.front;
        if (rearHB) latK *= 0.28;
        let Flat = -vLat * latK;
        // longitudinal: drive split 40/60, brakes, parking hold, rolling resistance
        let Flong = Fengine * (wh.front ? 0.2 : 0.3);
        const share = this.mass / 4;
        if (braking > 0) Flong += -Math.sign(vLong) * Math.min(share * 9.5 * braking, Math.abs(vLong) * share / dt);
        if (rearHB) Flong += -Math.sign(vLong) * Math.min(share * 7, Math.abs(vLong) * share / dt);
        if (drive === 0 && braking === 0) {
          // engine braking + low-speed hold
          const hold = Math.abs(vLong) < 1.2 ? Math.abs(vLong) * share / dt : share * 0.9;
          Flong += -Math.sign(vLong) * Math.min(hold, share * 6);
        }
        Flong += -vLong * 18; // rolling
        const maxF = mu * Nmax;
        const tot = Math.hypot(Flat, Flong);
        wh.slip = 0;
        if (tot > maxF && tot > 0) {
          const s = maxF / tot;
          wh.slip = 1 - s;
          Flat *= s; Flong *= s;
        }
        wh.skid = Math.max(Math.abs(vLat) > 2.2 ? smoothstep(2.2, 7, Math.abs(vLat)) : 0, rearHB && Math.abs(vLong) > 3 ? 0.8 : 0, wh.slip > 0.2 && Math.abs(Fengine) > 0 && absV < 6 ? 0.7 : 0);
        this.addForceAt(_v.copy(wf).multiplyScalar(Flong).addScaledVector(ws, Flat), wh.cp);
        wh.spinVel = vLong / wh.radius + (wh.slip > 0.3 && drive !== 0 && absV < 5 ? drive * 12 : 0);
        comps.push(wh.comp);
      } else {
        wh.comp = 0; wh.contact = false; wh.load = 0; wh.skid = 0;
        wh.spinVel = lerp(wh.spinVel, drive * 20, 0.02);
        comps.push(0);
      }
      wh.spin += wh.spinVel * dt;
    }
    // anti-roll bars
    for (const [l, r] of [[0, 1], [2, 3]]) {
      const d = (comps[l] - comps[r]) * 18000;
      const wl = this.wheels[l], wr = this.wheels[r];
      if (wl.contact) this.addForceAt(_v.copy(up).multiplyScalar(-d), this.toWorld(wl.hp, _v2.set(0, 0, 0)));
      if (wr.contact) this.addForceAt(_v.copy(up).multiplyScalar(d), this.toWorld(wr.hp, _v2.set(0, 0, 0)));
    }
    this.grounded = groundedCount;
    // ---------------- assists
    if (groundedCount >= 2) {
      this.airTime = 0;
      // yaw damping when not steering (stability), plus mild counter-yaw while drifting
      const yawRate = this.w.dot(up);
      const steering = Math.abs(inp.steer) > 0.1;
      const kd = steering ? 0.25 : 1.4;
      this.torque.addScaledVector(up, -yawRate * kd * this.mass * (inp.handbrake ? 0.15 : 1));
      // light downforce
      this.force.addScaledVector(up, -this.speed * this.speed * 4.5);
    } else {
      this.airTime += dt;
      if (this.airTime > 0.15) {
        // air control: pitch with throttle/brake, roll with steer; damp spin
        this.torque.addScaledVector(right, (inp.throttle - inp.brake) * this.mass * 1.1);
        this.torque.addScaledVector(fwd, -inp.steer * this.mass * 0.9);
        this.w.multiplyScalar(1 - 0.9 * dt);
      }
    }
    // self-righting when tipped but still touching ground
    if (up.y < 0.55) {
      const axis = _v.crossVectors(up, UP);
      this.torque.addScaledVector(axis, this.mass * 7 * (0.55 - up.y) * (groundedCount > 0 || this.speed < 3 ? 1 : 0.3));
    }
    // ---------------- water
    const wd = T.waterDepthAt(this.pos.x, this.pos.z);
    const ground = T.groundAt(this.pos.x, this.pos.z);
    this.waterDepth = wd;
    if (wd > 0.05) {
      const subm = clamp((0 - (this.pos.y - this.com.y)) / 1.6, 0, 1);
      this.inWater = subm;
      this.force.y += this.mass * G * subm * 0.45;
      this.force.addScaledVector(this.vel, -this.mass * subm * 1.6);
      this.w.multiplyScalar(1 - subm * 2 * dt);
      const limit = this.snorkel ? 1.95 : 0.95;
      if (wd > limit && !this.stalled) { this.stalled = true; this.events.push({ type: 'stall' }); }
    } else this.inWater = 0;
    if (this.stalled && wd < (this.snorkel ? 1.7 : 0.75)) { this.stalled = false; this.events.push({ type: 'restart' }); }
    // stalled in water: you can still crawl backwards out
    if (this.stalled && inp.brake > 0.1 && this.fwdSpeed > -2.5) this.force.addScaledVector(fwd, -this.mass * 2.2 * inp.brake);
    if (this.stalled && inp.throttle > 0.1 && this.fwdSpeed < 1.0) this.force.addScaledVector(fwd, this.mass * 0.6 * inp.throttle);

    // ---------------- integrate
    this.vel.addScaledVector(this.force, dt / this.mass);
    const dw = this.applyInvI(this.torque, _v);
    this.w.addScaledVector(dw, dt);
    this.w.multiplyScalar(1 - 0.35 * dt);
    if (this.w.lengthSq() > 64) this.w.setLength(8);
    this.pos.addScaledVector(this.vel, dt);
    // orientation
    const wq = new THREE.Quaternion(this.w.x * dt * 0.5, this.w.y * dt * 0.5, this.w.z * dt * 0.5, 0);
    wq.multiply(this.q);
    this.q.x += wq.x; this.q.y += wq.y; this.q.z += wq.z; this.q.w += wq.w;
    this.q.normalize();
    // keep body out of the ground (hard floor)
    const bottom = this.pos.y - this.com.y * up.y;
    if (bottom < ground - 0.15) {
      this.pos.y += (ground - 0.15 - bottom);
      if (this.vel.y < 0) this.vel.y *= -0.1;
    }
    // ---------------- collisions (probe circles along the body)
    this._collide(fwd, dt);
    // landing / bump events
    if (groundedCount >= 2 && this.lastVy < -5.5) this.events.push({ type: 'land', v: -this.lastVy });
    this.lastVy = this.vel.y;
    // flipped?
    if (up.y < 0.2 && this.speed < 2.5) this.flippedT += dt; else this.flippedT = Math.max(0, this.flippedT - dt * 2);
    // gearbox (for audio + shift kick)
    this._gearbox(dt, drive, absV);
    // fuel
    const moved = Math.hypot(this.pos.x - this._prevPos.x, this.pos.z - this._prevPos.z);
    this._prevPos.copy(this.pos);
    if (moved < 2) this.odometer += moved;
    if (!this.outOfFuel && drive !== 0) {
      this.fuel -= (0.009 + Math.abs(drive) * 0.022 + this.cargoMass / 20000 * 0.01) * moved * (this.fuelEff || 1) + 0.0008 * dt;
      if (this.fuel <= 0) { this.fuel = 0; this.outOfFuel = true; this.events.push({ type: 'nofuel' }); }
    }
    if (this.trailer) this.trailer.step(this, dt);
  }

  _collide(fwd, dt) {
    const col = this.world.col;
    const root = this.rootPos(new THREE.Vector3());
    const probes = [1.55, 0.25, -1.1, -1.9];
    for (const pz of probes) {
      const px = root.x + fwd.x * pz, pzz = root.z + fwd.z * pz;
      col.query(px, pzz, 0.98, (c, nx, nz, depth) => {
        if (c.tag === 'laser') { this.events.push({ type: 'laser', c }); }
        this.pos.x += nx * depth; this.pos.z += nz * depth;
        const vn = this.vel.x * nx + this.vel.z * nz;
        if (vn < 0) {
          const e = c.tag === 'laser' ? 1.4 : 0.18;
          this.vel.x -= nx * vn * (1 + e); this.vel.z -= nz * vn * (1 + e);
          // tangential scrub
          const tx = -nz, tz = nx, vt = this.vel.x * tx + this.vel.z * tz;
          this.vel.x -= tx * vt * 0.12; this.vel.z -= tz * vt * 0.12;
          // yaw kick from off-centre hits
          const ox = px - this.pos.x, oz = pzz - this.pos.z;
          const cross = ox * nz - oz * nx;
          this.w.y += cross * vn * 0.06;
          if (-vn > 3.5) this.events.push({ type: 'impact', speed: -vn, x: px - nx * 0.9, z: pzz - nz * 0.9, tag: c.tag, c });
        }
      });
    }
    // map edge
    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > 632) {
      const nx = -this.pos.x / r, nz = -this.pos.z / r;
      this.pos.x += nx * (r - 632); this.pos.z += nz * (r - 632);
      const vn = this.vel.x * nx + this.vel.z * nz;
      if (vn < 0) { this.vel.x -= nx * vn * 1.2; this.vel.z -= nz * vn * 1.2; }
    }
  }

  _gearbox(dt, drive, v) {
    const ratios = [3.3, 2.05, 1.42, 1.06, 0.84];
    const k = 60 / (2 * Math.PI) / 0.42 * 3.7;
    this.shiftT = Math.max(0, this.shiftT - dt);
    if (this.fwdSpeed < -0.5) this.gear = -1;
    else if (this.gear < 1) this.gear = 1;
    if (this.gear >= 1) {
      const r = v * k * ratios[this.gear - 1];
      if (r > 5000 && this.gear < 5) { this.gear++; this.shiftT = 0.18; this.events.push({ type: 'shift', up: true }); }
      else if (r < 2100 && this.gear > 1) { this.gear--; }
    }
    const ratio = this.gear < 0 ? 3.0 : ratios[this.gear - 1];
    let target = 850 + v * k * ratio;
    if (this.grounded < 2) target = 850 + Math.abs(drive) * 4200;
    if (this.wheels.some((w) => w.slip > 0.4) && Math.abs(drive) > 0) target += 1200;
    if (this.stalled || this.outOfFuel) target = this.outOfFuel ? 700 : 0;
    target = Math.min(target, 5600);
    this.rpm = damp(this.rpm, target + Math.abs(drive) * 300, 10, dt);
  }

  resetUpright() {
    const yaw = this.yaw;
    const x = this.pos.x, z = this.pos.z;
    this.place(x, z, yaw);
    this.pos.y += 1.0;
  }

  // sync the visual model
  sync() {
    const t = this.truck;
    this.rootPos(t.root.position);
    t.root.quaternion.copy(this.q);
    t.body.position.set(0, 0, 0);
    for (let i = 0; i < this.wheels.length; i++) {
      const wh = this.wheels[i], vis = t.wheels[i];
      const len = wh.contact ? wh.rest + wh.radius - wh.comp : wh.rest;
      const y = wh.hp.y - (wh.contact ? len : wh.rest - 0.02) ;
      vis.pivot.position.y = wh.contact ? Math.max(0.3, wh.hp.y - (wh.rest + wh.radius - wh.comp) + wh.radius) : wh.hp.y - wh.rest + 0.04;
      vis.pivot.rotation.y = wh.steer;
      vis.spin.rotation.x = wh.spin;
    }
    if (this.trailer) this.trailer.sync();
  }
}

// ---------------------------------------------------------------- trailer
export class Trailer {
  constructor(model, terrain) {
    this.model = model; this.terrain = terrain;
    this.pos = new THREE.Vector3(); this.yaw = 0; this.len = 3.1; this.vel = new THREE.Vector3();
    this.spin = 0; this.pitch = 0; this.roll = 0;
  }
  hitch(v) { return v.toWorld(new THREE.Vector3(0, 0.6, -2.25)); }
  reset(v) {
    const h = this.hitch(v);
    this.yaw = v.yaw;
    this.pos.set(h.x - Math.sin(this.yaw) * this.len, 0, h.z - Math.cos(this.yaw) * this.len);
    this.pos.y = this.terrain.groundAt(this.pos.x, this.pos.z);
  }
  step(v, dt) {
    const h = this.hitch(v);
    // trailer axle follows the hitch (tractrix)
    const dx = h.x - this.pos.x, dz = h.z - this.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const nx = this.pos.x + (dx / d) * (d - this.len), nz = this.pos.z + (dz / d) * (d - this.len);
    this.vel.set((nx - this.pos.x) / dt, 0, (nz - this.pos.z) / dt);
    this.pos.x = nx; this.pos.z = nz;
    this.yaw = Math.atan2(dx, dz);
    const T = this.terrain;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const gl = T.groundAt(this.pos.x - c * 0.95, this.pos.z + s * 0.95), gr = T.groundAt(this.pos.x + c * 0.95, this.pos.z - s * 0.95);
    this.pos.y = (gl + gr) / 2;
    this.roll = Math.atan2(gl - gr, 1.9);
    this.pitch = -Math.atan2(h.y - 0.6 - this.pos.y, this.len);
    this.spin += this.vel.dot(new THREE.Vector3(s, 0, c)) / 0.36 * dt;
    this.hitchPos = h;
  }
  sync() {
    const m = this.model;
    m.root.position.copy(this.pos);
    m.root.rotation.set(0, 0, 0);
    m.root.rotation.order = 'YXZ';
    m.root.rotation.set(this.pitch, this.yaw, this.roll);
    for (const w of m.wheels) w.spin.rotation.x = this.spin;
  }
}
