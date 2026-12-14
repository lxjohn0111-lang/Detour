// DOM user interface: minimal HUD, minimap, objective card, context prompt,
// MAPLE radio, toasts, world-anchored bubbles/markers, modal panels and
// touch controls.
import * as THREE from 'three';
import { ITEMS, UPGRADES, GADGETS, PROJECTS, ACHIEVEMENTS, CAT_PERKS, MAPLE } from './data.js';
import { CAT_DEFS } from '../models/characters.js';
import { PAINTS } from '../models/truck.js';
import { TOWNS, RELAYS, GATES, REGIONS, CAT_SPOTS } from '../world/layout.js';
import { xpForLevel, upgradeCost, canAfford } from './state.js';
import { formatNum, clamp } from '../core/util.js';
import { IC, itemGlyph, UP_IC, GAD_IC } from './icons.js';

// Key captions follow the player's keyboard layout (AZERTY shows Z Q S D for the
// same physical keys, since input uses physical key codes).
let KMAP = null;
const kl = (k) => (k.length === 1 && KMAP && KMAP.get('Key' + k)) ? KMAP.get('Key' + k).toUpperCase() : k;
try { navigator.keyboard?.getLayoutMap?.().then((m) => { KMAP = m; document.querySelectorAll('#menubtns button[data-k^="Key"] kbd').forEach((e) => { e.textContent = kl(e.parentElement.dataset.k.slice(3)); }); }).catch(() => {}); } catch (e) { /* not allowed in this frame */ }

const $ = (sel, root = document) => root.querySelector(sel);
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const ICON = IC;
export { ICON };

export class UI {
  constructor(game) {
    this.g = game;
    this.root = $('#ui');
    this.bubbles = [];
    this.toastsQ = [];
    this.panelOpen = null;
    this.radioQ = [];
    this.build();
  }

  build() {
    const r = this.root;
    r.innerHTML = `
    <div id="hud">
      <div class="tl">
        <div class="pill bolts"><span class="ic">${ICON.bolt}</span><b id="bolts">0</b></div>
        <div class="lvl" title="Rig level"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" class="track"/><circle cx="22" cy="22" r="18" class="bar" id="xpbar"/></svg><b id="lvl">1</b></div>
        <div class="pill keys" id="keys"></div>
        <div class="pill cats"><span class="ic">${ICON.cat}</span><b id="cats">0</b><small>/9</small></div>
      </div>
      <div class="tc"><div id="obj" class="card obj"><div id="objic" class="objic"></div><i id="objdist"></i></div>
        <div id="directive" class="card dir hidden"></div>
      </div>
      <div class="tr"><div class="mini"><canvas id="mini" width="320" height="320"></canvas><div class="n">N</div></div><div id="region" class="region"></div></div>
      <div class="bl">
        <div class="gauge"><b id="spd">0</b><small id="spdunit">km/h</small><em id="gear">1</em></div>
        <div class="bars">
          <div class="bar"><label title="Fuel">${IC.fuel}</label><div class="track"><i id="fuel"></i></div></div>
          <div class="bar"><label title="Load">${IC.weight}</label><div class="track"><i id="load"></i></div><span id="loadtxt"></span></div>
        </div>
      </div>
      <div class="bc"><div id="coach" class="coach hidden"></div><div id="prompt" class="prompt hidden"></div><div id="hold" class="hold hidden"><i></i></div></div>
      <div class="br"><div id="radio" class="radio hidden"><span class="eye">${ICON.eye}</span><div><small>MAPLE · MUNICIPAL AI</small><p id="radiotxt"></p></div></div></div>
      <div class="ml" id="menubtns">
        <button data-k="Tab" title="Truck bed (Tab)">${IC.bed}<kbd>Tab</kbd></button>
        <button data-k="KeyM" title="Map (M)">${IC.map}<kbd>M</kbd></button>
        <button data-k="KeyL" title="Logbook (L)" id="logbtn">${IC.book}<kbd>L</kbd></button>
        <button data-k="KeyO" title="Settings (O)">${IC.gear}<kbd>O</kbd></button>
      </div>
      <div id="toasts"></div>
      <div id="bubbles"></div>
      <div id="markers"></div>
      <div id="flash"></div>
    </div>
    <div id="panel" class="hidden"><div class="win"><header><h2 id="ptitle"></h2><nav id="ptabs"></nav><button class="x" id="pclose">${ICON.close}</button></header><div id="pbody"></div></div></div>
    <div id="touch" class="hidden">
      <div class="stick" id="stick"><div class="knob" id="knob"></div></div>
      <div class="tbtns">
        <button id="tb-act" class="big" aria-label="Action">${IC.hook}</button>
        <button id="tb-tool" aria-label="Tool">${IC.saw}</button>
        <button id="tb-hb" aria-label="Handbrake">${IC.brake}</button>
        <button id="tb-horn" aria-label="Horn">${IC.horn}</button>
      </div>
      <div class="ttop"><button id="tb-bed" aria-label="Bed">${IC.bed}</button><button id="tb-map" aria-label="Map">${IC.map}</button><button id="tb-cam" aria-label="Camera">${IC.cam}</button><button id="tb-reset" aria-label="Flip">${IC.flip}</button></div>
    </div>
    <div id="survey" class="card survey hidden"></div>
    <div id="fade"></div>
    <div id="center" class="hidden"></div>`;
    this.el = {
      bolts: $('#bolts'), lvl: $('#lvl'), xpbar: $('#xpbar'), keys: $('#keys'), cats: $('#cats'),
      objic: $('#objic'), objdist: $('#objdist'), obj: $('#obj'), directive: $('#directive'), coach: $('#coach'), logbtn: $('#logbtn'),
      mini: $('#mini'), region: $('#region'), spd: $('#spd'), gear: $('#gear'), fuel: $('#fuel'), load: $('#load'), loadtxt: $('#loadtxt'),
      prompt: $('#prompt'), hold: $('#hold'), radio: $('#radio'), radiotxt: $('#radiotxt'), toasts: $('#toasts'), bubbles: $('#bubbles'), markers: $('#markers'),
      panel: $('#panel'), ptitle: $('#ptitle'), ptabs: $('#ptabs'), pbody: $('#pbody'), center: $('#center'), fade: $('#fade'), flash: $('#flash'), survey: $('#survey'),
    };
    this.miniCtx = this.el.mini.getContext('2d');
    for (let i = 0; i < 5; i++) this.el.keys.insertAdjacentHTML('beforeend', `<span class="k">${ICON.key}</span>`);
    $('#pclose').onclick = () => this.closePanel();
    this.el.panel.addEventListener('pointerdown', (e) => { if (e.target === this.el.panel) this.closePanel(); });
    for (const b of $('#menubtns').querySelectorAll('button')) b.onclick = () => { this.g.input.press(b.dataset.k); b.blur(); };
    this.el.xpbar.style.strokeDasharray = `${2 * Math.PI * 18}`;
    this.markers = new Map();
  }

  // one scale for the HUD, one for thumbs, one for panels — all from the viewport
  layout() {
    const w = innerWidth, hh = innerHeight, r = document.documentElement.style;
    const sHud = clamp(Math.min(w / 1280, hh / 760), 0.6, 1.15);
    const sTouch = this.g.touch ? clamp(Math.min(w, hh) / 470, 0.72, 1.1) : 1;
    const sPanel = clamp(Math.min(w / 900, hh / 640), 0.8, 1);
    r.setProperty('--s', sHud.toFixed(3)); r.setProperty('--st', sTouch.toFixed(3)); r.setProperty('--sp', sPanel.toFixed(3));
  }

