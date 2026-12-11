// World layout data: five AI-partitioned sectors around the central Spire,
// a ring road with one gate per sector wall, towns, POIs, relay towers and
// side roads. Angles in degrees: x = cos(a)*r, z = sin(a)*r.
import { clamp, smoothstep, TAU } from '../core/util.js';

export const WORLD = { half: 700, playR: 610, spireR: 125, waterLevel: 0 };
export const D2R = Math.PI / 180;
export const polar = (aDeg, r) => [Math.cos(aDeg * D2R) * r, Math.sin(aDeg * D2R) * r];

export function ringRadius(aDeg) {
  const a = aDeg * D2R;
  return 388 + 20 * Math.sin(a * 3 + 1) + 10 * Math.sin(a * 7 + 0.4);
}
export const onRing = (aDeg, off = 0) => polar(aDeg, ringRadius(aDeg) + off);

export const REGIONS = [
  { id: 'dust', name: 'Dustbowl Flats', center: 125, color: '#e8a86a' },
  { id: 'turbine', name: 'Turbine Ridge', center: 50, color: '#bcd9a0' },
  { id: 'flood', name: 'The Lowmarsh', center: -22, color: '#7fc4b8' },
  { id: 'frost', name: 'Frostline Pass', center: -95, color: '#d6ecf4' },
  { id: 'rift', name: 'The Rift', center: -165, color: '#d9b77a' },
];
// sector walls (boundaries) and the ring-road gate in each
export const BORDERS = [
  { angle: 87, between: ['dust', 'turbine'], gate: 'tree' },
  { angle: 14, between: ['turbine', 'flood'], gate: 'bridge' },
  { angle: -58, between: ['flood', 'frost'], gate: 'water' },
  { angle: -131, between: ['frost', 'rift'], gate: 'snow' },
  { angle: 160, between: ['rift', 'dust'], gate: 'laser' },
];

export function angleOf(x, z) { return Math.atan2(z, x) / D2R; }
export function angDiff(a, b) { let d = a - b; while (d > 180) d -= 360; while (d < -180) d += 360; return d; }

export function regionWeights(x, z) {
  const r = Math.hypot(x, z);
  const a = angleOf(x, z);
  const w = {};
  let tot = 0;
  for (const R of REGIONS) {
    const d = Math.abs(angDiff(a, R.center));
    const v = Math.pow(clamp(1 - d / 62, 0, 1), 2.2) + 1e-4;
    w[R.id] = v; tot += v;
  }
  for (const k in w) w[k] /= tot;
  const sp = 1 - smoothstep(WORLD.spireR - 10, WORLD.spireR + 60, r);
  if (sp > 0) { for (const k in w) w[k] *= 1 - sp; w.spire = sp; }
  return w;
}

// hard sector (for gating & labels)
export function sectorOf(x, z) {
  if (Math.hypot(x, z) < WORLD.spireR) return 'spire';
  const a = angleOf(x, z);
  // borders sorted descending going clockwise from dust
  if (a <= 160 && a > 87) return 'dust';
  if (a <= 87 && a > 14) return 'turbine';
  if (a <= 14 && a > -58) return 'flood';
  if (a <= -58 && a > -131) return 'frost';
  return a > 160 || a <= -131 ? 'rift' : 'dust';
}

// ---------- towns & POIs ----------
export const TOWNS = [
  { id: 'pebble', name: 'Pebble Creek', region: 'dust', angle: 122, hub: true },
  { id: 'windmere', name: 'Windmere', region: 'turbine', angle: 52 },
  { id: 'lowmarsh', name: 'Lowmarsh', region: 'flood', angle: -24 },
  { id: 'frostwick', name: 'Frostwick', region: 'frost', angle: -96 },
  { id: 'gulch', name: 'Gulch Camp', region: 'rift', angle: -170 },
];
for (const t of TOWNS) { const p = onRing(t.angle, 26); t.x = p[0]; t.z = p[1]; }

export const RELAYS = [
  { id: 'relay_dust', region: 'dust', pos: polar(146, 262), need: { battery: 2 }, title: 'Power the Dustbowl Relay' },
  { id: 'relay_turbine', region: 'turbine', pos: polar(66, 255), need: { circuit: 2, wire: 1 }, title: 'Rewire the Ridge Relay' },
  { id: 'relay_flood', region: 'flood', pos: polar(-6, 262), need: { wire: 3, rubber: 1 }, title: 'Insulate the Marsh Relay' },
  { id: 'relay_frost', region: 'frost', pos: polar(-112, 520), need: { fuel: 3, scrap: 2 }, title: 'Thaw the Frostline Relay' },
  { id: 'relay_rift', region: 'rift', pos: polar(-150, 262), need: { aicore: 2, battery: 1 }, title: 'Override the Rift Relay' },
];

