import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pixels, Quad } from '../src/core/types.ts';
import { orient, reduce, safeTrim, trimQuad, warp } from '../src/core/warp.ts';
import { drawScan } from '../src/gen/scan.ts';
import { differ, fourPrints, picture } from './helpers.ts';

test('a straight cut on whole pixels gives back the very same pixels', () => {
  const img = picture('garden', 200, 150), cut = warp(img, [[20, 10], [120, 10], [120, 90], [20, 90]]);
  assert.deepEqual([cut.width, cut.height], [100, 80]);
  for (let y = 0; y < 80; y++) assert.deepEqual([...cut.data.subarray(y * 300, y * 300 + 300)], [...img.data.subarray(((y + 10) * 200 + 20) * 3, ((y + 10) * 200 + 120) * 3)]);
});

test('a crooked print comes out like the picture that was put in', () => {
  const spec = fourPrints('white', { noise: 0, uneven: 0, dust: 0, shadow: undefined });
  const s = drawScan(spec), scan: Pixels = { width: s.width, height: s.height, channels: 3, data: s.rgb };
  spec.prints.forEach((p, i) => {
    if (p.border) return;
    const cut = warp(scan, s.truth[i]), was = picture(p.picture, p.w, p.h, p.seed);
    assert.deepEqual([cut.width, cut.height], [p.w, p.h]);
    // Compare the inside: the outermost pixels are mixed with the background in every scanner.
    const inner = (img: Pixels) => reduce({ ...img, data: img.data }, 60).data;
    assert.ok(differ(inner(cut), inner(was)).rms < 6, `${p.picture}: ${differ(inner(cut), inner(was)).rms.toFixed(1)}`);
  });
});

test('turning goes clockwise, one quarter at a time', () => {
  // Four colours in the four corners.
  const img: Pixels = { width: 2, height: 2, channels: 3, data: Uint8Array.of(255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 0) };
  const q: Quad = [[0, 0], [2, 0], [2, 2], [0, 2]], first = (turns: number) => [...warp(img, q, turns).data.subarray(0, 3)];
  assert.deepEqual(first(0), [255, 0, 0]);
  assert.deepEqual(first(1), [0, 0, 255], 'after one turn the lower left corner is at the top left');
  assert.deepEqual(first(2), [255, 255, 0]);
  assert.deepEqual(first(3), [0, 255, 0]);
});

test('the safety trim is small and never turns the shape inside out', () => {
  const q: Quad = [[10, 10], [1210, 40], [1190, 860], [0, 840]], t = trimQuad(q, safeTrim(q));
  assert.ok(safeTrim(q) > 1 && safeTrim(q) < 2);
  for (let i = 0; i < 4; i++) assert.ok(Math.hypot(t[i][0] - q[i][0], t[i][1] - q[i][1]) < 4);
  assert.deepEqual(trimQuad([[0, 0], [3, 0], [3, 3], [0, 3]], 5), [[0, 0], [3, 0], [3, 3], [0, 3]]);
});

test('the eight EXIF orientations', () => {
  // 3 x 2 picture with the values 1..6. Expected results are from the EXIF table of row and column positions.
  const v = (img: Pixels) => Array.from({ length: img.width * img.height }, (_, i) => img.data[i * 3]).join('');
  const img: Pixels = { width: 3, height: 2, channels: 3, data: Uint8Array.from([1, 2, 3, 4, 5, 6].flatMap((n) => [n, n, n])) };
  const want: Record<number, [number, string]> = { 1: [3, '123456'], 2: [3, '321654'], 3: [3, '654321'], 4: [3, '456123'], 5: [2, '142536'], 6: [2, '415263'], 7: [2, '635241'], 8: [2, '362514'] };
  for (const [o, [w, s]] of Object.entries(want)) {
    const r = orient(img, Number(o));
    assert.equal(r.width, w, `width for ${o}`);
    assert.equal(v(r), s, `orientation ${o}`);
  }
});
