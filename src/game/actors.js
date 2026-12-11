// Living world: villagers, adoptable cats, Warden drones (the AI watching
// you), and random roadside events.
import * as THREE from 'three';
import { Human, HUMAN_STYLES, randomLook, Cat, CAT_DEFS } from '../models/characters.js';
import { droneMesh, sweeperBot, freighterMesh } from '../models/ai.js';
import { Bird } from '../models/animals.js';
import { itemModel } from '../models/props.js';
import { RNG, clamp, lerp, damp, dampAngle, smoothstep, wrapAngle } from '../core/util.js';
import { TOWNS, RELAYS, POIS, EVENT_CATS, sectorOf } from '../world/layout.js';
import { ITEMS, MAPLE, NPC_LINES, NPC_NAMES, LOOT_TABLES } from './data.js';

const tmpV = new THREE.Vector3();

// ------------------------------------------------------------------ villagers
export class Villagers {
  constructor(g) {
    this.g = g; this.rng = new RNG(77);
    this.npcs = [];
    for (const s of g.world.npcSpots) {
      const rng = new RNG(Math.floor(s.x * 13 + s.z * 7));
      this.npcs.push({ spot: s, style: rng.pick(HUMAN_STYLES), look: randomLook(rng), human: null, name: rng.pick(NPC_NAMES), talkT: 0, waveT: rng.range(0, 5), home: { x: s.x, z: s.z }, wander: rng.range(0, 6.28) });
    }
  }
  update(dt, focus) {
    const g = this.g;
    for (const n of this.npcs) {
      const d = Math.hypot(n.spot.x - focus.x, n.spot.z - focus.z);
      if (d < 120 && !n.human) {
        n.human = new Human(n.style, n.look);
        n.human.root.position.set(n.spot.x, g.terrain.heightAt(n.spot.x, n.spot.z), n.spot.z);
        n.human.root.rotation.y = n.spot.rot + Math.PI;
        g.scene.add(n.human.root);
      } else if (d > 140 && n.human) { g.scene.remove(n.human.root); n.human = null; }
      if (!n.human) continue;
      const h = n.human;
      // plaza folks wander a little
      if (n.spot.plaza) {
        n.wander += dt * 0.15;
        const tx = n.home.x + Math.cos(n.wander) * 2.5, tz = n.home.z + Math.sin(n.wander * 1.3) * 2.5;
        const p = h.root.position;
        const dx = tx - p.x, dz = tz - p.z, dd = Math.hypot(dx, dz);
        if (dd > 0.3 && d > 9) { p.x += dx / dd * dt * 0.9; p.z += dz / dd * dt * 0.9; h.root.rotation.y = dampAngle(h.root.rotation.y, Math.atan2(dx, dz), 4, dt); h.state = 'walk'; }
        else if (h.state === 'walk') h.state = 'idle';
        p.y = g.terrain.heightAt(p.x, p.z);
      }
      // greet the truck
      const truckNear = d < 14;
      if (truckNear) {
        const p = h.root.position;
        const ang = Math.atan2(focus.x - p.x, focus.z - p.z);
        h.root.rotation.y = dampAngle(h.root.rotation.y, ang, 3, dt);
        n.waveT -= dt;
        if (n.waveT <= 0) { h.state = g.vehicle.speed < 3 ? (this.rng.chance(0.5) ? 'wave' : 'cheer') : 'wave'; n.waveT = this.rng.range(4, 9); n.talkT = 2.2; if (this.rng.chance(0.4) && g.vehicle.speed < 6) g.ui.say(p, this.rng.pick(NPC_LINES.greet), this.rng.pick(['wave', 'heart']), 2.4); }
      }
      n.talkT -= dt;
      if (n.talkT < 0 && (h.state === 'wave' || h.state === 'cheer')) h.state = 'idle';
      h.update(dt);
    }
  }
}

