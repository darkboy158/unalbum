// Runs the detector over a set of generated scans and prints what was found and what was missed.
//   node bench/bench.ts            the working set
//   node bench/bench.ts heldout    the held-out set
//   node bench/bench.ts touch      prints that touch each other, the set used while that part was written
//   node bench/bench.ts touch-heldout   the same with other seeds, sizes and materials, not looked at before
//   add --jpeg=75                  save every scan as a JPEG of that quality first, as most scanners do
import { Worker } from 'node:worker_threads';
import { heldoutSet, touchHeldoutSet, touchSet, tuneSet } from './sets.ts';
import { area, overlap } from '../src/core/geometry.ts';
import type { Quad } from '../src/core/types.ts';
import { at, GOOD, type Match } from './score.ts';
import type { Found } from '../src/core/detect.ts';
import type { ScanSpec } from '../src/gen/scan.ts';

const args = process.argv.slice(2), jpeg = Number(args.find((a) => a.startsWith('--jpeg='))?.slice(7) ?? 0), only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const sets = { tune: ['Working set', tuneSet], heldout: ['Held-out set', heldoutSet], touch: ['Touching prints, working set', touchSet], 'touch-heldout': ['Touching prints, held-out set', touchHeldoutSet] } as const;
const [title, make] = sets[(args.find((a) => a in sets) ?? 'tune') as keyof typeof sets];
let specs = make();
if (only) specs = specs.filter((s) => only.some((o) => s.name.startsWith(o)));

interface Result { name: string; ms: number; matches: Match[]; extra: Found[]; found: Found[]; missed: Quad[]; seen: boolean[] }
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
console.log(`${title}: ${specs.length} scans, ${all.length} prints${jpeg ? `, saved as JPEG quality ${jpeg} first` : ''}\n`);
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
// A print has vanished when no cut holds at least half of it and no warning lies on it.
const warned = (r: Result, m: Match) => r.missed.some((q) => overlap(q, m.truth) > 0.3 * Math.abs(area(m.truth)));
const lost = results.flatMap((r) => r.matches.filter((m) => m.iou < GOOD).map((m) => ({ r, m })));
const flagged = results.filter((r) => r.missed.length), clean = results.filter((r) => r.matches.every((m) => m.iou >= GOOD));
const holds = (m: Match) => (f: Found) => overlap(f.quad, m.truth) > 0.5 * Math.abs(area(m.truth));
const told = lost.filter(({ r, m }) => warned(r, m) || r.found.filter(holds(m)).some((f) => f.doubts.length)), vanished = lost.filter(({ r, m }) => !warned(r, m) && !r.found.some(holds(m)));
console.log(`Warning "something was not cut out": on ${flagged.length} of ${specs.length} scans. Scans with every print cut well: ${clean.length}, warning there: ${clean.filter((r) => r.missed.length).length}`);
console.log(`Prints not cut well: ${lost.length}. The person is told about ${told.length} of them (${lost.filter(({ r, m }) => warned(r, m)).length} by the warning)`);
console.log(`Prints that vanished without a word: ${vanished.length}`);
const seen = results.flatMap((r) => r.seen.map((ok) => ({ name: r.name, ok })));
console.log(`If one of the well cut prints had been lost, the warning would have pointed to it: ${seen.filter((s) => s.ok).length} of ${seen.length}`);
const blind = new Map<string, number>();
for (const s of seen) if (!s.ok) blind.set(s.name, (blind.get(s.name) ?? 0) + 1);
if (blind.size) console.log(`  not in: ${[...blind].map(([n, c]) => `${n} (${c})`).join(', ')}`);
const failures = results.flatMap((r) => [
  ...r.matches.filter((m) => m.iou < GOOD).map((m) => `${r.name}: ${m.found ? `cut wrongly, overlap ${(m.iou * 100).toFixed(0)}%${m.found.doubts.length ? `, marked (${m.found.doubts})` : ''}` : 'not found'}${warned(r, m) ? ', warned' : ''} at ${m.truth[0].map(Math.round)}`),
  ...r.missed.map((q) => `${r.name}: warning at ${q[0].map(Math.round)}, ${Math.round(Math.abs(area(q)) / 1000)}k pixels`),
  ...r.extra.map((f) => `${r.name}: extra at ${f.quad[0].map(Math.round)} score ${f.score.toFixed(2)}${f.doubts.length ? `, marked (${f.doubts})` : ''}`),
]);
if (failures.length) console.log(`\nMisses and warnings:\n${failures.map((f) => `  ${f}`).join('\n')}`);
process.exit(0);
