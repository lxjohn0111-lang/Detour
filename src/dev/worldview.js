import * as THREE from 'three';
import { Renderer } from '../render/renderer.js';
import { Atmosphere } from '../render/sky.js';
import { globalUniforms } from '../render/materials.js';
import { Terrain } from '../world/terrain.js';
import { World } from '../world/world.js';
import { regionWeights, TOWNS, GATES, POIS, RELAYS } from '../world/layout.js';
const q = new URLSearchParams(location.search);
const R = new Renderer(document.getElementById('c'), q.get('q') || 'high');
const scene = new THREE.Scene();
const atm = new Atmosphere(scene, 'high', R.renderer);
const cam = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 3000);
const t0 = performance.now();
const terrain = new Terrain();
terrain.build(scene, 'high');
const t1 = performance.now();
const world = new World(scene, terrain, q.get('q') || 'high');
await world.build((p, m) => console.log('progress', p.toFixed(2), m));
const t2 = performance.now();
console.log('terrain', (t1 - t0).toFixed(0), 'world', (t2 - t1).toFixed(0));
// target
let tgt;
const at = q.get('at') || 'town:pebble';
const [kind, id] = at.split(':');
if (kind === 'town') { const t = TOWNS.find((t) => t.id === id); tgt = new THREE.Vector3(t.x, 0, t.z); }
else if (kind === 'gate') { const g = GATES[+id]; tgt = new THREE.Vector3(g.x, 0, g.z); }
else if (kind === 'poi') { const p = POIS.find((p) => p.id === id); tgt = new THREE.Vector3(p.pos[0], 0, p.pos[1]); }
else if (kind === 'relay') { const p = RELAYS[+id]; tgt = new THREE.Vector3(p.pos[0], 0, p.pos[1]); }
else if (kind === 'spawn') { tgt = new THREE.Vector3(world.spawn.x, 0, world.spawn.z); }
else { const v = id.split(',').map(Number); tgt = new THREE.Vector3(v[0], 0, v[1]); }
tgt.y = terrain.heightAt(tgt.x, tgt.z);
const ang = parseFloat(q.get('a') || '0.8'), el = parseFloat(q.get('e') || '0.5'), dist = parseFloat(q.get('d') || '40');
cam.position.set(tgt.x + Math.sin(ang) * dist, tgt.y + dist * el, tgt.z + Math.cos(ang) * dist);
cam.lookAt(tgt);
const w = regionWeights(tgt.x, tgt.z);
for (let i = 0; i < 100; i++) { atm.update(0.1, w, tgt, parseFloat(q.get('time') || '30')); }
globalUniforms.uTime.value = 3;
world.update(0.016, 3, tgt, cam, null);
world.scatter._timer = 0; world.scatter.update(1, cam, tgt);
R.render(scene, cam);
const info = R.renderer.info.render;
console.log('calls', info.calls, 'tris', info.triangles);
window.__ready = true;
window.__dbg = { world, terrain, scene };
window.__view = (at, a = 0.8, e = 0.5, d = 40, time = 30) => {
  const [kind, id] = at.split(':');
  let t;
  if (kind === 'town') { const x = TOWNS.find((q) => q.id === id); t = new THREE.Vector3(x.x, 0, x.z); }
  else if (kind === 'gate') { const g = GATES[+id]; t = new THREE.Vector3(g.x, 0, g.z); }
  else if (kind === 'poi') { const p = POIS.find((q) => q.id === id); t = new THREE.Vector3(p.pos[0], 0, p.pos[1]); }
  else if (kind === 'relay') { const p = RELAYS[+id]; t = new THREE.Vector3(p.pos[0], 0, p.pos[1]); }
  else if (kind === 'spawn') t = new THREE.Vector3(world.spawn.x, 0, world.spawn.z);
  else { const v = id.split(',').map(Number); t = new THREE.Vector3(v[0], 0, v[1]); }
  t.y = terrain.heightAt(t.x, t.z);
  cam.position.set(t.x + Math.sin(a) * d, t.y + d * e, t.z + Math.cos(a) * d);
  cam.lookAt(t);
  const w = regionWeights(t.x, t.z);
  for (let i = 0; i < 60; i++) atm.update(0.1, w, t, time);
  world.update(0.016, 3, t, cam, null);
  world.scatter._timer = 0; world.scatter.update(1, cam, t);
  R.render(scene, cam);
  return true;
};
