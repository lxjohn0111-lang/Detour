// Persistent player state + progression math.
import { UPGRADES, GADGETS, BED_SIZES } from './data.js';

export const SAVE_KEY = 'dustline_save_v1';

export function newState() {
  return {
    v: 1, bolts: 60, xp: 0, level: 1,
    up: { engine: 0, tires: 0, tank: 0, bed: 0, crane: 0, armor: 0 },
    gad: {}, keys: 0, relays: {}, gates: {}, proj: {}, depot: {},
    cats: [], ach: {},
    stats: { items: 0, km: 0, smash: 0, deliveries: 0, hitch: 0, events: 0, earned: 0, ups: 0, maxAir: 0, scrapGrab: 0, playTime: 0 },
    quest: 0, questFlags: {}, req: {}, directive: null,
    paint: 0, paints: [0],
    bed: [], trailerBed: [], loose: [], pos: null, fuel: 100,
    time: 0.32, lastSeen: Date.now(), lastIncome: Date.now(),
    daily: { day: '', streak: 0 },
    settings: { music: 0.45, sfx: 0.9, quality: 'auto', shake: true, units: 'kmh', subs: false },
    mapleLog: [],
    tips: {}, ending: false, journey: 0,
  };
}

export function xpForLevel(l) { return Math.round(90 + (l - 1) * 55 + Math.pow(l - 1, 1.6) * 12); }

export function mergeState(saved) {
  const s = newState();
  if (!saved || typeof saved !== 'object') return s;
  for (const k in s) {
    if (saved[k] === undefined) continue;
    if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) s[k] = { ...s[k], ...saved[k] };
    else s[k] = saved[k];
  }
  return s;
}

export function upgradeCost(key, level) { const u = UPGRADES[key]; return level < u.max ? u.levels[level] : null; }

// derived truck stats from upgrades + cat perks
export function truckStats(st, catPerks) {
  const u = st.up;
  const has = (p) => catPerks.includes(p);
  return {
    power: 78000 + u.engine * 21000,
    maxSpeed: (20 + u.engine * 2.6) * (has('speed') ? 1.03 : 1),
    reverse: 8,
    grip: 1 + u.tires * 0.07,
    susp: 1 + u.tires * 0.06,
    armor: u.armor,
    fuelMax: 100 + u.tank * 40,
    fuelEff: has('fuel') ? 0.9 : 1,
    craneLevel: u.crane,
    craneSpeed: has('crane') ? 0.15 : 0,
    bedSize: BED_SIZES[u.bed],
    maxLoad: 420 + u.bed * 160 + u.tires * 40,
  };
}

export function canAfford(st, bed, cost) {
  if (!cost) return false;
  if (st.bolts < (cost.bolts || 0)) return false;
  for (const k in cost.mats || {}) if ((st.depot[k] || 0) + bed.count(k) < cost.mats[k]) return false;
  return true;
}
// pay: depot first, then bed
export function pay(st, bed, cost) {
  st.bolts -= cost.bolts || 0;
  for (const k in cost.mats || {}) {
    let n = cost.mats[k];
    const fromDepot = Math.min(n, st.depot[k] || 0);
    st.depot[k] = (st.depot[k] || 0) - fromDepot; n -= fromDepot;
    if (n > 0) bed.take({ [k]: n });
  }
}
export { GADGETS };
