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

const $ = (sel, root = document) => root.querySelector(sel);
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const ICON = {
  bolt: '<svg viewBox="0 0 24 24"><path d="M12 2l2.2 3.2 3.8-.6.6 3.8L22 12l-3.4 3.6-.6 3.8-3.8-.6L12 22l-2.2-3.2-3.8.6-.6-3.8L2 12l3.4-3.6.6-3.8 3.8.6z" fill="currentColor"/><circle cx="12" cy="12" r="3.6" fill="#3a2f25" opacity=".55"/></svg>',
  key: '<svg viewBox="0 0 24 24"><circle cx="8" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 12h9m-3 0v3.5m-3-3.5v2.5" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>',
  cat: '<svg viewBox="0 0 24 24"><path d="M5 4l3 4h8l3-4 1 8c0 5-3.6 8-8 8s-8-3-8-8z" fill="currentColor"/><circle cx="9.5" cy="12.5" r="1.2" fill="#3a2f25"/><circle cx="14.5" cy="12.5" r="1.2" fill="#3a2f25"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#2c2f34"/><circle cx="12" cy="12" r="6.5" fill="#ff5a44"/><circle cx="12" cy="12" r="2.6" fill="#1a0a08"/><circle cx="13.6" cy="10.4" r="1" fill="#ffd9d0"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 2l7 10-7 10-7-10z" fill="currentColor"/></svg>',
};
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
      <div class="tc"><div id="obj" class="card obj"><small id="objlabel">OBJECTIVE</small><b id="objtitle"></b><span id="objdesc"></span><i id="objdist"></i></div>
        <div id="directive" class="card dir hidden"></div>
      </div>
      <div class="tr"><div class="mini"><canvas id="mini" width="320" height="320"></canvas><div class="n">N</div></div><div id="region" class="region"></div></div>
      <div class="bl">
        <div class="gauge"><b id="spd">0</b><small id="spdunit">km/h</small><em id="gear">1</em></div>
        <div class="bars">
          <div class="bar"><label>FUEL</label><div class="track"><i id="fuel"></i></div></div>
          <div class="bar"><label>LOAD</label><div class="track"><i id="load"></i></div><span id="loadtxt"></span></div>
        </div>
      </div>
      <div class="bc"><div id="prompt" class="prompt hidden"></div><div id="hold" class="hold hidden"><i></i></div></div>
      <div class="br"><div id="radio" class="radio hidden"><span class="eye">${ICON.eye}</span><div><small>MAPLE · MUNICIPAL AI</small><p id="radiotxt"></p></div></div></div>
      <div class="ml" id="menubtns">
        <button data-k="Tab" title="Truck bed (Tab)">Bed<kbd>Tab</kbd></button>
        <button data-k="KeyM" title="Map (M)">Map<kbd>M</kbd></button>
        <button data-k="KeyL" title="Logbook (L)">Log<kbd>L</kbd></button>
        <button data-k="KeyO" title="Settings (O)">⚙<kbd>O</kbd></button>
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
        <button id="tb-act" class="big">GRAB</button>
        <button id="tb-tool">TOOL</button>
        <button id="tb-hb">BRAKE</button>
        <button id="tb-horn">HONK</button>
      </div>
      <div class="ttop"><button id="tb-bed">BED</button><button id="tb-map">MAP</button><button id="tb-cam">CAM</button><button id="tb-reset">FLIP</button></div>
    </div>
    <div id="survey" class="card survey hidden"></div>
    <div id="fade"></div>
    <div id="center" class="hidden"></div>`;
    this.el = {
      bolts: $('#bolts'), lvl: $('#lvl'), xpbar: $('#xpbar'), keys: $('#keys'), cats: $('#cats'),
      objtitle: $('#objtitle'), objdesc: $('#objdesc'), objdist: $('#objdist'), obj: $('#obj'), directive: $('#directive'),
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
      if (this._qid !== q.id) { this._qid = q.id; this.el.obj.classList.remove('pop'); void this.el.obj.offsetWidth; this.el.obj.classList.add('pop'); }
      this.el.objtitle.textContent = q.title;
      this.el.objdesc.textContent = q.desc(g);
      const t = q.target && q.target(g);
      if (t) { const d = Math.hypot(t.x - v.pos.x, t.z - v.pos.z); this.el.objdist.textContent = d > 15 ? `${d > 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m'}` : ''; }
      else this.el.objdist.textContent = '';
    }
    const dir = st.directive;
    this.el.directive.classList.toggle('hidden', !dir);
    if (dir) this.el.directive.innerHTML = `<span class="eye">${ICON.eye}</span><div><b>${dir.title}</b><small>${Math.max(0, Math.ceil(dir.until - g.time))}s · ${dir.reward} bolts</small></div>`;
    this.minimap();
    this._bubbles(dt);
    this._markers();
  }
  _num(el, n) { const cur = +el.dataset.v || 0; if (cur === n) return; const nv = Math.abs(n - cur) < 2 ? n : Math.round(cur + (n - cur) * 0.25); el.dataset.v = nv; el.textContent = formatNum(nv); if (n > cur) el.parentElement.classList.add('gain'); clearTimeout(el._t); el._t = setTimeout(() => el.parentElement.classList.remove('gain'), 300); }
  setRegion(name) { if (this._region === name) return; this._region = name; this.el.region.textContent = name; this.el.region.classList.remove('show'); void this.el.region.offsetWidth; this.el.region.classList.add('show'); }

  prompt(p) {
    const el = this.el.prompt;
    if (!p) { el.classList.add('hidden'); this._p = null; return; }
    const key = (this.g.touch || p.key === '') ? '' : `<kbd>${p.key || 'E'}</kbd>`;
    const html = `${p.icon ? `<span class="pic">${p.icon}</span>` : ''}<div><b>${p.title}</b>${p.sub ? `<small>${p.sub}</small>` : ''}<span class="act">${key}${p.action}</span>${p.alt ? `<span class="act alt">${this.g.touch ? '' : `<kbd>${p.altKey}</kbd>`}${p.alt}</span>` : ''}</div>`;
    if (html !== this._p) { el.innerHTML = html; this._p = html; }
    el.classList.remove('hidden');
    el.classList.toggle('warn', !!p.warn);
    const tb = document.getElementById('tb-act'); if (tb) tb.textContent = p.action.toUpperCase().slice(0, 18);
  }
  hold(frac) { this.el.hold.classList.toggle('hidden', frac <= 0); this.el.hold.firstChild.style.width = `${frac * 100}%`; }

  toast(text, kind = '') {
    const t = h('div', `toast ${kind}`, text);
    this.el.toasts.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3200);
    while (this.el.toasts.children.length > 4) this.el.toasts.firstChild.remove();
  }
  big(text, sub = '', ms = 2600) {
    const c = this.el.center;
    c.innerHTML = `<b>${text}</b>${sub ? `<small>${sub}</small>` : ''}`;
    c.classList.remove('hidden', 'go'); void c.offsetWidth; c.classList.add('go');
    clearTimeout(this._bigT); this._bigT = setTimeout(() => c.classList.add('hidden'), ms);
  }
  flash(color = '#fff') { const f = this.el.flash; f.style.background = color; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }
  fade(on) { this.el.fade.classList.toggle('on', on); }

  radio(text) {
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
      if (!s) {
        // behind the camera: pin to the bottom edge on the correct side
        const v = new THREE.Vector3(m.x, m.y, m.z).applyMatrix4(this.g.camera.matrixWorldInverse);
        s = { x: v.x > 0 ? innerWidth : 0, y: innerHeight };
      }
      el.style.display = '';
      const html = `${m.icon || ICON.pin}${m.label ? `<span>${m.label}</span>` : ''}`;
      if (el._h !== html) { el.innerHTML = html; el._h = html; }
      const x = clamp(s.x, 200, innerWidth - 200), y = clamp(s.y, 110, innerHeight - 150);
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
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
    for (const [id, label] of list) { const b = h('button', id === cur ? 'on' : '', label); b.onclick = () => { onPick(id); this.g.audio.play('ui'); }; nav.appendChild(b); }
  }
  costHTML(cost) {
    const g = this.g;
    const parts = [];
    if (cost.bolts) parts.push(`<span class="c ${g.state.bolts >= cost.bolts ? '' : 'no'}">${ICON.bolt}${cost.bolts}</span>`);
    for (const k in cost.mats || {}) { const have = (g.state.depot[k] || 0) + g.bed.count(k); parts.push(`<span class="c ${have >= cost.mats[k] ? '' : 'no'}" title="${ITEMS[k].name}">${this.itemIcon(k)}${have}/${cost.mats[k]}</span>`); }
    return parts.join('');
  }
  itemIcon(id) { const d = ITEMS[id]; return `<i class="it" style="--c:${d.color}">${d.name[0]}</i>`; }
  render() {
    const k = this.panelOpen; if (!k) return;
    const fn = this['p_' + k]; if (fn) fn.call(this, this.panelData);
  }

  p_garage(tab = this._gtab || 'up') {
    const g = this.g, st = g.state;
    this._gtab = tab;
    this.el.ptitle.innerHTML = 'Pebble Creek Garage';
    this.tabs([['up', 'Upgrades'], ['gad', 'Gadgets'], ['paint', 'Paint'], ['depot', 'Depot']], tab, (t) => { this._gtab = t; this.render(); });
    const body = this.el.pbody; body.innerHTML = '';
    const grid = h('div', 'cards');
    if (tab === 'up') {
      for (const key in UPGRADES) {
        const u = UPGRADES[key], lv = st.up[key], cost = upgradeCost(key, lv);
        const c = h('div', 'ucard');
        c.innerHTML = `<h3>${u.name}</h3><div class="pips">${Array.from({ length: u.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div><p>${u.desc}</p>${cost ? `<div class="cost">${this.costHTML(cost)}</div>` : '<div class="cost max">MAXED</div>'}`;
        if (cost) { const b = h('button', canAfford(st, g.bed, cost) ? 'buy' : 'buy dis', `Upgrade → ${lv + 1}`); b.onclick = () => { if (g.buyUpgrade(key)) this.render(); }; c.appendChild(b); }
        grid.appendChild(c);
      }
    } else if (tab === 'gad') {
      for (const key in GADGETS) {
        const u = GADGETS[key], owned = !!st.gad[key];
        const c = h('div', 'ucard' + (owned ? ' owned' : ''));
        c.innerHTML = `<h3>${u.name}</h3><p>${u.desc}</p>${owned ? '<div class="cost max">INSTALLED</div>' : `<div class="cost">${this.costHTML(u)}</div>`}`;
        if (!owned) { const b = h('button', canAfford(st, g.bed, u) ? 'buy' : 'buy dis', 'Build'); b.onclick = () => { if (g.buyGadget(key)) this.render(); }; c.appendChild(b); }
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
      body.appendChild(h('p', 'hint', 'Everything you unload at the garage is kept here and used for upgrades, gadgets and town projects.'));
      if (!list.length) grid.appendChild(h('p', 'hint', 'The depot is empty. Go scavenge!'));
      for (const id of list) {
        const c = h('div', 'icard'); c.innerHTML = `${this.itemIcon(id)}<b>${ITEMS[id].name}</b><span>×${d[id]}</span>`;
        const b = h('button', 'buy', 'Load'); b.title = 'Put one back into the truck bed'; b.onclick = () => { if (g.loadFromDepot(id)) this.render(); };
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
    const info = h('p', 'hint', `Load ${Math.round(g.loadKg())} / ${g.stats.maxLoad} kg · drag items to rearrange · right-click/R to rotate · fragile items get damaged by hard landings${g.state.gad.net ? '' : ' · <b>no cargo net</b>: big bumps can throw items out'}`);
    body.appendChild(info);
    for (const bed of beds) {
      const wrap = h('div', 'bedwrap');
      wrap.appendChild(h('h4', '', bed.name));
      const layers = h('div', 'layers');
      for (let l = 0; l < bed.layers; l++) {
        const L = h('div', 'layer');
        L.style.setProperty('--cols', bed.cols); L.style.setProperty('--rows', bed.rows);
        L.appendChild(h('small', '', l === 0 ? 'Floor' : `Stack ${l + 1}`));
        const gridEl = h('div', 'grid');
        for (let r = bed.rows - 1; r >= 0; r--) for (let c = 0; c < bed.cols; c++) { const cell = h('div', 'cell'); cell.style.gridColumn = `${c + 1}`; cell.style.gridRow = `${bed.rows - r}`; gridEl.appendChild(cell); }
        for (const it of bed.items.filter((x) => x.layer === l)) {
          const [w, ln] = bed.dims(it.id, it.rot);
          const e = h('div', 'bitem' + (ITEMS[it.id].fragile ? ' fragile' : '') + (ITEMS[it.id].contraband ? ' contra' : ''));
          e.style.setProperty('--c', ITEMS[it.id].color);
          e.style.gridColumn = `${it.col + 1} / span ${w}`;
          e.style.gridRow = `${bed.rows - (it.row + ln) + 1} / span ${ln}`;
          e.innerHTML = `<b>${ITEMS[it.id].name}</b>${it.cond < 0.99 ? `<i class="cond" style="width:${it.cond * 100}%"></i>` : ''}`;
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
      act.innerHTML = `<b>${d.name}</b> <small>${d.cat} · ${d.weight} kg · worth ~${Math.round(d.value * (0.4 + 0.6 * sel.it.cond))}</small>`;
      const drop = h('button', '', 'Drop'); drop.onclick = () => { g.dropBedItem(sel.bed, sel.it); this._sel = null; this.closePanel(); };
      const rot = h('button', '', 'Rotate'); rot.onclick = () => { sel.bed.move(sel.it, sel.it.col, sel.it.row, sel.it.layer, sel.it.rot ? 0 : 1) || g.audio.play('error'); g.onBedChanged(); this.render(); };
      act.appendChild(rot); act.appendChild(drop);
      if (sel.it.id === 'fuel') { const use = h('button', 'buy', 'Use: +35 fuel'); use.onclick = () => { g.useFuelCan(sel.bed, sel.it); this._sel = null; this.render(); }; act.appendChild(use); }
    } else act.innerHTML = '<small>Select an item to rotate, drop or use it.</small>';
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
    const fb = h('button', fuelNeed > 1 && g.state.bolts >= fuelCost ? 'buy' : 'buy dis', fuelNeed > 1 ? `Fill the tank · ${ICON.bolt}${fuelCost}` : 'Tank is full');
    fb.onclick = () => { if (g.buyFuel(fuelCost)) this.render(); };
    top.appendChild(fb);
    if (g.sdk.adsAvailable && items.length) {
      const ad = h('button', 'ad' + (g.doubleNextSale ? ' dis' : ''), g.doubleNextSale ? '2× sale ready!' : '▶ Watch ad: 2× next sale');
      ad.onclick = async () => { if (g.doubleNextSale) return; const ok = await g.rewardedAd(); if (ok) { g.doubleNextSale = true; g.toast('Next sale pays double!', 'good'); } this.render(); };
      top.appendChild(ad);
    }
    body.appendChild(top);
    if (!items.length) { body.appendChild(h('p', 'hint', 'Your bed is empty. Bring salvage here to sell it — valuables fetch the best prices!')); return; }
    const sellAll = (filter) => { const list = items.filter(filter); if (!list.length) return; g.sell(list); this.render(); };
    const row = h('div', 'shoptop');
    const b1 = h('button', 'buy', 'Sell all valuables'); b1.onclick = () => sellAll((x) => ['Valuable', 'Gift', 'Cargo'].includes(ITEMS[x.it.id].cat));
    const b2 = h('button', '', 'Sell everything'); b2.onclick = () => sellAll(() => true);
    row.appendChild(b1); row.appendChild(b2); body.appendChild(row);
    const grid = h('div', 'cards');
    for (const x of items) {
      const d = ITEMS[x.it.id];
      const price = Math.max(1, Math.round(d.value * (0.4 + 0.6 * x.it.cond) * mult * (g.doubleNextSale ? 2 : 1)));
      const c = h('div', 'icard sell');
      c.innerHTML = `${this.itemIcon(x.it.id)}<b>${d.name}</b><small>${d.cat}${x.it.cond < 0.99 ? ` · ${Math.round(x.it.cond * 100)}%` : ''}</small>`;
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
    if (!reqs.length) grid.appendChild(h('p', 'hint', 'No requests right now. Check back soon!'));
    for (const r of reqs) {
      const have = g.bed.count(r.item) + (g.state.gad.trailer ? g.trailerBed.count(r.item) : 0);
      const c = h('div', 'ucard req');
      c.innerHTML = `<h3>${r.who}</h3><p>“${r.line}”</p><div class="cost"><span class="c ${have >= r.n ? '' : 'no'}">${this.itemIcon(r.item)}${have}/${r.n}</span><span class="c">${ICON.bolt}${r.reward}</span><span class="c">+${r.xp} XP</span></div>`;
      const b = h('button', have >= r.n ? 'buy' : 'buy dis', 'Deliver'); b.onclick = () => { if (g.deliverRequest(r)) this.render(); };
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
    c.innerHTML = `<p>${p.desc}</p><p class="hint">${built ? `Restored! Earning ${p.income} bolts/min for Pebble Creek — even while you are away.` : `Restore it to earn <b>${p.income} bolts per minute</b>, even while you're away.`}</p>${built ? '' : `<div class="cost">${this.costHTML(p)}</div>`}`;
    if (!built) { const b = h('button', canAfford(g.state, g.bed, p) ? 'buy' : 'buy dis', 'Restore'); b.onclick = () => { if (g.buildProject(p)) this.closePanel(); }; c.appendChild(b); }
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
    const leg = h('div', 'legend', `<span><i style="background:#f2c14e"></i>Towns</span><span><i class="d" style="background:#ff5a44"></i>Relays</span><span><i class="d" style="background:#7dffb0"></i>Freed relays</span><span><i class="d" style="background:#ff8a2a"></i>Objective</span><span><i style="background:#2c2f34"></i>AI walls</span>`);
    wrap.appendChild(leg);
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
    this.tabs([['story', 'Story'], ['cats', 'Cats'], ['town', 'Pebble Creek'], ['feats', 'Feats'], ['stats', 'Stats']], tab, (t) => { this._ltab = t; this.render(); });
    const body = this.el.pbody; body.innerHTML = '';
    if (tab === 'story') {
      body.appendChild(h('p', 'hint', 'MAPLE, the Municipal Autonomous Planning & Logistics Engine, closed every road “for your safety”. Free the five relays, collect their Override Keys and drive into the Spire to have a word with it.'));
      const list = h('div', 'steps');
      g.quests.forEach((q, i) => { if (q.id === 'journey') return; const done = i < st.quest, cur = i === st.quest; list.appendChild(h('div', `step ${done ? 'done' : ''} ${cur ? 'cur' : ''}`, `<i>${done ? '✓' : i + 1}</i><b>${q.title}</b>`)); });
      body.appendChild(list);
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
      <p class="hint">Controls: W/S or ↑/↓ drive · A/D steer · Space handbrake · E crane / interact · F tool · H horn · Tab bed · M map · L logbook · C camera · R flip truck · drag to look around.</p>
      <button id="s-reset" class="danger">Reset progress</button></div>`;
    $('#s-q').value = s.quality; $('#s-u').value = s.units;
    $('#s-music').oninput = (e) => { s.music = +e.target.value; g.audio.vol.music = s.music; g.audio.applyVolume(); };
    $('#s-sfx').oninput = (e) => { s.sfx = +e.target.value; g.audio.vol.sfx = s.sfx; g.audio.applyVolume(); };
    $('#s-q').onchange = (e) => { s.quality = e.target.value; g.save(); g.toast('Graphics change applies after reload', ''); };
    $('#s-u').onchange = (e) => { s.units = e.target.value; $('#spdunit').textContent = s.units === 'mph' ? 'mph' : 'km/h'; };
    $('#s-shake').onchange = (e) => { s.shake = e.target.checked; };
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
    const R = 56;
    stick.addEventListener('touchstart', (e) => { const tt = e.changedTouches[0]; id = tt.identifier; const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; inp.touch.active = true; move(tt); e.preventDefault(); }, { passive: false });
    const move = (tt) => {
      let dx = tt.clientX - cx, dy = tt.clientY - cy; const d = Math.hypot(dx, dy); if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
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
    btn('#tb-act', 'KeyE'); btn('#tb-tool', 'KeyF', true); btn('#tb-horn', 'KeyH');
    const hb = $('#tb-hb');
    hb.addEventListener('touchstart', (e) => { e.preventDefault(); inp.touch.hb = true; hb.classList.add('on'); }, { passive: false });
    hb.addEventListener('touchend', (e) => { e.preventDefault(); inp.touch.hb = false; hb.classList.remove('on'); }, { passive: false });
    btn('#tb-bed', 'Tab'); btn('#tb-map', 'KeyM'); btn('#tb-cam', 'KeyC'); btn('#tb-reset', 'KeyR');
  }
}
