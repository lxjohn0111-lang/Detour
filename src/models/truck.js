// The player's truck "Mule": sculpted cab shell (SDF), detailed chassis, knobby
// wheels, articulated telescopic crane, front tools, upgrade parts and trailer.
// Local space: +Z forward, +Y up, origin on the ground between the axles.
import * as THREE from 'three';
import { Sculpt, P, recolorZones } from './sdf.js';
import { GB, rbox, box, cyl, lathe, tube, sphere, torus, extrude, wheelGeos, prep, colorize, matFor } from './geo.js';
import { painted, glow } from '../render/materials.js';
import { noise3, RNG } from '../core/util.js';

export const PAINTS = [
  { id: 'sage', name: 'Sage & Cream', primary: '#8fae8b', secondary: '#efe3c8', trim: '#d8cfba', crane: '#e8833a' },
  { id: 'sunset', name: 'Sunset Run', primary: '#e07a3f', secondary: '#f2e6d0', trim: '#e9dcc0', crane: '#3f5f6e' },
  { id: 'sky', name: 'Sky Courier', primary: '#6fa8c9', secondary: '#f0ead8', trim: '#e2dccb', crane: '#f2b33d' },
  { id: 'mustard', name: 'Mustard Mule', primary: '#d9a83a', secondary: '#3b4a52', trim: '#cbbf9e', crane: '#c9473b' },
  { id: 'mint', name: 'Mint Condition', primary: '#9fd8c3', secondary: '#fdf6e3', trim: '#efe7d1', crane: '#e46a4e' },
  { id: 'midnight', name: 'Night Shift', primary: '#2f3a4a', secondary: '#c7c2b8', trim: '#a9a395', crane: '#e3b53c' },
  { id: 'cherry', name: 'Cherry Pie', primary: '#c2463d', secondary: '#f0e4c8', trim: '#dfd3b8', crane: '#4b5d68' },
  { id: 'rust', name: 'Rust Bucket', primary: '#9c5b3b', secondary: '#6b4a3a', trim: '#8a7a64', crane: '#d9a83a' },
  { id: 'gold', name: 'Golden Bolt', primary: '#e6c15a', secondary: '#fff3d6', trim: '#fff0c4', crane: '#ffffff' },
];

const MARK = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff', '#808080', '#ffffff'];
// zones: 0 primary, 1 secondary, 2 trim, 3 glass frame dark, 4 grille, 5 rust, 6 interior, 7 chrome

export const WHEEL_POS = [
  { x: -0.82, z: 1.32, front: true }, { x: 0.82, z: 1.32, front: true },
  { x: -0.82, z: -1.18, front: false }, { x: 0.82, z: -1.18, front: false },
];

