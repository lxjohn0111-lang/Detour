import * as THREE from 'three';
import { buildTruck } from '../src/models/truck.js';
const t = buildTruck();
let bad = 0;
t.root.traverse(o => { if (o.isMesh) { for (const k of ['position','normal','color']) { const a = o.geometry.attributes[k]; if (!a) { console.log('missing', k, o.name); continue; } for (let i=0;i<a.array.length;i++) if (!Number.isFinite(a.array[i])) { bad++; if (bad<5) console.log('NaN in', k, o.name, o.parent?.name, o.geometry.type); break; } } } });
console.log('bad', bad);
