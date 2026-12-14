// Record the CrazyGames preview video (and matching cover frames) from the
// real game, frame by frame, so headless software rendering still gives a
// smooth 30 fps clip. Needs the dev server (npx vite --port 5173) and ffmpeg.
//
//   node tools/record-trailer.mjs <out.mp4> <width> <height> [--stills dir] [--cover file.png [--cover-only]] [--shots a,b]
//
// --stills renders one frame per shot (for framing checks) instead of a video.
// --cover writes the opening (title) frame as a PNG at the same size.
import pw from '/opt/node22/lib/node_modules/playwright/index.js';
import { mkdirSync, rmSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';

const { chromium } = pw;
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const [out, W = '1920', H = '1080'] = args;
const stills = opt('--stills');
const cover = opt('--cover');
const only = opt('--shots');
const coverOnly = args.includes('--cover-only');
const FPS = 30;
const base = process.env.BASE || 'http://127.0.0.1:5173/';

// ------------------------------------------------------------------ page side
// Shots run inside the page against window.__game. Each shot sets up the world
// (place, time of day, pre-roll) and then advances one fixed step per frame.
const PAGE = String.raw`
(() => {
  const g = __game, v = g.vehicle, THREE = g.camera.position.constructor;
  const V = (x, y, z) => new THREE(x, y, z);
  g.paused = true;                      // stop the live loop; we drive frames ourselves
  g.state.settings.shake = false;
  document.head.insertAdjacentHTML('beforeend', '<style>#ui,#touch,#loader{display:none!important} body{cursor:none!important}' +
    '#capTitle{position:fixed;left:0;right:0;z-index:99;text-align:center;pointer-events:none;font-family:Nunito,sans-serif;font-weight:1000;letter-spacing:.1em;color:#fff8ea;' +
    'text-shadow:0 .05em 0 #e8833a,0 .1em 0 #b35a1d,0 .2em .5em rgba(60,30,10,.45);transition:none}</style>');
  const title = document.createElement('div'); title.id = 'capTitle'; title.textContent = 'DUSTLINE'; document.body.appendChild(title);
  const portrait = innerHeight > innerWidth;
  const square = Math.abs(innerHeight - innerWidth) < 4;
  title.style.fontSize = (portrait || square ? innerWidth * 0.118 : innerHeight * 0.16) + 'px';
  title.style.top = (portrait ? innerHeight * 0.1 : square ? innerHeight * 0.07 : innerHeight * 0.08) + 'px';
  title.style.opacity = 0;

  const ring = g.terrain.roadSamples.find((r) => r.closed).samples;
  const roads = g.terrain.roadSamples;
  const deg = Math.PI / 180;
  const ringAt = (aDeg) => { let best = 0, bd = 1e9; const a = ((aDeg % 360) + 540) % 360 - 180; ring.forEach((s, i) => { let d = Math.atan2(s.z, s.x) / deg - a; d = ((d + 540) % 360) - 180; if (Math.abs(d) < bd) { bd = Math.abs(d); best = i; } }); return best; };
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const root = () => v.rootPos(V(0, 0, 0));
  const fwd = () => v.forward(V(0, 0, 0)).setY(0).normalize();

  // autopilot along a sample path (array of {x,z}), dir +1/-1 through the indices
  const pilot = { path: ring, dir: 1, speed: 12, closed: true };
  function drive() {
    const p = pilot.path, n = p.length, r = root();
    let bi = 0, bd = 1e18;
    for (let i = 0; i < n; i++) { const d = (p[i].x - r.x) ** 2 + (p[i].z - r.z) ** 2; if (d < bd) { bd = d; bi = i; } }
    const look = Math.round(9 + v.speed * 0.9);
    let j = bi + pilot.dir * look; if (pilot.closed) j = (j % n + n) % n; else j = Math.max(0, Math.min(n - 1, j));
    const t = p[j];
    const err = wrap(Math.atan2(t.x - r.x, t.z - r.z) - v.yaw);
    const steer = Math.max(-1, Math.min(1, err * 2.2));
    const dv = pilot.speed - v.speed;
    g.simInput = { throttle: dv > 0 ? Math.min(1, dv * 0.35 + 0.25) : 0, brake: dv < -2 ? 0.4 : 0, steer, hb: false };
  }
  function placeOnPath(path, i, dir) {
    const a = path[i], b = path[Math.max(0, Math.min(path.length - 1, i + dir * 4))];
    v.place(a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z));
    g.chase._init = false;
  }
  function setTime(t) { g.state.time = t; }
  function settleAtmosphere() {
    const r = root();
    for (let i = 0; i < 60; i++) g.atm.update(0.1, window.__rw(r.x, r.z), r, g.state.time);
  }
  function preroll(sec, withPilot = true) {
    g._noRender = true;
    for (let i = 0; i < sec * 30; i++) { if (withPilot) drive(); g.frame(1 / 30); }
    g._noRender = false;
  }
  const ease = (x) => x * x * (3 - 2 * x);
  let guideOff = false, camFn = null, fakeTarget = null;
  const origGuide = g.guideTarget.bind(g);
  g.guideTarget = () => (fakeTarget ? fakeTarget : origGuide());

  const shots = {
    // golden-hour hero shot with the title: truck rolls towards a low camera
    title: { frames: 84, setup() {
      pilot.path = ring; pilot.dir = 1; pilot.closed = true; pilot.speed = 9;
      placeOnPath(ring, ringAt(133), 1); setTime(760); preroll(2.5); settleAtmosphere();
      guideOff = true; fakeTarget = null;
    }, step(i) {
      drive();
      const t = i / 84;
      title.style.opacity = t < 0.5 ? 1 : Math.max(0, 1 - (t - 0.5) / 0.22);
      title.style.transform = 'scale(' + (1 + t * 0.04) + ')';
      // tracking shot that swings from the front quarter towards the side
      camFn = () => {
        const r = root(), f = fwd(), side = V(f.z, 0, -f.x);
        const th = 0.5 + ease(t) * 0.55, D = portrait ? 9.6 : square ? 9.4 : 8.6;
        g.camera.position.copy(r).addScaledVector(f, Math.cos(th) * D).addScaledVector(side, Math.sin(th) * D); g.camera.position.y = r.y + (portrait ? 2.3 : 1.7);
        g.camera.fov = portrait ? 58 : 44; g.camera.updateProjectionMatrix();
        g.camera.lookAt(r.x + f.x * 0.4, r.y + (portrait ? 2.6 : 1.35), r.z + f.z * 0.4);
      };
    } },
    // the game's own chase camera, flat out on the ring road, arrow pointing ahead
    chase: { frames: 105, setup() {
      title.style.opacity = 0;
      pilot.path = ring; pilot.dir = 1; pilot.closed = true; pilot.speed = 19;
      const i0 = ringAt(155); placeOnPath(ring, i0, 1); setTime(640); preroll(3); settleAtmosphere();
      guideOff = false; const tgt = ring[(i0 + 260) % ring.length]; fakeTarget = { x: tgt.x, z: tgt.z, kind: 'place' };
      camFn = null; g.camera.fov = g.chase.fov; g.camera.updateProjectionMatrix();
    }, step() { drive(); } },
    // crane grabs salvage at the junkyard and drops it in the bed
    crane: { frames: 120, setup() {
      title.style.opacity = 0; guideOff = true; fakeTarget = null;
      const jx = Math.cos(108 * deg) * 262, jz = Math.sin(108 * deg) * 262;
      // a scrap piece out in the open (no buildings around to block the camera)
      const open = (x, z) => { for (let a = 0; a < 16; a++) for (let rr = 2; rr <= 14; rr += 3) if (g._blockedAt(x + Math.cos(a * 0.39) * rr, z + Math.sin(a * 0.39) * rr)) return false; return true; };
      const sp = g.world.spawn;
      const p = g.pickups.list.filter((q) => !q.held && !q.flying && q.id === 'scrap' && open(q.x, q.z)).sort((a, b) => Math.hypot(a.x - sp.x, a.z - sp.z) - Math.hypot(b.x - sp.x, b.z - sp.z))[0];
      this.p = p;
      if (!g.bed.items.length) { g.bed.add('wire'); g.bed.add('battery'); g.onBedChanged(); }
      v.place(p.x + 2.2, p.z + 0.5, 0); g.chase._init = false;
      setTime(700); g.simInput = { throttle: 0, brake: 0, steer: 0, hb: true }; preroll(1.2, false); settleAtmosphere();
      const r = root(); const mid = V((r.x + p.x) / 2, r.y, (r.z + p.z) / 2);
      const away = V(r.x - p.x, 0, r.z - p.z).normalize(); const side = V(away.z, 0, -away.x);
      this.mid = mid; this.away = away; this.side = side;
    }, step(i) {
      if (i === 6) g.input.press('KeyE');
      g.simInput = { throttle: 0, brake: 0, steer: 0, hb: true };
      const t = i / 120, k = portrait ? 1.3 : 1;
      camFn = () => {
        const a = -0.55 + t * 0.5;
        const dir = V(0, 0, 0).addScaledVector(this.side, Math.cos(a)).addScaledVector(this.away, Math.sin(a));
        g.camera.position.copy(this.mid).addScaledVector(dir, 7.2 * k); g.camera.position.y = this.mid.y + 3.9 * k;
        g.camera.fov = portrait ? 60 : 48; g.camera.updateProjectionMatrix(); g.camera.lookAt(this.mid.x, this.mid.y + 1.4, this.mid.z);
      };
    } },
    // snowy Frostline Pass, low tracking shot alongside the truck
    frost: { frames: 99, setup() {
      title.style.opacity = 0; guideOff = true; fakeTarget = null;
      pilot.path = ring; pilot.dir = 1; pilot.closed = true; pilot.speed = 15;
      placeOnPath(ring, ringAt(-84), 1); setTime(250); preroll(3); settleAtmosphere();
    }, step(i) {
      drive();
      const t = i / 99;
      camFn = () => {
        const r = root(), f = fwd(), side = V(f.z, 0, -f.x);
        const kk = portrait ? 1.3 : 1, ahead = portrait ? 0.3 : 2;
        g.camera.position.copy(r).addScaledVector(f, (2.5 - t * 4) * kk).addScaledVector(side, 7.5 * kk); g.camera.position.y = r.y + 2.2 * kk;
        g.camera.fov = portrait ? 64 : 50; g.camera.updateProjectionMatrix(); g.camera.lookAt(r.x + f.x * ahead, r.y + 1.2, r.z + f.z * ahead);
      };
    } },
    // dusk run towards the Spire, headlights on
    spire: { frames: 102, setup() {
      title.style.opacity = 0; guideOff = false; fakeTarget = { x: 0, z: 0, kind: 'place' };
      const road = roads.find((r) => !r.closed && Math.hypot(r.samples[r.samples.length - 1].x, r.samples[r.samples.length - 1].z) < 160);
      pilot.path = road.samples; pilot.dir = 1; pilot.closed = false; pilot.speed = 14;
      placeOnPath(road.samples, Math.floor(road.samples.length * 0.3), 1); setTime(860); preroll(3); settleAtmosphere();
    }, step(i) {
      drive();
      const t = i / 102;
      camFn = () => {
        const r = root(), f = fwd(), side = V(f.z, 0, -f.x);
        g.camera.position.copy(r).addScaledVector(f, (portrait ? -9 : -7.5) - t * 2).addScaledVector(side, portrait ? -0.9 : -2.8); g.camera.position.y = r.y + 1.9 + t * 1.2;
        g.camera.fov = portrait ? 66 : 54; g.camera.updateProjectionMatrix(); g.camera.lookAt(r.x + f.x * 30, r.y + 5 + t * 4, r.z + f.z * 30);
      };
    } },
  };

  window.__cap = {
    list: ['title', 'chase', 'crane', 'frost', 'spire'],
    frames: (name) => shots[name].frames,
    setup(name) { camFn = null; shots[name].setup(); return name; },
    frame(name, i) {
      const s = shots[name];
      s.step(i);
      g._noRender = true; g.frame(1 / FPS); g._noRender = false;
      if (camFn) camFn();
      if (guideOff) { g.guide.arrow.visible = false; g.guide.beacon.visible = false; }
      g.R.render(g.scene, g.camera);
      return true;
    },
  };
  return window.__cap.list;
})()`.replace('FPS', String(FPS));

// ------------------------------------------------------------------ node side
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base + '?q=high');
await page.waitForFunction(() => window.__game && window.__game.last > 0, null, { timeout: 240000 });
await page.waitForTimeout(800);
// region weights helper for atmosphere settling
await page.addScriptTag({ type: 'module', content: `import { regionWeights } from '/src/world/layout.js'; window.__rw = regionWeights;` });
await page.waitForFunction(() => typeof window.__rw === 'function' && window.__rw(0, 300));
await page.evaluate(() => { window.__game.R.dprScale = 1; window.__game.R.maxDpr = 1; window.__game.R.resize(); });
const list = await page.evaluate(PAGE);
const shots = coverOnly ? ['title'] : only ? only.split(',') : list;

