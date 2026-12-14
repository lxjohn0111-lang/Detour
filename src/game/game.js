// The game orchestrator: boots the world, owns the truck/crane/bed, runs the
// frame loop and implements every gameplay rule (interactions, gates, relays,
// economy, progression, directives, saving).
import * as THREE from 'three';
import { Renderer, detectQuality } from '../render/renderer.js';
import { Atmosphere } from '../render/sky.js';
import { globalUniforms } from '../render/materials.js';
import { Particles } from '../render/particles.js';
import { Terrain, SURF, SURF_DUST } from '../world/terrain.js';
import { World } from '../world/world.js';
import { regionWeights, sectorOf, TOWNS, GATES, REGIONS } from '../world/layout.js';
import { buildTruck, buildTrailer, PAINTS } from '../models/truck.js';
import { CAT_DEFS } from '../models/characters.js';
import { Vehicle, Trailer } from './vehicle.js';
import { Input } from './input.js';
import { ChaseCam } from './camera.js';
import { CraneCtl } from './crane.js';
import { Bed } from './inventory.js';
import { Pickups } from './pickups.js';
import { Audio } from './audio.js';
import { UI, ICON } from './ui.js';
import { UP_IC, GAD_IC, GATE_IC } from './icons.js';
import { Villagers, WorldCats, Drones, Events } from './actors.js';
import { Guide } from './guide.js';
import { MAIN, makeRequest, makeDirective } from './quests.js';
import { ITEMS, MATERIALS, UPGRADES, GADGETS, PROJECTS, ACHIEVEMENTS, MAPLE, TRAILER_SIZE, CAT_PERKS, LOOT_TABLES } from './data.js';
import { SAVE_KEY, mergeState, xpForLevel, upgradeCost, truckStats, canAfford, pay } from './state.js';
import { RNG, clamp, damp, smoothstep } from '../core/util.js';
import { setRboxSeg } from '../models/geo.js';

