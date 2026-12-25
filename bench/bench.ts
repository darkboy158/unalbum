// Runs the detector over a set of generated scans and prints what was found and what was missed.
//   node bench/bench.ts            the tuning set
//   node bench/bench.ts heldout    the held-out set
//   add --jpeg=75                  save every scan as a JPEG of that quality first, as most scanners do
import { Worker } from 'node:worker_threads';
import { heldoutSet, tuneSet } from './sets.ts';
import { at, GOOD, type Match } from './score.ts';
import type { Found } from '../src/core/detect.ts';
import type { ScanSpec } from '../src/gen/scan.ts';

const args = process.argv.slice(2), jpeg = Number(args.find((a) => a.startsWith('--jpeg='))?.slice(7) ?? 0), held = args.includes('heldout'), only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',');
let specs = held ? heldoutSet() : tuneSet();
if (only) specs = specs.filter((s) => only.some((o) => s.name.startsWith(o)));

interface Result { name: string; ms: number; matches: Match[]; extra: Found[]; found: Found[] }
const results: Result[] = [];
await new Promise<void>((done) => {
  const queue: ScanSpec[] = specs.slice();
  const cache = new URL('../.work/cache/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  for (let i = 0; i < 6; i++) {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { workerData: { cache, jpeg } });
    const next = () => {
      const s = queue.shift();
      if (s) w.postMessage(s);
      else void w.terminate();
    };
    w.on('message', (r: Result) => {
      results.push(r);
      if (results.length === specs.length) done();
      next();
    });
    w.on('error', (e) => {
      console.error(e);
      process.exit(1);
    });
    next();
  }
});

const order = new Map(specs.map((s, i) => [s.name, i]));
results.sort((a, b) => order.get(a.name)! - order.get(b.name)!);
const all = results.flatMap((r) => r.matches), good = all.filter((m) => m.iou >= GOOD), extra = results.flatMap((r) => r.extra);
const families = new Map<string, Result[]>();
for (const r of results) {
  const f = r.name.replace(/-\d+$/, '');
  families.set(f, [...(families.get(f) ?? []), r]);
}
console.log(`${held ? 'Held-out' : 'Tuning'} set: ${specs.length} scans, ${all.length} prints${jpeg ? `, saved as JPEG quality ${jpeg} first` : ''}\n`);
console.log('scans                 found   extra   corner error px (median / worst)');
for (const [f, rs] of families) {
  const ms = rs.flatMap((r) => r.matches), g = ms.filter((m) => m.iou >= GOOD), c = g.flatMap((m) => m.corners);
  console.log(`${f.padEnd(20)} ${String(g.length).padStart(3)}/${String(ms.length).padEnd(3)} ${String(rs.reduce((s, r) => s + r.extra.length, 0)).padStart(5)}   ${at(c, 0.5).toFixed(2).padStart(8)} / ${at(c, 1).toFixed(1)}`);
}
const corners = good.flatMap((m) => m.corners), angles = good.map((m) => m.angle);
const bad = all.filter((m) => m.iou < GOOD), shown = bad.filter((m) => m.found);
console.log(`\nPrints cut out well (overlap at least ${GOOD * 100}%): ${good.length} of ${all.length} (${((100 * good.length) / all.length).toFixed(1)}%)`);
console.log(`Not found at all: ${bad.length - shown.length}.  Found but cut wrongly: ${shown.length}, of which marked "please check": ${shown.filter((m) => m.found!.doubts.length).length}`);
console.log(`Wrong extra prints: ${extra.length}, of which marked "please check": ${extra.filter((f) => f.doubts.length).length}`);
console.log(`Good cuts marked "please check" without need: ${good.filter((m) => m.found!.doubts.length).length}`);
console.log(`Corner error, scan pixels: median ${at(corners, 0.5).toFixed(2)}, 95% below ${at(corners, 0.95).toFixed(2)}, worst ${at(corners, 1).toFixed(1)}`);
console.log(`Angle error, degrees: median ${at(angles, 0.5).toFixed(3)}, 95% below ${at(angles, 0.95).toFixed(3)}, worst ${at(angles, 1).toFixed(2)}`);
console.log(`Time to find the prints on one scan: median ${at(results.map((r) => r.ms), 0.5).toFixed(0)} ms, worst ${at(results.map((r) => r.ms), 1).toFixed(0)} ms (6 at once)`);
const failures = results.flatMap((r) => [
  ...r.matches.filter((m) => m.iou < GOOD).map((m) => `${r.name}: ${m.found ? `cut wrongly, overlap ${(m.iou * 100).toFixed(0)}%${m.found.doubts.length ? `, marked (${m.found.doubts})` : ''}` : 'not found'} at ${m.truth[0].map(Math.round)}`),
  ...r.extra.map((f) => `${r.name}: extra at ${f.quad[0].map(Math.round)} score ${f.score.toFixed(2)}${f.doubts.length ? `, marked (${f.doubts})` : ''}`),
]);
if (failures.length) console.log(`\nMisses:\n${failures.map((f) => `  ${f}`).join('\n')}`);
process.exit(0);