let shellCache = null;
function buildShell() {
  if (shellCache) return shellCache;
  const s = new Sculpt(MARK);
  const k = (v) => ({ k: v });
  // cabin block + roof cap
  s.add(P.box([0, 1.26, 0.78], [0.84, 0.46, 0.45], { r: 0.17 }), MARK[0], k(0.02));
  s.add(P.box([0, 1.69, 0.74], [0.76, 0.07, 0.4], { r: 0.07 }), MARK[0], k(0.12));
  // hood
  s.add(P.box([0, 0.97, 1.55], [0.82, 0.24, 0.5], { r: 0.13, rot: [0.05, 0, 0] }), MARK[0], k(0.1));
  // lower skirt tying cab and hood together
  s.add(P.box([0, 0.72, 1.19], [0.86, 0.15, 0.86], { r: 0.08 }), MARK[1], k(0.06));
  // front fenders
  for (const sx of [-1, 1]) s.add(P.ellipsoid([sx * 0.79, 0.86, 1.4], [0.15, 0.27, 0.58]), MARK[0], k(0.08));
  // hood crease & cowl
  s.add(P.box([0, 1.2, 1.56], [0.07, 0.025, 0.42], { r: 0.02, rot: [0.05, 0, 0] }), MARK[0], k(0.05));
  // rake the windshield: slice the top-front edge
  s.sub(P.box([0, 1.643, 1.43], [1.2, 0.34, 0.34], { rot: [1.14, 0, 0] }), k(0.05));
  // flatten bottom
  s.sub(P.box([0, 0.2, 1.0], [1.3, 0.3, 1.6]), k(0.02));
  // wheel arches
  for (const sx of [-1, 1]) s.sub(P.cyl([sx * 0.86, 0.42, 1.32], 0.3, 0.53, { rot: [0, 0, Math.PI / 2], r: 0.04 }), k(0.04));
  // hollow interior so the cab can be seen through the glass
  s.sub(P.box([0, 1.3, 0.72], [0.77, 0.33, 0.3], { r: 0.1 }), k(0.03));
  // window openings (cut through the shell)
  for (const sx of [-1, 1]) s.sub(P.box([sx * 0.84, 1.46, 0.76], [0.12, 0.165, 0.27], { r: 0.06 }), k(0.015));
  s.sub(P.box([0, 1.5, 1.12], [0.66, 0.12, 0.19], { r: 0.06, rot: [1.14, 0, 0] }), k(0.015)); // windshield
  s.sub(P.box([0, 1.47, 0.34], [0.55, 0.13, 0.1], { r: 0.06 }), k(0.015)); // rear window
  // grille slots
  for (let i = 0; i < 4; i++) s.sub(P.box([0, 0.83 + i * 0.065, 2.05], [0.38, 0.018, 0.05], { r: 0.012 }), k(0.006));
  // headlight sockets
  for (const sx of [-1, 1]) s.sub(P.cyl([sx * 0.58, 0.99, 2.05], 0.06, 0.125, { rot: [Math.PI / 2, 0, 0] }), k(0.01));
  // door handle bumps
  for (const sx of [-1, 1]) s.add(P.box([sx * 0.865, 1.2, 0.56], [0.02, 0.022, 0.07], { r: 0.015 }), MARK[7], k(0.01));

  // ---- paint zones ----
  // two-tone lower body + trim line
  s.paint(P.box([0, 0.6, 1.0], [1.2, 0.26, 1.4]), MARK[1]);
  s.paint(P.box([0, 0.875, 1.0], [1.2, 0.022, 1.4]), MARK[2]);
  // window frames (dark rubber seals)
  for (const sx of [-1, 1]) s.paint(P.box([sx * 0.84, 1.46, 0.76], [0.2, 0.195, 0.3], { r: 0.07 }), MARK[3]);
  s.paint(P.box([0, 1.5, 1.12], [0.7, 0.16, 0.23], { r: 0.07, rot: [1.14, 0, 0] }), MARK[3]);
  s.paint(P.box([0, 1.47, 0.34], [0.58, 0.16, 0.14], { r: 0.07 }), MARK[3]);
  // interior
  s.paint(P.box([0, 1.3, 0.72], [0.79, 0.35, 0.32], { r: 0.1 }), MARK[6]);
  // grille + headlight sockets
  s.paint(P.box([0, 0.93, 2.05], [0.42, 0.13, 0.08], { r: 0.03 }), MARK[4]);
  for (const sx of [-1, 1]) s.paint(P.cyl([sx * 0.58, 0.99, 2.06], 0.08, 0.15, { rot: [Math.PI / 2, 0, 0] }), MARK[7]);
  // door seams
  for (const sx of [-1, 1]) {
    s.paint(P.box([sx * 0.86, 0.98, 1.2], [0.05, 0.3, 0.012]), MARK[3]);
    s.paint(P.box([sx * 0.86, 0.98, 0.38], [0.05, 0.3, 0.012]), MARK[3]);
  }
  // rust patches (noise driven)
  s.paint(P.custom([0, 0.9, 1.0], 1.6, (x, y, z) => {
    const n = noise3(x * 2.6 + 3.1, y * 2.6, z * 2.6) * 0.5 + 0.5;
    const n2 = noise3(x * 9, y * 9, z * 9) * 0.5 + 0.5;
    return 0.9 - n - n2 * 0.1 + Math.max(0, y - 1.0) * 1.2;
  }), MARK[5]);

  const geo = s.mesh({ cell: 0.026, keep: true, ao: 0.6, aoDist: 0.05 });
  shellCache = geo;
  return geo;
}

export function paintShell(geo, paint) {
  const palette = [paint.primary, paint.secondary, paint.trim, '#2c2c2e', '#262624', '#8e5f45', '#4a3f38', '#b9b7ae'];
  const dirt = new THREE.Color('#9b7a5a');
  recolorZones(geo, MARK, palette, (x, y, z, zone) => {
    if (zone === 6 || zone === 3) return null;
    const t = Math.max(0, Math.min(1, (0.78 - y) / 0.35)) * 0.55;
    return t > 0 ? { c: dirt, t } : null;
  });
}

