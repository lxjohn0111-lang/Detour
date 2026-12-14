// Build the CrazyGames upload: ONE self-contained index.html (game code,
// three.js, CSS and both fonts inlined) zipped on its own.
// The only external request is the CrazyGames SDK script, which the platform
// requires to be loaded from its own CDN.
//   node tools/build-crazygames.mjs   →  crazygames/dustline-crazygames.zip (index.html also left in dist/_cg_zip for testing)
import { build } from 'vite';
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = join(root, 'dist', '_cg_build');
const out = join(root, 'crazygames');

await build({
  root,
  base: './',
  logLevel: 'warn',
  publicDir: false,
  build: {
    outDir: tmp,
    emptyOutDir: true,
    target: 'es2020',
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 4000,
    rollupOptions: { input: join(root, 'index.html'), output: { codeSplitting: false } },
  },
});

let html = readFileSync(join(tmp, 'index.html'), 'utf8');
const assets = join(tmp, 'assets');
const files = readdirSync(assets);
const jsFile = files.find((f) => f.endsWith('.js'));
const cssFile = files.find((f) => f.endsWith('.css'));
if (!jsFile || !cssFile || files.length !== 2) throw new Error(`unexpected build output: ${files.join(', ')}`);

// fonts → data URIs
let css = readFileSync(join(assets, cssFile), 'utf8');
css = css.replace(/url\((['"]?)[^'")]*?fonts\/([\w.-]+\.woff2)\1\)/g, (m, q, name) => {
  const b64 = readFileSync(join(root, 'public', 'fonts', name)).toString('base64');
  return `url(data:font/woff2;base64,${b64})`;
});
if (/url\([^)]*\.woff2/.test(css.replace(/url\(data:[^)]*\)/g, ''))) throw new Error('a font was not inlined');

const js = readFileSync(join(assets, jsFile), 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

html = html
  .replace(/\s*<link rel="preload"[^>]*fonts[^>]*>/, '')
  .replace(/<link rel="stylesheet"[^>]*href="\.\/assets\/[^"]+\.css"[^>]*>/, () => `<style>\n${css}\n</style>`)
  .replace(/<script type="module"[^>]*src="\.\/assets\/[^"]+\.js"[^>]*><\/script>/, () => `<script type="module">\n${js}\n</script>`);
if (/\.\/assets\//.test(html)) throw new Error('an asset reference is left in index.html');

// the zip holds index.html at its root and nothing else
const stage = join(root, 'dist', '_cg_zip');
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
writeFileSync(join(stage, 'index.html'), html);
mkdirSync(out, { recursive: true });
const zip = join(out, 'dustline-crazygames.zip');
if (existsSync(zip)) rmSync(zip);
execFileSync('zip', ['-9', '-X', '-j', zip, join(stage, 'index.html')]);
rmSync(tmp, { recursive: true, force: true });
console.log(`index.html ${(html.length / 1024).toFixed(0)} KB → ${zip}`);