  // ------------------------------------------------------------- HUD
  update(dt) {
    const g = this.g, st = g.state, v = g.vehicle;
    this._num(this.el.bolts, st.bolts);
    this.el.lvl.textContent = st.level;
    const need = xpForLevel(st.level);
    this.el.xpbar.style.strokeDashoffset = `${2 * Math.PI * 18 * (1 - clamp(st.xp / need, 0, 1))}`;
    const ks = this.el.keys.children;
    for (let i = 0; i < 5; i++) ks[i].classList.toggle('on', i < st.keys);
    this.el.cats.textContent = st.cats.length;
    const kmh = Math.abs(v.fwdSpeed) * 3.6;
    this.el.spd.textContent = Math.round(st.settings.units === 'mph' ? kmh * 0.621 : kmh);
    this.el.gear.textContent = v.gear < 0 ? 'R' : v.stalled ? '!' : v.gear;
    this.el.fuel.style.width = `${clamp(v.fuel / v.fuelMax, 0, 1) * 100}%`;
    this.el.fuel.classList.toggle('low', v.fuel / v.fuelMax < 0.2);
    const load = g.loadKg(), max = g.stats.maxLoad;
    this.el.load.style.width = `${clamp(load / max, 0, 1) * 100}%`;
    this.el.load.classList.toggle('low', load > max);
    this.el.loadtxt.textContent = `${g.bed.used}/${g.bed.capacity}`;
    // objective
    const q = g.currentQuest();
    if (q) {
      if (this._qid !== q.id) { this._qid = q.id; this.el.obj.classList.remove('pop'); void this.el.obj.offsetWidth; this.el.obj.classList.add('pop'); this.el.obj.title = q.title; }
      const oh = this.toks(q.goal ? q.goal(g) : [q.title]);
      if (oh !== this._oh) { this.el.objic.innerHTML = oh; this._oh = oh; }
      const t = q.target && q.target(g);
      if (t) { const d = Math.hypot(t.x - v.pos.x, t.z - v.pos.z); this.el.objdist.textContent = d > 15 ? `${d > 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m'}` : ''; }
      else this.el.objdist.textContent = '';
    }
    const dir = st.directive;
    this.el.directive.classList.toggle('hidden', !dir);
    if (dir) {
      const dh = `<span class="eye">${IC.eye}</span>${this.toks(this.dirToks(dir))}<span class="tok t">${IC.clock}${Math.max(0, Math.ceil(dir.until - g.time))}</span><span class="tok b">${IC.bolt}${dir.reward}</span>`;
      if (dh !== this._dh) { this.el.directive.innerHTML = dh; this._dh = dh; this.el.directive.title = dir.title; }
    }
    this._coach();
    this.minimap();
    this._bubbles(dt);
    this._markers();
  }
  _num(el, n) { const cur = +el.dataset.v || 0; if (cur === n) return; const nv = Math.abs(n - cur) < 2 ? n : Math.round(cur + (n - cur) * 0.25); el.dataset.v = nv; el.textContent = formatNum(nv); if (n > cur) el.parentElement.classList.add('gain'); clearTimeout(el._t); el._t = setTimeout(() => el.parentElement.classList.remove('gain'), 300); }
  setRegion(name) { if (this._region === name) return; this._region = name; this.el.region.textContent = name; this.el.region.classList.remove('show'); void this.el.region.offsetWidth; this.el.region.classList.add('show'); }

  // ------------------------------------------------------------- wordless tokens
  icon(name) { return IC[name] || ''; }
  tok(t) {
    if (typeof t === 'string') return IC[t] ? `<span class="tok">${IC[t]}</span>` : `<span class="tok t">${t}</span>`;
    if (t.item) return `<span class="tok ti ${t.have !== undefined && t.have < t.n ? 'no' : ''}" title="${ITEMS[t.item].name}">${itemGlyph(t.item, ITEMS[t.item].color)}${t.n !== undefined ? `<b>${t.have !== undefined ? `${t.have}/` : '×'}${t.n}</b>` : ''}</span>`;
    if (t.to) return `<span class="tok to">${IC.chev}</span>`;
    if (t.bar !== undefined) return `<span class="tok bar"><i style="width:${Math.round(clamp(t.bar, 0, 1) * 100)}%"></i></span>`;
    if (t.n !== undefined) return `<span class="tok t">${t.n}</span>`;
    if (t.bolt !== undefined) return `<span class="tok b">${IC.bolt}<b>${t.bolt}</b></span>`;
    if (t.lvl !== undefined) return `<span class="tok lv"><b>${t.lvl}</b></span>`;
    return '';
  }
  toks(list) { return list.map((t) => this.tok(t)).join(''); }
  dirToks(d) {
    const town = d.town ? ['pin'] : [];
    if (d.kind === 'deliver') return [{ item: d.item, n: d.n }, { to: 1 }, ...town];
    if (d.kind === 'visit') return ['person', { to: 1 }, ...town];
    if (d.kind === 'collect') return ['hook', { n: `×${d.n}` }];
    if (d.kind === 'nosmash') return ['cone', 'nope'];
    if (d.kind === 'speed') return ['slow', { n: '60' }];
    return [];
  }

  // first-drive coach: animated keys (or the stick) until Mule has rolled a bit
  _coach() {
    const g = this.g, q = g.currentQuest();
    const flags = g.state.questFlags;
    const moved = flags.drive0 !== undefined ? g.vehicle.odometer - flags.drive0 : 0;
    const on = q && q.id === 'drive' && moved < 30 && !this.panelOpen && !g.cinematic;
    if (on !== this._coachOn) {
      this._coachOn = on;
      this.el.coach.classList.toggle('hidden', !on || g.touch);
      document.getElementById('stick')?.classList.toggle('coach', !!on);
      if (on && !g.touch) this.el.coach.innerHTML = `<div class="keyrow"><kbd class="k w">${kl('W')}</kbd></div><div class="keyrow"><kbd class="k a">${kl('A')}</kbd><kbd class="k s">${kl('S')}</kbd><kbd class="k d">${kl('D')}</kbd></div>`;
    }
  }