// ------------------------------------------------------------------
export function buildTruck(paint = PAINTS[0]) {
  const root = new THREE.Group();     // positioned by physics (ground frame)
  const body = new THREE.Group();     // suspension-tilted body
  root.add(body);
  const rng = new RNG(7);

  // ---- sculpted shell ----
  const shellGeo = buildShell().clone();
  shellGeo.userData = buildShell().userData;
  paintShell(shellGeo, paint);
  const shell = new THREE.Mesh(shellGeo, painted({ roughness: 0.6, grunge: 0.16, grungeScale: 2.4, unique: true, metalness: 0.08 }));
  shell.castShadow = true; shell.receiveShadow = true;
  body.add(shell);

  // ---- glass ----
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fc4c8, roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.32, depthWrite: false });
  const gs = new THREE.Group();
  const side = new THREE.PlaneGeometry(0.52, 0.31);
  for (const sx of [-1, 1]) { const m = new THREE.Mesh(side, glassMat); m.position.set(sx * 0.83, 1.46, 0.76); m.rotation.y = sx * Math.PI / 2; gs.add(m); }
  const ws = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.38), glassMat); ws.position.set(0, 1.5, 1.115); ws.lookAt(0, 1.5 + 0.42, 1.115 + 0.91);
  gs.add(ws);
  const rw = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.26), glassMat); rw.position.set(0, 1.47, 0.335); rw.rotation.y = Math.PI; gs.add(rw);
  gs.renderOrder = 3;
  body.add(gs);

  // ---- detailed parts merged per material ----
  const gb = new GB();
  const wood = '#a3774f', woodDark = '#7d5a3c', darkMetal = '#3a3d40', steel = '#8d9093';
  // chassis rails
  for (const sx of [-1, 1]) gb.add(rbox(0.12, 0.16, 3.9, 0.03), darkMetal, { p: [sx * 0.5, 0.52, 0.05], mat: 'metal' });
  gb.add(rbox(1.1, 0.12, 0.12, 0.03), darkMetal, { p: [0, 0.52, -1.6], mat: 'metal' });
  // axles
  gb.add(cyl(0.06, 0.06, 1.6, 10), darkMetal, { p: [0, 0.42, 1.32], r: [0, 0, Math.PI / 2], mat: 'metal' });
  gb.add(cyl(0.07, 0.07, 1.6, 10), darkMetal, { p: [0, 0.42, -1.18], r: [0, 0, Math.PI / 2], mat: 'metal' });
  gb.add(sphere(0.16, 12, 8), darkMetal, { p: [0, 0.42, -1.18], s: [1, 0.9, 1], mat: 'metal' }); // diff
  // leaf springs
  for (const sx of [-1, 1]) for (const z of [1.32, -1.18]) {
    gb.add(tube([[sx * 0.5, 0.5, z - 0.5], [sx * 0.5, 0.46, z], [sx * 0.5, 0.5, z + 0.5]], 0.03, 10, 6), '#2d2f31', { mat: 'metal' });
  }
  // fuel tank (side, under bed)
  gb.add(cyl(0.18, 0.18, 0.7, 14), '#5b5e60', { p: [-0.62, 0.58, -0.25], r: [Math.PI / 2, 0, 0], mat: 'metal' });
  // flatbed frame + planks
  gb.add(rbox(1.74, 0.1, 2.36, 0.03), darkMetal, { p: [0, 0.74, -0.88], mat: 'metal' });
  for (let i = 0; i < 7; i++) {
    gb.add(rbox(0.235, 0.05, 2.3, 0.015, 1), i % 2 ? wood : woodDark, { p: [-0.72 + i * 0.24, 0.81, -0.88], mat: 'wood', jitter: 0.12, rng: () => rng.next() });
  }
  // bed side rails: posts + boards
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) gb.add(rbox(0.07, 0.42, 0.07, 0.015), darkMetal, { p: [sx * 0.84, 1.03, 0.18 - i * 0.7], mat: 'metal' });
    gb.add(rbox(0.05, 0.12, 2.3, 0.02), wood, { p: [sx * 0.86, 0.98, -0.88], mat: 'wood', jitter: 0.1, rng: () => rng.next() });
    gb.add(rbox(0.05, 0.12, 2.3, 0.02), woodDark, { p: [sx * 0.86, 1.16, -0.88], mat: 'wood', jitter: 0.1, rng: () => rng.next() });
  }
  // tailgate boards + posts
  for (const sx of [-1, 1]) gb.add(rbox(0.07, 0.42, 0.07, 0.015), darkMetal, { p: [sx * 0.84, 1.03, -2.02], mat: 'metal' });
  gb.add(rbox(1.62, 0.12, 0.05, 0.02), wood, { p: [0, 0.98, -2.04], mat: 'wood' });
  gb.add(rbox(1.62, 0.12, 0.05, 0.02), woodDark, { p: [0, 1.16, -2.04], mat: 'wood' });
  // headboard / cab guard with bars
  gb.add(rbox(1.7, 0.06, 0.06, 0.02), darkMetal, { p: [0, 1.62, 0.24], mat: 'metal' });
  for (const sx of [-1, 1]) gb.add(rbox(0.07, 0.86, 0.07, 0.02), darkMetal, { p: [sx * 0.82, 1.2, 0.24], mat: 'metal' });
  for (let i = 0; i < 6; i++) gb.add(cyl(0.018, 0.018, 0.8, 6), steel, { p: [-0.6 + i * 0.24, 1.22, 0.24], mat: 'metal' });
  // rear bumper, hitch, tail lights, plate
  gb.add(rbox(1.7, 0.14, 0.14, 0.04), darkMetal, { p: [0, 0.6, -2.1], mat: 'metal' });
  gb.add(rbox(0.12, 0.08, 0.22, 0.02), darkMetal, { p: [0, 0.52, -2.24], mat: 'metal' });
  gb.add(sphere(0.045, 8, 6), steel, { p: [0, 0.6, -2.32], mat: 'chrome' });
  gb.add(rbox(0.32, 0.16, 0.03, 0.01), '#e9e3cf', { p: [0, 0.62, -2.18], mat: 'std' });
  // front bumper + overriders + tow hooks
  gb.add(rbox(1.84, 0.16, 0.17, 0.06), '#b9b7ae', { p: [0, 0.62, 2.1], mat: 'chrome' });
  for (const sx of [-1, 1]) {
    gb.add(rbox(0.08, 0.22, 0.12, 0.03), '#a7a59c', { p: [sx * 0.35, 0.64, 2.16], mat: 'chrome' });
    gb.add(torus(0.05, 0.016, 6, 10), '#c24a2a', { p: [sx * 0.6, 0.52, 2.15], r: [0, Math.PI / 2, 0], mat: 'metal' });
  }
  // headlight bezels
  for (const sx of [-1, 1]) gb.add(torus(0.125, 0.022, 8, 18), '#c9c7bf', { p: [sx * 0.58, 0.99, 2.08], mat: 'chrome' });
  // side mirrors
  for (const sx of [-1, 1]) {
    gb.add(tube([[sx * 0.84, 1.28, 1.12], [sx * 0.98, 1.34, 1.14], [sx * 1.02, 1.42, 1.13]], 0.016, 8, 6), darkMetal, { mat: 'metal' });
    gb.add(rbox(0.06, 0.2, 0.13, 0.03), '#2f3134', { p: [sx * 1.03, 1.48, 1.12], mat: 'metal' });
    gb.add(box(0.012, 0.17, 0.1), '#b6d0d6', { p: [sx * 1.0, 1.48, 1.12], mat: 'glass' });
  }
  // wipers
  for (const sx of [-0.32, 0.22]) gb.add(rbox(0.5, 0.015, 0.02, 0.006), '#1f2022', { p: [sx, 1.33, 1.25], r: [-0.43, 0, 0.18], mat: 'metal' });
  // exhaust
  gb.add(tube([[-0.45, 0.45, -0.4], [-0.5, 0.42, -1.4], [-0.55, 0.42, -2.05], [-0.56, 0.4, -2.22]], 0.035, 14, 8), '#4e4a46', { mat: 'metal' });
  // mudflaps
  for (const sx of [-1, 1]) gb.add(rbox(0.32, 0.3, 0.02, 0.01), '#262626', { p: [sx * 0.82, 0.4, -1.72], mat: 'rubber' });
  // interior: seat bench, dashboard, steering wheel
  gb.add(rbox(1.3, 0.16, 0.42, 0.06), '#7b5136', { p: [0, 1.06, 0.6], mat: 'std' });
  gb.add(rbox(1.3, 0.5, 0.14, 0.06), '#7b5136', { p: [0, 1.32, 0.44], r: [-0.12, 0, 0], mat: 'std' });
  gb.add(rbox(1.42, 0.14, 0.26, 0.05), '#3e3a36', { p: [0, 1.22, 1.08], mat: 'std' });
  gb.add(torus(0.15, 0.022, 8, 20), '#262421', { p: [-0.36, 1.33, 0.93], r: [-1.0, 0, 0], mat: 'std' });
  gb.add(cyl(0.025, 0.025, 0.3, 6), '#262421', { p: [-0.36, 1.25, 1.02], r: [-1.0 + Math.PI / 2, 0, 0], mat: 'std' });
  // dashboard bobble ornament (little hula cactus)
  gb.add(sphere(0.03, 8, 6), '#6aa84f', { p: [0.4, 1.33, 1.1], s: [1, 1.5, 1], mat: 'std' });
  // tail lights (glowing red)
  for (const sx of [-1, 1]) gb.add(rbox(0.14, 0.1, 0.04, 0.02), '#ffffff', { p: [sx * 0.72, 0.68, -2.18], mat: 'glow:#ff4033' });
  // amber corner indicators
  for (const sx of [-1, 1]) gb.add(rbox(0.1, 0.06, 0.04, 0.02), '#ffffff', { p: [sx * 0.66, 0.78, 2.06], mat: 'glow:#ffae3b' });
  const parts = gb.build();
  body.add(parts);

  // headlight lenses (switchable glow)
  const lensMat = new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xfff1c8, emissiveIntensity: 0.35, roughness: 0.2 });
  const lensGeo = lathe([[0, 0.05], [0.07, 0.045], [0.11, 0.02], [0.115, -0.02], [0, -0.03]], 18);
  lensGeo.rotateX(Math.PI / 2);
  for (const sx of [-1, 1]) { const l = new THREE.Mesh(lensGeo, lensMat); l.position.set(sx * 0.58, 0.99, 2.04); body.add(l); }

  // headlight spotlights (night)
  const lights = [];
  for (const sx of [-1, 1]) {
    const sl = new THREE.SpotLight(0xffe7b8, 0, 38, 0.55, 0.6, 1.2);
    sl.position.set(sx * 0.58, 0.99, 2.1);
    sl.target.position.set(sx * 0.9, 0.2, 14);
    body.add(sl); body.add(sl.target);
    lights.push(sl);
  }

  // ---- roof beacon ----
  const beaconBase = new THREE.Mesh(prep(colorize(cyl(0.09, 0.11, 0.06, 14), '#2d2f31')), matFor('metal'));
  beaconBase.position.set(0, 1.79, 0.62);
  body.add(beaconBase);
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0xffa531, emissive: 0xff8a1a, emissiveIntensity: 0.2, roughness: 0.3, transparent: true, opacity: 0.9 });
  const beacon = new THREE.Mesh(lathe([[0, 0.12], [0.05, 0.11], [0.075, 0.06], [0.08, 0]], 14), beaconMat);
  beacon.position.set(0, 1.82, 0.62);
  body.add(beacon);

  // ---- wheels ----
  const wg = wheelGeos(0.42, 0.32, true);
  colorize(wg.tyre, '#2a2826');
  colorize(wg.rim, '#d9d2bf');
  const tyreMat = matFor('rubber'), rimMat = painted({ roughness: 0.5, metalness: 0.3, unique: true });
  const wheels = [];
  for (const wp of WHEEL_POS) {
    const pivot = new THREE.Group(); // steering
    pivot.position.set(wp.x, 0.42, wp.z);
    const spin = new THREE.Group();
    pivot.add(spin);
    const t = new THREE.Mesh(wg.tyre, tyreMat); t.castShadow = true;
    const r = new THREE.Mesh(wg.rim, rimMat); r.castShadow = true;
    const holder = new THREE.Group();
    holder.add(t); holder.add(r);
    if (wp.x < 0) holder.rotation.y = Math.PI;
    spin.add(holder);
    root.add(pivot);
    wheels.push({ pivot, spin, holder, def: wp, baseY: 0.42 });
  }

  // ---- crane ----
  const crane = buildCrane(paint.crane);
  crane.root.position.set(0.0, 0.84, -0.12);
  body.add(crane.root);

  // ---- optional upgrade parts ----
  const opt = buildUpgradeParts(paint);
  for (const k in opt) body.add(opt[k]);

  // bed anchor for cargo items
  const bed = new THREE.Group();
  bed.position.set(0, 0.84, -0.88);
  body.add(bed);

  // seats for passengers / cat spots
  const spots = {
    driver: new THREE.Vector3(-0.36, 1.08, 0.66),
    passenger: new THREE.Vector3(0.36, 1.08, 0.66),
    dash: new THREE.Vector3(0.45, 1.3, 1.06),
    roof: new THREE.Vector3(0.3, 1.78, 0.9),
    hood: new THREE.Vector3(-0.3, 1.2, 1.7),
    bedFront: new THREE.Vector3(0.55, 0.84, 0.0),
    bedRear: new THREE.Vector3(-0.6, 0.84, -1.8),
    rail: new THREE.Vector3(0.86, 1.24, -1.2),
    tailgate: new THREE.Vector3(0.4, 1.24, -2.04),
  };

  const api = {
    root, body, shell, wheels, crane, bed, lights, beacon, beaconMat, lensMat, opt, spots, paint,
    setPaint(p) {
      api.paint = p;
      paintShell(shellGeo, p);
      crane.setColor(p.crane);
      for (const k in opt) opt[k].traverse((o) => { if (o.userData.paintable && o.material) o.material.color.set(p.primary); });
    },
  };
  return api;
}

