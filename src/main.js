// Boot: CrazyGames SDK → loading screen → straight into gameplay.
import { SDK } from './game/sdk.js';
import { Game } from './game/game.js';

const bar = document.getElementById('lbar');
const msg = document.getElementById('lmsg');
const loader = document.getElementById('loader');
let shown = 0;
const progress = (p, text) => {
  shown = Math.max(shown, p);
  bar.style.width = `${Math.round(shown * 100)}%`;
  if (text) msg.textContent = text;
};

// Browser defaults that fight the game inside the CrazyGames frame: page scroll
// on wheel (panels keep theirs) and the right-click menu.
addEventListener('wheel', (e) => { if (!(e.target instanceof Element && e.target.closest('#pbody'))) e.preventDefault(); }, { passive: false });
addEventListener('contextmenu', (e) => e.preventDefault());

async function boot() {
  const sdk = new SDK();
  progress(0.01, 'Connecting…');
  await sdk.init();
  sdk.loadingStart();
  const game = new Game(sdk);
  window.__game = game;
  try {
    await game.boot(progress);
  } catch (e) {
    console.error(e);
    msg.textContent = 'Something went wrong while loading. Please reload the page.';
    return;
  }
  loader.classList.add('done');
  setTimeout(() => loader.remove(), 900);
  game.start();
}

boot();
