// Main story chain, town requests and MAPLE directives.
import { ITEMS, MATERIALS, VALUABLES, NPC_NAMES, NPC_LINES } from './data.js';
import { RELAYS, GATES, TOWNS, sectorOf } from '../world/layout.js';
import { RNG } from '../core/util.js';

const relay = (id) => RELAYS.find((r) => r.id === id);
const needText = (need) => Object.entries(need).map(([k, n]) => `${n} ${ITEMS[k].name}${n > 1 && !ITEMS[k].name.endsWith('s') ? 's' : ''}`).join(' + ');

// goal(g) returns wordless tokens for the objective chip: an icon name, {item, have, n},
// {to: 1} (a chevron), {bar: 0..1} or {n: '3/5'}. title/desc stay for tooltips and the logbook.
const needTok = (g, need) => Object.entries(need).map(([k, n]) => ({ item: k, have: Math.min(g.countAll(k), n), n }));
const relayQ = (id) => (g) => g.needTarget(relay(id).need) || g.relayPos(id);

export const MAIN = [
  { id: 'drive', title: 'Take Mule for a spin', desc: (g) => g.touch ? 'Use the stick to drive — follow the road' : 'W / S to drive · A / D to steer · drive 200 m',
    goal: (g) => ['wheel', { bar: Math.min(1, (g.vehicle.odometer - (g.state.questFlags.drive0 ?? g.vehicle.odometer)) / 200) }],
    target: (g) => g.driveWaypoint(),
    check: (g) => g.state.questFlags.drive0 !== undefined && (g.vehicle.odometer - g.state.questFlags.drive0 > 200 || (g.driveWaypoint() && Math.hypot(g.driveWaypoint().x - g.vehicle.pos.x, g.driveWaypoint().z - g.vehicle.pos.z) < 16)),
    start: (g) => { g.state.questFlags.drive0 = g.vehicle.odometer; }, reward: { bolts: 10, xp: 20 } },
  { id: 'grab', title: 'Grab 3 Scrap Metal', desc: (g) => `Stop next to glowing salvage and ${g.touch ? 'tap GRAB' : 'press E'} · ${Math.min(3, g.state.stats.scrapGrab - (g.state.questFlags.scrap0 || 0))}/3`,
    goal: (g) => ['hook', { item: 'scrap', have: Math.min(3, g.state.stats.scrapGrab - (g.state.questFlags.scrap0 || 0)), n: 3 }],
    target: (g) => g.nearestPickupPos('scrap'), check: (g) => g.state.stats.scrapGrab - (g.state.questFlags.scrap0 || 0) >= 3, start: (g) => { g.state.questFlags.scrap0 = g.state.stats.scrapGrab; g.spawnTutorialScrap(); }, reward: { bolts: 15, xp: 30 } },
  { id: 'return', title: 'Back to the Garage', desc: () => 'Drive onto the garage pad in Pebble Creek to unload',
    goal: () => ['garage'], target: (g) => g.world.towns.pebble.garage, check: (g) => !!g.state.questFlags.unloaded, reward: { bolts: 20, xp: 30 } },
  { id: 'cutter', title: 'Build the Front Cutter', desc: (g) => `Open the Garage ${g.touch ? '' : '[G] '}→ Gadgets → Front Cutter`,
    goal: () => ['garage', { to: 1 }, 'saw'], gadget: 'cutter', target: (g) => g.world.towns.pebble.garage, check: (g) => !!g.state.gad.cutter, reward: { bolts: 20, xp: 40 } },
  { id: 'relay_dust', title: 'Power the Dustbowl Relay', desc: () => `Bring ${needText(relay('relay_dust').need)} in your bed — try the junkyard`,
    goal: (g) => ['relay', ...needTok(g, relay('relay_dust').need)], target: relayQ('relay_dust'), check: (g) => !!g.state.relays.relay_dust, reward: { bolts: 60, xp: 120 } },
  { id: 'gate0', title: 'Cut the fallen tree', desc: (g) => `East road. ${g.touch ? 'Hold TOOL' : 'Hold F'} at the tree with the Cutter fitted`,
    goal: () => ['saw', { to: 1 }, 'tree'], target: () => GATES[0], check: (g) => !!g.state.gates.gate0, reward: { bolts: 40, xp: 80 } },
  { id: 'relay_turbine', title: 'Rewire the Ridge Relay', desc: () => `Bring ${needText(relay('relay_turbine').need)}`,
    goal: (g) => ['relay', ...needTok(g, relay('relay_turbine').need)], target: relayQ('relay_turbine'), check: (g) => !!g.state.relays.relay_turbine, reward: { bolts: 80, xp: 150 } },
  { id: 'gate1', title: 'Rebuild the Marsh Bridge', desc: () => 'Bring 6 Timber Bundles + 4 Scrap Metal to the broken bridge',
    goal: (g) => ['bridge', ...needTok(g, { wood: 6, scrap: 4 })], target: (g) => g.needTarget({ wood: 6, scrap: 4 }) || GATES[1], check: (g) => !!g.state.gates.gate1, reward: { bolts: 60, xp: 120 } },
  { id: 'relay_flood', title: 'Insulate the Marsh Relay', desc: () => `Bring ${needText(relay('relay_flood').need)}`,
    goal: (g) => ['relay', ...needTok(g, relay('relay_flood').need)], target: relayQ('relay_flood'), check: (g) => !!g.state.relays.relay_flood, reward: { bolts: 100, xp: 180 } },
  { id: 'gate2', title: 'Ford the flooded road', desc: (g) => g.state.gad.snorkel ? 'Drive through the flooded dip on the south road' : 'Build a Snorkel at the Garage, then drive through the flood',
    goal: (g) => g.state.gad.snorkel ? ['snorkel', { to: 1 }, 'flood'] : ['garage', { to: 1 }, 'snorkel'], gadget: 'snorkel',
    target: (g) => g.state.gad.snorkel ? GATES[2] : g.world.towns.pebble.garage, check: (g) => !!g.state.gates.gate2, reward: { bolts: 60, xp: 120 } },
  { id: 'relay_frost', title: 'Thaw the Frostline Relay', desc: () => `Bring ${needText(relay('relay_frost').need)}`,
    goal: (g) => ['relay', ...needTok(g, relay('relay_frost').need)], target: relayQ('relay_frost'), check: (g) => !!g.state.relays.relay_frost, reward: { bolts: 120, xp: 220 } },
  { id: 'gate3', title: 'Plow the snow drift', desc: (g) => g.state.gad.plow ? 'Push through the drift on the west road' : 'Build a Snow Plow at the Garage',
    goal: (g) => g.state.gad.plow ? ['plow', { to: 1 }, 'snow'] : ['garage', { to: 1 }, 'plow'], gadget: 'plow',
    target: (g) => g.state.gad.plow ? GATES[3] : g.world.towns.pebble.garage, check: (g) => !!g.state.gates.gate3, reward: { bolts: 80, xp: 150 } },
  { id: 'relay_rift', title: 'Override the Rift Relay', desc: () => `Bring ${needText(relay('relay_rift').need)} — Wardens confiscate AI Cores!`,
    goal: (g) => ['relay', ...needTok(g, relay('relay_rift').need)], target: relayQ('relay_rift'), check: (g) => !!g.state.relays.relay_rift, reward: { bolts: 150, xp: 280 } },
  { id: 'spire', title: 'Talk to the Machine', desc: (g) => `Bring all 5 Override Keys to the Spire gate (${g.state.keys}/5)`,
    goal: (g) => ['key', { n: `${g.state.keys}/5` }, { to: 1 }, 'spire'], target: (g) => g.state.keys >= 5 ? g.world.spireGate : null, check: (g) => !!g.state.ending, reward: { bolts: 500, xp: 600 } },
  { id: 'journey', title: 'Journey+', desc: (g) => `Cats ${g.state.cats.length}/9 · Projects ${Object.keys(g.state.proj).length}/6 · Feats ${Object.keys(g.state.ach).length}/20`,
    goal: (g) => ['cat', { n: `${g.state.cats.length}/9` }, 'hammer', { n: `${Object.keys(g.state.proj).length}/6` }, 'star', { n: `${Object.keys(g.state.ach).length}/20` }], check: () => false },
];