// ------------------------------------------------------------------
function buildCrane(color) {
  const mats = {
    paint: painted({ roughness: 0.55, metalness: 0.15, vertexColors: false, color, unique: true, grunge: 0.2 }),
    dark: matFor('metal'),
    chrome: matFor('chrome'),
  };
  const mk = (geo, mat, col) => { const g = prep(geo); if (col) colorize(g, col); else colorize(g, '#ffffff'); const m = new THREE.Mesh(g, mat); m.castShadow = true; return m; };
  const root = new THREE.Group();
  // turret
  const base = mk(lathe([[0, 0], [0.24, 0], [0.25, 0.04], [0.22, 0.1], [0.18, 0.14], [0, 0.14]], 22), mats.dark, '#3b3e41');
  root.add(base);
  const turret = new THREE.Group(); turret.position.y = 0.14; root.add(turret);
  turret.add(mk(rbox(0.32, 0.18, 0.36, 0.05), mats.paint));
  for (let i = 0; i < 8; i++) { const b = mk(cyl(0.015, 0.015, 0.02, 6), mats.chrome, '#cfcfc8'); const a = i / 8 * Math.PI * 2; b.position.set(Math.cos(a) * 0.2, -0.12, Math.sin(a) * 0.2); turret.add(b); }
  // shoulder
  const shoulder = new THREE.Group(); shoulder.position.set(0, 0.16, 0); turret.add(shoulder);
  const hingeA = mk(cyl(0.085, 0.085, 0.3, 16), mats.dark, '#2f3235'); hingeA.rotation.z = Math.PI / 2; shoulder.add(hingeA);
  // lower boom (length L1 along +Y of shoulder)
  const L1 = 1.05;
  const lower = new THREE.Group(); shoulder.add(lower);
  const lb = mk(rbox(0.16, L1, 0.2, 0.05), mats.paint); lb.position.y = L1 / 2; lower.add(lb);
  const lbPlate = mk(rbox(0.17, L1 * 0.6, 0.02, 0.01), mats.dark, '#2f3235'); lbPlate.position.set(0, L1 * 0.5, 0.105); lower.add(lbPlate);
  // hydraulic ram on lower boom
  const ramCyl = mk(cyl(0.04, 0.04, 0.5, 10), mats.dark, '#34373a'); ramCyl.position.set(0, 0.3, -0.16); lower.add(ramCyl);
  const ramRod = mk(cyl(0.022, 0.022, 0.45, 8), mats.chrome, '#e0e0da'); ramRod.position.set(0, 0.7, -0.16); lower.add(ramRod);
  // elbow
  const elbow = new THREE.Group(); elbow.position.y = L1; lower.add(elbow);
  const hingeB = mk(cyl(0.075, 0.075, 0.26, 14), mats.dark, '#2f3235'); hingeB.rotation.z = Math.PI / 2; elbow.add(hingeB);
  // upper boom: outer sleeve + telescoping inner
  const upper = new THREE.Group(); elbow.add(upper);
  const ub = mk(rbox(0.13, 0.85, 0.15, 0.04), mats.paint); ub.position.y = 0.425; upper.add(ub);
  const inner = new THREE.Group(); upper.add(inner);
  const ubi = mk(rbox(0.09, 0.9, 0.1, 0.02), mats.chrome, '#c9c9c2'); ubi.position.y = 0.45; inner.add(ubi);
  const stripe = mk(rbox(0.135, 0.06, 0.155, 0.01), mats.dark, '#202224'); stripe.position.y = 0.8; upper.add(stripe);
  // wrist & claw at tip of inner (inner.position.y = extension)
  const wrist = new THREE.Group(); wrist.position.y = 0.9; inner.add(wrist);
  const wristBody = mk(cyl(0.07, 0.06, 0.12, 12), mats.dark, '#2f3235'); wristBody.position.y = 0.04; wrist.add(wristBody);
  const clawHub = new THREE.Group(); clawHub.position.y = 0.1; wrist.add(clawHub);
  clawHub.add(mk(cyl(0.09, 0.07, 0.08, 14), mats.paint));
  const fingers = [];
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Group();
    const a = i / 3 * Math.PI * 2;
    f.position.set(Math.cos(a) * 0.06, 0.03, Math.sin(a) * 0.06);
    f.rotation.y = -a;
    const seg1 = mk(rbox(0.035, 0.16, 0.05, 0.015), mats.dark, '#2f3235'); seg1.position.set(0.02, 0.08, 0); seg1.rotation.z = -0.35;
    const seg2 = mk(rbox(0.03, 0.12, 0.045, 0.012), mats.chrome, '#d5d5ce'); seg2.position.set(0.0, 0.2, 0); seg2.rotation.z = 0.45;
    f.add(seg1); f.add(seg2);
    clawHub.add(f);
    fingers.push(f);
  }
  const holdPoint = new THREE.Object3D(); holdPoint.position.y = 0.26; clawHub.add(holdPoint);
  return {
    root, turret, shoulder, lower, elbow, upper, inner, wrist, clawHub, fingers, holdPoint, L1, L2base: 0.85,
    setColor(c) { mats.paint.color.set(c); },
    setClaw(open) { // 0 closed .. 1 open
      for (const f of fingers) f.rotation.z = -0.15 - open * 0.55;
    },
  };
}

