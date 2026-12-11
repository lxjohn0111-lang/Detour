import pw from '/opt/node22/lib/node_modules/playwright/index.js'; const { chromium } = pw;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
page.on('console', (m) => console.log(m.text()));
await page.goto('http://127.0.0.1:5173/viewer.html?m=truck&a=-2.3&e=0.35&d=0.9&q=med');
await page.waitForFunction(() => window.__ready === true);
await page.evaluate(async () => {
  const THREE = await import('three');
}).catch(e => console.log('import fail', e.message));
const r = await page.evaluate(() => {
  const { scene } = window.__dbg;
  const THREE = window.__THREE;
  const out = [];
  scene.traverse(o => { if (o.isMesh && o.geometry.type === 'PlaneGeometry' && o.receiveShadow) { o.material = window.__painted({ vertexColors: false, color: '#c9a27a', wrap: 0, grunge: 0 }); out.push('swapped'); } });
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial({ color: 0xff0000 }));
  box.position.set(4, 1, 0); box.castShadow = true; scene.add(box);
  window.__rerender();
  return out;
});
console.log(r);
await page.screenshot({ path: '/tmp/claude-0/s/141894768859/scratchpad/shadow.png' });
await browser.close();
