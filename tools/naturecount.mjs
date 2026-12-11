import { treeGeometry, rockMesh, grassTuftGeometry, flowerGeometry, slabRock } from '../src/models/nature.js';
for (const k of ['round','tall','wide','autumn','olive','pine','dead','bush']) { const t0=performance.now(); const g = treeGeometry(k, 1); const n = g.isBufferGeometry ? g.attributes.position.count : JSON.stringify(Object.keys(g)); console.log(k, n, (performance.now()-t0).toFixed(0)+'ms', g.index ? g.index.count/3 : ''); }
const r = rockMesh(1); console.log('rock', r.type, r.geometry?.attributes.position.count);
const s = slabRock(1); console.log('slab', s.type, s.geometry?.attributes.position.count);
const gt = grassTuftGeometry(); console.log('grass', gt.attributes.position.count);
const f = flowerGeometry(); console.log('flower', f.attributes?.position.count);
