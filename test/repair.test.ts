import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, curves, paperBorder, plan } from '../src/core/repair.ts';
import type { Pixels } from '../src/core/types.ts';
import { PICTURES } from '../src/gen/pictures.ts';
import { differ, picture } from './helpers.ts';

const mend = (img: Pixels, strength = 0.6) => {
  const p = plan(img), data = new Uint8ClampedArray(img.data.length);
  apply(p, strength, img.data, data);
  return { plan: p, data };
};
const names = Object.keys(PICTURES);

test('a faded print comes closer to the unfaded one, at the usual strength', () => {
  const better = names.map((n) => {
    const fresh = picture(n, 240, 160), faded = picture(n, 240, 160, 5, 'faded', 0.7);
    return { n, before: differ(faded.data, fresh.data).rms, after: differ(mend(faded).data, fresh.data).rms };
  });
  for (const b of better) assert.ok(b.after < b.before, `${b.n}: ${b.before.toFixed(1)} became ${b.after.toFixed(1)}`);
  const mean = (k: 'before' | 'after') => better.reduce((s, b) => s + b[k], 0) / better.length;
  assert.ok(mean('after') < mean('before') * 0.55, `mean ${mean('before').toFixed(1)} became ${mean('after').toFixed(1)}`);
});

test('photos with deep blacks are hardly touched, also when they are warm', () => {
  for (const n of ['night', 'sunset', 'cake', 'garden', 'car']) {
    const fresh = picture(n, 240, 160);
    assert.ok(differ(mend(fresh).data, fresh.data).rms < 2, `${n} changed by ${differ(mend(fresh).data, fresh.data).rms.toFixed(1)}`);
  }
});

test('brown and grey prints keep their tint', () => {
  for (const look of ['sepia', 'bw'] as const) for (const n of ['hills', 'family', 'street']) {
    const img = picture(n, 240, 160, 5, look), { plan: p, data } = mend(img, 1);
    assert.equal(p.kind, 'tone');
    const tint = (d: ArrayLike<number>) => {
      let r = 0, b = 0;
      for (let i = 0; i < d.length; i += 3) {
        r += d[i];
        b += d[i + 2];
      }
      return (r - b) / (d.length / 3);
    };
    assert.ok(Math.abs(tint(data) - tint(img.data)) < 12, `${look} ${n}: ${tint(img.data).toFixed(1)} became ${tint(data).toFixed(1)}`);
  }
});

test('it only moves tones: curves never go down, strength 0 changes nothing, and nothing is invented', () => {
  for (const n of names) {
    const img = picture(n, 120, 80, 5, 'faded'), p = plan(img);
    for (const c of curves(p, 1)) for (let v = 1; v < 256; v++) assert.ok(c[v] >= c[v - 1]);
    assert.ok(differ(mend(img, 0).data, img.data).max <= 1);
  }
  // Two pixels with the same colour stay the same colour, wherever they are.
  const img = picture('street', 160, 100, 5, 'faded'), out = mend(img, 1).data, seen = new Map<string, string>();
  for (let i = 0; i < out.length; i += 3) {
    const k = img.data.subarray(i, i + 3).join(), v = out.subarray(i, i + 3).join();
    assert.equal(seen.get(k) ?? v, v);
    seen.set(k, v);
  }
});

test('a paper border is seen, a bright sky is not taken for one', () => {
  const img = picture('garden', 300, 200), b = 16;
  for (let y = 0; y < 200; y++) for (let x = 0; x < 300; x++) if (x < b || y < b || x >= 300 - b || y >= 200 - b) img.data.set([236, 230, 214], (y * 300 + x) * 3);
  const w = paperBorder(img);
  assert.ok(w >= b - 1 && w <= b + 4, `border ${w}`);
  assert.equal(paperBorder(picture('snow', 300, 200)), 0);
  assert.equal(paperBorder(picture('hills', 300, 200)), 0);
});
