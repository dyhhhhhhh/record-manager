import { zipSync } from 'fflate';
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile, readdir } from 'node:fs/promises';
const store = process.argv.includes('--store');
const outdir = store ? 'dist/extension-store' : 'dist/extension';
await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });
await build({
  entryPoints: ['background', 'bridge', 'content', 'popup', 'demo'].map((name) => `extension/src/${name}.ts`),
  outdir, bundle: true, format: 'iife', target: 'chrome120', minify: true, legalComments: 'none',
  define: { 'process.env.PRESSED_STORE_BUILD': JSON.stringify(store ? '1' : '0') }
});
const manifest = JSON.parse(await readFile('extension/manifest.json', 'utf8'));
if (store) {
  manifest.host_permissions = manifest.host_permissions.filter((url) => !url.startsWith('http://localhost'));
  for (const script of manifest.content_scripts) script.matches = script.matches.filter((url) => !url.startsWith('http://localhost'));
}
await writeFile(`${outdir}/manifest.json`, JSON.stringify(manifest, null, 2));
for (const name of ['popup.css', 'demo.html', 'demo.css']) await cp(`extension/${name}`, `${outdir}/${name}`);
let popup = await readFile('extension/popup.html', 'utf8');
if (store) popup = popup.replace(/<option value="http:\/\/localhost:3000">.*?<\/option>/, '');
await writeFile(`${outdir}/popup.html`, popup);
await mkdir(`${outdir}/icons`, { recursive: true });
for (const size of [16, 32, 48, 128]) await cp(`extension/icons/icon-${size}.png`, `${outdir}/icons/icon-${size}.png`);
const files = {};
for (const name of await readdir(outdir, { recursive: true })) {
  if (!name.endsWith('.js') && !name.endsWith('.html') && !name.endsWith('.css') && !name.endsWith('.json') && !name.endsWith('.png')) continue;
  files[name] = new Uint8Array(await readFile(`${outdir}/${name}`));
}
await mkdir('public/downloads', { recursive: true });
const zip = store ? `dist/pressed-chrome-store-${manifest.version}.zip` : 'public/downloads/pressed-purchase-check.zip';
await writeFile(zip, zipSync(files));
console.log(`${manifest.name} ${manifest.version} → ${outdir}\nZIP → ${zip}`);
