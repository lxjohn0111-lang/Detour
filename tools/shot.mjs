// usage: node tools/shot.mjs "<url path+query>" out.png [w h]
import pw from '/opt/node22/lib/node_modules/playwright/index.js'; const { chromium } = pw;
const [,, path, out, w = '1280', h = '720'] = process.argv;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const logs = [];
page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message));
await page.goto('http://127.0.0.1:5173/' + path);
try { await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 }); } catch (e) { logs.push('TIMEOUT'); }
await page.waitForTimeout(500);
await page.screenshot({ path: out });
console.log(logs.filter(l => !l.includes("GPU stall") && !l.includes("toNonIndexed") && !l.includes("vite")).slice(-40).join("\n"));
await browser.close();
