import * as THREE from 'three';
import { buildTruck, buildTrailer, PAINTS } from '../models/truck.js';
import { Human, HUMAN_STYLES, randomLook, Cat, CAT_DEFS } from '../models/characters.js';
import { RNG } from '../core/util.js';
export async function build(what, q) {
  const g = new THREE.Group();
  if (what === 'truck') {
    const t = buildTruck(PAINTS[parseInt(q.get('p') || '0')]);
    for (const k of (q.get('opt') || '').split(',').filter(Boolean)) t.opt[k].visible = true;
    t.crane.setClaw(0.5);
    t.crane.shoulder.rotation.x = -0.3; t.crane.elbow.rotation.x = 2.2; t.crane.inner.position.y = 0.1;
    g.add(t.root);
  } else if (what === 'humans') {
    const rng = new RNG(3);
    const states = (q.get('s') || 'idle').split(',');
    HUMAN_STYLES.forEach((st, i) => {
      const h = new Human(st, randomLook(rng));
      h.state = states[i % states.length];
      h.update(0.5);
      h.root.position.x = (i - 3) * 0.5;
      g.add(h.root);
    });
  } else if (what === 'cats') {
    const states = (q.get('s') || 'sit').split(',');
    CAT_DEFS.forEach((d, i) => {
      const c = new Cat(d); c.state = states[i % states.length]; c.update(0.3);
      c.root.position.x = (i - 4) * 0.42;
      g.add(c.root);
    });
  }
  return g;
}
import { GB } from '../models/geo.js';
import * as B from '../models/buildings.js';
import * as PR from '../models/props.js';
import * as N from '../models/nature.js';
import * as AI from '../models/ai.js';
import { painted } from '../render/materials.js';
export async function buildScene(q) {
  const g = new THREE.Group();
  const gb = new GB();
  B.house(gb, B.placeM(0, 0, 0, 0), { seed: 3 });
  B.house(gb, B.placeM(10, 0, -2, -0.3), { seed: 5, ruined: true });
  B.garage(gb, B.placeM(-13, 0, 0, 0.2));
  B.waterTower(gb, B.placeM(-6, 0, -12, 0));
  PR.fence(gb, B.placeM(0, 0, 6, 0), 10);
  PR.wreckCar(gb, B.placeM(6, 0, 8, 0.6));
  PR.signpost(gb, B.placeM(-4, 0, 7, 0.3));
  PR.roadSign(gb, B.placeM(3, 0, 10, 0));
  AI.monolith(gb, B.placeM(18, 0, -8, 0), { seed: 4 });
  AI.relayTower(gb, B.placeM(-24, 0, -14, 0));
  g.add(gb.build());
  for (const [k, x, z] of [['round', 4, -8], ['tall', -2, -6], ['wide', 14, 6], ['autumn', -9, 7], ['pine', 20, 4], ['dead', 22, -2], ['bush', 2, 5]]) {
    const m = new THREE.Mesh(N.treeGeometry(k, 2), painted({ wind: 0.02, wrap: 0.6 })); m.position.set(x, 0, z); m.castShadow = true; g.add(m);
  }
  for (let i = 0; i < 5; i++) { const r = new THREE.Mesh(N.rockMesh(i + 1), painted({ flat: true })); r.scale.setScalar(1 + i * 0.4); r.position.set(-18 + i * 3, 0, 9); r.castShadow = true; g.add(r); }
  for (let i = 0; i < 60; i++) { const t = new THREE.Mesh(N.grassTuftGeometry(), painted({ wind: 0.4, side: THREE.DoubleSide })); t.position.set(Math.sin(i * 7.1) * 12, 0, 8 + Math.cos(i * 3.3) * 4); g.add(t); }
  const cab = AI.cableGeometry([[30, -2, -20], [20, 10, -10], [5, 14, -16], [-10, 6, -24], [-20, -2, -26]], 1.1).build(); g.add(cab);
  const t = AI.windTurbine(); t.root.position.set(40, 0, -40); g.add(t.root);
  const d = AI.droneMesh(); d.root.position.set(0, 6, 4); g.add(d.root);
  const it = ['scrap', 'wood', 'wire', 'circuit', 'battery', 'fuel', 'glass', 'rubber', 'crate', 'tv', 'gnome', 'duck', 'aicore', 'engine', 'key', 'vinyl'];
  it.forEach((id, i) => { const m = PR.itemModel(id); m.position.set(-6 + (i % 8) * 1.3, 0, 12 + Math.floor(i / 8) * 1.4); g.add(m); });
  return g;
}
