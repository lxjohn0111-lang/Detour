// usage: node tools/evalpage.mjs "<path>" "<js expression returning JSON-able>"
import pw from '/opt/node22/lib/node_modules/playwright/index.js'; const { chromium } = pw;
const [,, path, expr] = process.argv;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const logs = [];
page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message));
await page.goto('http://127.0.0.1:5173/' + path);
try { await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 }); } catch (e) { logs.push('TIMEOUT'); }
const r = await page.evaluate(expr);
console.log(logs.filter(l => !l.includes("GPU stall") && !l.includes("vite") && !l.includes('progress')).slice(-20).join("\n"));
console.log(JSON.stringify(r, null, 1));
await browser.close();
