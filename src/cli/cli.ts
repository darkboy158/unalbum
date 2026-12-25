// unalbum on the command line: the same finding and cutting as the web page.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import decodeJpeg from 'jpeg-js/lib/decoder.js';
import { detect } from '../core/detect.ts';
import { writeJpeg } from '../core/jpeg.ts';
import { parseDate, profileSpace, type PhotoInfo } from '../core/meta.ts';
import { photoName, safe } from '../core/names.ts';
import { readPng, writePng } from '../core/png.ts';
import { readInfo } from '../core/read-info.ts';
import { apply, plan } from '../core/repair.ts';
import { readTiff } from '../core/tiff.ts';
import type { Pixels, Quad } from '../core/types.ts';
import { orient, reduce, safeTrim, trimQuad, warp } from '../core/warp.ts';

const HELP = `unalbum - cuts a scan of several prints into separate, straight photos

  unalbum                               open the web page (nothing leaves this computer)
  unalbum scans/ --out photos/          cut every scan in a folder
  unalbum page1.jpg page2.tif           cut single scans, into ./photos

  --out <folder>     where the photos go (default: photos)
  --png              save PNG instead of JPEG
  --year <date>      1974, 1974-08 or 1974-08-15: used in the names and written into the photos
  --album <name>     used in the names and written into the photos
  --refresh [0-100]  bring faded colours back a little (60 when no number is given)
  --list             only say what is found, save nothing
  --help, --version

Reads JPEG, PNG and TIFF. Existing files are never replaced.
Photos it is not sure about are marked "please check": correct those in the web page.
When a larger area was neither background nor cut out, it says so.`;

const WHY: Record<string, string> = { 'faint-side': 'one side was hard to see', 'maybe-two': 'may be two photos in one', 'odd-shape': 'unusual shape', 'page-or-print': 'may be a part of the page', whole: 'no background found, kept whole' };
const fail = (text: string): never => {
  console.error(text);
  process.exit(2);
};

const argv = process.argv.slice(2);
// --refresh may stand alone.
for (let i = 0; i < argv.length; i++) if (argv[i] === '--refresh' && !/^\d+$/.test(argv[i + 1] ?? '')) argv[i] = '--refresh=60';
let parsed;
try {
  parsed = parseArgs({ args: argv, allowPositionals: true, options: { out: { type: 'string', default: 'photos' }, png: { type: 'boolean' }, year: { type: 'string' }, album: { type: 'string', default: '' }, refresh: { type: 'string' }, list: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean' } } });
} catch (e) {
  fail(`${(e as Error).message}\nTry: unalbum --help`);
}
const { values: opt, positionals } = parsed!;
const home = fileURLToPath(new URL('..', import.meta.url));

if (opt.help) {
  console.log(HELP);
  process.exit(0);
}
if (opt.version) {
  console.log(JSON.parse(readFileSync(join(home, 'package.json'), 'utf8')).version);
  process.exit(0);
}
if (!positionals.length) {
  const page = join(home, 'index.html');
  console.log(`Opening ${page}\nFor the command line version see: unalbum --help`);
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [page]] : process.platform === 'darwin' ? ['open', [page]] : ['xdg-open', [page]];
  spawn(cmd as string, args as string[], { detached: true, stdio: 'ignore' }).on('error', () => console.log('Open this file in your browser.')).unref();
} else await run();

async function read(path: string): Promise<{ image: Pixels; info: Pick<PhotoInfo, 'dpi' | 'icc' | 'srgb' | 'scanned'>; notes: string[] }> {
  const bytes = new Uint8Array(readFileSync(path)), notes: string[] = [], f = await readInfo(bytes);
  let image: Pixels, { dpi, icc, scanned, orientation, depth } = f;
  if (f.kind === 'jpeg') {
    if (f.parts === 4) throw new Error('CMYK pictures are not supported here. Use the web page.');
    image = { width: f.width, height: f.height, channels: 3, data: decodeJpeg(bytes, { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 8192, maxResolutionInMP: 600 }).data };
  } else if (f.kind === 'png') image = await readPng(bytes);
  else if (f.kind === 'tiff') {
    const t = await readTiff(bytes);
    image = t.image;
    ({ dpi, icc, scanned, orientation } = t.info);
    depth = t.depth;
    if (t.pages > 1) notes.push(`only the first of ${t.pages} pages is used`);
  } else throw new Error(f.kind === 'webp' ? 'WebP is read only by the web page.' : 'Not a JPEG, PNG or TIFF picture.');
  if (depth > 8) notes.push(`${depth} bits of colour depth become 8`);
  if (icc && profileSpace(icc) !== 'RGB ') {
    notes.push('its colour profile is not for RGB and is left out');
    icc = null;
  }
  return { image: orient(image, orientation), info: { dpi, icc, srgb: false, scanned }, notes };
}

/** Says where a frame lies, in words and pixels. */
function where(img: Pixels, q: Quad): string {
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), third = (v: number, all: number, names: string[]) => names[Math.min(2, Math.floor((3 * v) / all))];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], row = third((y0 + y1) / 2, img.height, ['top', 'middle', 'bottom']), col = third((x0 + x1) / 2, img.width, ['left', 'centre', 'right']);
  return `${row === 'middle' && col === 'centre' ? 'middle' : `${row} ${col}`}, about ${Math.round(x1 - x0)} x ${Math.round(y1 - y0)} pixels`;
}

