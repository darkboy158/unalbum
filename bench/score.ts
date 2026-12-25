// Compares found prints with the true ones.
import { area, dist, iou, tilt } from '../src/core/geometry.ts';
import type { Found } from '../src/core/detect.ts';
import type { Pt, Quad } from '../src/core/types.ts';

/** A print counts as found when the cut-out and the true print share at least this much of their joint area. */
export const GOOD = 0.9;

export interface Match {
  truth: Quad;
  found: Found | null;
  iou: number;
  /** Distance of each found corner from the nearest true corner, in scan pixels. */
  corners: number[];
  /** Difference in tilt, degrees. */
  angle: number;
}

export function compare(truth: Quad[], found: Found[]): { matches: Match[]; extra: Found[] } {
  const free = new Set(found), matches: Match[] = [];
  const pairs = truth.flatMap((t, i) => found.map((f) => ({ i, f, v: iou(t, f.quad) }))).sort((a, b) => b.v - a.v);
  const done = new Map<number, Match>();
  for (const p of pairs) {
    if (p.v < 0.3 || done.has(p.i) || !free.has(p.f)) continue;
    free.delete(p.f);
    const t = truth[p.i];
    let best: number[] = [], sum = Infinity;
    for (let k = 0; k < 4; k++) {
      const e = p.f.quad.map((c: Pt, j) => dist(c, t[(j + k) % 4])), s = e.reduce((a, b) => a + b, 0);
      if (s < sum) {
        sum = s;
        best = e;
      }
    }
    let da = (tilt(p.f.quad) - tilt(t)) % 90;
    if (da > 45) da -= 90;
    if (da < -45) da += 90;
    done.set(p.i, { truth: t, found: p.f, iou: p.v, corners: best, angle: Math.abs(da) });
  }
  truth.forEach((t, i) => matches.push(done.get(i) ?? { truth: t, found: null, iou: 0, corners: [], angle: 0 }));
  return { matches, extra: [...free].filter((f) => Math.abs(area(f.quad)) > 0) };
}

export const at = (list: number[], q: number) => {
  const s = list.slice().sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : NaN;
};
