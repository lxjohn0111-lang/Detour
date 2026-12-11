// usage: node tools/multishot.mjs outprefix "at|a|e|d|time" ...
import pw from '/opt/node22/lib/node_modules/playwright/index.js'; const { chromium } = pw;
const [,, prefix, ...views] = process.argv;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const logs = [];
page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message));
await page.goto('http://127.0.0.1:5173/worldview.html?q=' + (process.env.Q || 'high'));
await page.waitForFunction(() => window.__ready === true, null, { timeout: 180000 });
let i = 0;
for (const v of views) {
  const [at, a, e, d, time] = v.split('|');
  await page.evaluate(([at, a, e, d, time]) => window.__view(at, +a || 0.8, +e || 0.5, +d || 40, +time || 30), [at, a, e, d, time]);
  await page.screenshot({ path: `${prefix}${i++}.png` });
}
console.log(logs.filter(l => !l.includes("GPU stall") && !l.includes("vite") && !l.includes('progress')).slice(-20).join("\n"));
await browser.close();