  // context prompt: key cap + icons, no sentences (title/action only as a tooltip)
  prompt(p) {
    const el = this.el.prompt;
    const tb = document.getElementById('tb-act');
    if (!p) {
      el.classList.add('hidden'); this._p = null;
      if (tb && this._tbk !== '') { tb.innerHTML = IC.hook; tb.dataset.key = 'KeyE'; tb.classList.add('idle'); this._tbk = ''; }
      return;
    }
    const ics = [].concat(p.ic || 'hand');
    const keyCap = (this.g.touch || !p.key) ? '' : `<kbd class="${p.hold ? 'hold' : ''}">${kl(p.key)}</kbd>`;
    const html = `${keyCap}${p.lock ? `<span class="tok lock">${IC.lock}</span>` : ''}${ics.map((n, i) => (n === 'chev' ? this.tok({ to: 1 }) : `<span class="tok${i === 0 ? ' main' : ''}">${IC[n] || ''}</span>`)).join('')}${p.item ? this.tok({ item: p.item }) : ''}${(p.need || []).map((t) => this.tok(t)).join('')}${p.cost ? this.tok({ bolt: p.cost }) : ''}${p.n ? this.tok({ n: p.n }) : ''}${p.badge ? `<span class="badge">${p.badge}</span>` : ''}`;
    if (html !== this._p) { el.innerHTML = html; this._p = html; el.title = [p.title, p.action].filter(Boolean).join(' · '); }
    el.classList.remove('hidden');
    el.classList.toggle('warn', !!p.warn);
    el.classList.toggle('go', !!p.key && !p.warn);
    if (tb) {
      const code = { E: 'KeyE', F: 'KeyF', R: 'KeyR', Tab: 'Tab' }[p.key] || 'KeyE';
      const k = `${ics[0]}|${code}|${!!p.key}`;
      if (k !== this._tbk) { this._tbk = k; tb.innerHTML = IC[ics[0]] || IC.hook; tb.dataset.key = code; tb.classList.toggle('idle', !p.key); }
    }
  }
  hold(frac) { this.el.hold.classList.toggle('hidden', frac <= 0); this.el.hold.firstChild.style.width = `${frac * 100}%`; }

