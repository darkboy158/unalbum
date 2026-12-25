import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare } from '../bench/score.ts';
import { atLid, touching } from '../bench/sets.ts';
import { examine, detect } from '../src/core/detect.ts';
import { area, overlap } from '../src/core/geometry.ts';
import { drawScan, type ScanSpec } from '../src/gen/scan.ts';
import type { Pixels } from '../src/core/types.ts';
import { fourPrints, oval, picture } from './helpers.ts';

const run = (spec: ScanSpec) => {
  const s = drawScan(spec), { found, missed } = detect({ width: s.width, height: s.height, channels: 3, data: s.rgb });
  return { found, missed, ...compare(s.truth, found) };
};

for (const ground of ['white', 'black', 'card', 'page', 'cloth'] as const) test(`four prints on ${ground}: all found, corners within 8 pixels, nothing extra, no warning`, () => {
  const { matches, extra, missed } = run(fourPrints(ground, ground === 'card' ? { colour: [0.2, 0.35, 0.6] } : {}));
  assert.equal(extra.length, 0);
  assert.deepEqual(missed, []);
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
  for (const img of [flat(700, 900, 250), flat(700, 900, 240, 8), flat(700, 900, 2), flat(1, 1, 90), flat(900, 2, 200)]) assert.deepEqual(detect(img), { found: [], missed: [] });
});

test('a photo that was cut out before is kept whole and marked', () => {
  for (const name of ['hills', 'sunset', 'street', 'garden', 'lake'] as const) {
    const { found, missed } = detect(picture(name, 900, 600));
    assert.equal(missed.length, 0, name);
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

const shadow = { dx: 3, dy: 4, blur: 5, dark: 0.35 };
for (const [name, spec] of [
  ['on black', touching('t1', 501, 'black', { deep: 2, turn: 8, others: 2 }, { dust: 30 })],
  ['on black, one over the side of the scan', touching('t2', 502, 'black', { deep: 2, turn: 9, others: 3, over: true, size: [0.32, 0.4] })],
  ['on white with a shadow', touching('t3', 503, 'white', { deep: 3, turn: 7, others: 2 }, { shadow })],
  ['on card', touching('t4', 504, 'card', { deep: 2, turn: 6, others: 2 }, { shadow })],
  ['with nothing else on the scan', touching('t5', 505, 'grey', { deep: 2, turn: 7, others: 0 }, { shadow })],
] as const) test(`two prints that touch at a corner, ${name}: both are cut out`, () => {
  const { matches, extra, missed } = run(spec);
  assert.ok(matches.length >= 2);
  for (const m of matches) assert.ok(m.found && m.iou > 0.95, `a print at ${m.truth[0].map(Math.round)} was not cut out well`);
  assert.deepEqual([extra.length, missed.length], [0, 0]);
});

test('a print that reaches under the open edge of the lid is cut out, and marked when a side is hidden', () => {
  for (const [i, lid] of [24, 45, 65].entries()) {
    const { matches, extra, missed } = run(atLid('lid', 611 + i, (['white', 'grey', 'page'] as const)[i], lid, { shadow }));
    for (const m of matches) assert.ok(m.found && m.iou > 0.93, `lid of ${lid}: a print at ${m.truth[0].map(Math.round)} was not cut out well`);
    assert.deepEqual([extra.length, missed.length], [0, 0]);
  }
});

const whole = (s: { width: number; height: number; rgb: Uint8Array }): Pixels => ({ width: s.width, height: s.height, channels: 3, data: s.rgb });
test('a picture that no straight cut fits is reported, not lost', () => {
  for (const ground of ['white', 'black', 'card'] as const) {
    const spec = fourPrints(ground), scan = oval(whole(drawScan({ ...spec, prints: spec.prints.slice(0, 3) })), 720, 990, 170, 210), { found, missed } = detect(scan);
    const inside = [[550, 780], [890, 780], [890, 1200], [550, 1200]] as import('../src/core/types.ts').Quad;
    assert.ok([...missed, ...found.filter((f) => f.doubts.length).map((f) => f.quad)].some((q) => overlap(q, inside) > 0.8 * area(inside)), `${ground}: nothing was said about it`);
  }
});

test('whichever print is lost, the leftover shows it', () => {
  const s = drawScan(fourPrints('white')), { found, left } = examine(whole(s));
  assert.equal(found.length, 4);
  for (const f of found) {
    const q = left(found.filter((o) => o !== f).map((o) => o.quad));
    assert.equal(q.length, 1);
    // The first one is snow under a pale sky on white: only its lower half stands out.
    assert.ok(overlap(q[0], f.quad) > (f === found[0] ? 0.4 : 0.9) * Math.abs(area(f.quad)));
  }
});

test('dust, hairs, pen strokes, long shadows and the edge of the lid give no warning', () => {
  for (const more of [{ dust: 150 }, { lid: 30, dust: 60 }, { lid: 70 }, { shadow: { dx: 14, dy: 18, blur: 14, dark: 0.5 } }, { captions: 9, noise: 4 }]) for (const ground of ['white', 'page', 'cloth'] as const) {
    const { missed } = run(fourPrints(ground, more));
    assert.deepEqual(missed, [], `${ground} ${JSON.stringify(more)}`);
  }
});