async function run(): Promise<void> {
  const date = opt.year ? parseDate(opt.year) : null, album = safe(opt.album!), strength = opt.refresh === undefined ? 0 : Math.min(100, Number(opt.refresh)) / 100;
  if (opt.year && !date) fail(`"${opt.year}" is not a date I understand. Use 1974, 1974-08 or 1974-08-15.`);
  if (Number.isNaN(strength)) fail('--refresh takes a number from 0 to 100.');
  const files = positionals.flatMap((p) => {
    if (!existsSync(p)) return fail(`Not found: ${p}`);
    return statSync(p).isDirectory() ? readdirSync(p).filter((f) => /\.(jpe?g|png|tiff?)$/i.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((f) => join(p, f)) : [p];
  });
  if (!files.length) fail('No JPEG, PNG or TIFF pictures there.');
  const ext = opt.png ? 'png' : 'jpg', given = Boolean(date || album), out = resolve(opt.out!);
  let total = 0, unsure = 0, bad = 0, lost = 0;
  for (const file of files) {
    let scan;
    try {
      scan = await read(file);
    } catch (e) {
      bad++;
      console.log(`${basename(file)}: not read. ${(e as Error).message}`);
      continue;
    }
    const { found, missed } = detect(scan.image);
    console.log(`${basename(file)}: ${found.length} photo${found.length === 1 ? '' : 's'}${scan.info.dpi ? `, ${Math.round(scan.info.dpi)} dpi` : ''}${scan.notes.length ? ` (${scan.notes.join('; ')})` : ''}`);
    for (const [i, { quad, doubts }] of found.entries()) {
      total++;
      if (doubts.length) unsure++;
      const check = doubts.length ? `   please check: ${doubts.map((d) => WHY[d]).join(', ')}` : '';
      if (opt.list) {
        console.log(`  ${i + 1}  corners ${quad.map((p) => p.map((v) => v.toFixed(1)).join(',')).join('  ')}${check}`);
        continue;
      }
      const photo = warp(scan.image, trimQuad(quad, doubts.includes('whole') ? 0 : safeTrim(quad)));
      if (strength) apply(plan(reduce(photo, 900)), strength, photo.data, photo.data);
      const info: PhotoInfo = { ...scan.info, date, album }, bytes = opt.png ? await writePng(photo, info) : writeJpeg(photo, 95, info);
      let name = photoName(date, album, basename(file), given ? total : i + 1, given ? 99 : found.length, ext);
      mkdirSync(out, { recursive: true });
      for (let k = 2; existsSync(join(out, name)); k++) name = name.replace(/( \(\d+\))?(\.\w+)$/, ` (${k})$2`);
      writeFileSync(join(out, name), bytes, { flag: 'wx' });
      console.log(`  ${name}  ${photo.width} x ${photo.height}${check}`);
    }
    if (missed.length) {
      lost++;
      console.log(`  Something on this scan was not cut out. Please check: ${missed.map((q) => where(scan.image, q)).join('; ')}`);
    }
  }
  console.log(`\n${total} photo${total === 1 ? '' : 's'} from ${files.length - bad} scan${files.length - bad === 1 ? '' : 's'}${opt.list ? '' : ` in ${out}`}${unsure ? `. Please check ${unsure}.` : '.'}`);
  if (lost) console.log(`On ${lost} scan${lost === 1 ? '' : 's'} something was not cut out. Open ${lost === 1 ? 'it' : 'them'} in the web page and add the missing photo there: unalbum`);
  process.exitCode = bad ? 1 : 0;
}