// ------------------------------------------------------------------
function buildUpgradeParts(paint) {
  const out = {};
  const g = (fn) => { const gb = new GB(); fn(gb); const grp = gb.build(); grp.visible = false; return grp; };
  // bull bar (armor 1)
  out.bullbar = g((gb) => {
    const c = '#3b3d40';
    gb.add(tube([[-0.85, 0.55, 2.2], [-0.8, 1.05, 2.25], [0, 1.12, 2.3], [0.8, 1.05, 2.25], [0.85, 0.55, 2.2]], 0.045, 30, 8), c, { mat: 'metal' });
    gb.add(tube([[-0.6, 0.6, 2.24], [-0.55, 0.92, 2.28], [0.55, 0.92, 2.28], [0.6, 0.6, 2.24]], 0.035, 20, 8), c, { mat: 'metal' });
    for (const sx of [-0.25, 0.25]) gb.add(cyl(0.035, 0.035, 0.5, 8), c, { p: [sx, 0.85, 2.26], mat: 'metal' });
    for (const sx of [-0.45, 0.45]) gb.add(rbox(0.16, 0.12, 0.08, 0.03), '#ffd36b', { p: [sx, 1.0, 2.3], mat: 'glow:#fff0b8' });
  });
  // side armour plates (armor 2)
  out.plates = g((gb) => {
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) gb.add(rbox(0.04, 0.32, 0.62, 0.02), i % 2 ? '#6c6f6e' : '#7a7d7b', { p: [sx * 0.92, 0.95, -0.25 - i * 0.66], mat: 'metal' });
      for (let i = 0; i < 6; i++) gb.add(sphere(0.02, 6, 4), '#cfcfc8', { p: [sx * 0.95, 1.07, -0.05 - i * 0.33], mat: 'chrome' });
    }
  });
  // roof cage (armor 3)
  out.cage = g((gb) => {
    const c = '#2f3134';
    for (const sx of [-1, 1]) gb.add(tube([[sx * 0.78, 1.62, 1.12], [sx * 0.8, 1.95, 0.95], [sx * 0.8, 1.97, 0.45], [sx * 0.78, 1.62, 0.3]], 0.035, 20, 8), c, { mat: 'metal' });
    for (const z of [0.5, 0.75, 1.0]) gb.add(cyl(0.03, 0.03, 1.6, 8), c, { p: [0, 1.96, z], r: [0, 0, Math.PI / 2], mat: 'metal' });
  });
  // exhaust stacks (engine 3+)
  out.stacks = g((gb) => {
    for (const sx of [-1, 1]) {
      gb.add(cyl(0.06, 0.06, 1.1, 12), '#c8c6be', { p: [sx * 0.74, 1.45, 0.16], mat: 'chrome' });
      gb.add(cyl(0.075, 0.06, 0.12, 12), '#2b2b2b', { p: [sx * 0.74, 2.02, 0.16], mat: 'metal' });
    }
  });
  // hood scoop (engine 5)
  out.scoop = g((gb) => {
    gb.add(rbox(0.5, 0.12, 0.6, 0.05), paint.primary, { p: [0, 1.24, 1.55], mat: 'std' });
    gb.add(rbox(0.42, 0.07, 0.04, 0.02), '#1d1d1d', { p: [0, 1.25, 1.86], mat: 'metal' });
  });
  out.scoop.traverse((o) => { if (o.isMesh) o.userData.paintable = false; });
  // jerrycans (fuel 2+)
  out.cans = g((gb) => {
    for (const z of [-0.2, -0.55]) {
      gb.add(rbox(0.12, 0.42, 0.3, 0.04), '#c4442f', { p: [0.98, 1.0, z], mat: 'std' });
      gb.add(cyl(0.025, 0.025, 0.06, 8), '#2a2a2a', { p: [0.98, 1.24, z + 0.08], mat: 'metal' });
      gb.add(rbox(0.13, 0.04, 0.32, 0.01), '#2a2a2a', { p: [0.98, 1.0, z], mat: 'metal' });
    }
    gb.add(rbox(0.04, 0.08, 0.8, 0.01), '#3a3a3a', { p: [0.92, 0.9, -0.37], mat: 'metal' });
  });
  // snorkel
  out.snorkel = g((gb) => {
    gb.add(tube([[0.86, 0.9, 1.25], [0.9, 1.25, 1.2], [0.88, 1.65, 1.08], [0.86, 1.92, 1.0]], 0.05, 18, 10), '#2b2b2b', { mat: 'rubber' });
    gb.add(rbox(0.14, 0.12, 0.2, 0.04), '#2b2b2b', { p: [0.86, 1.98, 1.04], mat: 'rubber' });
  });
  // jammer antenna array
  out.jammer = g((gb) => {
    gb.add(rbox(0.3, 0.08, 0.22, 0.03), '#2d3033', { p: [-0.35, 1.8, 0.85], mat: 'metal' });
    for (let i = 0; i < 3; i++) gb.add(cyl(0.012, 0.008, 0.5 + i * 0.12, 6), '#9a9a95', { p: [-0.45 + i * 0.1, 2.05 + i * 0.06, 0.85], mat: 'chrome' });
    gb.add(sphere(0.035, 8, 6), '#ffffff', { p: [-0.25, 2.42, 0.85], mat: 'glow:#38e0ff' });
  });
  // light bar
  out.lightbar = g((gb) => {
    gb.add(rbox(1.3, 0.1, 0.12, 0.04), '#262729', { p: [0, 1.85, 1.0], mat: 'metal' });
    for (let i = 0; i < 4; i++) gb.add(cyl(0.05, 0.05, 0.03, 12), '#ffffff', { p: [-0.45 + i * 0.3, 1.85, 1.07], r: [Math.PI / 2, 0, 0], mat: 'glow:#fff4d0' });
  });
  // scanner dish (rotates)
  const dishG = new GB();
  dishG.add(cyl(0.02, 0.03, 0.2, 8), '#3b3e41', { p: [0, 0.1, 0], mat: 'metal' });
  dishG.add(lathe([[0, 0], [0.12, 0.02], [0.2, 0.08], [0.21, 0.09]], 16), '#e5e1d5', { p: [0, 0.2, 0], r: [1.1, 0, 0], mat: 'std' });
  dishG.add(sphere(0.025, 6, 4), '#ffffff', { p: [0, 0.27, 0.06], mat: 'glow:#7dffb0' });
  out.scanner = dishG.build(); out.scanner.position.set(0.45, 1.76, 0.5); out.scanner.visible = false;
  // cutter (front tool)
  const cut = new THREE.Group();
  const cg = new GB();
  for (const sx of [-1, 1]) {
    cg.add(rbox(0.08, 0.08, 0.7, 0.02), '#3a3c3f', { p: [sx * 0.42, 0.72, 2.35], mat: 'metal' });
    cg.add(cyl(0.035, 0.035, 0.45, 8), '#d8d8d0', { p: [sx * 0.42, 0.84, 2.2], r: [Math.PI / 2 - 0.2, 0, 0], mat: 'chrome' });
  }
  cg.add(rbox(0.94, 0.1, 0.12, 0.03), '#3a3c3f', { p: [0, 0.72, 2.68], mat: 'metal' });
  cg.add(torus(0.4, 0.06, 8, 24, Math.PI), '#e8833a', { p: [0, 0.98, 2.85], r: [0, Math.PI / 2, 0], mat: 'std' });
  cg.add(rbox(0.12, 0.14, 0.2, 0.04), '#e8833a', { p: [0, 0.98, 2.74], mat: 'std' });
  cut.add(cg.build());
  const bladeG = new GB();
  bladeG.add(cyl(0.38, 0.38, 0.025, 28), '#c9cbc9', { r: [0, 0, Math.PI / 2], mat: 'chrome' });
  for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; bladeG.add(box(0.024, 0.06, 0.05), '#9fa3a3', { p: [0, Math.cos(a) * 0.4, Math.sin(a) * 0.4], r: [a, 0, 0], mat: 'chrome' }); }
  bladeG.add(cyl(0.08, 0.08, 0.05, 12), '#2f3235', { r: [0, 0, Math.PI / 2], mat: 'metal' });
  const blade = bladeG.build(); blade.position.set(0, 0.98, 2.88);
  cut.add(blade);
  cut.userData.blade = blade;
  cut.visible = false;
  out.cutter = cut;
  // plow (front tool)
  out.plow = g((gb) => {
    const prof = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; prof.push([Math.sin(t * 1.2) * 0.22, t * 0.62]); }
    for (let i = 8; i >= 0; i--) { const t = i / 8; prof.push([Math.sin(t * 1.2) * 0.22 - 0.05, t * 0.62]); }
    for (const sx of [-1, 1]) {
      const geo = extrude(prof, 1.0, 0.01, 1);
      geo.rotateY(Math.PI / 2);
      gb.add(geo, '#e3b53c', { p: [sx * 0.48, 0.42, 2.45 - 0.0], r: [0, sx * 0.32, 0], mat: 'std' });
    }
    for (let i = 0; i < 5; i++) gb.add(rbox(0.12, 0.05, 0.02, 0.01), i % 2 ? '#222' : '#f0f0f0', { p: [-0.6 + i * 0.3, 0.98, 2.5], mat: 'std' });
    for (const sx of [-1, 1]) gb.add(rbox(0.08, 0.08, 0.5, 0.02), '#3a3c3f', { p: [sx * 0.35, 0.66, 2.25], mat: 'metal' });
  });
  // cargo net
  out.net = g((gb) => {
    for (let i = 0; i < 6; i++) gb.add(cyl(0.012, 0.012, 2.3, 4), '#2e4a3a', { p: [-0.75 + i * 0.3, 1.28, -0.88], r: [Math.PI / 2, 0, 0], mat: 'rubber' });
    for (let i = 0; i < 8; i++) gb.add(cyl(0.012, 0.012, 1.7, 4), '#2e4a3a', { p: [0, 1.28, 0.2 - i * 0.31], r: [0, 0, Math.PI / 2], mat: 'rubber' });
  });
  // taller bed rails (bed 3+)
  out.rails = g((gb) => {
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 4; i++) gb.add(rbox(0.06, 0.3, 0.06, 0.015), '#3a3d40', { p: [sx * 0.86, 1.36, 0.18 - i * 0.7], mat: 'metal' });
      gb.add(rbox(0.045, 0.1, 2.3, 0.02), '#9b7049', { p: [sx * 0.87, 1.38, -0.88], mat: 'wood' });
    }
  });
  // spare tyre on headboard (tires 3+)
  const sp = wheelGeos(0.34, 0.24, true);
  const spare = new THREE.Group();
  const st = new THREE.Mesh(prep(colorize(sp.tyre, '#2a2826')), matFor('rubber'));
  const sr = new THREE.Mesh(prep(colorize(sp.rim, '#d0c9b6')), matFor('metal'));
  spare.add(st); spare.add(sr); spare.rotation.y = Math.PI / 2; spare.position.set(0.45, 1.45, 0.08);
  spare.visible = false;
  out.spare = spare;
  return out;
}

