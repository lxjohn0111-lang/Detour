// Drive the real game in headless Chromium.
// usage: node tools/play.mjs outPrefix "[steps json]" [w h] [query]
// steps: [{key:'KeyW', ms:3000}, {shot:'name'}, {eval:'js'}, {wait:ms}, {press:'KeyE'}]
import pw from '/opt/node22/lib/node_modules/playwright/index.js'; const { chromium } = pw;
const [,, prefix, stepsJson = '[]', w = '1280', h = '720', query = 'q=med'] = process.argv;
const steps = JSON.parse(stepsJson);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const logs = [];
page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
const t0 = Date.now();
await page.goto((process.env.BASE || 'http://127.0.0.1:5173/') + '?' + query);
try { await page.waitForFunction(() => window.__game && window.__game.last > 0, null, { timeout: 240000 }); } catch (e) { logs.push('TIMEOUT waiting for game start'); }
console.log('boot ms', Date.now() - t0);
await page.waitForTimeout(1500);
let n = 0;
for (const s of steps) {
  if (s.key) { await page.keyboard.down(s.key); await page.waitForTimeout(s.ms || 1000); await page.keyboard.up(s.key); }
  if (s.keys) { for (const k of s.keys) await page.keyboard.down(k); await page.waitForTimeout(s.ms || 1000); for (const k of s.keys) await page.keyboard.up(k); }
  if (s.press) { await page.keyboard.press(s.press); }
  if (s.wait) await page.waitForTimeout(s.wait);
  if (s.eval) { try { const r = await page.evaluate(s.eval); console.log('eval:', JSON.stringify(r)); } catch (e) { console.log('eval error', e.message); } }
  if (s.shot) { await page.screenshot({ path: `${prefix}_${String(n++).padStart(2, '0')}_${s.shot}.png` }); }
}
console.log(logs.filter((l) => !l.includes('GPU stall') && !l.includes('[vite]')).slice(-60).join('\n'));
await browser.close();