const frameDir = stills || join(dirname(resolve(out)), `.frames_${W}x${H}`);
rmSync(frameDir, { recursive: true, force: true });
mkdirSync(frameDir, { recursive: true });
let n = 0;
const t0 = Date.now();
for (const s of shots) {
  await page.evaluate((name) => window.__cap.setup(name), s);
  const frames = await page.evaluate((name) => window.__cap.frames(name), s);
  const pick = stills ? [Math.floor(frames * 0.15), Math.floor(frames * 0.6), frames - 1] : null;
  for (let i = 0; i < frames; i++) {
    await page.evaluate(([name, k]) => window.__cap.frame(name, k), [s, i]);
    if (cover && s === shots[0] && i === 0) { await page.screenshot({ path: cover }); if (coverOnly) break; }
    if (pick && !pick.includes(i)) continue;
    await page.screenshot({ path: join(frameDir, stills ? `${s}_${i}.png` : `${String(n).padStart(5, '0')}.png`) });
    n++;
    if (n % 60 === 0) console.log(`${n} frames, ${((Date.now() - t0) / n / 1000).toFixed(2)} s/frame`);
  }
}
await browser.close();
if (errors.length) console.log('page errors:', errors.slice(0, 5));
if (coverOnly) {
  rmSync(frameDir, { recursive: true, force: true });
  console.log(`wrote cover ${cover}`);
} else if (!stills) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frameDir, '%05d.png'),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', '-an', out]);
  rmSync(frameDir, { recursive: true, force: true });
  console.log(`wrote ${out}: ${n} frames (${(n / FPS).toFixed(1)} s)`);
} else {
  console.log(`stills in ${frameDir}:`, readdirSync(frameDir).join(' '));
}
