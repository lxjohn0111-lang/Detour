import { Terrain } from '../src/world/terrain.js';
import { TOWNS, GATES, RELAYS, POIS } from '../src/world/layout.js';
const t0 = performance.now();
const T = new Terrain();
console.log('terrain ms', (performance.now() - t0).toFixed(0));
let mn = 1e9, mx = -1e9; for (const v of T.h) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
console.log('h range', mn.toFixed(1), mx.toFixed(1));
for (const t of TOWNS) console.log('town', t.id, t.x.toFixed(0), t.z.toFixed(0), T.heightAt(t.x, t.z).toFixed(2), T.surfaceAt(t.x,t.z));
for (const g of GATES) console.log('gate', g.type, g.x.toFixed(0), g.z.toFixed(0), T.heightAt(g.x, g.z).toFixed(2), 'water', T.waterDepthAt(g.x,g.z).toFixed(2));
for (const r of RELAYS) console.log('relay', r.id, T.heightAt(...r.pos).toFixed(2), T.waterDepthAt(...r.pos).toFixed(2));
for (const p of POIS) console.log('poi', p.id, T.heightAt(...p.pos).toFixed(2), T.waterDepthAt(...p.pos).toFixed(2));
// road check: ring road water depth sampling
const ring = T.roadSamples[0];
let wet = 0; for (const s of ring.samples) if (T.waterDepthAt(s.x, s.z) > 0.05) wet++;
console.log('ring samples', ring.samples.length, 'wet', wet);
for (const r of T.roadSamples) { let w=0, steep=0; for (let i=1;i<r.samples.length;i++){ const a=r.samples[i-1], b=r.samples[i]; if (T.waterDepthAt(b.x,b.z)>0.05) w++; const sl=Math.abs(b.h-a.h)/Math.hypot(b.x-a.x,b.z-a.z); if (sl>0.18) steep++; } console.log(r.id, 'wet', w, 'steep', steep); }
for (const r of T.roadSamples) { let mx=0, at=null; const S=r.samples; for (let i=4;i<S.length;i++){ const a=S[i-4], b=S[i]; const sl=Math.abs(T.heightAt(b.x,b.z)-T.heightAt(a.x,a.z))/Math.hypot(b.x-a.x,b.z-a.z); if (sl>mx){mx=sl; at=b;} } console.log('maxslope', r.id, mx.toFixed(2), at && at.x.toFixed(0), at && at.z.toFixed(0)); }
