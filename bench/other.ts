// Two smaller measurements for the README.
//   node bench/other.ts
// 1. Pictures that hold one photo and nothing else, as if somebody had cut them before. The right answer is: keep all of it.
// 2. Colour repair: how far a faded print is from the unfaded one, before and after.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { detect } from '../src/core/detect.ts';
import { apply, plan } from '../src/core/repair.ts';
import type { Pixels } from '../src/core/types.ts';
import { drawPicture, PICTURES, type Look, type PictureName } from '../src/gen/pictures.ts';

const names = Object.keys(PICTURES) as PictureName[];
const draw = (name: PictureName, w: number, h: number, seed: number, look: Look = 'colour'): Pixels => ({ width: w, height: h, channels: 3, data: Uint8Array.from(drawPicture(name, w, h, seed, look, 0.7).px, (v) => Math.max(0, Math.min(255, Math.round(v * 255)))) });

if (!isMainThread) {
  parentPort!.on('message', (name: PictureName) => {
    let kept = 0, all = 0;
    for (const look of ['colour', 'faded', 'bw', 'sepia'] as const) for (const seed of [21, 22, 23]) {
      const f = detect(draw(name, 900, 600, seed, look)).found;
      all++;
      if (f.length === 1 && f[0].doubts.includes('whole')) kept++;
    }
    parentPort!.postMessage({ name, kept, all });
  });
} else {
  console.log('Single photos without any background, kept whole:');
  const queue = names.slice(), rows: { name: string; kept: number; all: number }[] = [];
  await Promise.all(Array.from({ length: 6 }, () => new Promise<void>((done) => {
    const w = new Worker(new URL(import.meta.url)), next = () => {
      const n = queue.shift();
      if (n) w.postMessage(n);
      else void w.terminate().then(() => done());
    };
    w.on('message', (r) => {
      rows.push(r);
      next();
    });
    next();
  })));
  for (const n of names) {
    const r = rows.find((x) => x.name === n)!;
    console.log(`  ${n.padEnd(10)} ${r.kept} of ${r.all}`);
  }
  console.log(`  all        ${rows.reduce((s, r) => s + r.kept, 0)} of ${rows.reduce((s, r) => s + r.all, 0)}`);

  const far = (a: ArrayLike<number>, b: ArrayLike<number>) => {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2;
    return Math.sqrt(s / a.length);
  };
  const mend = (img: Pixels) => {
    const out = new Uint8ClampedArray(img.data.length);
    apply(plan(img), 0.6, img.data, out);
    return out;
  };
  console.log('\nColour repair at the usual strength. Mean difference per colour value (0 to 255):');
  console.log('  picture    faded, before   faded, after   fresh, changed by');
  const sum = [0, 0, 0];
  for (const n of names) {
    const fresh = draw(n, 300, 200, 5), faded = draw(n, 300, 200, 5, 'faded'), v = [far(faded.data, fresh.data), far(mend(faded), fresh.data), far(mend(fresh), fresh.data)];
    v.forEach((x, i) => (sum[i] += x / names.length));
    console.log(`  ${n.padEnd(10)} ${v.map((x) => x.toFixed(1).padStart(13)).join('  ')}`);
  }
  console.log(`  ${'mean'.padEnd(10)} ${sum.map((x) => x.toFixed(1).padStart(13)).join('  ')}`);
}
