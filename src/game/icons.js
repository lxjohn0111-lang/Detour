// Wordless UI: one small SVG icon set for HUD, prompts, objectives, touch buttons
// and item glyphs. 24×24 viewBox, drawn in currentColor unless an item colour is set.
const S = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const st = (d, w = 2.4) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fl = (d, extra = '') => `<path d="${d}" fill="currentColor"${extra}/>`;

export const IC = {
  bolt: S(`${fl('M12 2l2.2 3.2 3.8-.6.6 3.8L22 12l-3.4 3.6-.6 3.8-3.8-.6L12 22l-2.2-3.2-3.8.6-.6-3.8L2 12l3.4-3.6.6-3.8 3.8.6z')}<circle cx="12" cy="12" r="3.6" fill="#3a2f25" opacity=".55"/>`),
  key: S(`<circle cx="8" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="2.6"/>${st('M12 12h9m-3 0v3.5m-3-3.5v2.5', 2.6)}`),
  cat: S(`${fl('M5 4l3 4h8l3-4 1 8c0 5-3.6 8-8 8s-8-3-8-8z')}<circle cx="9.5" cy="12.5" r="1.2" fill="#3a2f25"/><circle cx="14.5" cy="12.5" r="1.2" fill="#3a2f25"/>`),
  eye: S('<circle cx="12" cy="12" r="10" fill="#2c2f34"/><circle cx="12" cy="12" r="6.5" fill="#ff5a44"/><circle cx="12" cy="12" r="2.6" fill="#1a0a08"/><circle cx="13.6" cy="10.4" r="1" fill="#ffd9d0"/>'),
  close: S(st('M6 6l12 12M18 6L6 18', 3)),
  pin: S(fl('M12 22s-7-7.2-7-12a7 7 0 0 1 14 0c0 4.8-7 12-7 12zm0-9.2a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z', ' fill-rule="evenodd"')),
  wheel: S(`<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>${st('M3.5 10.5h6m5 0h6M12 14.6V21', 2.6)}`),
  hook: S(`${st('M12 2v8', 2.4)}${st('M12 10c-3 0-4 2.5-4 4.5S9.7 20 12.5 20s4.3-2 4.3-4', 2.8)}<rect x="9" y="2" width="6" height="3" rx="1" fill="currentColor"/>`),
  garage: S(`${fl('M2 10l10-7 10 7v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z')}<rect x="6" y="12" width="12" height="10" rx="1" fill="#fff6e6" opacity=".9"/>${'<path d="M6 15h12M6 18h12" stroke="currentColor" stroke-width="1.6"/>'}`),
  saw: S(`${fl('M12 1.5l1.6 2.6 2.9-1 .4 3 3 .4-1 2.9 2.6 1.6-2.6 1.6 1 2.9-3 .4-.4 3-2.9-1L12 22.5l-1.6-2.6-2.9 1-.4-3-3-.4 1-2.9L1.5 12l2.6-1.6-1-2.9 3-.4.4-3 2.9 1z')}<circle cx="12" cy="12" r="3.2" fill="#fff6e6"/>`),
  tree: S(`${fl('M12 2l6 8h-3l4 6H5l4-6H6z')}<rect x="10.8" y="16" width="2.4" height="6" rx="1" fill="currentColor"/>`),
  bridge: S(`${st('M2 9h20M4 9v11M20 9v11', 2.4)}${st('M4 20c0-5 3.6-8 8-8s8 3 8 8', 2.4)}${st('M8 9v4M12 9v3M16 9v4', 1.8)}`),
  flood: S(`${st('M2 8c2-2 3.5-2 5 0s3.5 2 5 0 3.5-2 5 0 3.5 2 5 0', 2.4)}${st('M2 14c2-2 3.5-2 5 0s3.5 2 5 0 3.5-2 5 0 3.5 2 5 0', 2.4)}${st('M2 20c2-2 3.5-2 5 0s3.5 2 5 0 3.5-2 5 0 3.5 2 5 0', 2.4)}`),
  snorkel: S(`${st('M15 21V7a4 4 0 0 1 4-4h1', 3)}${st('M15 21H6a3 3 0 0 1-3-3v-2', 3)}<circle cx="20" cy="3.5" r="1.8" fill="currentColor"/>`),
  snow: S(st('M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5', 2)),
  plow: S(`${fl('M3 6c4 1 7 4 8 9l1 6H5a2 2 0 0 1-2-2z')}${st('M12 14h7l2-4', 2.4)}`),
  relay: S(`${st('M12 2L7 22M12 2l5 20M8.5 15h7M10 9h4', 2.2)}${fl('M13 9.5l-3 5h2.4l-1 4 3.6-5.6h-2.4l1.2-3.4z', ' fill="#ffd27a"')}`),
  spire: S(`${fl('M12 1l3 7v14H9V8z')}<circle cx="12" cy="9" r="1.8" fill="#ff5a44"/>${st('M5 22h14', 2.4)}`),
  hammer: S(`${fl('M4 5h9l3 2-2 3H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z')}<rect x="8" y="9" width="3.2" height="13" rx="1.2" fill="currentColor"/>`),
  star: S(fl('M12 2l3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.8 5.7 21.4l1.5-7.1L1.8 9.4 9 8.6z')),
  bed: S(`<rect x="3" y="4" width="18" height="16" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.4"/>${st('M3 12h18M12 4v16', 2)}`),
  map: S(`${fl('M2 5l6-2 8 2 6-2v16l-6 2-8-2-6 2z')}${'<path d="M8 3v16M16 5v16" stroke="#fff6e6" stroke-width="1.6"/>'}`),
  book: S(`${fl('M4 3h11a3 3 0 0 1 3 3v15H7a3 3 0 0 1-3-3z')}${'<path d="M7 21a3 3 0 0 1 0-6h11" fill="none" stroke="#fff6e6" stroke-width="1.6"/>'}`),
  gear: S(`${fl('M10.3 2h3.4l.6 2.7 2 .9 2.4-1.5 2.4 2.4-1.5 2.4.9 2 2.7.6v3.4l-2.7.6-.9 2 1.5 2.4-2.4 2.4-2.4-1.5-2 .9-.6 2.7h-3.4l-.6-2.7-2-.9-2.4 1.5-2.4-2.4 1.5-2.4-.9-2-2.7-.6v-3.4l2.7-.6.9-2-1.5-2.4 2.4-2.4 2.4 1.5 2-.9z')}<circle cx="12" cy="12" r="3.4" fill="#fff6e6"/>`),
  cam: S(`<rect x="2" y="6" width="14" height="12" rx="2.5" fill="currentColor"/>${fl('M17 10.5l5-3v9l-5-3z')}`),
  flip: S(`${st('M20 12a8 8 0 1 1-2.4-5.7', 2.6)}${fl('M21 2.5v7h-7z')}`),
  horn: S(`${fl('M3 9h4l9-5v16l-9-5H3a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z')}${st('M19 8.5a5 5 0 0 1 0 7', 2.2)}`),
  brake: S(`${fl('M8 2h8l6 6v8l-6 6H8l-6-6V8z')}<rect x="6.5" y="10.6" width="11" height="2.8" rx="1.2" fill="#fff6e6"/>`),
  shop: S(`${fl('M4 8h16l-1.4 13H5.4z')}${st('M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8', 2.2)}<circle cx="12" cy="14.5" r="2.4" fill="#fff6e6"/>`),
  board: S(`<rect x="3" y="3" width="18" height="15" rx="2" fill="currentColor"/>${'<path d="M7 8h10M7 12h7" stroke="#fff6e6" stroke-width="2" stroke-linecap="round"/>'}${st('M8 18l-2 4M16 18l2 4', 2.2)}`),
  fuel: S(`${fl('M5 3h9a1 1 0 0 1 1 1v17H4V4a1 1 0 0 1 1-1z')}<rect x="6.5" y="5.5" width="6" height="4.5" rx="1" fill="#fff6e6"/>${st('M15 9h2.5a1.5 1.5 0 0 1 1.5 1.5V17a1.5 1.5 0 0 0 3 0V8l-3-3', 2)}`),
  person: S(`<circle cx="12" cy="7" r="4" fill="currentColor"/>${fl('M4 22c0-5 3.6-8 8-8s8 3 8 8z')}`),
  thumb: S(fl('M7 10h3l3.5-7a2.5 2.5 0 0 1 2.5 2.6L15.4 9H20a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.6 21H7zM2 10h3v11H2z')),
  bot: S(`<rect x="4" y="7" width="16" height="12" rx="4" fill="currentColor"/><circle cx="9" cy="13" r="2" fill="#fff6e6"/><circle cx="15" cy="13" r="2" fill="#fff6e6"/>${st('M12 7V3', 2)}<circle cx="12" cy="2.6" r="1.6" fill="currentColor"/>`),
  heart: S(fl('M12 21s-8.5-5.3-8.5-11.2A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.5 3.2C20.5 15.7 12 21 12 21z')),
  lock: S(`<rect x="4" y="10" width="16" height="12" rx="2.5" fill="currentColor"/>${st('M8 10V7a4 4 0 0 1 8 0v3', 2.6)}`),
  weight: S(`${fl('M6.5 9h11l3 12h-17z')}<circle cx="12" cy="5.5" r="3" fill="none" stroke="currentColor" stroke-width="2.4"/>`),
  slow: S(`${st('M3.5 17a9 9 0 1 1 17 0', 2.6)}${st('M12 15L7.5 9.5', 2.8)}<circle cx="12" cy="15" r="2" fill="currentColor"/>`),
  check: S(st('M4 12.5l5 5L20 6.5', 3.4)),
  chev: S(st('M9 5l7 7-7 7', 3.2)),
  up: S(st('M12 20V5M5.5 11.5L12 5l6.5 6.5', 3.2)),
  down: S(st('M12 4v15M5.5 12.5L12 19l6.5-6.5', 3.2)),
  tow: S(`${fl('M2 13l2-5h8v9H2zM12 11h5l3 3v3h-8z')}<circle cx="6" cy="18.5" r="2.2" fill="currentColor"/><circle cx="16" cy="18.5" r="2.2" fill="currentColor"/>`),
  play: S(fl('M7 4.5v15l12-7.5z')),
  rotate: S(`${st('M4 12a8 8 0 0 1 13.7-5.6', 2.6)}${fl('M20 2v7h-7z')}${st('M20 12a8 8 0 0 1-13.7 5.6', 2.6)}${fl('M4 22v-7h7z')}`),
  drop: S(`${st('M12 3v11M7.5 9.5L12 14l4.5-4.5', 2.8)}${st('M4 16v4h16v-4', 2.6)}`),
  cone: S(`${fl('M10 3h4l5 17H5z')}<path d="M8.3 10h7.4M7 15h10" stroke="#fff6e6" stroke-width="2"/>${st('M3 21h18', 2.4)}`),
  nope: S(`<circle cx="12" cy="12" r="9.5" fill="none" stroke="#e0533f" stroke-width="2.8"/>${'<path d="M5.5 18.5l13-13" stroke="#e0533f" stroke-width="2.8"/>'}`),
  clock: S(`<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2.6"/>${st('M12 6.5V12l3.5 2.5', 2.6)}`),
  engine: S(`${fl('M5 8h4V6h6v2h2l2 3h3v6h-3l-2 3H8l-3-3H3v-6h2z')}<circle cx="12" cy="13.5" r="2.4" fill="#fff6e6"/>`),
  tyre: S(`<circle cx="12" cy="12" r="9.5" fill="currentColor"/><circle cx="12" cy="12" r="4.2" fill="#fff6e6"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>`),
  shield: S(fl('M12 2l8 3v6c0 5.5-3.4 9.3-8 11-4.6-1.7-8-5.5-8-11V5z')),
  scan: S(`<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2" opacity=".5"/><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2.2"/>${st('M12 12l6.5-6.5', 2.6)}<circle cx="12" cy="12" r="1.8" fill="currentColor"/>`),
  light: S(`<rect x="3" y="9" width="18" height="6" rx="3" fill="currentColor"/>${st('M6 5.5L5 3M12 5V2.5M18 5.5l1-2.5', 2.2)}`),
  net: S(`<rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/>${st('M3 9l18 6M3 15l18-6M9 4l6 16M15 4L9 20', 1.6)}`),
  trailer: S(`<rect x="2" y="6" width="15" height="10" rx="1.5" fill="currentColor"/>${st('M17 13h5', 2.4)}<circle cx="7" cy="18" r="2.4" fill="currentColor"/><circle cx="12.5" cy="18" r="2.4" fill="currentColor"/>`),
  jammer: S(`<rect x="7" y="9" width="10" height="13" rx="2" fill="currentColor"/>${st('M12 9V4M8 4.5a5.5 5.5 0 0 1 8 0M5.5 2a9 9 0 0 1 13 0', 2)}`),
  paint: S(`${fl('M4 3h13a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z')}${st('M18 6h2.5v5.5H11V15', 2.2)}<rect x="9" y="15" width="4" height="7" rx="1.2" fill="currentColor"/>`),
  box: S(`${fl('M12 2l9 4.5v11L12 22l-9-4.5v-11z')}${'<path d="M3 6.5l9 4.5 9-4.5M12 11v11" fill="none" stroke="#fff6e6" stroke-width="1.6" opacity=".7"/>'}`),
  music: S(`${fl('M9 4l11-2v13.5a3 3 0 1 1-2-2.8V5.6l-7 1.3v10.6a3 3 0 1 1-2-2.8z')}`),
  hand: S(fl('M8 11V4.5a1.5 1.5 0 0 1 3 0V10V3a1.5 1.5 0 0 1 3 0v7V4.5a1.5 1.5 0 0 1 3 0V12V8a1.5 1.5 0 0 1 3 0v6a8 8 0 0 1-8 8h-.5a7 7 0 0 1-5.8-3.1L3 14.3a1.6 1.6 0 0 1 2.5-2l2.5 2.6z')),
  question: S(`${st('M8.5 8.5a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.3-1.5 2.3v.5', 2.8)}<circle cx="12" cy="19" r="1.7" fill="currentColor"/>`),
  wave: S(fl('M7 13V6a1.5 1.5 0 0 1 3 0v5-7.5a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V12v-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-7 7h-1a7 7 0 0 1-5.6-2.8l-3.2-4.3a1.6 1.6 0 0 1 2.5-2z')),
};