// ------------------------------------------------------------------
export function buildTrailer(paint = PAINTS[0]) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const gb = new GB();
  const wood = '#a3774f', dark = '#3a3d40';
  // drawbar
  gb.add(tube([[-0.5, 0.6, 1.0], [0, 0.6, 2.05]], 0.05, 6, 8), dark, { mat: 'metal' });
  gb.add(tube([[0.5, 0.6, 1.0], [0, 0.6, 2.05]], 0.05, 6, 8), dark, { mat: 'metal' });
  gb.add(rbox(0.12, 0.1, 0.18, 0.03), dark, { p: [0, 0.6, 2.1], mat: 'metal' });
  // bed
  gb.add(rbox(1.6, 0.12, 2.0, 0.03), dark, { p: [0, 0.7, 0], mat: 'metal' });
  for (let i = 0; i < 6; i++) gb.add(rbox(0.25, 0.05, 1.96, 0.015, 1), i % 2 ? wood : '#8c6644', { p: [-0.65 + i * 0.26, 0.78, 0], mat: 'wood' });
  for (const sx of [-1, 1]) {
    gb.add(rbox(0.05, 0.32, 2.0, 0.02), paint.primary, { p: [sx * 0.8, 0.98, 0], mat: 'std' });
    gb.add(rbox(0.06, 0.06, 2.02, 0.02), '#e9e1cc', { p: [sx * 0.8, 1.15, 0], mat: 'std' });
    gb.add(rbox(0.5, 0.06, 0.9, 0.03), dark, { p: [sx * 0.8, 0.86, 0], mat: 'metal' });
  }
  gb.add(rbox(1.6, 0.32, 0.05, 0.02), paint.primary, { p: [0, 0.98, -1.0], mat: 'std' });
  gb.add(rbox(1.6, 0.32, 0.05, 0.02), paint.primary, { p: [0, 0.98, 1.0], mat: 'std' });
  for (const sx of [-1, 1]) gb.add(rbox(0.14, 0.08, 0.04, 0.02), '#ffffff', { p: [sx * 0.62, 0.86, -1.03], mat: 'glow:#ff4033' });
  body.add(gb.build());
  const wg = wheelGeos(0.36, 0.26, true);
  colorize(wg.tyre, '#2a2826'); colorize(wg.rim, '#d9d2bf');
  const wheels = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * 0.95, 0.36, 0);
    const spin = new THREE.Group(); pivot.add(spin);
    const h = new THREE.Group(); h.add(new THREE.Mesh(wg.tyre, matFor('rubber'))); h.add(new THREE.Mesh(wg.rim, matFor('metal')));
    h.children.forEach((m) => (m.castShadow = true));
    if (sx < 0) h.rotation.y = Math.PI;
    spin.add(h); body.add(pivot);
    wheels.push({ pivot, spin });
  }
  const bed = new THREE.Group(); bed.position.set(0, 0.81, 0); body.add(bed);
  return { root, body, wheels, bed };
}