// ----------------------------------------------------- town requests
export function makeRequest(townId, rng, openSectors, level) {
  const town = TOWNS.find((t) => t.id === townId);
  const pool = ['scrap', 'wood', 'wire', 'fuel', 'glass', 'rubber'];
  if (openSectors.includes('turbine')) pool.push('circuit', 'wire');
  if (level > 3) pool.push('battery');
  if (rng.chance(0.35)) pool.push(...VALUABLES.filter((v) => v !== 'crate'));
  const item = rng.pick(pool);
  const valuable = VALUABLES.includes(item);
  const n = valuable ? 1 : rng.int(1, Math.min(4, 2 + Math.floor(level / 3)));
  const reward = Math.round((ITEMS[item].value * n * (valuable ? 2.2 : 2.6) + 10) * (1 + level * 0.04));
  const who = rng.pick(NPC_NAMES);
  const line = rng.pick(NPC_LINES.request).replace('{n}', n).replace('{item}', ITEMS[item].name + (n > 1 && !ITEMS[item].name.endsWith('s') ? 's' : ''));
  return { id: Math.floor(rng.next() * 1e9), town: townId, townName: town.name, item, n, reward, xp: 20 + n * 10, who, line };
}

// ----------------------------------------------------- MAPLE directives
export function makeDirective(rng, g) {
  const open = g.openTowns();
  const kinds = ['deliver', 'collect', 'visit', 'nosmash', 'speed'];
  const k = rng.pick(kinds);
  const now = g.time;
  if (k === 'deliver' && open.length > 1) {
    const t = rng.pick(open.filter((x) => x.id !== g.currentTownId()));
    const item = rng.pick(['scrap', 'wood', 'fuel', 'rubber']);
    const n = rng.int(1, 3);
    return { kind: 'deliver', town: t.id, item, n, title: `Directive: deliver ${n} ${ITEMS[item].name} to ${t.name}`, until: now + 300, reward: 40 + n * 25 };
  }
  if (k === 'visit' && open.length > 1) {
    const t = rng.pick(open.filter((x) => x.id !== g.currentTownId()));
    return { kind: 'visit', town: t.id, title: `Directive: attend the mandatory picnic in ${t.name}`, until: now + 240, reward: 45 };
  }
  if (k === 'nosmash') return { kind: 'nosmash', title: 'Directive: do not smash any cones for 2 minutes', until: now + 120, reward: 35, ok: true };
  if (k === 'speed') return { kind: 'speed', title: 'Directive: obey the speed limit (under 60 km/h) for 90 s', until: now + 90, reward: 35, ok: true };
  const n = rng.int(4, 7);
  return { kind: 'collect', n, start: g.state.stats.items, title: `Directive: tidy up ${n} pieces of salvage`, until: now + 240, reward: 30 + n * 8 };
}