// Points of interest (loot clusters + set dressing)
export const POIS = [
  { id: 'farm', region: 'dust', pos: polar(140, 520), kind: 'farm' },
  { id: 'junkyard', region: 'dust', pos: polar(108, 262), kind: 'junkyard' },
  { id: 'gasdust', region: 'dust', pos: onRing(98, -24), kind: 'gas' },
  { id: 'ridge', region: 'turbine', pos: polar(36, 520), kind: 'turbines' },
  { id: 'wrecks', region: 'turbine', pos: polar(26, 280), kind: 'wrecks' },
  { id: 'orchard', region: 'turbine', pos: polar(72, 520), kind: 'orchard' },
  { id: 'sunken', region: 'flood', pos: polar(-36, 520), kind: 'sunken' },
  { id: 'dock', region: 'flood', pos: polar(4, 520), kind: 'dock' },
  { id: 'lake', region: 'frost', pos: polar(-80, 270), kind: 'lake' },
  { id: 'depot', region: 'frost', pos: polar(-70, 520), kind: 'raildepot' },
  { id: 'canyon', region: 'rift', pos: polar(-172, 290), kind: 'canyon' },
  { id: 'mine', region: 'rift', pos: polar(-150, 520), kind: 'mine' },
];

// ---------- roads ----------
function ringPoints() {
  const pts = [];
  for (let a = 180; a > -180; a -= 6) pts.push(onRing(a));
  return pts;
}

export const ROADS = [
  { id: 'ring', pts: ringPoints(), closed: true, width: 7.6, type: 'asphalt' },
  { id: 'spire', pts: [onRing(102), polar(104, 330), polar(99, 260), polar(103, 190), polar(100, 132)], width: 8, type: 'asphalt' },
  // dustbowl
  { id: 'd_farm', pts: [onRing(128), polar(132, 450), polar(138, 490), polar(140, 512)], width: 5, type: 'dirt' },
  { id: 'd_junk', pts: [onRing(112), polar(112, 330), polar(108, 290), polar(108, 268)], width: 5, type: 'dirt' },
  { id: 'd_relay', pts: [onRing(138), polar(140, 330), polar(144, 290), polar(146, 268)], width: 5, type: 'dirt' },
  // turbine
  { id: 't_ridge', pts: [onRing(46), polar(42, 450), polar(38, 495), polar(36, 515)], width: 5, type: 'dirt' },
  { id: 't_relay', pts: [onRing(60), polar(62, 330), polar(65, 290), polar(66, 262)], width: 5, type: 'dirt' },
  { id: 't_wrecks', pts: [onRing(32), polar(30, 340), polar(27, 290)], width: 5, type: 'dirt' },
  { id: 't_orchard', pts: [onRing(70), polar(71, 460), polar(72, 512)], width: 5, type: 'dirt' },
  // flood (causeways)
  { id: 'f_relay', pts: [onRing(-14), polar(-10, 330), polar(-7, 285), polar(-6, 268)], width: 5, type: 'dirt', causeway: true },
  { id: 'f_sunken', pts: [onRing(-32), polar(-34, 460), polar(-36, 512)], width: 5, type: 'dirt', causeway: true },
  { id: 'f_dock', pts: [onRing(2), polar(3, 460), polar(4, 512)], width: 5, type: 'dirt', causeway: true },
  // frost
  { id: 'fr_lake', pts: [onRing(-86), polar(-84, 330), polar(-81, 285)], width: 5, type: 'dirt' },
  { id: 'fr_relay', pts: [onRing(-104), polar(-108, 450), polar(-112, 512)], width: 5, type: 'dirt' },
  { id: 'fr_depot', pts: [onRing(-76), polar(-74, 460), polar(-70, 512)], width: 5, type: 'dirt' },
  // rift
  { id: 'r_canyon', pts: [onRing(-166), polar(-168, 340), polar(-171, 300)], width: 5, type: 'dirt' },
  { id: 'r_relay', pts: [onRing(-156), polar(-154, 330), polar(-151, 290), polar(-150, 268)], width: 5, type: 'dirt' },
  { id: 'r_mine', pts: [onRing(-146), polar(-148, 460), polar(-150, 512)], width: 5, type: 'dirt' },
];

// Gate positions on the ring road
export const GATES = BORDERS.map((b, i) => {
  const p = onRing(b.angle);
  const p2 = onRing(b.angle - 0.6);
  const dir = Math.atan2(p2[1] - p[1], p2[0] - p[0]);
  return { id: 'gate' + i, index: i, type: b.gate, angle: b.angle, x: p[0], z: p[1], dir, from: b.between[0], to: b.between[1] };
});

// Spire gate
export const SPIRE_GATE = (() => { const p = polar(100, WORLD.spireR); return { x: p[0], z: p[1], angle: 100 }; })();

// Hidden cats (fixed spots); 2 more come from random events
export const CAT_SPOTS = [
  { cat: 'biscuit', pos: polar(124, 410), note: 'In Pebble Creek, on a porch' },
  { cat: 'mochi', pos: polar(141, 528), note: 'Sleeping on a hay bale at the old farm' },
  { cat: 'captain', pos: polar(37, 528), note: 'At the top of Turbine Ridge' },
  { cat: 'pumpkin', pos: polar(-36, 525), note: 'On a sunken rooftop in the Lowmarsh' },
  { cat: 'noodle', pos: polar(-70, 530), note: 'In the frozen rail depot' },
  { cat: 'sirfluff', pos: polar(-150, 530), note: 'Guarding the old mine' },
  { cat: 'gizmo', pos: polar(100, 160), note: 'Near the Spire gate' },
];
export const EVENT_CATS = ['pixel', 'toast'];
