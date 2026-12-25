// Builds index.html (one file, nothing loaded from outside) and dist/cli.js.
//   node scripts/build.ts
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url)), at = (p: string) => root + p;
const read = (p: string) => readFileSync(at(p), 'utf8').replace(/\r\n/g, '\n');
const font = (p: string) => `data:font/woff2;base64,${readFileSync(at(`node_modules/@fontsource/${p}`)).toString('base64')}`;

const bundle = async (entry: string, define: Record<string, string> = {}) => {
  const r = await build({ entryPoints: [at(entry)], bundle: true, write: false, format: 'iife', target: 'es2022', minify: true, legalComments: 'none', charset: 'utf8', loader: { '.jpg': 'base64' }, define });
  return r.outputFiles[0].text.trim();
};
const worker = await bundle('src/web/worker.ts');
// A script element ends at the first closing tag, even inside a string.
const js = (await bundle('src/web/main.ts', { WORKER: JSON.stringify(worker) })).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const css = read('src/web/style.css').replace('%CAPRASIMO%', font('caprasimo/files/caprasimo-latin-400-normal.woff2')).replace('%ATKINSON400%', font('atkinson-hyperlegible/files/atkinson-hyperlegible-latin-400-normal.woff2')).replace('%ATKINSON700%', font('atkinson-hyperlegible/files/atkinson-hyperlegible-latin-700-normal.woff2')).replace(/\/\*[\s\S]*?\*\/\n?/g, '');
const hash = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
const csp = `default-src 'none'; script-src ${hash(js)}; style-src ${hash(css)}; img-src blob: data:; font-src data:; worker-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'`;
const page = read('src/web/page.html').replace('%CSP%', () => csp).replace('%CSS%', () => css).replace('%JS%', () => js);
writeFileSync(at('index.html'), page);
console.log(`index.html ${(page.length / 1024).toFixed(0)} KB`);

if (existsSync(at('src/cli/cli.ts'))) {
  mkdirSync(at('dist'), { recursive: true });
  await build({ entryPoints: [at('src/cli/cli.ts')], outfile: at('dist/cli.js'), bundle: true, platform: 'node', format: 'esm', target: 'node20', legalComments: 'inline', charset: 'utf8', banner: { js: '#!/usr/bin/env node\n// unalbum, MIT licence. Contains the JPEG decoder of jpeg-js: Copyright 2011 notmasteryet (Apache License 2.0), Copyright (c) 2014 Eugene Ware (BSD 3-Clause). Full texts: THIRD_PARTY.md' } });
  console.log(`dist/cli.js ${(readFileSync(at('dist/cli.js')).length / 1024).toFixed(0)} KB`);
}