  // toasts: icon + number. Plain sentences only appear when subtitles are on.
  toast(text, kind = '', opt = null) {
    let html;
    if (opt && opt.ic) html = `${[].concat(opt.ic).map((n) => (IC[n] ? `<span class="tok">${IC[n]}</span>` : this.tok(n))).join('')}${opt.n !== undefined ? `<b>${opt.n}</b>` : ''}`;
    else if (this.g.state.settings.subs) html = text;
    else return;
    const t = h('div', `toast ${kind}${opt && opt.ic ? ' ic' : ''}`, html);
    this.el.toasts.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3200);
    while (this.el.toasts.children.length > 3) this.el.toasts.firstChild.remove();
  }
  big(text, sub = '', ms = 2600) {
    const c = this.el.center;
    c.innerHTML = `<b>${text}</b>${sub ? `<small>${sub}</small>` : ''}`;
    c.classList.remove('hidden', 'go', 'icons'); void c.offsetWidth; c.classList.add('go');
    clearTimeout(this._bigT); this._bigT = setTimeout(() => c.classList.add('hidden'), ms);
  }
  // big celebratory row of icons (level up, key found, new objective…)
  splash(tokens, ms = 2400) {
    const c = this.el.center;
    c.innerHTML = `<div class="srow">${this.toks(tokens)}</div>`;
    c.classList.remove('hidden', 'go'); c.classList.add('icons'); void c.offsetWidth; c.classList.add('go');
    clearTimeout(this._bigT); this._bigT = setTimeout(() => c.classList.add('hidden'), ms);
  }
  flash(color = '#fff') { const f = this.el.flash; f.style.background = color; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }
  fade(on) { this.el.fade.classList.toggle('on', on); }

  // MAPLE: lines go to the logbook; on screen only a blinking eye, unless subtitles are on
  radio(text) {
    const log = this.g.state.mapleLog; log.push(text); if (log.length > 40) log.shift();
    if (!this.g.state.settings.subs) {
      this.g.audio.play('maple');
      const r = this.el.radio; r.classList.remove('hidden'); r.classList.add('mute'); this.el.radiotxt.textContent = '';
      clearTimeout(this._rq); this._rq = setTimeout(() => r.classList.add('hidden'), 1800);
      this.el.logbtn.classList.add('dot');
      return;
    }
    this.el.radio.classList.remove('mute');
    this.radioQ.push(text);
    if (!this._radioBusy) this._nextRadio();
  }
  _nextRadio() {
    const t = this.radioQ.shift();
    if (!t) { this._radioBusy = false; this.el.radio.classList.add('hidden'); return; }
    this._radioBusy = true;
    this.g.audio.play('maple');
    this.el.radio.classList.remove('hidden');
    const p = this.el.radiotxt; p.textContent = '';
    let i = 0;
    clearInterval(this._rt);
    this._rt = setInterval(() => { p.textContent = t.slice(0, ++i); if (i >= t.length) { clearInterval(this._rt); setTimeout(() => this._nextRadio(), 2600 + t.length * 25); } }, 22);
  }

  // speech: icons by default, the actual line when subtitles are on
  say(pos, text, icons, dur = 3) { this.bubble(pos, this.g.state.settings.subs ? text : `<span class="bic">${[].concat(icons).map((n) => IC[n] || '').join('')}</span>`, dur); }
  bubble(pos, text, dur = 3) {
    const el = h('div', 'bubble', text);
    this.el.bubbles.appendChild(el);
    this.bubbles.push({ el, pos: pos.clone ? pos.clone() : new THREE.Vector3(pos.x, pos.y, pos.z), t: 0, dur, follow: pos.isVector3 ? null : null });
    if (this.bubbles.length > 6) { const b = this.bubbles.shift(); b.el.remove(); }
  }
  _project(p) {
    const v = p.clone().project(this.g.camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  }
  _bubbles(dt) {
    for (const b of this.bubbles.slice()) {
      b.t += dt;
      const s = this._project(b.pos.clone().add(new THREE.Vector3(0, 2.2, 0)));
      if (s) { b.el.style.transform = `translate(${s.x}px, ${s.y - b.t * 6}px) translate(-50%, -100%)`; b.el.style.display = ''; } else b.el.style.display = 'none';
      b.el.style.opacity = b.t > b.dur - 0.4 ? Math.max(0, (b.dur - b.t) / 0.4) : 1;
      if (b.t > b.dur) { b.el.remove(); this.bubbles.splice(this.bubbles.indexOf(b), 1); }
    }
  }
  // world markers: objective + nearby interactables
  _markers() {
    const g = this.g;
    const want = g.markerList();
    const seen = new Set();
    for (const m of want) {
      seen.add(m.id);
      let el = this.markers.get(m.id);
      if (!el) { el = h('div', `marker ${m.kind || ''}`); this.el.markers.appendChild(el); this.markers.set(m.id, el); }
      let s = this._project(new THREE.Vector3(m.x, m.y, m.z));
      if (m.kind === 'obj' && (!s || s.x < 0 || s.x > innerWidth || s.y < 0 || s.y > innerHeight)) { el.style.display = 'none'; continue; }
      if (!s) {
        // behind the camera: pin to the bottom edge on the correct side
        const v = new THREE.Vector3(m.x, m.y, m.z).applyMatrix4(this.g.camera.matrixWorldInverse);
        s = { x: v.x > 0 ? innerWidth : 0, y: innerHeight };
      }
      el.style.display = '';
      const html = `${m.icon === null ? '' : (m.icon || IC.pin)}${m.label ? `<span>${m.label}</span>` : ''}`;
      if (el._h !== html) { el.innerHTML = html; el._h = html; }
      const x = clamp(s.x, 200, innerWidth - 200), y = clamp(s.y, 110, innerHeight - 150);
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%) scale(var(--s, 1))`;
    }
    for (const [id, el] of this.markers) if (!seen.has(id)) { el.remove(); this.markers.delete(id); }
  }

  // ------------------------------------------------------------- minimap
  minimap() {
    const g = this.g, ctx = this.miniCtx, W = 320, R = 150;
    const img = g.world.mapImage; if (!img) return;
    const v = g.vehicle;
    const scale = img.width / (g.world.mapBounds * 2);      // px per meter on the map image
    const range = 170;                                      // meters visible radius
    const k = R / range;                                    // canvas px per meter
    const yaw = Math.atan2(g.camera.position.x - v.pos.x, g.camera.position.z - v.pos.z) + Math.PI; // camera-heading up
    ctx.save();
    ctx.clearRect(0, 0, W, W);
    ctx.beginPath(); ctx.arc(W / 2, W / 2, R, 0, Math.PI * 2); ctx.clip();
    ctx.translate(W / 2, W / 2);
    ctx.rotate(Math.PI + yaw);
    const mx = (v.pos.x + g.world.mapBounds) * scale, mz = (v.pos.z + g.world.mapBounds) * scale;
    const f = k / scale;
    ctx.drawImage(img, -mx * f, -mz * f, img.width * f, img.height * f);
    const dot = (x, z, col, r = 5, shape = 'c') => {
      const px = (x - v.pos.x) * k, pz = (z - v.pos.z) * k;
      const d = Math.hypot(px, pz);
      let cx = px, cz = pz;
      if (d > R - 10) { cx = px / d * (R - 10); cz = pz / d * (R - 10); }
      ctx.save(); ctx.translate(cx, cz); ctx.rotate(-(Math.PI + yaw));
      ctx.fillStyle = col; ctx.strokeStyle = 'rgba(40,30,20,.75)'; ctx.lineWidth = 2;
      ctx.beginPath();
      if (shape === 'd') { ctx.moveTo(0, -r * 1.3); ctx.lineTo(r, 0); ctx.lineTo(0, r * 1.3); ctx.lineTo(-r, 0); ctx.closePath(); }
      else if (shape === 's') ctx.rect(-r, -r, r * 2, r * 2);
      else ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke(); ctx.restore();
    };
    for (const t of TOWNS) dot(t.x, t.z, t.hub ? '#f2c14e' : '#f4ead5', 7, 's');
    for (const r of g.world.relays) dot(r.x, r.z, r.done ? '#7dffb0' : '#ff5a44', 6, 'd');
    const scanR = g.state.gad.scanner ? 140 : 45;
    for (const p of g.pickups.list) { if (p.held) continue; const d = Math.hypot(p.x - v.pos.x, p.z - v.pos.z); if (d < scanR) dot(p.x, p.z, ITEMS[p.id].contraband ? '#ff8a7a' : '#ffe9a8', 3); }
    for (const d of g.drones.list) if (d.root.visible) dot(d.pos.x, d.pos.z, '#e0403a', 4);
    const q = g.currentQuest(); const t = q && q.target && q.target(g);
    if (t) dot(t.x, t.z, '#ff8a2a', 8, 'd');
    if (g.hitch && g.passenger) dot(g.hitch.dest.x, g.hitch.dest.z, '#7af0ff', 7, 'd');
    if (g.state.directive && g.state.directive.town) { const tw = TOWNS.find((x) => x.id === g.state.directive.town); dot(tw.x, tw.z, '#ff5a44', 6, 'd'); }
    ctx.restore();
    // player arrow (always pointing up relative to camera heading)
    const ang = Math.atan2(g.vehicle.forward(new THREE.Vector3()).x, g.vehicle.forward(new THREE.Vector3()).z) - yaw;
    ctx.save(); ctx.translate(W / 2, W / 2); ctx.rotate(-ang + Math.PI);
    ctx.fillStyle = '#e8833a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    // ring
    ctx.strokeStyle = 'rgba(244,234,213,.95)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(W / 2, W / 2, R, 0, Math.PI * 2); ctx.stroke();
    const nEl = this.el.mini.parentElement.querySelector('.n');
    const na = Math.PI + yaw;
    nEl.style.transform = `translate(${Math.sin(-na) * 72 * 0 + 0}px, 0) rotate(0deg)`;
    nEl.style.left = `${50 + Math.sin(na) * -46}%`; nEl.style.top = `${50 + Math.cos(na) * -46}%`;
  }

  // ------------------------------------------------------------- panels
  openPanel(kind, data) {
    const g = this.g;
    this.panelOpen = kind; this.panelData = data;
    if (kind === 'garage') { const gg = this.goalGadget(); if (gg) this._gtab = 'gad'; }
    this.el.panel.classList.remove('hidden');
    this.el.panel.dataset.kind = kind;
    g.onPanel(true);
    this.render();
    g.audio.play('ui');
  }
  closePanel() {
    if (!this.panelOpen) return;
    this.panelOpen = null;
    this.el.panel.classList.add('hidden');
    this.g.onPanel(false);
    this.g.audio.play('uiBack');
  }
  tabs(list, cur, onPick) {
    const nav = this.el.ptabs; nav.innerHTML = '';
    for (const [id, label, ic, goal] of list) { const b = h('button', `${id === cur ? 'on' : ''}${goal ? ' goal' : ''}`, `${ic ? IC[ic] : ''}<span>${label}</span>`); b.title = label; b.onclick = () => { onPick(id); this.g.audio.play('ui'); }; nav.appendChild(b); }
  }
  costHTML(cost) {
    const g = this.g;
    const parts = [];
    if (cost.bolts) parts.push(`<span class="c ${g.state.bolts >= cost.bolts ? '' : 'no'}">${ICON.bolt}${cost.bolts}</span>`);
    for (const k in cost.mats || {}) { const have = (g.state.depot[k] || 0) + g.bed.count(k); parts.push(`<span class="c ${have >= cost.mats[k] ? '' : 'no'}" title="${ITEMS[k].name}">${this.itemIcon(k)}${have}/${cost.mats[k]}</span>`); }
    return parts.join('');
  }
  itemIcon(id) { const d = ITEMS[id]; return `<i class="it" title="${d.name}">${itemGlyph(id, d.color)}</i>`; }
  goalGadget() { const q = this.g.currentQuest(); return q && q.gadget && !this.g.state.gad[q.gadget] ? q.gadget : null; }
  goalArrow() { return `<span class="goalarrow">${IC.down}</span>`; }
  render() {
    const k = this.panelOpen; if (!k) return;
    const fn = this['p_' + k]; if (fn) fn.call(this, this.panelData);
  }

  p_garage(tab = this._gtab || 'up') {
    const g = this.g, st = g.state;
    this._gtab = tab;
    this.el.ptitle.innerHTML = 'Pebble Creek Garage';
    const goalGad = this.goalGadget();
    this.tabs([['up', 'Upgrades', 'up'], ['gad', 'Gadgets', 'saw', !!goalGad && tab !== 'gad'], ['paint', 'Paint', 'paint'], ['depot', 'Depot', 'box']], tab, (t) => { this._gtab = t; this.render(); });
    const body = this.el.pbody; body.innerHTML = '';
    const grid = h('div', 'cards');
    if (tab === 'up') {
      for (const key in UPGRADES) {
        const u = UPGRADES[key], lv = st.up[key], cost = upgradeCost(key, lv);
        const c = h('div', 'ucard');
        c.innerHTML = `<h3><span class="hic">${IC[UP_IC[key]] || ''}</span>${u.name}</h3><div class="pips">${Array.from({ length: u.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div><p>${u.desc}</p>${cost ? `<div class="cost">${this.costHTML(cost)}</div>` : '<div class="cost max">MAXED</div>'}`;
        if (cost) { const b = h('button', canAfford(st, g.bed, cost) ? 'buy' : 'buy dis', `${IC.up}${lv + 1}`); b.title = 'Upgrade'; b.onclick = () => { if (g.buyUpgrade(key)) this.render(); }; c.appendChild(b); }
        grid.appendChild(c);
      }
    } else if (tab === 'gad') {
      for (const key in GADGETS) {
        const u = GADGETS[key], owned = !!st.gad[key];
        const isGoal = key === goalGad;
        const c = h('div', 'ucard' + (owned ? ' owned' : '') + (isGoal ? ' goal' : ''));
        c.innerHTML = `<h3><span class="hic">${IC[GAD_IC[key]] || ''}</span>${u.name}</h3><p>${u.desc}</p>${owned ? `<div class="cost max">${IC.check}</div>` : `<div class="cost">${this.costHTML(u)}</div>`}${isGoal ? this.goalArrow() : ''}`;
        if (!owned) { const b = h('button', canAfford(st, g.bed, u) ? 'buy' : 'buy dis', IC.hammer); b.title = 'Build'; b.onclick = () => { if (g.buyGadget(key)) this.render(); }; c.appendChild(b); }
        grid.appendChild(c);
      }
    } else if (tab === 'paint') {
      PAINTS.forEach((p, i) => {
        const owned = st.paints.includes(i);
        const price = 40 + i * 35;
        const lvl = i * 2;
        const c = h('div', 'ucard paint' + (st.paint === i ? ' owned' : ''));
        c.innerHTML = `<div class="sw" style="background:linear-gradient(135deg, ${p.primary} 0 55%, ${p.secondary} 55% 80%, ${p.crane} 80%)"></div><h3>${p.name || 'Paint ' + (i + 1)}</h3>${owned ? '' : (st.level < lvl ? `<div class="cost no">Rig level ${lvl}</div>` : `<div class="cost">${this.costHTML({ bolts: price })}</div>`)}`;
        const b = h('button', 'buy' + (owned || (st.level >= lvl && st.bolts >= price) ? '' : ' dis'), owned ? (st.paint === i ? 'Applied' : 'Apply') : 'Buy');
        b.onclick = () => { if (g.buyPaint(i, price, lvl)) this.render(); };
        c.appendChild(b); grid.appendChild(c);
      });
    } else {
      const d = st.depot;
      const list = Object.keys(d).filter((k2) => d[k2] > 0);
      if (!list.length) grid.appendChild(h('p', 'hint empty', IC.box));
      for (const id of list) {
        const c = h('div', 'icard'); c.innerHTML = `${this.itemIcon(id)}<b>${ITEMS[id].name}</b><span>×${d[id]}</span>`;
        const b = h('button', 'buy', `${IC.up}${IC.bed}`); b.title = 'Put one back into the truck bed'; b.onclick = () => { if (g.loadFromDepot(id)) this.render(); };
        c.appendChild(b); grid.appendChild(c);
      }
    }
    body.appendChild(grid);
  }

  p_bed() {
    const g = this.g;
    this.el.ptitle.innerHTML = 'Truck Bed';
    this.el.ptabs.innerHTML = '';
    const body = this.el.pbody; body.innerHTML = '';
    const beds = [g.bed]; if (g.trailerBed && g.state.gad.trailer) beds.push(g.trailerBed);
    const info = h('p', 'hint icons', `<span class="tok">${IC.weight}<b>${Math.round(g.loadKg())}/${g.stats.maxLoad}</b></span><span class="tok">${IC.hand}</span><span class="tok">${IC.rotate}${g.touch ? '' : `<kbd>${kl('R')}</kbd>`}</span>${g.state.gad.net ? `<span class="tok">${IC.net}${IC.check}</span>` : ''}`);
    body.appendChild(info);
    for (const bed of beds) {
      const wrap = h('div', 'bedwrap');
      wrap.appendChild(h('h4', '', bed === g.bed ? IC.bed : IC.trailer));
      const layers = h('div', 'layers');
      for (let l = 0; l < bed.layers; l++) {
        const L = h('div', 'layer');
        L.style.setProperty('--cols', bed.cols); L.style.setProperty('--rows', bed.rows);
        L.appendChild(h('small', '', `${l + 1}`));
        const gridEl = h('div', 'grid');
        for (let r = bed.rows - 1; r >= 0; r--) for (let c = 0; c < bed.cols; c++) { const cell = h('div', 'cell'); cell.style.gridColumn = `${c + 1}`; cell.style.gridRow = `${bed.rows - r}`; gridEl.appendChild(cell); }
        for (const it of bed.items.filter((x) => x.layer === l)) {
          const [w, ln] = bed.dims(it.id, it.rot);
          const e = h('div', 'bitem' + (ITEMS[it.id].fragile ? ' fragile' : '') + (ITEMS[it.id].contraband ? ' contra' : ''));
          e.style.setProperty('--c', ITEMS[it.id].color);
          e.style.gridColumn = `${it.col + 1} / span ${w}`;
          e.style.gridRow = `${bed.rows - (it.row + ln) + 1} / span ${ln}`;
          e.innerHTML = `${itemGlyph(it.id, 'rgba(0,0,0,.12)')}${it.cond < 0.99 ? `<i class="cond" style="width:${it.cond * 100}%"></i>` : ''}`;
          e.title = `${ITEMS[it.id].name} · ${ITEMS[it.id].cat} · ${ITEMS[it.id].weight} kg`;
          e.onpointerdown = (ev) => this._dragStart(ev, bed, it, gridEl);
          gridEl.appendChild(e);
        }
        L.appendChild(gridEl);
        layers.appendChild(L);
      }
      wrap.appendChild(layers);
      body.appendChild(wrap);
    }
    const sel = this._sel;
    const act = h('div', 'actions');
    if (sel && g.bed.items.includes(sel.it) || (sel && g.trailerBed && g.trailerBed.items.includes(sel.it))) {
      const d = ITEMS[sel.it.id];
      act.innerHTML = `${this.itemIcon(sel.it.id)}<b>${d.name}</b><span class="tok">${IC.weight}<b>${d.weight}</b></span><span class="tok b">${IC.bolt}<b>~${Math.round(d.value * (0.4 + 0.6 * sel.it.cond))}</b></span>`;
      const drop = h('button', '', IC.drop); drop.title = 'Drop'; drop.onclick = () => { g.dropBedItem(sel.bed, sel.it); this._sel = null; this.closePanel(); };
      const rot = h('button', '', IC.rotate); rot.title = 'Rotate'; rot.onclick = () => { sel.bed.move(sel.it, sel.it.col, sel.it.row, sel.it.layer, sel.it.rot ? 0 : 1) || g.audio.play('error'); g.onBedChanged(); this.render(); };
      act.appendChild(rot); act.appendChild(drop);
      if (sel.it.id === 'fuel') { const use = h('button', 'buy', `${IC.fuel}+35`); use.title = 'Use'; use.onclick = () => { g.useFuelCan(sel.bed, sel.it); this._sel = null; this.render(); }; act.appendChild(use); }
    } else act.innerHTML = `<span class="tok faint">${IC.hand}</span>`;
    body.appendChild(act);
  }
  _dragStart(ev, bed, it, gridEl) {
    ev.preventDefault();
    this._sel = { bed, it };
    const rect = gridEl.getBoundingClientRect();
    const cw = rect.width / bed.cols, ch = rect.height / bed.rows;
    let rot = it.rot, moved = false;
    const ghost = ev.currentTarget;
    ghost.classList.add('drag');
    const sx = ev.clientX, sy = ev.clientY;
    const onMove = (e) => { if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 5) moved = true; ghost.style.transform = `translate(${e.clientX - sx}px, ${e.clientY - sy}px)`; };
    const onKey = (e) => { if (e.code === 'KeyR') rot = rot ? 0 : 1; };
    const onUp = (e) => {
      removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('keydown', onKey);
      if (moved) {
        // find the layer grid under the pointer
        const el = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.classList && x.classList.contains('grid'));
        if (el) {
          const r2 = el.getBoundingClientRect();
          const layer = [...el.parentElement.parentElement.children].indexOf(el.parentElement);
          const [w, l] = bed.dims(it.id, rot);
          const col = Math.round((e.clientX - r2.left) / cw - w / 2);
          const row = bed.rows - Math.round((e.clientY - r2.top) / ch + l / 2);
          if (!bed.move(it, clamp(col, 0, bed.cols - w), clamp(row, 0, bed.rows - l), layer, rot)) this.g.audio.play('error'); else this.g.audio.play('clunk');
          this.g.onBedChanged();
        }
      }
      this.render();
    };
    addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('keydown', onKey);
    ev.currentTarget.oncontextmenu = (e) => { e.preventDefault(); bed.move(it, it.col, it.row, it.layer, it.rot ? 0 : 1); this.render(); };
  }

  p_shop(town) {
    const g = this.g;
    this.el.ptitle.innerHTML = `${town.name} · Swap Shop`;
    this.el.ptabs.innerHTML = '';
    const body = this.el.pbody; body.innerHTML = '';
    const mult = g.priceMult();
    const items = [...g.bed.items.map((it) => ({ bed: g.bed, it })), ...(g.state.gad.trailer ? g.trailerBed.items.map((it) => ({ bed: g.trailerBed, it })) : [])];
    const fuelNeed = Math.ceil(g.vehicle.fuelMax - g.vehicle.fuel), fuelCost = Math.ceil(fuelNeed * 0.6);
    const top = h('div', 'shoptop');
    const fb = h('button', fuelNeed > 1 && g.state.bolts >= fuelCost ? 'buy' : 'buy dis', fuelNeed > 1 ? `${IC.fuel}${IC.bolt}${fuelCost}` : `${IC.fuel}${IC.check}`); fb.title = 'Fill the tank';
    fb.onclick = () => { if (g.buyFuel(fuelCost)) this.render(); };
    top.appendChild(fb);
    if (g.sdk.adsAvailable && items.length) {
      const ad = h('button', 'ad' + (g.doubleNextSale ? ' dis' : ''), g.doubleNextSale ? `${IC.bolt}×2 ${IC.check}` : `${IC.play}${IC.bolt}×2`); ad.title = 'Watch an ad: next sale pays double';
      ad.onclick = async () => { if (g.doubleNextSale) return; const ok = await g.rewardedAd(); if (ok) { g.doubleNextSale = true; g.toast('Next sale pays double!', 'good'); } this.render(); };
      top.appendChild(ad);
    }
    body.appendChild(top);
    if (!items.length) { body.appendChild(h('p', 'hint empty', `${IC.bed}`)); return; }
    const sellAll = (filter) => { const list = items.filter(filter); if (!list.length) return; g.sell(list); this.render(); };
    const row = h('div', 'shoptop');
    const b1 = h('button', 'buy', `${IC.star}${IC.chev}${IC.bolt}`); b1.title = 'Sell all valuables'; b1.onclick = () => sellAll((x) => ['Valuable', 'Gift', 'Cargo'].includes(ITEMS[x.it.id].cat));
    const b2 = h('button', '', `${IC.box}${IC.chev}${IC.bolt}`); b2.title = 'Sell everything'; b2.onclick = () => sellAll(() => true);
    row.appendChild(b1); row.appendChild(b2); body.appendChild(row);
    const grid = h('div', 'cards');
    for (const x of items) {
      const d = ITEMS[x.it.id];
      const price = Math.max(1, Math.round(d.value * (0.4 + 0.6 * x.it.cond) * mult * (g.doubleNextSale ? 2 : 1)));
      const c = h('div', 'icard sell');
      c.innerHTML = `${this.itemIcon(x.it.id)}<b>${d.name}</b>${x.it.cond < 0.99 ? `<small>${Math.round(x.it.cond * 100)}%</small>` : ''}`;
      const b = h('button', 'buy', `${ICON.bolt}${price}`); b.onclick = () => { g.sell([x]); this.render(); };
      c.appendChild(b); grid.appendChild(c);
    }
    body.appendChild(grid);
  }

  p_board(town) {
    const g = this.g;
    this.el.ptitle.innerHTML = `${town.name} · Notice Board`;
    this.el.ptabs.innerHTML = '';
    const body = this.el.pbody; body.innerHTML = '';
    const reqs = g.requestsFor(town.id);
    const grid = h('div', 'cards');
    if (!reqs.length) grid.appendChild(h('p', 'hint empty', IC.clock));
    for (const r of reqs) {
      const have = g.bed.count(r.item) + (g.state.gad.trailer ? g.trailerBed.count(r.item) : 0);
      const c = h('div', 'ucard req');
      c.title = `${r.who}: “${r.line}”`;
      c.innerHTML = `<div class="reqrow"><span class="hic">${IC.person}</span>${this.tok({ item: r.item, have: Math.min(have, r.n), n: r.n })}${this.tok({ to: 1 })}${this.tok({ bolt: r.reward })}</div>`;
      const b = h('button', have >= r.n ? 'buy' : 'buy dis', IC.check); b.title = 'Deliver'; b.onclick = () => { if (g.deliverRequest(r)) this.render(); };
      c.appendChild(b); grid.appendChild(c);
    }
    body.appendChild(grid);
  }

  p_project(p) {
    const g = this.g;
    this.el.ptitle.innerHTML = p.name;
    this.el.ptabs.innerHTML = '';
    const body = this.el.pbody; body.innerHTML = '';
    const c = h('div', 'ucard wide');
    const built = !!g.state.proj[p.id];
    c.title = p.desc;
    c.innerHTML = `<div class="reqrow"><span class="hic">${IC.hammer}</span>${built ? `<span class="tok">${IC.check}</span>` : `<div class="cost">${this.costHTML(p)}</div>`}${this.tok({ to: 1 })}${this.tok({ bolt: `+${p.income}` })}<span class="tok">${IC.clock}</span></div>`;
    if (!built) { const b = h('button', canAfford(g.state, g.bed, p) ? 'buy' : 'buy dis', IC.hammer); b.title = 'Restore'; b.onclick = () => { if (g.buildProject(p)) this.closePanel(); }; c.appendChild(b); }
    body.appendChild(c);
  }

  p_map() {
    const g = this.g;
    this.el.ptitle.innerHTML = 'Map';
    this.el.ptabs.innerHTML = '';
    const body = this.el.pbody; body.innerHTML = '';
    const wrap = h('div', 'mapwrap');
    const cv = h('canvas', 'bigmap'); cv.width = 1024; cv.height = 1024;
    wrap.appendChild(cv);
    body.appendChild(wrap);
    const ctx = cv.getContext('2d');
    ctx.drawImage(g.world.mapImage, 0, 0, 1024, 1024);
    const k = 1024 / (g.world.mapBounds * 2);
    const P = (x, z) => [(x + g.world.mapBounds) * k, (z + g.world.mapBounds) * k];
    ctx.font = '700 22px Nunito, sans-serif'; ctx.textAlign = 'center';
    for (const t of TOWNS) { const [x, y] = P(t.x, t.z); ctx.fillStyle = t.hub ? '#f2c14e' : '#f4ead5'; ctx.strokeStyle = '#3a2f25'; ctx.lineWidth = 3; ctx.fillRect(x - 8, y - 8, 16, 16); ctx.strokeRect(x - 8, y - 8, 16, 16); ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(244,234,213,.9)'; ctx.strokeText(t.name, x, y - 16); ctx.fillStyle = '#3a2f25'; ctx.fillText(t.name, x, y - 16); }
    for (const r of g.world.relays) { const [x, y] = P(r.x, r.z); ctx.fillStyle = r.done ? '#7dffb0' : '#ff5a44'; ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.lineTo(x + 9, y); ctx.lineTo(x, y + 12); ctx.lineTo(x - 9, y); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#3a2f25'; ctx.lineWidth = 2.5; ctx.stroke(); }
    for (const gt of GATES) { const [x, y] = P(gt.x, gt.z); const open = g.state.gates[gt.id]; ctx.fillStyle = open ? '#7dffb0' : '#e8833a'; ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fill(); ctx.stroke(); }
    ctx.font = 'italic 800 26px Nunito, sans-serif';
    for (const reg of REGIONS) { const a = reg.center * Math.PI / 180; const [x, y] = P(Math.cos(a) * 545, Math.sin(a) * 545); ctx.fillStyle = 'rgba(58,47,37,.55)'; ctx.fillText(reg.name.toUpperCase(), x, y); }
    const q = g.currentQuest(); const t = q && q.target && q.target(g);
    if (t) { const [x, y] = P(t.x, t.z); ctx.fillStyle = '#ff8a2a'; ctx.beginPath(); ctx.moveTo(x, y - 18); ctx.lineTo(x + 12, y); ctx.lineTo(x, y + 18); ctx.lineTo(x - 12, y); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); }
    // cats hints for found spots (only those adopted are shown as hearts)
    const v = g.vehicle; const [px, py] = P(v.pos.x, v.pos.z);
    const fwd = v.forward(new THREE.Vector3());
    ctx.save(); ctx.translate(px, py); ctx.rotate(Math.atan2(fwd.x, -fwd.z) + Math.PI);
    ctx.fillStyle = '#e8833a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, 18); ctx.lineTo(13, -14); ctx.lineTo(0, -7); ctx.lineTo(-13, -14); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }

  p_log(tab = this._ltab || 'story') {
    const g = this.g, st = g.state;
    this._ltab = tab;
    this.el.ptitle.innerHTML = 'Logbook';
    this.tabs([['story', 'Story', 'book'], ['cats', 'Cats', 'cat'], ['town', 'Pebble Creek', 'hammer'], ['feats', 'Feats', 'star'], ['stats', 'Stats', 'wheel']], tab, (t) => { this._ltab = t; this.render(); });
    this.el.logbtn.classList.remove('dot');
    const body = this.el.pbody; body.innerHTML = '';
    if (tab === 'story') {
      const list = h('div', 'steps');
      g.quests.forEach((q, i) => {
        if (q.id === 'journey') return;
        const done = i < st.quest, cur = i === st.quest;
        const e = h('div', `step ${done ? 'done' : ''} ${cur ? 'cur' : ''}`, `<i>${done ? IC.check : i + 1}</i><span class="stoks">${i <= st.quest ? this.toks(q.goal(g)) : `<span class="tok faint">${IC.question}</span>`}</span>`);
        e.title = i <= st.quest ? q.title : '';
        list.appendChild(e);
      });
      body.appendChild(list);
      if (st.mapleLog.length) {
        const ml = h('div', 'maplelog');
        ml.innerHTML = `<span class="eye">${IC.eye}</span><div>${st.mapleLog.slice(-12).reverse().map((l) => `<p>${l.replace(/[<>&]/g, '')}</p>`).join('')}</div>`;
        body.appendChild(ml);
      }
    } else if (tab === 'cats') {
      const grid = h('div', 'cards');
      for (const c of CAT_DEFS) {
        const got = st.cats.includes(c.id);
        const spot = CAT_SPOTS.find((s) => s.cat === c.id);
        const e = h('div', 'ucard cat' + (got ? ' owned' : ''));
        e.innerHTML = got ? `<div class="sw" style="background:${c.fur}"></div><h3>${c.name}</h3><p>${c.bio}</p><div class="cost"><span class="c">${CAT_PERKS[c.perk]}</span></div>` : `<div class="sw q">?</div><h3>???</h3><p class="hint">${spot ? 'Hint: ' + spot.note : 'Hint: sometimes cats just… show up on the road.'}</p>`;
        grid.appendChild(e);
      }
      body.appendChild(grid);
    } else if (tab === 'town') {
      const grid = h('div', 'cards');
      for (const p of PROJECTS) { const b = !!st.proj[p.id]; const e = h('div', 'ucard' + (b ? ' owned' : '')); e.innerHTML = `<h3>${p.name}</h3><p>${p.desc}</p><div class="cost">${b ? `<span class="c">+${p.income} bolts/min</span>` : this.costHTML(p)}</div>`; grid.appendChild(e); }
      body.appendChild(h('p', 'hint', `Pebble Creek earns <b>${g.incomePerMin()} bolts/min</b> from restored projects (up to 3 hours while you're away).`));
      body.appendChild(grid);
    } else if (tab === 'feats') {
      const grid = h('div', 'cards');
      for (const a of ACHIEVEMENTS) { const got = !!st.ach[a.id]; const e = h('div', 'ucard feat' + (got ? ' owned' : '')); e.innerHTML = `<h3>${got ? '★ ' : ''}${a.name}</h3><p>${a.desc}</p><div class="cost"><span class="c">${ICON.bolt}${a.bolts}</span></div>`; grid.appendChild(e); }
      body.appendChild(grid);
    } else {
      const s = st.stats;
      const rows = [['Distance driven', `${(g.vehicle.odometer / 1000).toFixed(1)} km`], ['Items collected', s.items], ['Things smashed', s.smash], ['Requests completed', s.deliveries], ['Hitchhikers driven', s.hitch], ['Weird events', s.events], ['Bolts earned', formatNum(s.earned)], ['Upgrades bought', s.ups], ['Best air time', `${s.maxAir.toFixed(1)} s`], ['Play time', `${Math.floor(s.playTime / 60)} min`]];
      body.appendChild(h('div', 'stats', rows.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')));
    }
  }

  p_settings() {
    const g = this.g, s = g.state.settings;
    this.el.ptitle.innerHTML = 'Settings';
    this.el.ptabs.innerHTML = '';
    const body = this.el.pbody;
    body.innerHTML = `<div class="settings">
      <label>Music<input type="range" min="0" max="1" step="0.05" id="s-music" value="${s.music}"></label>
      <label>Sound effects<input type="range" min="0" max="1" step="0.05" id="s-sfx" value="${s.sfx}"></label>
      <label>Graphics<select id="s-q"><option value="auto">Auto</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
      <label>Speed units<select id="s-u"><option value="kmh">km/h</option><option value="mph">mph</option></select></label>
      <label>Camera shake<input type="checkbox" id="s-shake" ${s.shake ? 'checked' : ''}></label>
      <label>Subtitles<input type="checkbox" id="s-subs" ${s.subs ? 'checked' : ''}></label>
      ${this.g.touch ? '' : `<div class="ctrls">${[['W S', 'wheel'], ['A D', 'flip'], ['Space', 'brake'], ['E', 'hook'], ['F', 'saw'], ['H', 'horn'], ['Tab', 'bed'], ['M', 'map'], ['L', 'book'], ['C', 'cam'], ['R', 'tow']].map(([k, ic]) => `<span>${k.split(' ').map((x) => `<kbd>${kl(x)}</kbd>`).join('')}${IC[ic]}</span>`).join('')}</div>`}
      <button id="s-reset" class="danger">Reset progress</button></div>`;
    $('#s-q').value = s.quality; $('#s-u').value = s.units;
    $('#s-music').oninput = (e) => { s.music = +e.target.value; g.audio.vol.music = s.music; g.audio.applyVolume(); };
    $('#s-sfx').oninput = (e) => { s.sfx = +e.target.value; g.audio.vol.sfx = s.sfx; g.audio.applyVolume(); };
    $('#s-q').onchange = (e) => { s.quality = e.target.value; g.save(); g.toast('Graphics change applies after reload', '', { ic: ['gear', 'flip'] }); };
    $('#s-u').onchange = (e) => { s.units = e.target.value; $('#spdunit').textContent = s.units === 'mph' ? 'mph' : 'km/h'; };
    $('#s-shake').onchange = (e) => { s.shake = e.target.checked; };
    $('#s-subs').onchange = (e) => { s.subs = e.target.checked; };
    let armed = false;
    $('#s-reset').onclick = (e) => { if (!armed) { armed = true; e.target.textContent = 'Tap again to erase everything'; return; } g.resetSave(); };
  }

  // MAPLE survey (non-blocking card, answer with 1/2 or tap)
  survey() {
    const qs = [
      ['How do you feel about detours?', ['I love them', 'I adore them']],
      ['Rate your local cones.', ['Very orange', 'Too orange']],
      ['Should geese be regulated?', ['Yes', 'They cannot be stopped']],
      ['Preferred apocalypse level?', ['Cosy', 'Extra cosy']],
      ['Is your truck happy?', ['Honk once for yes', 'Honk twice for yes']],
    ];
    const q = qs[Math.floor(Math.random() * qs.length)];
    const el = this.el.survey;
    el.innerHTML = `<span class="eye">${ICON.eye}</span><div><small>MAPLE CITIZEN SURVEY</small><b>${q[0]}</b><div class="ans"><button data-a="0"><kbd>1</kbd>${q[1][0]}</button><button data-a="1"><kbd>2</kbd>${q[1][1]}</button></div></div>`;
    el.classList.remove('hidden');
    this.g.audio.play('maple');
    const answer = () => {
      el.classList.add('hidden'); removeEventListener('keydown', onKey);
      this.g.addBolts(25, this.g.vehicle.pos); this.g.addXP(10);
      this.g.maple(['Thank you. Your answer has been ignored with gratitude.', 'Response logged. You are now 3% more compliant.', 'Interesting. I will think about that for 0.0001 seconds.'][Math.floor(Math.random() * 3)]);
    };
    const onKey = (e) => { if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Numpad1' || e.code === 'Numpad2') answer(); };
    addEventListener('keydown', onKey);
    el.querySelectorAll('button').forEach((b) => (b.onclick = answer));
    setTimeout(() => { if (!el.classList.contains('hidden')) { el.classList.add('hidden'); removeEventListener('keydown', onKey); } }, 25000);
  }

  // ------------------------------------------------------------- touch
  enableTouch() {
    const t = $('#touch'); t.classList.remove('hidden');
    document.body.classList.add('touch');
    const g = this.g, inp = g.input;
    const stick = $('#stick'), knob = $('#knob');
    let id = null, cx = 0, cy = 0;
    let R = 56;
    stick.addEventListener('touchstart', (e) => { const tt = e.changedTouches[0]; id = tt.identifier; const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; R = r.width * 0.37; inp.touch.active = true; move(tt); e.preventDefault(); }, { passive: false });
    const move = (tt) => {
      let dx = tt.clientX - cx, dy = tt.clientY - cy; const d = Math.hypot(dx, dy); if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      const k = 150 / (R / 0.37); knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      inp.touch.steer = clamp(-dx / R * 1.15, -1, 1);
      const y = -dy / R;
      inp.touch.throttle = y > 0.12 ? Math.min(1, y * 1.3) : (Math.abs(dx) > 20 && y > -0.2 ? 0.55 : 0);
      inp.touch.brake = y < -0.25 ? Math.min(1, -y * 1.3) : 0;
    };
    stick.addEventListener('touchmove', (e) => { for (const tt of e.changedTouches) if (tt.identifier === id) move(tt); e.preventDefault(); }, { passive: false });
    const end = (e) => { for (const tt of e.changedTouches) if (tt.identifier === id) { id = null; knob.style.transform = ''; inp.touch.steer = 0; inp.touch.throttle = 0; inp.touch.brake = 0; } };
    stick.addEventListener('touchend', end); stick.addEventListener('touchcancel', end);
    const btn = (sel, code, holdKey) => {
      const b = $(sel);
      b.addEventListener('touchstart', (e) => { e.preventDefault(); inp.press(code); if (holdKey) inp.keys.add(code); b.classList.add('on'); }, { passive: false });
      const up = (e) => { e.preventDefault(); if (holdKey) inp.keys.delete(code); b.classList.remove('on'); };
      b.addEventListener('touchend', up, { passive: false }); b.addEventListener('touchcancel', up, { passive: false });
    };
    const act = $('#tb-act');
    act.addEventListener('touchstart', (e) => { e.preventDefault(); const code = act.dataset.key || 'KeyE'; inp.press(code); if (code === 'KeyF') inp.keys.add(code); act.classList.add('on'); }, { passive: false });
    const actUp = (e) => { e.preventDefault(); inp.keys.delete('KeyF'); act.classList.remove('on'); };
    act.addEventListener('touchend', actUp, { passive: false }); act.addEventListener('touchcancel', actUp, { passive: false });
    btn('#tb-tool', 'KeyF', true); btn('#tb-horn', 'KeyH');
    const hb = $('#tb-hb');
    hb.addEventListener('touchstart', (e) => { e.preventDefault(); inp.touch.hb = true; hb.classList.add('on'); }, { passive: false });
    hb.addEventListener('touchend', (e) => { e.preventDefault(); inp.touch.hb = false; hb.classList.remove('on'); }, { passive: false });
    btn('#tb-bed', 'Tab'); btn('#tb-map', 'KeyM'); btn('#tb-cam', 'KeyC'); btn('#tb-reset', 'KeyR');
  }
}
