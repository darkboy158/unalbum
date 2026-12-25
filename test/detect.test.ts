import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare } from '../bench/score.ts';
import { detect } from '../src/core/detect.ts';
import { drawScan, type ScanSpec } from '../src/gen/scan.ts';
import type { Pixels } from '../src/core/types.ts';
import { fourPrints, picture } from './helpers.ts';

const run = (spec: ScanSpec) => {
  const s = drawScan(spec), found = detect({ width: s.width, height: s.height, channels: 3, data: s.rgb });
  return { found, ...compare(s.truth, found) };
};

for (const ground of ['white', 'black', 'card', 'page', 'cloth'] as const) test(`four prints on ${ground}: all found, corners within 8 pixels, nothing extra`, () => {
  const { matches, extra } = run(fourPrints(ground, ground === 'card' ? { colour: [0.2, 0.35, 0.6] } : {}));
  assert.equal(extra.length, 0);
  for (const m of matches) {
    assert.ok(m.found, 'a print was missed');
    assert.ok(Math.max(...m.corners) < 8, `corner off by ${Math.max(...m.corners).toFixed(1)}`);
    assert.ok(m.angle < 1, `turned by ${m.angle.toFixed(2)} degrees`);
  }
});

test('a window inside a photo is not cut out', () => {
  const { found } = run({ ...fourPrints('white'), prints: [{ picture: 'room', seed: 8, cx: 500, cy: 500, w: 760, h: 540, angle: 3 }] });
  assert.equal(found.length, 1);
});

test('prints pushed into the corners of the glass are found up to the edge', () => {
  const { matches, extra } = run({ ...fourPrints('white'), prints: [
    { picture: 'car', seed: 2, cx: 230, cy: 160, w: 460, h: 320, angle: 0 },
    { picture: 'hills', seed: 3, cx: 770, cy: 1130, w: 460, h: 340, angle: 0 },
  ] });
  assert.equal(extra.length, 0);
  for (const m of matches) assert.ok(m.found && Math.max(...m.corners) < 6);
});

const flat = (w: number, h: number, v: number, noise = 0): Pixels => {
  let s = 7;
  const data = Uint8Array.from({ length: w * h * 3 }, () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return v + ((s >> 16) % (noise + 1));
  });
  return { width: w, height: h, channels: 3, data };
};
test('nothing is found where there is nothing', () => {
  for (const img of [flat(700, 900, 250), flat(700, 900, 240, 8), flat(700, 900, 2), flat(1, 1, 90), flat(900, 2, 200)]) assert.deepEqual(detect(img), []);
});

test('a photo that was cut out before is kept whole and marked', () => {
  for (const name of ['hills', 'sunset', 'street', 'garden', 'lake'] as const) {
    const found = detect(picture(name, 900, 600));
    assert.equal(found.length, 1, name);
    assert.deepEqual(found[0].doubts, ['whole'], name);
    assert.deepEqual(found[0].quad, [[0, 0], [900, 0], [900, 600], [0, 600]]);
  }
});

test('two prints glued side by side are marked for checking or split', () => {
  // No gap at all: nobody can be sure here, so an unmarked single cut would be wrong.
  const { found } = run({ ...fourPrints('white'), prints: [
    { picture: 'car', seed: 2, cx: 260, cy: 300, w: 400, h: 280, angle: 0 },
    { picture: 'hills', seed: 3, cx: 660, cy: 300, w: 400, h: 280, angle: 0 },
  ] });
  assert.ok(found.length === 2 || found.some((f) => f.doubts.length > 0), JSON.stringify(found));
});