const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
const SECTOR_ORDER = ['dust', 'turbine', 'flood', 'frost', 'rift'];
const SECTOR_GATE = { turbine: 'gate0', flood: 'gate1', frost: 'gate2', rift: 'gate3' };
const plural = (name, n) => (n > 1 && !name.endsWith('s') ? name + 's' : name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Game {
  constructor(sdk) {
    this.sdk = sdk;
    this.rng = new RNG((Date.now() % 1e6) | 0);
    this.time = 0;            // seconds of play this session
    this.mode = 'drive';
    this.paused = false;
    this.cinematic = false;
    this.catsPending = [];
    this.passenger = null; this.hitch = null; this.lostBot = null;
    this.doubleNextSale = false;
    this.quests = MAIN;
    this._timers = { save: 15, ach: 1, quest: 0.25, income: 60, idle: 110, directive: 240, respawn: 5, fuelWarn: 0, laser: 0, tip: 0, reset: 0 };
    this.saw = 0; this.toolHold = 0;
    this.airMax = 0;
    this.touch = false;
  }

  // ===================================================================== boot
  async boot(progress) {
    const sdk = this.sdk;
    // ---- save
    let saved = null;
    try { const raw = sdk.getItem(SAVE_KEY); this._lastSaveRaw = raw; if (raw) saved = JSON.parse(raw); } catch (e) { saved = null; }
    this.isNew = !saved;
    this.state = mergeState(saved);
    const st = this.state;
    if (!(st.time > 5)) st.time = 40;
    // ---- quality
    const qSetting = st.settings.quality;
    this.quality = qSetting === 'auto' ? detectQuality(sdk.device) : qSetting === 'medium' ? 'med' : qSetting;
    if (/[?&]q=(low|med|high)/.test(location.search)) this.quality = location.search.match(/[?&]q=(low|med|high)/)[1];
    // on CrazyGames trust the platform's device detection (touch laptops stay on keyboard controls)
    this.touch = /[?&]touch=1/.test(location.search) || (sdk.ready ? sdk.device !== 'desktop'
      : sdk.device !== 'desktop' || (matchMedia('(pointer: coarse)').matches && 'ontouchstart' in window));
    // ---- renderer / scene
    progress(0.04, 'Warming up the engine');
    const canvas = document.getElementById('c');
    this.R = new Renderer(canvas, this.quality);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 2600);
    this.atm = new Atmosphere(this.scene, this.quality, this.R.renderer);
    this.particles = new Particles(this.scene, this.quality);
    await sleep(0);
    progress(0.1, 'Shaping the land');
    setRboxSeg(1);   // lighter bevels for the many world props
    this.terrain = new Terrain();
    this.terrain.build(this.scene, this.quality);
    await sleep(0);
    this.world = new World(this.scene, this.terrain, this.quality);
    await this.world.build((p, msg) => progress(0.12 + p * 0.74, msg));
    progress(0.88, 'Fueling up Mule');
    setRboxSeg(2);
    // ---- truck
    this.truck = buildTruck(PAINTS[st.paint] || PAINTS[0]);
    this.scene.add(this.truck.root);
    this.truck.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.vehicle = new Vehicle(this.truck, this.terrain, this.world);
    this.crane = new CraneCtl(this.truck, this.vehicle);
    this.crane.onEvent = (e) => this.audio.play(e === 'grip' ? 'grip' : 'store');
    this.bed = new Bed(this.truck.bed, [4, 5, 1], { x: -0.72, z: -1.05 }, 'Truck bed');
    this.trailerBed = null; this.trailer = null;
    this.chase = new ChaseCam(this.camera, this.terrain);
    this.pickups = new Pickups(this.scene, this.terrain, this.world);
    this.input = new Input(canvas);
    this.audio = new Audio();
    this.audio.vol.music = st.settings.music; this.audio.vol.sfx = st.settings.sfx;
    this.ui = new UI(this);
    if (!this.touch) document.getElementById('spdunit').textContent = st.settings.units === 'mph' ? 'mph' : 'km/h';
    // ---- actors
    this.villagers = new Villagers(this);
    this.cats = new WorldCats(this);
    this.drones = new Drones(this);
    this.events = new Events(this);
    this.guide = new Guide(this);
    progress(0.94, 'Reading the logbook');
    this.applySave();
    progress(1, 'Ready');
    // ---- platform hooks
    sdk.onPause = () => { this.paused = true; this.audio.setPaused(true); };
    sdk.onResume = () => { this.paused = false; this.audio.setPaused(false); this.last = performance.now(); };
    sdk.onMute = (m) => this.audio.setMuted(m);
    if (sdk.platformMuted) this.audio.setMuted(true);
    const unlock = () => { this.audio.init(); if (sdk.platformMuted) this.audio.setMuted(true); };
    addEventListener('pointerdown', unlock); addEventListener('keydown', unlock); addEventListener('touchstart', unlock, { passive: true });
    addEventListener('touchend', unlock, { passive: true }); addEventListener('click', unlock); // iOS resumes audio only from these
    // a guest who logs in mid-session: the SDK swaps in the account's save, so reload into it
    sdk.onAuth = () => {
      this._holdSave = true;
      setTimeout(() => {
        const raw = sdk.getItem(SAVE_KEY);
        if (raw && raw !== this._lastSaveRaw) { location.reload(); return; }
        this._holdSave = false; this.save();
      }, 1500);
    };
    addEventListener('resize', () => this.onResize());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.save(); });
    addEventListener('pagehide', () => this.save());
    this.onResize();
    if (this.touch) this.ui.enableTouch();
    // warm up shaders + scatter around the truck before showing
    this.world.update(0.016, 0, this.vehicle.pos, this.camera, this);
    this.world.scatter._timer = 0; this.world.scatter.update(1, this.camera, this.vehicle.pos);
    for (let i = 0; i < 40; i++) this.atm.update(0.1, regionWeights(this.vehicle.pos.x, this.vehicle.pos.z), this.vehicle.pos, st.time);
    this.chase.update(0.016, this.vehicle, this.input);
    try { this.R.renderer.compile(this.scene, this.camera); } catch (e) { /* ignore */ }
  }

  applySave() {
    const st = this.state, w = this.world;
    for (const g of w.gates) if (st.gates[g.id]) w.setGateOpen(g);
    for (const r of w.relays) if (st.relays[r.id]) w.setRelayDone(r);
    w.setSpireLamps(st.keys);
    if (st.ending) { w.setGateOpen(w.spireGate); w.spireGate.state = 'open'; }
    for (const id in st.proj) if (st.proj[id]) w.setProjectBuilt(id, true);
    if (st.gad.trailer) this.attachTrailer();
    this.applyStats(true);
    // vehicle placement
    const sp = st.pos && Number.isFinite(st.pos.x) && this.terrain.waterDepthAt(st.pos.x, st.pos.z) < 0.4 && Math.hypot(st.pos.x, st.pos.z) < 620 ? st.pos : w.spawn;
    this.vehicle.place(sp.x, sp.z, sp.rot);
    this.vehicle.fuel = clamp(st.fuel ?? this.vehicle.fuelMax, 0, this.vehicle.fuelMax);
    if (this.vehicle.fuel <= 0.5) this.vehicle.fuel = 25;
    this.vehicle.odometer = (st.stats.km || 0) * 1000;
    this.bed.load(st.bed);
    if (this.trailerBed) this.trailerBed.load(st.trailerBed);
    this.cats.restoreRiding(st.cats);
    this.onBedChanged(true);
    // salvage
    this.pickups.fillSpawns(this.world.lootSpawns.filter((s) => this.sectorOpen(s.sector)), this.openSectors(), 0.7);
    for (const [id, x, z] of st.loose || []) if (ITEMS[id]) this.pickups.spawn(id, x, z);
    st.directive = null;
    // quest start hooks
    this._startQuest();
    // welcome back: offline income + daily gift
    const now = Date.now();
    const inc = this.incomePerMin();
    if (!this.isNew && inc > 0) {
      const mins = clamp((now - (st.lastIncome || now)) / 60000, 0, 180);
      const earned = Math.floor(mins * inc);
      if (earned > 0) { st.bolts += earned; st.stats.earned += earned; setTimeout(() => this.toast(`While you were away, Pebble Creek earned ${ICON.bolt} ${earned}`, 'good', { ic: ['garage', 'bolt'], n: `+${earned}` }), 2500); }
    }
    st.lastIncome = now;
    const today = new Date().toDateString();
    if (st.daily.day !== today) {
      const yest = new Date(Date.now() - 86400000).toDateString();
      st.daily.streak = st.daily.day === yest ? st.daily.streak + 1 : 1;
      st.daily.day = today;
      const gift = 25 + 15 * Math.min(st.daily.streak, 7);
      if (!this.isNew) setTimeout(() => { this.addBolts(gift, this.vehicle.pos); this.toast(`Daily delivery · day ${st.daily.streak} streak · +${gift} bolts`, 'good', { ic: ['box', 'bolt'], n: `+${gift}` }); }, 4500);
    }
  }

  start() {
    this.last = performance.now();
    this.sdk.loadingStop();
    this.sdk.gameplayStart();
    this.ui.big('DUSTLINE', '', 3000);
    setTimeout(() => this.maple(this.isNew ? MAPLE.intro[0] : this.rng.pick(MAPLE.idle)), 2600);
    if (this.isNew) setTimeout(() => this.maple(MAPLE.intro[1]), 9000);
    const loop = () => {
      requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (this.paused) return;
      this.frame(dt);
    };
    requestAnimationFrame(loop);
  }

  onResize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.R.resize();
    this.particles.setScale(innerHeight * Math.min(devicePixelRatio, this.R.maxDpr || 1));
    this.ui?.layout();
  }

  // ================================================================ helpers
  get catPerks() {
    const list = this.state.cats.map((id) => (CAT_DEFS.find((c) => c.id === id) || {}).perk).filter(Boolean);
    return list;
  }
  get perkMult() { return this.state.proj.shelter ? 2 : 1; }
  has(perk) { return this.catPerks.includes(perk); }
  get jammerActive() { return !!this.state.gad.jammer; }
  sectorOpen(s) { return this.openSectors().includes(s) || s === 'spire'; }
  openSectors() {
    const g = this.state.gates, out = ['dust'];
    if (g.gate0) out.push('turbine');
    if (g.gate1 && g.gate0) out.push('flood');
    if (g.gate2 && g.gate1 && g.gate0) out.push('frost');
    if ((g.gate3 && out.includes('frost')) || g.gate4) out.push('rift');
    return out;
  }
  openTowns() { const s = this.openSectors(); return TOWNS.filter((t) => s.includes(t.region)); }
  currentTownId() { const p = this.vehicle.pos; const t = TOWNS.find((tt) => Math.hypot(tt.x - p.x, tt.z - p.z) < 48); return t ? t.id : null; }
  currentQuest() { return this.quests[Math.min(this.state.quest, this.quests.length - 1)]; }
  loadKg() { return this.bed.weight() + (this.trailerBed ? this.trailerBed.weight() : 0); }
  countAll(id) { return this.bed.count(id) + (this.trailerBed ? this.trailerBed.count(id) : 0); }
  takeAll(needs) {
    for (const k in needs) {
      let n = needs[k];
      const a = Math.min(n, this.bed.count(k)); if (a) this.bed.take({ [k]: a }); n -= a;
      if (n > 0 && this.trailerBed) this.trailerBed.take({ [k]: n });
    }
    this.onBedChanged();
  }
  nearestPickupPos(id) {
    let best = null, bd = 1e12; const p = this.vehicle.pos;
    for (const k of this.pickups.list) {
      if (k.id !== id || k.held || !this.sectorOpen(sectorOf(k.x, k.z))) continue;
      const d = (k.x - p.x) ** 2 + (k.z - p.z) ** 2; if (d < bd) { bd = d; best = k; }
    }
    return best ? { x: best.x, z: best.z, kind: 'item', item: id } : null;
  }
  // where to go for the first part still missing from the bed (depot → garage, else the nearest one lying around)
  needTarget(need) {
    const p = this.vehicle.pos, gar = this.world.towns.pebble.garage;
    for (const [k, n] of Object.entries(need)) {
      if (this.countAll(k) >= n) continue;
      const it = this.nearestPickupPos(k);
      const inDepot = (this.state.depot[k] || 0) > 0;
      if (inDepot && (!it || Math.hypot(it.x - p.x, it.z - p.z) > Math.hypot(gar.x - p.x, gar.z - p.z))) return { x: gar.x, z: gar.z, kind: 'place' };
      if (it) return it;
    }
    return null;
  }
  // a road point ahead of the garage for the very first drive
  driveWaypoint() {
    if (this._wp) return this._wp;
    const sp = this.world.spawn;
    const ring = this.terrain.roadSamples.find((r) => r.closed) || this.terrain.roadSamples[0];
    let best = null, bd = 1e9;
    for (const s of ring.samples) { const d = Math.abs(Math.hypot(s.x - sp.x, s.z - sp.z) - 150); if (d < bd) { bd = d; best = s; } }
    this._wp = best ? { x: best.x, z: best.z, kind: 'place' } : null;
    return this._wp;
  }
  // the one place the arrow points at right now
  guideTarget() {
    if (this.cinematic) return null;
    const q = this.currentQuest();
    const t = q && q.target && q.target(this);
    if (t) return { x: t.x, z: t.z, kind: t.kind || 'place' };
    if (this.passenger && this.hitch) return { x: this.hitch.dest.x, z: this.hitch.dest.z, kind: 'place' };
    return null;
  }
  relayPos(id) { const r = this.world.relays.find((x) => x.id === id); return r ? r.socket : null; }
  incomePerMin() { let s = 0; for (const p of PROJECTS) if (this.state.proj[p.id]) s += p.income; return s; }
  priceMult() { return 1 + (this.has('bolts') ? 0.1 * this.perkMult : 0); }
  toast(text, kind, opt) { this.ui.toast(text, kind, opt); }
  maple(line) { if (line) this.ui.radio(line); }
  tip(id, text) { if (this.state.tips[id] || !this.state.settings.subs) return; this.state.tips[id] = 1; this.toast(text, 'tip'); }

  addBolts(n, pos) {
    n = Math.round(n);
    if (!n) return;
    this.state.bolts += n;
    if (n > 0) { this.state.stats.earned += n; this.audio.play('coins'); }
    if (pos && n > 0) this.ui.bubble(new THREE.Vector3(pos.x, (pos.y ?? this.terrain.heightAt(pos.x, pos.z)) + 0.4, pos.z), `<b class="gain">+${n}</b>`, 1.3);
  }
  addXP(n) {
    const st = this.state;
    n = Math.round(n * (this.has('xp') ? 1 + 0.1 * this.perkMult : 1));
    st.xp += n;
    let need = xpForLevel(st.level);
    while (st.xp >= need) {
      st.xp -= need; st.level++;
      need = xpForLevel(st.level);
      const reward = 20 + st.level * 10;
      st.bolts += reward; st.stats.earned += reward;
      this.audio.play('level');
      this.ui.splash([{ lvl: st.level }, 'up', { bolt: `+${reward}` }, ...(st.level % 2 === 0 ? ['paint'] : [])], 2800);
      this.particles.burst(this.vehicle.rootPos(tmp).add(tmp2.set(0, 2, 0)), [{ r: 2.4, g: 1.6, b: 0.5 }, { r: 2.4, g: 2.2, b: 1.4 }], 40, 7, 0.3, 3);
    }
  }

  // derived stats + visual parts
  applyStats(initial = false) {
    const st = this.state, v = this.vehicle, T = this.truck;
    const s = this.stats = truckStats(st, this.catPerks);
    const load = this.loadKg();
    const over = load > s.maxLoad;
    v.stats.power = s.power * (over ? 0.7 : 1);
    v.stats.maxSpeed = s.maxSpeed * (over ? 0.72 : 1);
    v.stats.grip = s.grip; v.stats.susp = s.susp; v.stats.armor = s.armor; v.stats.reverse = s.reverse;
    v.fuelMax = s.fuelMax; v.fuelEff = s.fuelEff;
    if (v.fuel > v.fuelMax) v.fuel = v.fuelMax;
    v.snorkel = !!st.gad.snorkel;
    this.crane.level = s.craneLevel; this.crane.speedBonus = s.craneSpeed * this.perkMult;
    this.pickups.luck = this.has('luck') ? 0.1 * this.perkMult : 0;
    if (!initial || this.bed.layers !== s.bedSize[2]) this.bed.setSize(s.bedSize);
    const o = T.opt, u = st.up, gd = st.gad;
    o.bullbar.visible = u.armor >= 1; o.plates.visible = u.armor >= 2; o.cage.visible = u.armor >= 3;
    o.stacks.visible = u.engine >= 2; o.scoop.visible = u.engine >= 4;
    o.cans.visible = u.tank >= 2; o.spare.visible = u.tires >= 3; o.rails.visible = u.bed >= 2;
    o.snorkel.visible = !!gd.snorkel; o.jammer.visible = !!gd.jammer; o.lightbar.visible = !!gd.lightbar;
    o.scanner.visible = !!gd.scanner; o.net.visible = !!gd.net;
    this._frontTool();
    // lifted suspension look with better tyres
    T.body.position.y = 0;
  }
  _frontTool() {
    const gd = this.state.gad, o = this.truck.opt;
    const sec = sectorOf(this.vehicle.pos.x, this.vehicle.pos.z);
    const plow = gd.plow && (sec === 'frost' || !gd.cutter);
    o.plow.visible = !!plow; o.cutter.visible = !!gd.cutter && !plow;
  }
  attachTrailer() {
    if (this.trailer) return;
    const m = buildTrailer(this.truck.paint);
    m.root.traverse((x) => { if (x.isMesh) { x.castShadow = true; x.receiveShadow = true; } });
    this.scene.add(m.root);
    this.trailerModel = m;
    this.trailer = new Trailer(m, this.terrain);
    this.vehicle.trailer = this.trailer;
    this.trailer.reset(this.vehicle);
    this.trailerBed = new Bed(m.bed, TRAILER_SIZE, { x: -0.72, z: -0.9 }, 'Trailer');
  }
  onBedChanged(silent = false) {
    const load = this.loadKg();
    this.vehicle.cargoMass = load;
    this.vehicle.setMass(this.vehicle.baseMass + load);
    const wasOver = this._over;
    this.applyStats(true);
    this._over = load > this.stats.maxLoad;
    if (this._over && !wasOver && !silent) this.toast('Overloaded! Mule feels sluggish. Upgrade the bed or tyres.', 'bad', { ic: ['weight', 'down'] });
    if (this.ui.panelOpen === 'bed') this.ui.render();
  }

  // ================================================================ frame
  frame(dt) {
    const st = this.state, v = this.vehicle, inp = this.input;
    this.time += dt;
    st.time += dt;
    st.stats.playTime += dt;
    globalUniforms.uTime.value += dt;
    const panel = !!this.ui.panelOpen;
    // ------------------------------------------------ driving input
    const ax = this.simInput || inp.axes();
    if (this.mode === 'drive' && !panel && !this.cinematic) {
      v.input.throttle = ax.throttle; v.input.brake = ax.brake; v.input.steer = ax.steer; v.input.handbrake = ax.hb;
    } else { v.input.throttle = 0; v.input.brake = 0; v.input.steer = 0; v.input.handbrake = true; }
    v.update(dt);
    this._vehicleEvents(dt);
    // ------------------------------------------------ keys
    if (!this.cinematic) this._keys(panel);
    // ------------------------------------------------ crane + bed
    this.crane.update(dt, this.scene, (h, wp) => {
      const p = this.pickups.spawn(h.id, wp.x, wp.z, { y: wp.y, flying: true, vy: 0.5, cond: h.bedItem ? h.bedItem.cond : 1 });
      p.rot = v.yaw;
    });
    if (this.crane.busy() && this.crane.state === 'grab' && v.speed > 5.5) { this.crane.cancel(this.world); this.toast('Too fast for the crane! Stop to grab salvage.', 'bad', { ic: ['slow', 'hook'] }); }
    const bump = clamp(Math.abs(v.vel.y) * 0.2 + (v.grounded < 4 ? 0.2 : 0), 0, 1) * smoothstep(2, 15, v.speed);
    this.bed.update(dt, bump);
    if (this.trailerBed) this.trailerBed.update(dt, bump);
    // ------------------------------------------------ world + actors
    const focus = v.rootPos(tmp.clone());
    this.chase.mode = panel && this.ui.panelOpen === 'bed' ? 'crane' : 'chase';
    this.chase.update(dt, v, panel ? { orbit: { dx: 0, dy: 0, zoom: 0, lastT: 0 } } : inp, { blocked: this._camBlocked || (this._camBlocked = (x, z) => this._blockedAt(x, z)) });
    if (!st.settings.shake) this.chase.shake = 0;
    this.world.update(dt, this.time, focus, this.camera, this);
    this.pickups.update(dt, focus, this.time, this.particles);
    this.villagers.update(dt, focus);
    this.cats.update(dt, focus);
    this.drones.update(dt, this.time);
    this.events.update(dt);
    this._breakables(focus);
    this._kickPickups(focus);
    this._gatesLogic(dt, focus);
    this._effects(dt, focus);
    this.particles.update(dt);
    this.guide.update(dt, panel || this.cinematic);
    // ------------------------------------------------ atmosphere + region
    const wts = regionWeights(focus.x, focus.z);
    this.atm.update(dt, wts, focus, st.time);
    globalUniforms.uSnow.value = damp(globalUniforms.uSnow.value, wts.frost || 0, 1, dt);
    const night = this.atm.night || 0;
    this.particles.setLight(1 - night * 1.1);
    const lights = night > 0.12 ? 1 : 0;
    for (const l of this.truck.lights) l.intensity = damp(l.intensity, lights * (st.gad.lightbar ? 70 : 45), 4, dt);
    this.truck.lensMat.emissiveIntensity = 0.35 + night * 5;
    const busy = this.crane.busy() || this.drones.list.some((d) => d.state === 'chase');
    this.truck.beacon.rotation.y += dt * (busy ? 9 : 0.5);
    this.truck.beaconMat.emissiveIntensity = busy ? 1.2 + Math.sin(this.time * 14) * 1.0 : 0.2;
    const sec = sectorOf(focus.x, focus.z);
    if (sec !== this._sector) this._enterSector(sec);
    // ------------------------------------------------ interactions + progress
    this._interact(dt, panel);
    this._timersTick(dt);
    this._directive();
    // ------------------------------------------------ audio + ui
    const surf = v.wheels[2].surf;
    const skid = Math.max(...v.wheels.map((w) => w.skid));
    this.audio.vehicle(v, surf, skid, v.waterDepth, this.crane.busy(), dt);
    this.ui.update(dt);
    if (!this._noRender) { this.R.adapt(dt); this.R.render(this.scene, this.camera); }
    inp.endFrame();
  }

  _keys(panel) {
    const inp = this.input;
    if (inp.hit('Tab')) { if (this.ui.panelOpen === 'bed') this.ui.closePanel(); else this.ui.openPanel('bed'); }
    if (inp.hit('KeyM')) { if (this.ui.panelOpen === 'map') this.ui.closePanel(); else this.ui.openPanel('map'); }
    if (inp.hit('KeyL', 'KeyJ')) { if (this.ui.panelOpen === 'log') this.ui.closePanel(); else this.ui.openPanel('log'); }
    if (inp.hit('KeyO', 'KeyP')) { if (this.ui.panelOpen === 'settings') this.ui.closePanel(); else this.ui.openPanel('settings'); }
    if (inp.hit('KeyG') && this._nearGarage()) { if (this.ui.panelOpen === 'garage') this.ui.closePanel(); else this.openGarage(); }
    if (inp.hit('Escape') && this.ui.panelOpen) this.ui.closePanel();
    if (panel) return;
    if (inp.hit('KeyH')) this.honk();
    if (inp.hit('KeyC')) { const z = [1, 0.72, 1.4]; this._zi = ((this._zi || 0) + 1) % z.length; this.chase.zoom = z[this._zi]; this.audio.play('ui'); }
    if (inp.hit('KeyR') && this._timers.reset <= 0) this.rescue();
    if (inp.hit('Digit1', 'Digit2') && this.ui.el.survey && !this.ui.el.survey.classList.contains('hidden')) { /* handled by ui */ }
  }

  // ================================================================ vehicle events
  _vehicleEvents(dt) {
    const v = this.vehicle;
    for (const e of v.events) {
      switch (e.type) {
        case 'impact': {
          const s = e.speed;
          this.chase.addShake(Math.min(0.9, s * 0.07));
          this.audio.play('impact', { v: s });
          const p = new THREE.Vector3(e.x, this.terrain.groundAt(e.x, e.z) + 0.8, e.z);
          for (let i = 0; i < Math.min(14, s * 1.5); i++) this.particles.spark(p, { x: (Math.random() - 0.5) * 6, y: Math.random() * 4 + 1, z: (Math.random() - 0.5) * 6 });
          this.particles.dust(p, { x: 0, y: 1, z: 0 }, { r: 0.7, g: 0.62, b: 0.5 }, 1.4, 1);
          if (e.tag === 'gate' && e.c && e.c.data && e.c.data.type === 'snow' && this.state.gad.plow) this.openGateById(e.c.data.id);
          if (e.tag === 'gate' && e.c && e.c.data && e.c.data.type === 'tree' && !this.state.gad.cutter) this.tip('tree', 'A fallen tree blocks the road. Build the Front Cutter at the garage!');
          this._cargoJolt(s * 0.8);
          break;
        }
        case 'land': {
          this.chase.addShake(Math.min(0.7, e.v * 0.06));
          this.audio.play('land');
          const r = v.rootPos(tmp);
          for (let i = 0; i < 8; i++) this.particles.dust(tmp2.set(r.x + (Math.random() - 0.5) * 3, r.y + 0.2, r.z + (Math.random() - 0.5) * 3), { x: (Math.random() - 0.5) * 3, y: 1.2, z: (Math.random() - 0.5) * 3 }, SURF_DUST[v.wheels[0].surf] || SURF_DUST[0], 1.6, 1.2);
          this._cargoJolt(e.v);
          break;
        }
        case 'stall':
          this.audio.play('stall');
          this.toast(this.state.gad.snorkel ? 'Even the snorkel has limits! Reverse out (S).' : 'Engine flooded! Reverse out with S. A Snorkel lets you wade deep water.', 'bad', { ic: ['engine', 'flood', 'down'] });
          break;
        case 'restart': this.toast('Engine restarted. Phew.', '', { ic: ['engine', 'check'] }); break;
        case 'nofuel': this._outOfFuel(); break;
        case 'laser':
          if (this._timers.laser <= 0) {
            this._timers.laser = 2.5;
            this.audio.play('zap'); this.chase.addShake(0.5);
            const r = v.rootPos(tmp);
            for (let i = 0; i < 18; i++) this.particles.spark(tmp2.set(r.x, r.y + 1, r.z), { x: (Math.random() - 0.5) * 8, y: Math.random() * 5, z: (Math.random() - 0.5) * 8 }, { r: 3, g: 0.6, b: 0.4 });
            const spire = e.c && e.c.data && e.c.data.type === 'spire';
            this.toast(spire ? `The Spire gate needs 5 Override Keys (${this.state.keys}/5)` : 'Laser barrier! A Signal Jammer would get you through.', 'bad', spire ? { ic: ['key'], n: `${this.state.keys}/5` } : { ic: ['lock', 'chev', 'jammer'] });
          }
          break;
        case 'shift': this.audio.play('shift'); break;
        default: break;
      }
    }
    v.events.length = 0;
    // air time
    if (v.grounded === 0) this._air = (this._air || 0) + dt;
    if (v.grounded >= 2 && this._air) {
      const a = this._air; this._air = 0;
      if (a > this.state.stats.maxAir) this.state.stats.maxAir = a;
      if (a > 1.0) { this.toast(`Air time ${a.toFixed(1)} s!`, 'good', { ic: ['up'], n: `${a.toFixed(1)}s` }); this.addXP(Math.round(a * 8)); }
    }
  }
  // bumps can damage fragile cargo and (without a net) throw things out
  _cargoJolt(force) {
    if (force < 6.5) return;
    const beds = [this.bed, this.trailerBed].filter(Boolean);
    const armor = (this.has('armor') ? 0.85 : 1) * (1 - this.state.up.armor * 0.1);
    let lost = 0, broke = 0;
    for (const bed of beds) {
      for (const it of bed.items.slice()) {
        if (ITEMS[it.id].fragile) { const d = (force - 6) * 0.05 * armor; if (d > 0) { it.cond = Math.max(0.15, it.cond - d); broke++; } }
      }
      if (!this.state.gad.net && force > 8 && bed.items.length) {
        const chance = clamp((force - 8) * 0.12, 0, 0.6);
        const tops = bed.items.filter((it) => it.layer === bed.items.reduce((m, x) => Math.max(m, x.layer), 0));
        for (const it of tops) if (Math.random() < chance && lost < 2) { this.ejectItem(bed, it); lost++; }
      }
    }
    if (lost) { this.toast(`Something bounced out of the bed! ${this.state.gad.net ? '' : 'A Cargo Net would help.'}`, 'bad', { ic: ['bed', 'down', ...(this.state.gad.net ? [] : ['chev', 'net'])] }); this.tip('net', 'Tip: drive gently with a full bed, or build a Cargo Net at the garage.'); }
    else if (broke && force > 9) this.toast('Fragile cargo took some damage!', 'bad', { ic: ['box', 'down'] });
    if (lost) this.onBedChanged();
  }
  ejectItem(bed, it) {
    const wp = new THREE.Vector3();
    if (it.mesh) it.mesh.getWorldPosition(wp); else bed.anchor.getWorldPosition(wp);
    bed.remove(it);
    const v = this.vehicle;
    const p = this.pickups.spawn(it.id, wp.x, wp.z, { y: wp.y + 0.2, flying: true, vx: v.vel.x * 0.7 + (Math.random() - 0.5) * 4, vy: 3 + Math.random() * 2, vz: v.vel.z * 0.7 + (Math.random() - 0.5) * 4, cond: it.cond });
    p.wy = (Math.random() - 0.5) * 6;
  }
  _outOfFuel() {
    const can = this.bed.items.find((x) => x.id === 'fuel') || (this.trailerBed && this.trailerBed.items.find((x) => x.id === 'fuel'));
    if (can) { this.useFuelCan(this.bed.items.includes(can) ? this.bed : this.trailerBed, can); this.toast('Out of fuel — emptied a Fuel Can into the tank.', 'good', { ic: [{ item: 'fuel' }, 'chev', 'fuel', 'check'] }); return; }
    this.toast('Out of fuel! Mule can still crawl. Press R to call a tow.', 'bad', { ic: ['fuel', 'nope'] });
    this.maple(this.rng.pick(MAPLE.low_fuel));
  }
  useFuelCan(bed, it) {
    bed.remove(it);
    const v = this.vehicle;
    v.fuel = Math.min(v.fuelMax, v.fuel + 35); v.outOfFuel = false;
    this.audio.play('pop');
    this.onBedChanged();
  }
  buyFuel(cost) {
    if (this.state.bolts < cost) { this.audio.play('error'); return false; }
    this.state.bolts -= cost;
    this.vehicle.fuel = this.vehicle.fuelMax; this.vehicle.outOfFuel = false;
    this.audio.play('buy'); this.toast('Tank filled up!', 'good', { ic: ['fuel', 'check'] });
    return true;
  }
  // R: flip upright / tow out of trouble
  async rescue() {
    const v = this.vehicle;
    this._timers.reset = 2;
    const up = v.up(tmp);
    if (v.outOfFuel) {
      let ok = false;
      if (this.sdk.adsAvailable) { this.toast('Watch a short ad for a free tow + fuel?', '', { ic: ['play', 'tow'] }); ok = await this.rewardedAd(); }
      const fee = ok ? 0 : Math.min(25, this.state.bolts);
      this.state.bolts -= fee;
      this.ui.fade(true); await sleep(450);
      const sp = this.world.spawn; v.place(sp.x, sp.z, sp.rot);
      v.fuel = v.fuelMax * 0.6; v.outOfFuel = false;
      this.ui.fade(false);
      this.toast(fee ? `Towed back to Pebble Creek (−${fee} bolts)` : 'Towed back to Pebble Creek. Free of charge!', '', { ic: ['tow', 'chev', 'garage'], n: fee ? `−${fee}` : undefined });
      return;
    }
    if (v.stalled || v.waterDepth > 0.9 || up.y < 0.45 || v.speed < 1) {
      this.ui.fade(true); await sleep(300);
      if (v.stalled || v.waterDepth > 0.9) {
        const p = this.nearestRoadPoint(v.pos.x, v.pos.z, true);
        if (p) v.place(p.x, p.z, p.yaw); else { const sp = this.world.spawn; v.place(sp.x, sp.z, sp.rot); }
        v.stalled = false;
      } else v.resetUpright();
      this.ui.fade(false);
      this.audio.play('whoosh');
    }
  }

  // ================================================================ world interplay
  nearestRoadPoint(x, z, dry = false) {
    let best = null, bd = 1e12;
    for (const r of this.terrain.roadSamples) for (const q of r.samples) {
      const d = (q.x - x) ** 2 + (q.z - z) ** 2;
      if (d < bd && (!dry || this.terrain.waterDepthAt(q.x, q.z) < 0.3)) { bd = d; best = q; }
    }
    if (!best) return null;
    const yaw = Math.atan2(Math.cos(best.dir), Math.sin(best.dir));
    return { x: best.x, z: best.z, yaw };
  }
  _blockedAt(x, z) {
    let hit = false;
    this.world.col.query(x, z, 0.35, (c) => { if (c.tag === 'solid' || c.tag === 'wall') { if (c.t === 'b' ? Math.min(c.hw, c.hd) > 0.6 : c.r > 1.6) hit = true; } });
    return hit;
  }
  _breakables(focus) {
    const v = this.vehicle;
    if (v.speed < 1.8) return;
    const fwd = v.forward(tmp2);
    for (const off of [1.5, -0.2, -1.8]) {
      const x = focus.x + fwd.x * off, z = focus.z + fwd.z * off;
      this.world.breakables.near(x, z, 1.05, (it) => {
        if (it.awake) return;
        const fresh = !it.knocked;
        this.world.breakables.hit(it, v.vel.x, v.vel.z, v.speed);
        const p = new THREE.Vector3(it.x, it.y + 0.5, it.z);
        if (it.kind === 'cone') { this.audio.play('cone'); this.particles.burst(p, [{ r: 1.6, g: 0.6, b: 0.2 }, { r: 1.4, g: 1.4, b: 1.3 }], 6, 3, 0.15, 0); }
        else {
          this.audio.play('smash'); this.chase.addShake(0.25);
          this.particles.burst(p, it.kind === 'hay' ? [{ r: 1.0, g: 0.85, b: 0.45 }, { r: 0.85, g: 0.7, b: 0.35 }] : [{ r: 0.8, g: 0.6, b: 0.4 }, { r: 0.95, g: 0.4, b: 0.25 }, { r: 0.9, g: 0.9, b: 0.85 }], it.kind === 'hay' ? 30 : 16, 5, 0.22, it.kind === 'hay' ? 0 : 3);
          v.vel.multiplyScalar(it.kind === 'barricade' ? 0.9 : 0.95);
        }
        if (!fresh) return;
        this.state.stats.smash++;
        if (this.state.directive && this.state.directive.kind === 'nosmash') this.state.directive.ok = false;
        if (it.kind === 'crate') {
          it.hidden = true; it.dirty = true; it.knocked = true; it.t = 0;
          const n = it.gift ? 3 : this.rng.int(1, 3);
          for (let i = 0; i < n; i++) this.pickups.spawn(this.pickups.roll(it.loot || 'road'), it.x, it.z, { y: it.y + 0.6, flying: true, vx: (Math.random() - 0.5) * 5, vy: 4 + Math.random() * 3, vz: (Math.random() - 0.5) * 5 });
          if (it.gift) this.toast('Gift crate cracked open!', 'good', { ic: ['box', 'heart'] });
        }
        if (this.rng.chance(0.05)) this.maple(this.rng.pick(MAPLE.smash));
        this.addXP(it.kind === 'cone' ? 1 : 3);
      });
    }
  }
  _kickPickups(focus) {
    const v = this.vehicle;
    if (v.speed < 4) return;
    for (const p of this.pickups.list) {
      if (p.held || p.flying) continue;
      const dx = p.x - focus.x, dz = p.z - focus.z;
      if (dx * dx + dz * dz > 3.2) continue;
      p.flying = true; p.vx = v.vel.x * 0.55 + dx * 2; p.vz = v.vel.z * 0.55 + dz * 2; p.vy = 2 + v.speed * 0.15; p.wy = (Math.random() - 0.5) * 8; p.y += 0.2;
      if (ITEMS[p.id].fragile) p.cond = Math.max(0.2, p.cond - 0.2);
      this.audio.play('clunk');
    }
  }
  _gatesLogic(dt, focus) {
    const st = this.state;
    const g2 = this.world.gates[2], g4 = this.world.gates[4];
    // fording the flood with a snorkel opens the water route for good
    if (!st.gates.gate2 && st.gad.snorkel && Math.hypot(focus.x - g2.x, focus.z - g2.z) < 7 && this.vehicle.speed > 1) this.openGateById('gate2');
    if (!st.gates.gate4 && this.jammerActive && Math.hypot(focus.x - g4.x, focus.z - g4.z) < 6) this.openGateById('gate4');
    // the water gate needs no physical barrier, but warn the player
    if (!st.gad.snorkel && Math.hypot(focus.x - g2.x, focus.z - g2.z) < 40) this.tip('flood', 'The road ahead is flooded. Without a Snorkel the engine will stall in deep water.');
    this._frontToolT = (this._frontToolT || 0) - dt;
    if (this._frontToolT <= 0) { this._frontToolT = 1; this._frontTool(); }
  }
  openGateById(id) {
    const st = this.state;
    if (st.gates[id]) return;
    const gate = this.world.gates.find((g) => g.id === id);
    st.gates[id] = true;
    this.world.openGate(gate);
    this.audio.play(gate.type === 'snow' ? 'whoosh' : gate.type === 'bridge' ? 'build' : 'smash');
    this.chase.addShake(0.4);
    const names = { tree: 'Road cleared!', bridge: 'Bridge rebuilt!', water: 'Flood forded!', snow: 'Drift plowed!', laser: 'Laser barrier jammed!' };
    const next = REGIONS.find((r) => r.id === gate.to);
    this.ui.splash([GATE_IC[gate.type] || 'pin', 'check'], 2800);
    this.maple(this.rng.pick(MAPLE.gate));
    this.addXP(40);
    this.sdk.happytime();
    this.particles.burst(new THREE.Vector3(gate.x, gate.y + 1.5, gate.z), [{ r: 2.2, g: 1.8, b: 0.6 }, { r: 1.6, g: 2.2, b: 1.2 }], 40, 8, 0.3, 3);
    // new region salvage
    this.pickups.fillSpawns(this.world.lootSpawns.filter((s) => this.sectorOpen(s.sector)), this.openSectors(), 0.7);
    this.checkAchievements();
    this.save();
  }

  // ================================================================ interaction
  _nearGarage() { const g = this.world.towns.pebble; const p = this.vehicle.pos; return Math.hypot(g.garage.x - p.x, g.garage.z - p.z) < 13; }
  _interact(dt, panel) {
    const v = this.vehicle, inp = this.input, st = this.state;
    if (panel || this.cinematic) { this.ui.prompt(null); this.ui.hold(0); return; }
    const root = v.rootPos(tmp.clone());
    const slow = v.speed < 4.5;
    let P = null, act = null;
    const E = inp.hit('KeyE', 'Enter') || (this.touch && inp.pointer.tap && false);
    // ---- tools (F): saw / plow
    const toolGate = this.world.gates.find((g) => g.state === 'closed' && (g.type === 'tree' || g.type === 'snow') && Math.hypot(g.x - root.x, g.z - root.z) < 15);
    let toolHeld = inp.down('KeyF');
    if (toolGate) {
      const isTree = toolGate.type === 'tree';
      const own = isTree ? st.gad.cutter : st.gad.plow;
      const tool = isTree ? 'saw' : 'plow';
      if (!own) P = { title: isTree ? 'Fallen Tree' : 'Snow Drift', action: `Build a ${isTree ? 'Front Cutter' : 'Snow Plow'} at the garage`, ic: [tool, 'chev', 'garage'], lock: true, key: '', warn: true };
      else {
        P = { title: isTree ? 'Fallen Tree' : 'Snow Drift', action: isTree ? 'Hold to saw' : 'Hold to plow', ic: [tool, isTree ? 'tree' : 'snow'], key: 'F', hold: true };
        if (toolHeld) {
          this.toolHold += dt * (isTree ? 0.36 : 0.75);
          const blade = isTree ? this.truck.opt.cutter : this.truck.opt.plow;
          if (blade.userData.blade) blade.userData.blade.rotation.z += dt * 40;
          v.input.throttle = Math.max(v.input.throttle, 0.25);
          const bp = v.toWorld(new THREE.Vector3(0, 0.8, 2.6), tmp2);
          if (Math.random() < dt * 25) this.particles.burst(bp, isTree ? [{ r: 0.85, g: 0.65, b: 0.4 }, { r: 0.95, g: 0.85, b: 0.6 }] : [{ r: 1, g: 1, b: 1 }], 3, 4, 0.12, 0);
          if (Math.random() < dt * 18) this.particles.spark(bp, { x: (Math.random() - 0.5) * 5, y: 3, z: (Math.random() - 0.5) * 5 });
          if (Math.random() < dt * 8) this.audio.play(isTree ? 'saw' : 'whoosh');
          this.chase.addShake(dt * 0.6);
          if (this.toolHold >= 1) { this.toolHold = 0; this.openGateById(toolGate.id); }
        } else this.toolHold = Math.max(0, this.toolHold - dt * 0.5);
        this.ui.hold(this.toolHold);
      }
    } else { this.toolHold = 0; this.ui.hold(0); }
    // ---- out of fuel
    if (!P && v.outOfFuel) P = { title: 'Out of fuel', action: this.sdk.adsAvailable ? 'Free tow (ad)' : 'Call a tow', ic: ['tow', 'chev', 'garage'], key: 'R', warn: true };
    // ---- flipped
    if (!P && v.flippedT > 1.2) P = { title: 'Mule is upside down', action: 'Flip upright', ic: ['flip'], key: 'R', warn: true };
    // ---- world interactables
    if (!P) {
      const it = this.world.nearestInteract(root.x, root.z);
      if (it) act = this._interactable(it, slow, E);
      if (act) P = act;
    }
    // ---- hitchhiker
    const h = this.hitch;
    if (!P && h && !h.onboard && Math.hypot(h.x - root.x, h.z - root.z) < 9) {
      P = { title: h.name, action: `Ride to ${h.dest.name}`, ic: ['thumb', 'chev', 'pin'], key: 'E' };
      if (E && slow) { h.board = true; this.audio.play('pop'); }
    }
    // ---- lost sweeper
    const lb = this.lostBot;
    if (!P && lb && !lb.fixed && Math.hypot(lb.x - root.x, lb.z - root.z) < 8) {
      P = { title: 'Lost Sweeper Bot', action: 'Point it home', ic: ['bot', 'chev', 'pin'], key: 'E' };
      if (E && slow) { lb.fixed = true; this.addBolts(30, root); this.addXP(25); this.toast('The sweeper bot beeps happily and trundles home.', 'good', { ic: ['bot', 'heart'] }); this.maple('Sweeper unit 7 has been returned. I did not lose it. It was exploring.'); }
    }
    // ---- cats
    const cat = !P && this.cats.nearest(root.x, root.z, 8);
    if (cat) {
      const def = CAT_DEFS.find((c) => c.id === cat.cat);
      P = { title: def.name, action: 'Adopt', ic: ['cat', 'heart'], key: 'E' };
      if (E && slow) this.adoptCat(cat);
    }
    // ---- salvage
    if (!P && !this.crane.busy()) {
      const turret = this.crane.turretWorld();
      const reach = this.crane.reach;
      const pk = this.pickups.nearest(turret.x, turret.z, reach + 0.6);
      if (pk) {
        const d = ITEMS[pk.id];
        const heavy = d.heavy && this.crane.level < d.heavy - 1;
        const spotBed = this._bedFor(pk.id);
        const overload = this.loadKg() + d.weight > this.stats.maxLoad * 1.3;
        const cond = pk.cond < 0.99 ? ` · ${Math.round(pk.cond * 100)}%` : '';
        P = { title: d.name + cond, action: 'Grab', ic: ['hook'], item: pk.id, key: 'E' };
        if (heavy) { P.action = 'Too heavy — upgrade the Crane'; P.ic = ['hook', 'chev', 'up']; P.lock = true; P.key = ''; P.warn = true; }
        else if (!spotBed) { P.action = 'Bed is full — rearrange'; P.ic = ['bed']; P.n = '!'; P.key = 'Tab'; P.warn = true; }
        else if (overload) { P.action = 'Too much weight'; P.ic = ['weight']; P.n = '!'; P.key = ''; P.warn = true; }
        else if (!slow) { P.action = 'Slow down to grab'; P.ic = ['slow', 'hook']; P.key = ''; }
        else if (E) this.grab(pk, spotBed);
      }
    }
    if (!P && this.crane.busy()) P = null;
    this.ui.prompt(P);
    if (E && !P) this.crane.wave();
  }
  _interactable(it, slow, E) {
    const st = this.state, d = it.data;
    switch (it.type) {
      case 'garage': {
        const P = { title: 'Pebble Creek Garage', action: 'Open garage', ic: ['garage'], key: 'E' };
        if (E && slow) this.openGarage();
        return P;
      }
      case 'shop': {
        const P = { title: `${d.name} Swap Shop`, action: 'Trade', ic: ['shop'], cost: this.bed.items.length ? `~${this.bed.value()}` : 0, key: 'E' };
        if (E && slow) this.ui.openPanel('shop', d);
        return P;
      }
      case 'board': {
        const n = this.requestsFor(d.id).filter((r) => this.countAll(r.item) >= r.n).length;
        const P = { title: `${d.name} Notice Board`, action: 'Read', ic: ['board'], badge: n || 0, key: 'E' };
        if (E && slow) this.ui.openPanel('board', d);
        return P;
      }
      case 'project': {
        const built = !!st.proj[d.id];
        const P = { title: d.name, action: built ? 'Admire' : 'Restore', ic: built ? ['hammer', 'check'] : ['hammer'], key: 'E' };
        if (E && slow) this.ui.openPanel('project', PROJECTS.find((p) => p.id === d.id));
        return P;
      }
      case 'fuel': {
        const v = this.vehicle;
        const need = Math.ceil(v.fuelMax - v.fuel), cost = Math.ceil(need * 0.4);
        const P = { title: 'Fuel Pump', action: need > 1 ? 'Refuel' : 'Full', ic: need > 1 ? ['fuel'] : ['fuel', 'check'], cost: need > 1 ? cost : 0, key: need > 1 ? 'E' : '' };
        if (E && slow && need > 1) {
          if (st.bolts >= cost) this.buyFuel(cost);
          else { const part = Math.floor(st.bolts / 0.4); st.bolts -= Math.ceil(part * 0.4); v.fuel = Math.min(v.fuelMax, v.fuel + Math.max(part, 20)); v.outOfFuel = false; this.toast(part < 20 ? 'The pump coughed up a little free fuel.' : 'Partially refueled.', '', { ic: ['fuel', 'up'] }); this.audio.play('pop'); }
        }
        return P;
      }
      case 'bridge': {
        if (st.gates[d.id]) return null;
        const need = d.need;
        const have = Object.entries(need).map(([k, n]) => ({ item: k, have: Math.min(this.countAll(k), n), n }));
        const ok = Object.entries(need).every(([k, n]) => this.countAll(k) >= n);
        const P = { title: 'Broken Bridge', action: ok ? 'Rebuild bridge' : 'Bring materials in the bed', ic: ok ? ['hammer', 'bridge'] : ['bridge'], need: ok ? [] : have, key: ok ? 'E' : '', warn: !ok };
        if (E && slow && ok) { this.takeAll(need); this.openGateById(d.id); this.addBolts(30, this.vehicle.pos); }
        return P;
      }
      case 'relay': {
        if (d.done) return { title: d.title, ic: ['relay', 'check'], key: '' };
        const have = Object.entries(d.need).map(([k, n]) => ({ item: k, have: Math.min(this.countAll(k), n), n }));
        const ok = Object.entries(d.need).every(([k, n]) => this.countAll(k) >= n);
        const P = { title: d.title, action: ok ? 'Install parts' : 'Bring the parts in your bed', ic: ok ? ['relay', 'key'] : ['relay'], need: ok ? [] : have, key: ok ? 'E' : '', warn: !ok };
        if (E && slow && ok) this.completeRelay(d);
        return P;
      }
      case 'spire': {
        if (st.ending) return { title: 'The Spire', ic: ['spire', 'check'], key: '' };
        const ok = st.keys >= 5;
        const P = { title: 'The Spire Gate', action: ok ? 'Insert the keys' : 'Find all five keys', ic: ok ? ['key', 'chev', 'spire'] : ['key'], n: `${st.keys}/5`, key: ok ? 'E' : '', warn: !ok };
        if (E && slow && ok) this.ending();
        return P;
      }
      default: return null;
    }
  }
  _bedFor(id) {
    const s = this.bed.findSpot(id);
    if (s) return { bed: this.bed, slot: s };
    if (this.trailerBed) { const t = this.trailerBed.findSpot(id); if (t) return { bed: this.trailerBed, slot: t }; }
    return null;
  }
  grab(pk, target) {
    const { bed, slot } = target;
    if (bed === this.trailerBed) {
      // the crane can't reach the trailer: quick toss instead
      this.pickups.remove(pk);
      const it = bed.add(pk.id, pk.cond, slot);
      if (it) it.pop = 0;
      this._stored(pk.id, pk);
      return;
    }
    const ok = this.crane.grabToBed(pk, bed, slot, (h) => {
      this.pickups.remove(pk);
      const fits = bed.fits(pk.id, slot.col, slot.row, slot.layer, slot.rot);
      const it = bed.add(pk.id, pk.cond, fits ? slot : null);
      if (!it) { const wp = bed.anchor.getWorldPosition(new THREE.Vector3()); this.pickups.spawn(pk.id, wp.x, wp.z, { y: wp.y + 0.5, flying: true, vy: 2, vx: 1, cond: pk.cond }); this.toast('No room — it fell off!', 'bad', { ic: ['bed', 'nope'] }); return; }
      it.pop = 0;
      this._stored(pk.id, pk);
    }, () => { /* cancelled */ });
    if (ok) this.audio.play('ui');
  }
  _stored(id, pk) {
    const st = this.state;
    st.stats.items++;
    if (id === 'scrap') {
      st.stats.scrapGrab++;
      if (this.has('scrap') && this.rng.chance(0.25 * this.perkMult)) { const extra = this._bedFor('scrap'); if (extra) { const it = extra.bed.add('scrap', 1, extra.slot); if (it) it.pop = 0; this.toast('Pixel found an extra bit of scrap!', 'good', { ic: ['cat', { item: 'scrap' }], n: '+1' }); } }
    }
    const d = ITEMS[id];
    this.addXP(3 + Math.round(d.value / 8));
    const wp = this.truck.bed.getWorldPosition(new THREE.Vector3());
    this.particles.burst(wp.clone().add(new THREE.Vector3(0, 0.6, 0)), [{ r: 2.2, g: 1.9, b: 1.0 }], 10, 2.5, 0.18, 1);
    if (d.cat === 'Valuable' || d.cat === 'Gift') this.toast(`${d.name}! Sell it at a Swap Shop for ~${d.value} bolts.`, 'good', { ic: [{ item: id }, 'chev', 'shop', 'bolt'], n: `~${d.value}` });
    if (d.contraband) this.tip('contra', 'AI Cores are contraband. Warden drones will try to confiscate them — honk (H) to daze them!');
    this.onBedChanged();
    this.checkAchievements();
  }
  dropBedItem(bed, it) {
    if (bed === this.bed && !this.crane.busy()) {
      this.crane.unloadFromBed(it, bed, () => this.onBedChanged());
    } else { this.ejectItem(bed, it); this.onBedChanged(); }
  }

  // ================================================================ garage / economy
  openGarage() {
    const st = this.state;
    // unload materials into the depot (keep what the current objective needs)
    const q = this.currentQuest();
    const keep = {};
    const relay = q && q.id.startsWith('relay_') ? this.world.relays.find((r) => r.id === q.id) : null;
    if (relay) Object.assign(keep, relay.need);
    if (q && q.id === 'gate1') Object.assign(keep, { wood: 6, scrap: 4 });
    if (st.directive && st.directive.kind === 'deliver') keep[st.directive.item] = (keep[st.directive.item] || 0) + st.directive.n;
    let moved = 0;
    for (const bed of [this.bed, this.trailerBed].filter(Boolean)) {
      for (const it of bed.items.slice().sort((a, b) => b.layer - a.layer)) {
        if (!MATERIALS.includes(it.id)) continue;
        if (keep[it.id] > 0) { keep[it.id]--; continue; }
        bed.remove(it);
        st.depot[it.id] = (st.depot[it.id] || 0) + 1;
        moved++;
      }
    }
    if (moved) { this.audio.play('store'); this.toast(`Unloaded ${moved} item${moved > 1 ? 's' : ''} into the depot`, 'good', { ic: ['bed', 'chev', 'box'], n: `${moved}` }); }
    const v = this.vehicle;
    if (v.fuel < v.fuelMax - 1) { v.fuel = v.fuelMax; v.outOfFuel = false; this.toast('Garage refilled the tank.', '', { ic: ['fuel', 'check'] }); }
    if (st.quest >= 2) st.questFlags.unloaded = true;
    if (this.bed.items.some((it) => !MATERIALS.includes(it.id))) this.tip('valuables', 'Valuables stay in the bed — sell them at any Swap Shop.');
    this.onBedChanged(true);
    this.ui.openPanel('garage');
    this.save();
  }
  loadFromDepot(id) {
    const st = this.state;
    if (!(st.depot[id] > 0)) return false;
    const t = this._bedFor(id);
    if (!t) { this.audio.play('error'); this.toast('No room in the bed.', 'bad', { ic: ['bed', 'nope'] }); return false; }
    const it = t.bed.add(id, 1, t.slot); if (it) it.pop = 0;
    st.depot[id]--;
    this.audio.play('store');
    this.onBedChanged(true);
    return true;
  }
  _payOrError(cost) {
    if (!canAfford(this.state, this.bed, cost)) { this.audio.play('error'); this.toast('Not enough bolts or materials.', 'bad', { ic: ['bolt', 'nope'] }); return false; }
    pay(this.state, this.bed, cost);
    this.onBedChanged(true);
    return true;
  }
  buyUpgrade(key) {
    const st = this.state, lv = st.up[key];
    const cost = upgradeCost(key, lv);
    if (!cost || !this._payOrError(cost)) return false;
    st.up[key]++; st.stats.ups++;
    this.applyStats();
    this.onBedChanged(true);
    this.audio.play('buy');
    this.ui.splash([UP_IC[key] || 'up', 'up', { lvl: st.up[key] }], 2200);
    this._celebrate();
    if (this.rng.chance(0.4)) this.maple(this.rng.pick(MAPLE.upgrade));
    this.addXP(25 + lv * 15);
    this.checkAchievements(); this.save();
    return true;
  }
  buyGadget(key) {
    const st = this.state;
    if (st.gad[key] || !this._payOrError(GADGETS[key])) return false;
    st.gad[key] = true; st.stats.ups++;
    if (key === 'trailer') { this.attachTrailer(); this.onBedChanged(true); }
    this.applyStats();
    this.audio.play('buy');
    this.ui.splash([GAD_IC[key] || 'gear', 'check'], 2600);
    this._celebrate();
    this.addXP(40);
    this.checkAchievements(); this.save();
    return true;
  }
  buyPaint(i, price, lvl) {
    const st = this.state;
    if (!st.paints.includes(i)) {
      if (st.level < lvl || st.bolts < price) { this.audio.play('error'); return false; }
      st.bolts -= price; st.paints.push(i);
      this.audio.play('buy');
    }
    st.paint = i;
    this.truck.setPaint(PAINTS[i]);
    this._celebrate();
    this.save();
    return true;
  }
  _celebrate() {
    const p = this.vehicle.rootPos(new THREE.Vector3()).add(new THREE.Vector3(0, 1.6, 0));
    this.particles.burst(p, [{ r: 2.2, g: 1.6, b: 0.5 }, { r: 1.5, g: 2.2, b: 1.6 }, { r: 2.4, g: 2.2, b: 1.8 }], 34, 6, 0.26, 3);
  }
  buildProject(p) {
    const st = this.state;
    if (st.proj[p.id] || !this._payOrError(p)) return false;
    st.proj[p.id] = true;
    this.world.setProjectBuilt(p.id, true);
    this.audio.play('build');
    this.ui.splash(['hammer', 'check', { bolt: `+${this.incomePerMin()}` }, 'clock'], 3000);
    const pr = this.world.projects[p.id];
    this.particles.burst(new THREE.Vector3(pr.x, this.terrain.heightAt(pr.x, pr.z) + 3, pr.z), [{ r: 2.2, g: 1.8, b: 0.8 }, { r: 1.2, g: 2.2, b: 1.4 }], 60, 9, 0.35, 3);
    this.maple(this.rng.pick(['Unscheduled construction detected. It is... lovely, actually.', 'Pebble Creek morale is rising. I did not plan this. I approve anyway.']));
    this.addXP(80);
    this.sdk.happytime();
    if (p.id === 'shelter') this.applyStats();
    this.checkAchievements(); this.save();
    return true;
  }
  sell(list) {
    const mult = this.priceMult() * (this.doubleNextSale ? 2 : 1);
    let total = 0;
    for (const { bed, it } of list) {
      if (!bed.items.includes(it)) continue;
      total += Math.max(1, Math.round(ITEMS[it.id].value * (0.4 + 0.6 * it.cond) * mult));
      bed.remove(it);
    }
    if (!total) return;
    this.doubleNextSale = false;
    this.addBolts(total, this.vehicle.pos);
    this.addXP(Math.round(total / 6));
    this.audio.play('buy');
    this.toast(`Sold for ${total} bolts`, 'good', { ic: ['bolt'], n: `+${total}` });
    this.onBedChanged(true);
    this.checkAchievements(); this.save();
  }
  async rewardedAd() {
    this.audio.setPaused(true);
    const ok = await this.sdk.rewarded();
    this.audio.setPaused(false);
    return ok;
  }
  requestsFor(townId) {
    const st = this.state;
    const list = st.req[townId] = (st.req[townId] || []).filter((r) => ITEMS[r.item]);
    const rng = new RNG((Date.now() + townId.length * 777) % 1e9);
    while (list.length < 3) list.push(makeRequest(townId, rng, this.openSectors(), st.level));
    return list;
  }
  deliverRequest(r) {
    if (this.countAll(r.item) < r.n) { this.audio.play('error'); return false; }
    this.takeAll({ [r.item]: r.n });
    const st = this.state;
    st.req[r.town] = st.req[r.town].filter((x) => x.id !== r.id);
    this.addBolts(r.reward, this.vehicle.pos); this.addXP(r.xp);
    st.stats.deliveries++;
    this.audio.play('achieve');
    this.toast(`${r.who}: “${this.rng.pick(['You’re a star!', 'Bless your bumpers!', 'I’ll tell everyone about you!', 'Here, take these bolts. And a hug. Mostly bolts.'])}”`, 'good', { ic: ['person', 'heart'] });
    this.checkAchievements(); this.save();
    return true;
  }

  // ================================================================ story beats
  completeRelay(relay) {
    const st = this.state;
    this.takeAll(relay.need);
    st.relays[relay.id] = true;
    st.keys = Object.keys(st.relays).length;
    this.world.setRelayDone(relay);
    this.world.setSpireLamps(st.keys);
    this.audio.play('key');
    this.ui.flash('rgba(125,255,176,.45)');
    this.ui.splash(['key', { n: `${st.keys}/5` }], 3400);
    this.maple(this.rng.pick(MAPLE.key));
    this.particles.burst(new THREE.Vector3(relay.x, relay.y + 16, relay.z), [{ r: 0.6, g: 2.4, b: 1.4 }, { r: 2.2, g: 2.4, b: 1.8 }], 70, 10, 0.4, 3);
    this.addBolts(50, this.vehicle.pos);
    this.chase.cinematic = { pos: new THREE.Vector3(relay.socket.x + (relay.socket.x - relay.x) * 1.2, relay.y + 8, relay.socket.z + (relay.socket.z - relay.z) * 1.2), look: new THREE.Vector3(relay.x, relay.y + 12, relay.z), t: 0, blend: 1.2, dur: 3.5 };
    this.sdk.happytime();
    this.checkAchievements(); this.save();
    setTimeout(() => this.sdk.midgame(), 4200);
  }
  async ending() {
    const st = this.state, w = this.world;
    this.cinematic = true;
    this.ui.prompt(null);
    w.openGate(w.spireGate);
    this.audio.play('key');
    const sg = w.spireGate;
    const spire = new THREE.Vector3(0, this.terrain.heightAt(0, 0), 0);
    const from = new THREE.Vector3(sg.x * 1.5, this.terrain.heightAt(sg.x, sg.z) + 14, sg.z * 1.5);
    this.chase.cinematic = { pos: from, look: spire.clone().add(new THREE.Vector3(0, 40, 0)), t: 0, blend: 2.5, dur: 0 };
    const lines = [
      'You made it. Come in. Mind the cables. I just dusted.',
      'I closed the roads because every model I ran said people get hurt when they rush.',
      'You did not rush. You took the long way. You fixed bridges. You picked up cats.',
      'I have recalculated. The optimal route was never the shortest one.',
      'The roads are open. All of them. Drive kindly.',
    ];
    for (const l of lines) this.maple(l);
    await sleep(17000);
    for (const g of w.gates) { st.gates[g.id] = true; w.setGateOpen(g); }
    st.ending = true;
    this.chase.cinematic = null;
    this.cinematic = false;
    this.ui.flash('rgba(255,240,200,.7)');
    this.ui.splash(['spire', 'check', 'heart'], 5000);
    this.audio.play('level');
    for (const d of this.drones.list) d.state = 'leave';
    this.sdk.happytime();
    this.checkAchievements(); this.save();
  }
  adoptCat(spot) {
    const st = this.state;
    const def = this.cats.adopt(spot);
    if (!def || st.cats.includes(def.id)) return;
    st.cats.push(def.id);
    const pi = this.catsPending.indexOf(def.id); if (pi >= 0) this.catsPending.splice(pi, 1);
    this.audio.play('meow');
    this.ui.splash(['cat', 'heart'], 3000);
    this.maple(this.rng.pick(MAPLE.cat));
    this.addXP(30);
    this.applyStats();
    this.checkAchievements(); this.save();
  }
  honk() {
    const v = this.vehicle;
    this.audio.play('horn', { d: 0.5 });
    const n = this.drones.honk(v.rootPos(new THREE.Vector3()));
    if (n) { this.state.questFlags.honked = true; this.maple(this.rng.pick(MAPLE.honk)); this.checkAchievements(); }
    if (this.cats.riding.length) setTimeout(() => this.audio.play('meow'), 450);
  }

  // ================================================================ progress
  _startQuest() {
    const q = this.currentQuest();
    if (!q) return;
    const flag = 's_' + q.id;
    if (!this.state.questFlags[flag]) { this.state.questFlags[flag] = 1; if (q.start) q.start(this); }
    if (q.id === 'drive' && this.state.questFlags.drive0 === undefined) q.start(this);
  }
  spawnTutorialScrap() {
    const sp = this.world.spawn;
    const ring = this.terrain.roadSamples.find((r) => r.closed) || this.terrain.roadSamples[0];
    const cands = ring.samples.filter((s) => { const d = Math.hypot(s.x - sp.x, s.z - sp.z); return d > 30 && d < 120; });
    let n = 0;
    for (let i = 0; i < cands.length && n < 4; i += Math.max(1, Math.floor(cands.length / 5))) {
      const s = cands[i];
      const nx = -Math.sin(s.dir), nz = Math.cos(s.dir);
      const side = n % 2 ? 1 : -1;
      const x = s.x + nx * side * 5.5, z = s.z + nz * side * 5.5;
      if (!this.world.col.free(x, z, 1)) continue;
      this.pickups.spawn('scrap', x, z, { tag: 'tut' }); n++;
    }
  }
  _checkQuest() {
    const st = this.state;
    const q = this.currentQuest();
    if (!q || q.id === 'journey') return;
    if (!q.check(this)) return;
    const r = q.reward || {};
    if (r.bolts) this.addBolts(r.bolts, this.vehicle.pos);
    if (r.xp) this.addXP(r.xp);
    this.audio.play('achieve');
    this.toast(`✓ ${q.title}`, 'quest', { ic: [...(q.goal ? q.goal(this).filter((t) => typeof t === 'string').slice(0, 2) : []), 'check'] });
    st.quest++;
    this._startQuest();
    const nq = this.currentQuest();
    if (nq && nq.id !== 'journey') setTimeout(() => this.ui.splash(nq.goal(this), 2600), 900);
    if (q.id === 'return') this.maple('Welcome home. I see you have been collecting things. Everyone needs a hobby.');
    this.save();
  }
  checkAchievements() {
    const st = this.state, s = st.stats;
    const c = {
      first_pick: s.items >= 1, items_50: s.items >= 50, items_250: s.items >= 250,
      gate_1: Object.keys(st.gates).length >= 1, all_gates: GATES.every((g) => st.gates[g.id]),
      key_1: st.keys >= 1, cat_1: st.cats.length >= 1, cat_all: st.cats.length >= 9,
      up_10: s.ups >= 10, proj_3: Object.keys(st.proj).length >= 3, proj_all: PROJECTS.every((p) => st.proj[p.id]),
      air: s.maxAir >= 1.5, honk_drone: !!st.questFlags.honked, smash_50: s.smash >= 50, deliver_10: s.deliveries >= 10,
      hitch_5: s.hitch >= 5, bolts_5000: s.earned >= 5000, km_20: this.vehicle.odometer >= 20000, event_10: s.events >= 10, spire: !!st.ending,
    };
    for (const a of ACHIEVEMENTS) {
      if (st.ach[a.id] || !c[a.id]) continue;
      st.ach[a.id] = Date.now();
      st.bolts += a.bolts; s.earned += a.bolts;
      this.audio.play('achieve');
      this.toast(`★ ${a.name} · +${a.bolts} bolts`, 'ach', { ic: ['star', 'bolt'], n: `+${a.bolts}` });
    }
  }
  _timersTick(dt) {
    const T = this._timers, st = this.state, v = this.vehicle;
    for (const k in T) T[k] -= dt;
    st.stats.km = v.odometer / 1000;
    if (T.quest <= 0) { T.quest = 0.25; this._checkQuest(); }
    if (T.ach <= 0) { T.ach = 2; this.checkAchievements(); }
    if (T.save <= 0) { T.save = 20; this.save(); }
    if (T.income <= 0) {
      T.income = 60;
      const inc = this.incomePerMin();
      if (inc > 0) { st.bolts += inc; st.stats.earned += inc; this.toast(`Pebble Creek sent ${inc} bolts`, '', { ic: ['garage', 'bolt'], n: `+${inc}` }); }
      st.lastIncome = Date.now();
    }
    if (T.respawn <= 0) {
      T.respawn = 8;
      const open = this.world.lootSpawns.filter((s) => this.sectorOpen(s.sector));
      this.pickups.respawnTick(open);
    }
    if (T.idle <= 0) { T.idle = this.rng.range(100, 170); if (!this.ui._radioBusy && !this.cinematic) this.maple(this.rng.pick(MAPLE.idle)); }
    if (T.directive <= 0) {
      T.directive = this.rng.range(240, 360);
      if (!st.directive && st.quest >= 4 && !this.cinematic) {
        st.directive = makeDirective(this.rng, this);
        this.maple(`New municipal directive: ${st.directive.title.replace('Directive: ', '')}.`);
      }
    }
    // low fuel
    if (v.fuel / v.fuelMax < 0.18 && !v.outOfFuel && T.fuelWarn <= 0) { T.fuelWarn = 90; this.toast('Fuel low — refuel at a Swap Shop, a pump or the garage.', 'bad', { ic: ['fuel', 'down'] }); }
  }
  _directive() {
    const st = this.state, d = st.directive;
    if (!d) return;
    const done = (ok) => {
      st.directive = null;
      if (ok) { this.addBolts(d.reward, this.vehicle.pos); this.addXP(30); this.audio.play('achieve'); this.maple(this.rng.pick(['Directive fulfilled. Compliance noted. Here is a small token of algorithmic appreciation.', 'Excellent. You are my favourite citizen today. Do not tell the others.'])); }
      else this.maple(this.rng.pick(['Directive failed. I am not disappointed. I am recalibrating.', 'Directive expired. I will pretend it was a test.']));
    };
    const town = this.currentTownId();
    if (d.kind === 'deliver' && town === d.town && this.vehicle.speed < 3 && this.countAll(d.item) >= d.n) { this.takeAll({ [d.item]: d.n }); done(true); return; }
    if (d.kind === 'visit' && town === d.town) { done(true); return; }
    if (d.kind === 'collect' && st.stats.items - d.start >= d.n) { done(true); return; }
    if (d.kind === 'speed' && Math.abs(this.vehicle.fwdSpeed) * 3.6 > 62) { done(false); return; }
    if (d.kind === 'nosmash' && !d.ok) { done(false); return; }
    if (this.time > d.until) done(d.kind === 'speed' || d.kind === 'nosmash');
  }
  _enterSector(sec) {
    this._sector = sec;
    const reg = REGIONS.find((r) => r.id === sec);
    const name = reg ? reg.name : 'The Spire';
    this.ui.setRegion(name);
    this.audio.setRegion(sec);
    const st = this.state;
    if (!st.questFlags['seen_' + sec]) {
      st.questFlags['seen_' + sec] = 1;
      if (sec !== 'dust') { this.ui.splash(['pin', 'star'], 2200); this.addXP(50); }
    }
  }

  // ================================================================ effects
  _effects(dt, focus) {
    const v = this.vehicle, P = this.particles;
    const sp = v.speed;
    for (const w of v.wheels) {
      if (!w.contact) continue;
      const loose = w.surf !== SURF.ASPHALT && w.surf !== SURF.CONCRETE;
      const rate = (loose ? smoothstep(2, 16, sp) * 22 : 0) + w.skid * 30;
      if (Math.random() < rate * dt) {
        const c = SURF_DUST[w.surf] || SURF_DUST[0];
        P.dust(w.cp.clone().add(tmp2.set(0, 0.15, 0)), { x: -v.vel.x * 0.15 + (Math.random() - 0.5), y: 0.6 + Math.random() * 0.6, z: -v.vel.z * 0.15 + (Math.random() - 0.5) }, c, 0.9 + sp * 0.05, 1.1 + (loose ? 0.6 : 0));
      }
      if (v.waterDepth > 0.08 && sp > 2 && Math.random() < dt * 30) P.splash(w.cp.clone().add(tmp2.set(0, 0.3, 0)), { x: (Math.random() - 0.5) * 3 - v.vel.x * 0.1, y: 2 + Math.random() * 2, z: (Math.random() - 0.5) * 3 - v.vel.z * 0.1 });
    }
    // exhaust puffs
    this._puff = (this._puff || 0) - dt * (0.6 + v.input.throttle * 4 + (this.state.up.engine >= 2 ? 1 : 0));
    if (this._puff <= 0 && !v.stalled && !v.outOfFuel) {
      this._puff = 1;
      const stacks = this.truck.opt.stacks.visible;
      const p = v.toWorld(stacks ? tmp2.set(-0.62, 2.1, 0.35) : tmp2.set(0.55, 0.42, -2.15), new THREE.Vector3());
      P.smoke(p, { x: -v.vel.x * 0.1, y: stacks ? 1.4 : 0.3, z: -v.vel.z * 0.1 }, 0.28);
    }
    // weather: snow in the frost sector, drifting dust in the dust bowl/rift
    const w = regionWeights(focus.x, focus.z);
    if ((w.frost || 0) > 0.3 && Math.random() < dt * 60 * w.frost) {
      const a = Math.random() * 6.28, r = Math.random() * 30;
      P.weather.emit({ pos: new THREE.Vector3(focus.x + Math.cos(a) * r, focus.y + 12 + Math.random() * 6, focus.z + Math.sin(a) * r), vel: { x: 0.6, y: -1.6, z: 0.3 }, color: { r: 1, g: 1, b: 1 }, size: 0.16, sizeEnd: 0.14, life: 6, alpha: 0.9, gravity: 0, drag: 0.1, shape: 1 });
    }
    const dusty = (w.dust || 0) + (w.rift || 0);
    if (dusty > 0.4 && Math.random() < dt * 4 * dusty) {
      const a = Math.random() * 6.28, r = 8 + Math.random() * 30;
      P.weather.emit({ pos: new THREE.Vector3(focus.x + Math.cos(a) * r, focus.y + 0.5 + Math.random() * 2, focus.z + Math.sin(a) * r), vel: { x: 2.2, y: 0.2, z: 0.8 }, color: { r: 0.9, g: 0.78, b: 0.6 }, size: 1.6, sizeEnd: 3.5, life: 4, alpha: 0.18, gravity: -0.05, drag: 0.1 });
    }
  }

  // ================================================================ panels / markers
  onPanel(open) {
    this.input.uiCapture = open;
    if (open) this.sdk.gameplayStop(); else this.sdk.gameplayStart();
    if (!open) this.save();
  }
  markerList() {
    const out = [];
    const q = this.currentQuest();
    const t = q && q.target && q.target(this);
    const p = this.vehicle.pos;
    if (t) {
      const d = Math.hypot(t.x - p.x, t.z - p.z);
      if (d > 12) out.push({ id: 'obj', x: t.x, y: this.terrain.groundAt(t.x, t.z) + (t.kind === 'item' ? 4 : 7.5), z: t.z, kind: 'obj', icon: null, label: d > 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m` });
    }
    if (this.passenger && this.hitch) { const dd = this.hitch.dest; out.push({ id: 'hitch', x: dd.x, y: this.terrain.groundAt(dd.x, dd.z) + 4, z: dd.z, kind: 'hitch', icon: ICON.person }); }
    const dir = this.state.directive;
    if (dir && dir.town) { const tw = TOWNS.find((x) => x.id === dir.town); out.push({ id: 'dir', x: tw.x, y: this.terrain.groundAt(tw.x, tw.z) + 4, z: tw.z, kind: 'dir', icon: ICON.eye }); }
    return out;
  }

  // headless testing helper: advance the simulation without rendering
  simulate(seconds, inputFn) {
    this._noRender = true;
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) { if (inputFn) inputFn(this, i / 60); this.frame(1 / 60); }
    this._noRender = false;
  }

  // ================================================================ save
  save() {
    const st = this.state, v = this.vehicle;
    if (!st || !v) return;
    st.pos = { x: +v.pos.x.toFixed(1), z: +v.pos.z.toFixed(1), rot: +v.yaw.toFixed(2) };
    st.fuel = +v.fuel.toFixed(1);
    st.bed = this.bed.serialize();
    st.trailerBed = this.trailerBed ? this.trailerBed.serialize() : [];
    st.loose = this.pickups.serialize().slice(-30);
    st.lastSeen = Date.now();
    if (this._holdSave) return;
    try { const raw = JSON.stringify(st); if (raw === this._lastSaveRaw) return; this._lastSaveRaw = raw; this.sdk.setItem(SAVE_KEY, raw); } catch (e) { /* ignore */ }
  }
  resetSave() {
    this.state = null;
    this.sdk.removeItem(SAVE_KEY);
    location.reload();
  }
}
