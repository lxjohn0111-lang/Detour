// Chase camera: velocity-aware follow, orbit drag with auto-return, zoom,
// speed FOV kick, terrain avoidance, impact shake; plus a high "crane view"
// that frames the truck bed and the area around it.
import * as THREE from 'three';
import { clamp, lerp, damp, dampAngle, smoothstep, wrapAngle } from '../core/util.js';

export class ChaseCam {
  constructor(camera, terrain) {
    this.cam = camera; this.terrain = terrain;
    this.yaw = 0; this.pitch = 0.32; this.dist = 8.2; this.zoom = 1;
    this.orbitYaw = 0; this.orbitPitch = 0;
    this.target = new THREE.Vector3(); this.look = new THREE.Vector3();
    this.shake = 0; this.mode = 'chase'; this.modeT = 0;
    this.fov = 52;
    this.pos = new THREE.Vector3();
    this._init = false;
    this.cinematic = null;
  }

  addShake(a) { this.shake = Math.min(1.2, this.shake + a); }

  update(dt, v, input, opts = {}) {
    const fwd = v.forward(new THREE.Vector3());
    const root = v.rootPos(new THREE.Vector3());
    const speed = v.speed;
    // desired heading: blend body heading with velocity direction when moving
    let heading = Math.atan2(fwd.x, fwd.z);
    if (speed > 3) {
      const vh = Math.atan2(v.vel.x, v.vel.z);
      const reversing = v.fwdSpeed < -1;
      if (!reversing) heading = heading + wrapAngle(vh - heading) * 0.55;
    }
    if (!this._init) { this.yaw = heading; this._init = true; this.target.copy(root); }
    // orbit input
    const o = input.orbit;
    if (o.dx || o.dy) { this.orbitYaw -= o.dx * 0.006; this.orbitPitch = clamp(this.orbitPitch + o.dy * 0.004, -0.25, 0.9); }
    if (o.zoom) this.zoom = clamp(this.zoom + o.zoom * 0.08, 0.65, 1.7);
    const idle = performance.now() - o.lastT > 1800;
    if (idle && speed > 2) { this.orbitYaw = dampAngle(this.orbitYaw, 0, 1.6, dt); this.orbitPitch = damp(this.orbitPitch, 0, 1.6, dt); }
    const followRate = this.mode === 'crane' ? 1.5 : lerp(2.2, 4.5, smoothstep(0, 25, speed));
    this.yaw = dampAngle(this.yaw, heading, v.grounded < 2 ? 1.2 : followRate, dt);
    // mode blend (0 chase, 1 crane)
    this.modeT = damp(this.modeT, this.mode === 'crane' ? 1 : 0, 4, dt);
    const m = this.modeT;
    const dist = lerp(this.dist * this.zoom + smoothstep(5, 30, speed) * 1.6, 9.5, m);
    const pitch = lerp(this.pitch + this.orbitPitch, 0.82 + this.orbitPitch * 0.5, m);
    const yaw = this.yaw + this.orbitYaw + lerp(0, 0.6, m);
    this.target.x = damp(this.target.x, root.x, 14, dt);
    this.target.z = damp(this.target.z, root.z, 14, dt);
    this.target.y = damp(this.target.y, root.y, 7, dt);
    const ty = this.target.y + lerp(1.35, 0.6, m);
    let cx = this.target.x - Math.sin(yaw) * Math.cos(pitch) * dist;
    let cz = this.target.z - Math.cos(yaw) * Math.cos(pitch) * dist;
    let cy = ty + Math.sin(pitch) * dist + 0.6;
    // pull in when a building sits between the truck and the camera
    let k = 1;
    if (opts.blocked) {
      for (let s = 0.22; s <= 1.0001; s += 0.08) {
        if (opts.blocked(this.target.x + (cx - this.target.x) * s, this.target.z + (cz - this.target.z) * s)) { k = Math.max(0.28, s - 0.12); break; }
      }
    }
    this.distK = damp(this.distK ?? 1, k, k < (this.distK ?? 1) ? 14 : 2.5, dt);
    if (this.distK < 0.999) {
      const kk = this.distK;
      cx = this.target.x + (cx - this.target.x) * kk; cz = this.target.z + (cz - this.target.z) * kk;
      cy = ty + (cy - ty) * kk + (1 - kk) * 2.2;
    }
    const g = this.terrain.groundAt(cx, cz);
    if (cy < g + 1.2) cy = g + 1.2;
    this.pos.set(cx, cy, cz);
    // look slightly ahead of the truck
    const ahead = lerp(clamp(v.fwdSpeed * 0.12, -1.5, 3.2), -0.6, m);
    this.look.set(this.target.x + fwd.x * ahead, ty, this.target.z + fwd.z * ahead);
    // cinematic override (spire ending, events)
    if (this.cinematic) {
      const c = this.cinematic;
      c.t += dt;
      this.pos.lerp(c.pos, smoothstep(0, c.blend || 1.5, c.t));
      this.look.lerp(c.look, smoothstep(0, c.blend || 1.5, c.t));
      if (c.dur && c.t > c.dur) this.cinematic = null;
    }
    this.cam.position.copy(this.pos);
    // shake
    if (this.shake > 0.001) {
      const s = this.shake * this.shake * 0.35;
      this.cam.position.x += (Math.random() - 0.5) * s; this.cam.position.y += (Math.random() - 0.5) * s; this.cam.position.z += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 2.2);
    }
    this.cam.lookAt(this.look);
    // speed fov
    const targetFov = lerp(52, 63, smoothstep(10, 34, speed)) + (opts.boost ? 4 : 0) - m * 4;
    this.fov = damp(this.fov, targetFov, 3, dt);
    if (Math.abs(this.cam.fov - this.fov) > 0.05) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
  }
}
