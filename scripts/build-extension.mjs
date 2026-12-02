import { zipSync } from 'fflate';
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile, readdir } from 'node:fs/promises';
const outdir = 'dist/extension';
await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });
await build({
  entryPoints: ['extension/src/background.ts', 'extension/src/bridge.ts', 'extension/src/content.ts', 'extension/src/popup.ts'],
  outdir, bundle: true, format: 'iife', target: 'chrome120', minify: true, legalComments: 'none'
});
for (const name of ['manifest.json', 'popup.html', 'popup.css']) await cp(`extension/${name}`, `${outdir}/${name}`);
const manifest = JSON.parse(await readFile(`${outdir}/manifest.json`, 'utf8'));
console.log(`${manifest.name} ${manifest.version} → ${outdir}`);

const files = {};
for (const name of await readdir(outdir)) files[name] = new Uint8Array(await readFile(`${outdir}/${name}`));
files['README.md'] = new Uint8Array(await readFile('extension/README.md'));
await mkdir('public/downloads', { recursive: true });
await writeFile('public/downloads/pressed-purchase-check.zip', zipSync(files));
console.log('插件安装包 → public/downloads/pressed-purchase-check.zip');