// upgrade / gadget → icon
export const UP_IC = { engine: 'engine', tires: 'tyre', tank: 'fuel', bed: 'bed', crane: 'hook', armor: 'shield' };
export const GAD_IC = { cutter: 'saw', snorkel: 'snorkel', plow: 'plow', jammer: 'jammer', scanner: 'scan', lightbar: 'light', net: 'net', trailer: 'trailer' };
export const GATE_IC = { tree: 'tree', bridge: 'bridge', water: 'flood', snow: 'snow', laser: 'jammer', spire: 'spire' };

// item glyphs: a coloured tile with a tiny drawing, so nothing needs a label
const G = {
  scrap: '<path d="M7 16l3-8 4 2 3-3 1 9-6 2z" fill="#fff" opacity=".9"/>',
  wood: '<rect x="5" y="8" width="14" height="3" rx="1.5" fill="#fff" opacity=".9"/><rect x="5" y="13" width="14" height="3" rx="1.5" fill="#fff" opacity=".9"/>',
  wire: '<path d="M6 15c2-6 4 2 6-4s4 2 6-4" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>',
  circuit: '<rect x="7" y="7" width="10" height="10" rx="1.5" fill="none" stroke="#fff" stroke-width="2"/><path d="M10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3" stroke="#fff" stroke-width="1.6"/>',
  battery: '<rect x="5" y="8" width="14" height="10" rx="1.5" fill="#fff" opacity=".9"/><rect x="7" y="6" width="3" height="2" fill="#fff"/><rect x="14" y="6" width="3" height="2" fill="#fff"/>',
  fuel: '<path d="M8 6h6l3 3v9H7V7z" fill="#fff" opacity=".9"/>',
  glass: '<rect x="6" y="5" width="12" height="14" rx="1" fill="#fff" opacity=".55"/><path d="M8 13l5-5M10 16l5-5" stroke="#fff" stroke-width="1.8"/>',
  rubber: '<circle cx="12" cy="12" r="7" fill="none" stroke="#fff" stroke-width="3"/>',
  engine: '<rect x="6" y="8" width="12" height="9" rx="1.5" fill="#fff" opacity=".9"/><rect x="9" y="5" width="6" height="3" fill="#fff"/>',
  aicore: '<circle cx="12" cy="12" r="6" fill="#fff" opacity=".9"/><circle cx="12" cy="12" r="2.4" fill="#ff5a44"/>',
};
export function itemGlyph(id, color) {
  const inner = G[id] || '<rect x="7" y="7" width="10" height="10" rx="2" fill="#fff" opacity=".85"/>';
  return `<svg viewBox="0 0 24 24" class="glyph" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="6" fill="${color}"/>${inner}</svg>`;
}
