import { Terrain } from '../src/world/terrain.js';
import { TOWNS } from '../src/world/layout.js';
const T = new Terrain();
for (const t of TOWNS) { const nr = T.nearestRoad(t.x, t.z); console.log(t.id, nr.dist.toFixed(1), nr.type, nr.halfW); }
const s = T.roadSamples[0].samples; console.log('ring sample0', s[0], s.length);
let min=1e9; for (const p of s) { const d=Math.hypot(p.x-TOWNS[0].x,p.z-TOWNS[0].z); if(d<min)min=d; } console.log('min dist pebble->ring samples', min.toFixed(1));