// ------------------------------------------------------------------ cats
const catDef = (id) => CAT_DEFS.find((c) => c.id === id);
export class WorldCats {
  constructor(g) {
    this.g = g;
    this.spots = g.world.catSpots.map((s) => ({ ...s, cat: s.cat, obj: null }));
    this.riding = [];
    this.flying = [];
  }
  addSpot(catId, x, z, note) { const s = { cat: catId, x, z, note, obj: null, event: true }; this.spots.push(s); return s; }
  removeSpot(s) { if (s.obj) this.g.scene.remove(s.obj.root); const i = this.spots.indexOf(s); if (i >= 0) this.spots.splice(i, 1); }
  nearest(x, z, r) {
    let best = null, bd = r;
    for (const s of this.spots) { if (this.g.state.cats.includes(s.cat)) continue; const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  update(dt, focus) {
    const g = this.g;
    for (const s of this.spots) {
      if (g.state.cats.includes(s.cat)) { if (s.obj) { g.scene.remove(s.obj.root); s.obj = null; } continue; }
      const d = Math.hypot(s.x - focus.x, s.z - focus.z);
      if (d < 90 && !s.obj) {
        s.obj = new Cat(catDef(s.cat));
        s.obj.state = ['sit', 'loaf', 'sleep'][Math.floor(Math.random() * 3)];
        s.obj.root.position.set(s.x, g.terrain.groundAt(s.x, s.z) + (s.y || 0), s.z);
        s.obj.root.rotation.y = Math.random() * 6;
        s.obj.root.scale.setScalar(1.6);
        g.scene.add(s.obj.root);
      } else if (d > 110 && s.obj) { g.scene.remove(s.obj.root); s.obj = null; }
      if (s.obj) {
        if (d < 12 && s.obj.state === 'sleep') s.obj.state = 'sit';
        if (d < 14) { const p = s.obj.root.position; s.obj.root.rotation.y = dampAngle(s.obj.root.rotation.y, Math.atan2(focus.x - p.x, focus.z - p.z), 2, dt); }
        s.obj.update(dt);
        if (d < 30 && Math.random() < dt * 0.6) g.particles.sparkle(tmpV.set(s.x, g.terrain.groundAt(s.x, s.z) + 0.9, s.z), { r: 2.4, g: 1.4, b: 2.0 }, 0.5);
      }
    }
    // jumping cats
    for (const f of this.flying.slice()) {
      f.t += dt * 1.6;
      const to = new THREE.Vector3(); g.truck.body.localToWorld(to.copy(f.spot));
      const p = f.from.clone().lerp(to, Math.min(1, f.t));
      p.y += Math.sin(Math.min(1, f.t) * Math.PI) * 2.2;
      f.cat.root.position.copy(p);
      if (f.t >= 1) {
        g.scene.remove(f.cat.root);
        this.flying.splice(this.flying.indexOf(f), 1);
        this._seat(f.cat, f.spot);
      }
    }
    for (const r of this.riding) {
      r.t = (r.t || 0) + dt;
      if (Math.random() < dt * 0.05) r.cat.state = ['sit', 'loaf', 'sleep', 'stand'][Math.floor(Math.random() * 4)];
      if (g.vehicle.speed > 18 && r.cat.state === 'sleep') r.cat.state = 'loaf';
      r.cat.update(dt);
    }
  }
  seats() { const s = this.g.truck.spots; return [s.dash, s.roof, s.passenger, s.hood]; }
  _seat(cat, spot) {
    cat.root.position.copy(spot); cat.root.position.y += spot === this.g.truck.spots.roof ? 0.0 : 0.0;
    cat.root.rotation.set(0, Math.PI * (Math.random() < 0.5 ? 0 : 0.15), 0);
    cat.root.scale.setScalar(spot === this.g.truck.spots.dash ? 0.75 : 1.0);
    cat.state = 'sit';
    this.g.truck.body.add(cat.root);
    this.riding.push({ cat, spot });
  }
  adopt(spot) {
    const g = this.g;
    const def = catDef(spot.cat);
    const seats = this.seats();
    const seat = seats[this.riding.length + this.flying.length];
    if (spot.obj) {
      g.scene.remove(spot.obj.root);
      if (seat) {
        const c = spot.obj; c.state = 'stand';
        g.scene.add(c.root);
        this.flying.push({ cat: c, from: c.root.position.clone(), spot: seat, t: 0 });
      }
      spot.obj = null;
    }
    return def;
  }
  // re-seat cats after loading a save
  restoreRiding(ids) {
    for (const id of ids.slice(0, 4)) {
      const seat = this.seats()[this.riding.length];
      if (!seat) break;
      this._seat(new Cat(catDef(id)), seat);
    }
  }
}

// ------------------------------------------------------------------ drones
export class Drones {
  constructor(g) {
    this.g = g; this.list = []; this.rng = new RNG(9);
    const homes = [];
    for (const r of RELAYS) homes.push({ x: r.pos[0], z: r.pos[1], r: 26, relay: r.id, n: r.region === 'rift' ? 2 : 1 });
    for (const p of POIS) if (p.kind === 'canyon' || p.kind === 'mine') homes.push({ x: p.pos[0], z: p.pos[1], r: 34, n: 2 });
    homes.push({ x: 40, z: 230, r: 40, n: 1 });
    for (const h of homes) for (let i = 0; i < h.n; i++) this._make(h, i);
  }
  _make(home, i) {
    const d = droneMesh('warden');
    d.root.scale.setScalar(1.6);
    this.g.scene.add(d.root);
    const o = { ...d, home, ang: i * Math.PI + this.rng.next() * 3, state: 'patrol', scanT: 0, daze: 0, pos: new THREE.Vector3(home.x, 0, home.z), vel: new THREE.Vector3(), cool: 0, carrying: null, inspectT: 0, visible: true };
    o.pos.y = this.g.terrain.heightAt(home.x, home.z) + 9;
    this.list.push(o);
  }
  update(dt, t) {
    const g = this.g;
    const truckPos = g.vehicle.rootPos(tmpV.clone());
    const contraband = g.bed.hasContraband() || (g.trailerBed && g.trailerBed.hasContraband());
    const jam = g.jammerActive;
    for (const d of this.list) {
      const distT = d.pos.distanceTo(truckPos);
      const vis = distT < 170;
      d.root.visible = vis;
      d.cool = Math.max(0, d.cool - dt);
      if (d.home.relay && g.state.relays[d.home.relay]) {
        // liberated relays: the drone retires to the Spire
        d.state = 'leave';
      }
      let target = null, speed = 6;
      const detectR = jam ? 7 : (g.catPerks.includes('jammer') ? 15 : 20);
      if (d.daze > 0) {
        d.daze -= dt; d.state = 'daze';
        d.root.rotation.y += dt * 9;
        d.pos.y += Math.sin(t * 10) * 0.02;
        d.coneMat.opacity = 0;
        if (d.daze <= 0) { d.state = 'patrol'; d.cool = 6; }
      } else if (d.state === 'leave') {
        target = new THREE.Vector3(0, 90, 0); speed = 14;
        if (d.pos.distanceTo(target) < 10) { d.root.visible = false; continue; }
      } else if (d.state === 'patrol') {
        d.ang += dt * 0.25;
        target = new THREE.Vector3(d.home.x + Math.cos(d.ang) * d.home.r, 0, d.home.z + Math.sin(d.ang) * d.home.r);
        target.y = g.terrain.heightAt(target.x, target.z) + 8 + Math.sin(t * 0.7 + d.ang) * 1.2;
        speed = 5;
        d.coneMat.opacity = damp(d.coneMat.opacity, 0.0, 4, dt);
        if (distT < detectR && d.cool <= 0 && g.mode === 'drive') {
          d.state = 'chase'; d.scanT = 0; d.inspect = !contraband;
          g.audio.play('drone');
          if (contraband) g.maple(this.rng.pick(MAPLE.drone));
        }
      } else if (d.state === 'chase') {
        target = truckPos.clone(); target.y += 5.2;
        const fwd = g.vehicle.forward(new THREE.Vector3());
        target.addScaledVector(fwd, -1.5);
        speed = 16;
        if (distT < 9) {
          d.scanT += dt * (g.catPerks.includes('jammer') ? 0.7 : 1);
          d.coneMat.opacity = 0.18 + Math.sin(t * 20) * 0.06;
          if (Math.random() < dt * 3) g.audio.play('scan');
          if (d.inspect && d.scanT > 1.6) { d.state = 'return'; d.cool = 40; g.maple('Inspection complete. You are boringly compliant. Carry on.'); }
          else if (!d.inspect && d.scanT > 3.6) {
            // confiscate one contraband item
            const bed = g.bed.hasContraband() ? g.bed : g.trailerBed;
            const it = bed && bed.items.find((x) => ITEMS[x.id].contraband);
            if (it) { bed.remove(it); d.carrying = itemModel(it.id); d.carrying.position.set(0, -0.6, 0); d.root.add(d.carrying); g.maple('Contraband confiscated. Thank you for your compliance.'); g.toast('An AI Core was confiscated!', 'bad', { ic: [{ item: 'aicore' }, 'nope'] }); g.audio.play('zap'); g.onBedChanged(); }
            d.state = 'return'; d.cool = 30;
          }
        } else d.coneMat.opacity = damp(d.coneMat.opacity, 0.04, 4, dt);
        if (distT > detectR * 2.2 || (jam && distT > 7)) { d.state = 'return'; d.cool = 8; }
        if (!contraband && !d.inspect) { d.state = 'return'; }
      } else if (d.state === 'return') {
        target = new THREE.Vector3(d.home.x, g.terrain.heightAt(d.home.x, d.home.z) + 9, d.home.z);
        speed = 9;
        d.coneMat.opacity = damp(d.coneMat.opacity, 0, 4, dt);
        if (d.pos.distanceTo(target) < 4) { d.state = 'patrol'; if (d.carrying) { d.root.remove(d.carrying); d.carrying = null; } }
      }
      if (target) {
        const dir = target.clone().sub(d.pos);
        const len = dir.length();
        if (len > 0.01) {
          const desired = dir.multiplyScalar(Math.min(speed, len * 2) / len);
          d.vel.lerp(desired, 1 - Math.exp(-3 * dt));
        }
        d.pos.addScaledVector(d.vel, dt);
        const minY = g.terrain.heightAt(d.pos.x, d.pos.z) + 3.5;
        if (d.pos.y < minY) d.pos.y = minY;
        const face = d.state === 'chase' ? Math.atan2(truckPos.x - d.pos.x, truckPos.z - d.pos.z) : Math.atan2(d.vel.x, d.vel.z);
        d.root.rotation.y = dampAngle(d.root.rotation.y, face, 4, dt);
        d.root.rotation.x = clamp(d.vel.length() * 0.02, 0, 0.3);
      }
      d.root.position.copy(d.pos);
      d.root.position.y += Math.sin(t * 2.3 + d.ang) * 0.15;
      for (const r of d.rotors) r.rotation.y += dt * 40;
      d.lens.material.color.setRGB(d.state === 'daze' ? 2.0 : 2.6, d.state === 'daze' ? 2.0 : 0.5, d.state === 'daze' ? 0.4 : 0.35);
    }
  }
  honk(pos) {
    let n = 0;
    for (const d of this.list) {
      if (d.pos.distanceTo(pos) < 24 && d.state !== 'leave' && d.root.visible) { d.daze = 6; d.state = 'daze'; d.cool = 10; n++; this.g.ui.bubble(d.pos, '?!', 1.5); }
    }
    return n;
  }
}

// ------------------------------------------------------------------ random events
export class Events {
  constructor(g) {
    this.g = g; this.rng = new RNG(Date.now() % 100000);
    this.active = [];
    this.timer = 45;   // first event comes quickly
    this.recent = [];
  }
  update(dt) {
    const g = this.g;
    if (g.mode === 'drive' && !g.cinematic && g.state.quest >= 2) this.timer -= dt;
    if (this.timer <= 0 && this.active.length === 0) {
      this.timer = this.rng.range(70, 140);
      this.trigger();
    }
    for (const e of this.active.slice()) {
      const alive = e.update(dt);
      if (!alive) { e.cleanup && e.cleanup(); this.active.splice(this.active.indexOf(e), 1); }
    }
  }
  // a point on a road ahead of the truck
  ahead(dist, side = 0) {
    const g = this.g;
    const v = g.vehicle;
    const fwd = v.forward(new THREE.Vector3()); fwd.y = 0; fwd.normalize();
    if (v.speed > 2) { const vv = v.vel.clone(); vv.y = 0; fwd.lerp(vv.normalize(), 0.5).normalize(); }
    const root = v.rootPos(new THREE.Vector3());
    // walk along the nearest road samples in the travel direction
    let best = null, bd = 1e9;
    for (const road of g.terrain.roadSamples) for (let i = 0; i < road.samples.length; i += 2) {
      const s = road.samples[i];
      const dx = s.x - root.x, dz = s.z - root.z;
      const along = dx * fwd.x + dz * fwd.z;
      if (along < dist * 0.7 || along > dist * 1.3) continue;
      const lat = Math.abs(-dx * fwd.z + dz * fwd.x);
      const score = lat + Math.abs(along - dist) * 0.3;
      if (score < bd) { bd = score; best = s; }
    }
    if (!best || bd > 60) {
      const x = root.x + fwd.x * dist, z = root.z + fwd.z * dist;
      return { x, z, dir: Math.atan2(fwd.z, fwd.x) };
    }
    const nx = -Math.sin(best.dir), nz = Math.cos(best.dir);
    return { x: best.x + nx * side, z: best.z + nz * side, dir: best.dir };
  }
  trigger(force) {
    const g = this.g;
    const pool = [
      ['strayCat', EVENT_CATS.some((c) => !g.state.cats.includes(c) && !g.catsPending.includes(c)) ? 1.3 : 0],
      ['giftDrop', 1], ['scrapRain', 1], ['dustDevil', sectorOf(g.vehicle.pos.x, g.vehicle.pos.z) === 'dust' || sectorOf(g.vehicle.pos.x, g.vehicle.pos.z) === 'rift' ? 1.2 : 0.4],
      ['runawayTyre', 0.8], ['hitchhiker', g.passenger ? 0 : 1], ['gooseThief', g.bed.items.length >= 2 ? 0.9 : 0], ['chickens', 1], ['sweeper', 0.7], ['survey', g.state.settings.subs ? 0.6 : 0], ['balloon', 0.9],
    ];
    let name = force;
    if (!name) {
      const filtered = pool.filter(([n, w]) => w > 0 && !this.recent.includes(n));
      let tot = 0; for (const [, w] of filtered) tot += w;
      let r = this.rng.next() * tot;
      for (const [n, w] of filtered) { r -= w; if (r <= 0) { name = n; break; } }
      name = name || 'giftDrop';
    }
    this.recent.push(name); if (this.recent.length > 4) this.recent.shift();
    const e = this[name] && this[name]();
    if (e) { this.active.push(e); g.state.stats.events++; g.checkAchievements(); }
  }

  // --- stray cat on the road
  strayCat() {
    const g = this.g;
    const id = EVENT_CATS.find((c) => !g.state.cats.includes(c) && !g.catsPending.includes(c));
    if (!id) return null;
    const p = this.ahead(70, 2.6);
    const spot = g.cats.addSpot(id, p.x, p.z, 'Roadside stray');
    g.catsPending.push(id);
    g.maple('Unregistered feline on the road ahead. Please do not adopt it. I can tell you are going to adopt it.');
    let t = 0;
    return { update: (dt) => { t += dt; const d = Math.hypot(p.x - g.vehicle.pos.x, p.z - g.vehicle.pos.z); if (g.state.cats.includes(id)) return false; if (t > 30 && d > 220) { g.cats.removeSpot(spot); g.catsPending.splice(g.catsPending.indexOf(id), 1); return false; } return true; } };
  }
  // --- courier drone drops a gift crate
  giftDrop() {
    const g = this.g;
    const p = this.ahead(45, 6);
    const d = droneMesh('courier'); d.root.scale.setScalar(2);
    const start = new THREE.Vector3(p.x + 80, g.terrain.heightAt(p.x, p.z) + 40, p.z - 60);
    d.root.position.copy(start); g.scene.add(d.root);
    const crate = itemModel('crate'); crate.position.set(0, -0.55, 0); crate.scale.setScalar(0.6); d.root.add(crate);
    const target = new THREE.Vector3(p.x, g.terrain.heightAt(p.x, p.z) + 12, p.z);
    let st = 0, t = 0;
    g.maple('A gift from your municipal AI. It is not a bribe. Bribes are much shinier.');
    return {
      update: (dt) => {
        t += dt;
        for (const r of d.rotors) r.rotation.y += dt * 40;
        if (st === 0) { d.root.position.lerp(target, 1 - Math.exp(-1.2 * dt)); if (d.root.position.distanceTo(target) < 1.5) { st = 1; d.root.remove(crate); g.audio.play('pop'); const b = g.world.breakables.add('crate', target.x, target.y - 0.5, target.z, 0, { loot: 'ai' }); b.awake = true; b.knocked = false; b.vy = -2; b.gift = true; } }
        else { d.root.position.y += dt * 12; d.root.position.x += dt * 10; if (t > 14) return false; }
        return t < 40;
      },
      cleanup: () => g.scene.remove(d.root),
    };
  }
  // --- freighter spills scrap along the road
  scrapRain() {
    const g = this.g;
    const a = this.ahead(60, 0), b = this.ahead(140, 0);
    const f = freighterMesh();
    const dir = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
    const y = Math.max(g.terrain.heightAt(a.x, a.z), g.terrain.heightAt(b.x, b.z)) + 34;
    const start = new THREE.Vector3(a.x - dir.x * 160, y, a.z - dir.z * 160);
    f.root.position.copy(start); f.root.rotation.y = Math.atan2(dir.x, dir.z);
    g.scene.add(f.root);
    g.maple('Attention: cargo freighter turbulence. Any falling scrap is a coincidence. Statistically.');
    g.audio.play('whoosh');
    let t = 0, dropped = 0;
    return {
      update: (dt) => {
        t += dt;
        f.root.position.addScaledVector(dir, dt * 22);
        const along = f.root.position.clone().sub(start).dot(dir);
        if (along > 140 && along < 280 && dropped < 12 && Math.random() < dt * 5) {
          dropped++;
          const id = this.rng.pick(['scrap', 'scrap', 'wire', 'scrap', 'rubber', 'battery', 'circuit']);
          const p = f.root.position;
          g.pickups.spawn(id, p.x + this.rng.range(-4, 4), p.z + this.rng.range(-4, 4), { y: p.y - 3, flying: true, vx: dir.x * 8, vz: dir.z * 8, vy: 0 });
        }
        return t < 22;
      },
      cleanup: () => g.scene.remove(f.root),
    };
  }
  // --- dust devil
  dustDevil() {
    const g = this.g;
    const p = this.ahead(55, 10);
    const pos = new THREE.Vector3(p.x, 0, p.z);
    const vel = new THREE.Vector3(Math.cos(p.dir + 1.6) * 3, 0, Math.sin(p.dir + 1.6) * 3);
    let t = 0, caught = false;
    g.maple('Localised wind event detected. Please hold on to your hat. And your scrap.');
    return {
      update: (dt) => {
        t += dt;
        pos.addScaledVector(vel, dt);
        vel.x += Math.sin(t * 0.7) * dt * 2; vel.z += Math.cos(t * 0.5) * dt * 2;
        pos.y = g.terrain.groundAt(pos.x, pos.z);
        const col = { r: 0.82, g: 0.68, b: 0.5 };
        for (let i = 0; i < 6; i++) {
          const h = Math.random() * 9, a = t * 6 + Math.random() * 6.28, r = 0.6 + h * 0.35;
          g.particles.dust(new THREE.Vector3(pos.x + Math.cos(a) * r, pos.y + h, pos.z + Math.sin(a) * r), { x: -Math.sin(a) * 6, y: 2.5, z: Math.cos(a) * 6 }, col, 0.9 + h * 0.15, 0.9);
        }
        const v = g.vehicle;
        const d = Math.hypot(v.pos.x - pos.x, v.pos.z - pos.z);
        if (d < 4.5) {
          v.w.y += dt * 9; v.vel.y += dt * 6;
          if (!caught) { caught = true; g.toast('Wheee!', 'good', { ic: ['up', 'heart'] }); g.addXP(15); g.audio.play('whoosh'); for (let i = 0; i < 3; i++) g.pickups.spawn(this.rng.pick(['scrap', 'wood', 'wire', 'gnome']), pos.x, pos.z, { y: pos.y + 6, flying: true, vx: this.rng.range(-6, 6), vz: this.rng.range(-6, 6), vy: 4 }); }
        }
        return t < 28;
      },
    };
  }
  // --- runaway tyre bouncing along the road towards you
  runawayTyre() {
    const g = this.g;
    const p = this.ahead(90, 0);
    const root = g.vehicle.rootPos(new THREE.Vector3());
    const dir = new THREE.Vector3(root.x - p.x, 0, root.z - p.z).normalize();
    const pk = g.pickups.spawn('rubber', p.x, p.z, { flying: true, vx: dir.x * 9, vz: dir.z * 9, vy: 2, wy: 0 });
    pk.bouncy = 6;
    g.maple('A tyre has achieved independence. Please do not encourage it.');
    let t = 0;
    return { update: (dt) => { t += dt; if (pk.flying === false && pk.bouncy > 0) { pk.bouncy--; pk.flying = true; pk.vy = 3.2; pk.vx = dir.x * 8; pk.vz = dir.z * 8; } return t < 20; } };
  }
  // --- hitchhiker wants a lift to a town
  hitchhiker() {
    const g = this.g;
    const towns = g.openTowns().filter((t) => t.id !== g.currentTownId());
    if (!towns.length) return null;
    const dest = this.rng.pick(towns);
    const p = this.ahead(70, 5.2);
    const rng = this.rng;
    const h = new Human(rng.pick(HUMAN_STYLES), randomLook(rng));
    h.root.position.set(p.x, g.terrain.heightAt(p.x, p.z), p.z);
    h.state = 'wave';
    g.scene.add(h.root);
    const name = rng.pick(NPC_NAMES);
    const npc = { human: h, name, dest, x: p.x, z: p.z, onboard: false };
    g.hitch = npc;
    let t = 0, chat = 8;
    return {
      update: (dt) => {
        t += dt;
        h.update(dt);
        const v = g.vehicle;
        if (!npc.onboard) {
          const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
          h.root.rotation.y = dampAngle(h.root.rotation.y, Math.atan2(v.pos.x - p.x, v.pos.z - p.z), 3, dt);
          if (d < 40 && !npc.said) { npc.said = true; g.ui.say(h.root.position, rng.pick(NPC_LINES.hitch).replace('{town}', dest.name), ['thumb', 'chev', 'pin'], 4); }
          if (npc.board) {
            npc.onboard = true; g.passenger = npc;
            g.scene.remove(h.root); h.root.position.copy(g.truck.spots.passenger); h.root.position.y -= 0.5; h.root.rotation.set(0, 0, 0); h.state = 'sit'; h.root.scale.setScalar(0.92); g.truck.body.add(h.root);
            g.toast(`${name} hopped in → ${dest.name}`, 'good', { ic: ['person', 'chev', 'pin'] });
          }
          if (t > 40 && d > 200) { g.scene.remove(h.root); g.hitch = null; return false; }
          return true;
        }
        chat -= dt;
        if (chat < 0) { chat = rng.range(14, 24); g.ui.say(g.vehicle.rootPos(new THREE.Vector3()).add(new THREE.Vector3(0, 2.4, 0)), rng.pick(NPC_LINES.ride), rng.pick(['music', 'heart']), 4.5); }
        const dd = Math.hypot(v.pos.x - dest.x, v.pos.z - dest.z);
        if (dd < 34 && v.speed < 6) {
          g.truck.body.remove(h.root); g.passenger = null; g.hitch = null;
          const pay = 45 + Math.round(t * 0.3);
          g.addBolts(pay, v.pos); g.addXP(40); g.state.stats.hitch++;
          g.ui.say(v.rootPos(new THREE.Vector3()).add(new THREE.Vector3(0, 2.4, 0)), rng.pick(NPC_LINES.thanks), ['heart', 'star'], 3);
          g.toast(`${name} paid ${pay} bolts. Five stars!`, 'good', { ic: ['person', 'star', 'bolt'], n: `+${pay}` });
          g.checkAchievements();
          return false;
        }
        return true;
      },
      cleanup: () => { if (h.root.parent) h.root.parent.remove(h.root); },
    };
  }
  // --- a goose steals something from the bed
  gooseThief() {
    const g = this.g;
    const b = new Bird('goose');
    b.root.scale.setScalar(1.7);
    const root = g.vehicle.rootPos(new THREE.Vector3());
    const side = g.vehicle.right(new THREE.Vector3());
    const start = root.clone().addScaledVector(side, 14);
    b.root.position.set(start.x, g.terrain.groundAt(start.x, start.z), start.z);
    g.scene.add(b.root);
    let st = 'approach', t = 0, item = null, carried = null, run = new THREE.Vector3();
    g.audio.play('honk_goose');
    g.maple('Warning: a goose. I do not control the geese. Nobody controls the geese.');
    return {
      update: (dt) => {
        t += dt; b.update(dt);
        const pos = b.root.position;
        const truck = g.vehicle.rootPos(new THREE.Vector3());
        if (st === 'approach') {
          const dir = truck.clone().sub(pos); dir.y = 0; const d = dir.length();
          b.speed = 1; pos.addScaledVector(dir.normalize(), dt * 7);
          b.root.rotation.y = Math.atan2(dir.x, dir.z);
          if (d < 2.2) {
            const top = g.bed.topItem();
            if (top) { item = top.id; g.bed.remove(top); g.onBedChanged(); carried = itemModel(item); carried.scale.setScalar(0.5); carried.position.set(0, 0.55, 0.45); b.root.add(carried); g.audio.play('honk_goose'); g.toast(`The goose stole your ${ITEMS[item].name}! Chase it!`, 'bad', { ic: [{ item }, 'question'] }); }
            st = 'flee'; run.set(pos.x - truck.x, 0, pos.z - truck.z).normalize();
          }
          if (t > 25) st = 'flee';
        } else if (st === 'flee') {
          b.speed = 2;
          run.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(t * 3) * dt * 1.5);
          pos.addScaledVector(run, dt * 6.5);
          b.root.rotation.y = Math.atan2(run.x, run.z);
          if (Math.random() < dt * 0.6) g.audio.play('honk_goose');
          if (pos.distanceTo(truck) < 3 && item) {
            g.pickups.spawn(item, pos.x, pos.z, { y: pos.y + 0.8, flying: true, vy: 4, vx: run.x * 2, vz: run.z * 2 });
            b.root.remove(carried); item = null; g.toast('You caught the goose! It dropped your loot.', 'good', { ic: ['check', 'heart'] }); g.addXP(25); g.particles.burst(pos.clone().add(new THREE.Vector3(0, 0.6, 0)), { r: 1, g: 1, b: 1 }, 14, 3, 0.25, 0);
            st = 'leave';
          }
          if (t > 45) st = 'leave';
        } else {
          pos.addScaledVector(run, dt * 9); pos.y += dt * 4; b.speed = 3;
          if (t > 52) return false;
        }
        if (st !== 'leave') pos.y = g.terrain.groundAt(pos.x, pos.z);
        return t < 60;
      },
      cleanup: () => g.scene.remove(b.root),
    };
  }
  // --- chickens crossing the road
  chickens() {
    const g = this.g;
    const p = this.ahead(60, 0);
    const nx = -Math.sin(p.dir), nz = Math.cos(p.dir);
    const flock = [];
    for (let i = 0; i < 6; i++) {
      const b = new Bird('chicken'); b.root.scale.setScalar(1.5);
      const o = this.rng.range(-3, 3);
      const x = p.x + nx * (-8 - i * 1.4) + Math.cos(p.dir) * o, z = p.z + nz * (-8 - i * 1.4) + Math.sin(p.dir) * o;
      b.root.position.set(x, g.terrain.groundAt(x, z), z);
      b.root.rotation.y = Math.atan2(nx, nz);
      g.scene.add(b.root); flock.push({ b, fly: 0, vel: new THREE.Vector3() });
    }
    let t = 0, gentle = true, rewarded = false;
    g.maple('Poultry crossing in progress. Please yield to the chickens. They have right of way. I scheduled it.');
    return {
      update: (dt) => {
        t += dt;
        const v = g.vehicle, truck = v.rootPos(new THREE.Vector3());
        let near = false;
        for (const f of flock) {
          const pos = f.b.root.position;
          if (f.fly > 0) { f.fly -= dt; pos.addScaledVector(f.vel, dt); f.vel.y -= 9 * dt; const gy = g.terrain.groundAt(pos.x, pos.z); if (pos.y < gy) { pos.y = gy; f.vel.set(0, 0, 0); } f.b.speed = 0; f.b.update(dt); continue; }
          const d = pos.distanceTo(truck);
          if (d < 12) near = true;
          if (d < 2.6 && v.speed > 4) {
            f.fly = 1.6; f.vel.set((pos.x - truck.x) * 2, 6, (pos.z - truck.z) * 2); gentle = false;
            g.audio.play('cluck'); g.particles.burst(pos.clone().add(new THREE.Vector3(0, 0.5, 0)), [{ r: 1, g: 0.95, b: 0.85 }, { r: 0.9, g: 0.7, b: 0.5 }], 10, 3, 0.2, 0);
          }
          if (t > 1.5) { pos.x += nx * dt * 1.1; pos.z += nz * dt * 1.1; f.b.speed = 1; f.b.root.rotation.y = Math.atan2(nx, nz); pos.y = g.terrain.groundAt(pos.x, pos.z); }
          if (Math.random() < dt * 0.3) g.audio.play('cluck');
          f.b.update(dt);
        }
        if (near && v.speed < 2.5 && gentle && !rewarded && t > 4) { rewarded = true; g.toast('Chicken Whisperer! +20 bolts', 'good', { ic: ['heart', 'bolt'], n: '+20' }); g.addBolts(20, truck); g.addXP(20); }
        return t < 26;
      },
      cleanup: () => flock.forEach((f) => g.scene.remove(f.b.root)),
    };
  }
  // --- a lost sweeper bot
  sweeper() {
    const g = this.g;
    const p = this.ahead(55, 3);
    const bot = sweeperBot(); bot.root.scale.setScalar(1.6);
    bot.root.position.set(p.x, g.terrain.groundAt(p.x, p.z), p.z);
    g.scene.add(bot.root);
    const ev = { bot, x: p.x, z: p.z, fixed: false };
    g.lostBot = ev;
    let t = 0, ang = Math.random() * 6;
    return {
      update: (dt) => {
        t += dt;
        bot.brush.rotation.x += dt * 12;
        const pos = bot.root.position;
        if (!ev.fixed) {
          ang += Math.sin(t * 0.8) * dt;
          pos.x += Math.sin(ang) * dt * 0.8; pos.z += Math.cos(ang) * dt * 0.8; bot.root.rotation.y = ang;
          ev.x = pos.x; ev.z = pos.z;
          if (Math.random() < dt * 0.3) g.ui.say(pos.clone().add(new THREE.Vector3(0, 1.8, 0)), ['beep?', 'boop... lost', 'where is road', '404: home'][Math.floor(Math.random() * 4)], ['question'], 1.8);
          bot.eye.material.color.setRGB(2.6, 0.4 + Math.sin(t * 8) * 0.3, 0.3);
        } else {
          if (ev.fixedAt === undefined) ev.fixedAt = t;
          bot.eye.material.color.setRGB(0.4, 2.4, 1.2);
          pos.addScaledVector(new THREE.Vector3(Math.sin(bot.root.rotation.y), 0, Math.cos(bot.root.rotation.y)), dt * 3);
          if (t > ev.fixedAt + 8) return false;
        }
        pos.y = g.terrain.groundAt(pos.x, pos.z);
        if (!ev.fixed && t > 60 && Math.hypot(g.vehicle.pos.x - pos.x, g.vehicle.pos.z - pos.z) > 200) return false;
        return t < 120;
      },
      cleanup: () => { g.scene.remove(bot.root); if (g.lostBot === ev) g.lostBot = null; },
    };
  }
  survey() {
    const g = this.g;
    g.ui.survey();
    return null;
  }
  // --- supply crate under a balloon
  balloon() {
    const g = this.g;
    const p = this.ahead(70, 9);
    const grp = new THREE.Group();
    const balloonMat = new THREE.MeshStandardMaterial({ color: 0xe8604a, roughness: 0.6 });
    const bal = new THREE.Mesh(new THREE.SphereGeometry(1.4, 20, 14), balloonMat); bal.scale.y = 1.2; bal.position.y = 4; bal.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(1.41, 0.08, 6, 24), new THREE.MeshStandardMaterial({ color: 0xf2ead7 })); stripe.rotation.x = Math.PI / 2; stripe.position.y = 4;
    grp.add(bal); grp.add(stripe);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.6, 4), new THREE.MeshStandardMaterial({ color: 0x8a6a4a })); rope.position.y = 1.5; grp.add(rope);
    const crate = itemModel('crate'); crate.scale.setScalar(0.8); grp.add(crate);
    const gy = g.terrain.groundAt(p.x, p.z);
    grp.position.set(p.x, gy + 40, p.z);
    g.scene.add(grp);
    g.maple('A balloon. Carrying a crate. I did not authorise festive logistics.');
    let t = 0, landed = false;
    return {
      update: (dt) => {
        t += dt;
        if (!landed) {
          grp.position.y -= dt * 2.6; grp.position.x += Math.sin(t * 0.5) * dt * 0.8; grp.rotation.y += dt * 0.3;
          const gg = g.terrain.groundAt(grp.position.x, grp.position.z);
          if (grp.position.y <= gg + 0.05) { landed = true; grp.remove(crate); g.world.breakables.add('crate', grp.position.x, gg, grp.position.z, 0, { loot: 'sunken' }); g.audio.play('clunk'); }
        } else { grp.position.y += dt * 3; bal.scale.multiplyScalar(1 - dt * 0.05); if (t > 60 || grp.position.y > 120) return false; }
        return t < 90;
      },
      cleanup: () => g.scene.remove(grp),
    };
  }
}
