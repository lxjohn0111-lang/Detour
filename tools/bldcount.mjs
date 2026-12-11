import * as THREE from 'three';
import { GB, setRboxSeg } from '../src/models/geo.js';
import * as BL from '../src/models/buildings.js';
import * as PR from '../src/models/props.js';
setRboxSeg(1);
const M = new THREE.Matrix4();
const count = (fn) => { const gb = new GB(); fn(gb); const g = gb.build(); let t = 0; g.traverse((m) => { if (m.isMesh) t += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; }); return Math.round(t); };
const rng = { next: Math.random, range: (a, b) => a + Math.random() * (b - a), int: (a, b) => Math.floor(a + Math.random() * (b - a + 1)), pick: (a) => a[0], chance: (p) => Math.random() < p };
for (const [name, fn] of Object.entries({
  house1: (gb) => BL.house(gb, M, { seed: 3, floors: 1 }), house2: (gb) => BL.house(gb, M, { seed: 5, floors: 2 }),
  garage: (gb) => BL.garage(gb, M), barn: (gb) => BL.barn(gb, M), silo: (gb) => BL.silo(gb, M), waterTower: (gb) => BL.waterTower(gb, M),
  diner: (gb) => BL.diner(gb, M, { restored: true }), gas: (gb) => BL.gasStation(gb, M), shed: (gb) => BL.shed(gb, M), greenhouse: (gb) => BL.greenhouse(gb, M, { restored: true }),
  radio: (gb) => BL.radioMast(gb, M, { lit: true, h: 24 }), shelter: (gb) => BL.catShelter(gb, M, { restored: true }), windmill: (gb) => BL.windmill(gb, M),
  fence: (gb) => PR.fence(gb, M, 4, { rng }), mailbox: (gb) => PR.mailbox(gb, M, '#f00'), barrel: (gb) => PR.barrel(gb, M, '#f00'), wreck: (gb) => PR.wreckCar(gb, M, rng), tractor: (gb) => PR.tractor(gb, M, rng), pole: (gb) => PR.powerPole(gb, M), sign: (gb) => PR.signpost(gb, M, 2, rng), billboard: (gb) => PR.billboard(gb, M, rng),
})) { try { console.log(name, count(fn)); } catch (e) { console.log(name, 'ERR', e.message.slice(0, 80)); } }
