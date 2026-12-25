// Lays out prints on a page at random, without letting them overlap more than asked.
import { rng, type Rng } from './paint.ts';
import { PICTURES, type Look, type PictureName } from './pictures.ts';
import { printCorners, type PrintSpec, type Quad } from './scan.ts';

const NAMES = Object.keys(PICTURES) as PictureName[];

/** Smallest gap between two convex quads (separating axis); negative when they overlap. */
export function gap(a: Quad, b: Quad): number {
  let best = -Infinity;
  for (const [p, q] of [[a, b], [b, a]]) for (let i = 0; i < 4; i++) {
    const u = p[i], v = p[(i + 1) % 4], l = Math.hypot(v[0] - u[0], v[1] - u[1]);
    const nx = (v[1] - u[1]) / l, ny = -(v[0] - u[0]) / l;
    best = Math.max(best, Math.min(...q.map((t) => (t[0] - u[0]) * nx + (t[1] - u[1]) * ny)));
  }
  return best;
}

export interface LayoutOptions {
  count: number;
  /** Largest tilt in degrees. */
  tilt: number;
  minGap: number;
  /** Print width on a page, as a part of the page width. */
  size?: [number, number];
  border?: number | [number, number];
  looks?: Look[];
  pictures?: PictureName[];
  margin?: number;
  deckle?: number;
  round?: number;
  mounts?: number;
  ratios?: number[];
}

export function layout(W: number, H: number, seed: number, o: LayoutOptions): PrintSpec[] {
  const r: Rng = rng(seed * 101 + 3), out: PrintSpec[] = [], margin = o.margin ?? 10;
  const ratios = o.ratios ?? [1.5, 1.5, 1.4, 1.25, 1, 1.333], names = o.pictures ?? NAMES;
  let size = o.size ?? [0.36, 0.46];
  for (let tries = 0; out.length < o.count && tries < 9000; tries++) {
    if (tries % 1500 === 1499) size = [size[0] * 0.93, size[1] * 0.93];
    const ratio = ratios[Math.floor(r() * ratios.length)], long = W * (size[0] + r() * (size[1] - size[0])), wide = r() > 0.4;
    const w = Math.round(wide ? long : long / ratio), h = Math.round(wide ? long / ratio : long);
    const border = Array.isArray(o.border) ? (r() > 0.5 ? o.border[0] : o.border[1]) : o.border ?? 0;
    const p: PrintSpec = {
      picture: names[Math.floor(r() * names.length)], seed: Math.floor(r() * 1e6), w, h, border,
      cx: margin + r() * (W - 2 * margin), cy: margin + r() * (H - 2 * margin), angle: (r() * 2 - 1) * o.tilt,
      look: o.looks ? o.looks[Math.floor(r() * o.looks.length)] : 'colour', fade: 0.4 + r() * 0.5,
      deckle: o.deckle, round: o.round, mounts: o.mounts,
    };
    const q = printCorners(p);
    if (q.some(([x, y]) => x < margin || y < margin || x > W - margin || y > H - margin)) continue;
    if (out.some((e) => gap(printCorners(e), q) < o.minGap)) continue;
    out.push(p);
  }
  return out;
}
