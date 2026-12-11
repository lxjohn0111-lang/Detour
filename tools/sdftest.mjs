import * as THREE from 'three';
import { Sculpt, P } from '../src/models/sdf.js';
const s = new Sculpt();
s.add(P.sphere([0,0.5,0],0.3),'#ff0000',{k:0.05});
s.add(P.capsule([0,0.2,0],[0,-0.3,0],0.12),'#00ff00',{k:0.08});
s.add(P.box([0.3,0,0],[0.1,0.2,0.1],{r:0.03}),'#0000ff',{k:0.03});
let t=performance.now();
const g = s.mesh({cell:0.02});
console.log('verts', g.attributes.position.count, 'tris', g.index.count/3, 'ms', (performance.now()-t).toFixed(1));
// winding check
const p=g.attributes.position.array, n=g.attributes.normal.array, I=g.index.array;
let good=0,bad=0; const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),fn=new THREE.Vector3(),vn=new THREE.Vector3();
for(let i=0;i<I.length;i+=3){a.fromArray(p,I[i]*3);b.fromArray(p,I[i+1]*3);c.fromArray(p,I[i+2]*3);
fn.subVectors(b,a).cross(c.clone().sub(a)); vn.fromArray(n,I[i]*3); if(fn.dot(vn)>0)good++;else bad++;}
console.log('good',good,'bad',bad);
