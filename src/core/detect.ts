// Finds separate paper prints on a scan. Plain image processing, no trained model.
//
// 1. Shrink the scan and learn what the ground (scanner lid, card, album page) looks like: one colour that may change slowly.
// 2. Take everything that differs from the ground, at several strictness levels, and put rectangles around the blobs.
//    Blobs that hold several prints are split along thin ground-coloured gaps.
// 3. Move every side of every rectangle to the straight line that best separates "something" from "ground".
//    A side counts as supported where such a step is really there. This is what tells a print from a window inside a photo.
// 4. Look further out for faint sides: a white border on a white lid, a bright sky that melts into the background.
// 5. Keep the best rectangles that do not overlap. If one of them is really an album page, look again inside it.
// 6. Look at what is left: area that is not ground and that no print covers. Prints that touch are separated there at the narrow place
//    between them. What still cannot be explained is reported, so that no picture gets lost without a word.
// 7. Measure the sides once more on the full-size scan.
import { area, dist, hull, inside, iou, isConvex, meet, overlap, smallestRectAngle, turnedRect, upright } from './geometry.ts';
import type { Pixels, Pt, Quad } from './types.ts';

export type Doubt =
  /** One side has little or no visible edge. */
  | 'faint-side'
  /** The shape is unusual: very long, or the corners are far from square. */
  | 'odd-shape'
  /** Two prints may have been taken for one. */
  | 'maybe-two'
  /** The page around the prints was found first, so the order of page and print could be wrong. */
  | 'page-or-print'
  /** There is no plain background around anything, so this looks like one photo already. The whole picture was kept. */
  | 'whole';

export interface Found {
  /** Corners in scan pixels. */
  quad: Quad;
  /** 0..1, how clearly the four sides are visible. */
  score: number;
  doubts: Doubt[];
}

export interface Detection {
  found: Found[];
  /** Rough frames around larger areas that are not background and were not cut out. */
  missed: Quad[];
}

const WORK_SIZE = 1400;

interface Work {
  w: number;
  h: number;
  /** Scan pixels per work pixel. */
  scale: number;
  raw: Float32Array;
  soft: Float32Array;
}

/** Shrink by averaging areas, so that no thin line is lost. */
export function shrink(img: Pixels, size = WORK_SIZE): { w: number; h: number; scale: number; px: Float32Array } {
  const { width: W, height: H, data, channels: ch } = img;
  const scale = Math.max(1, Math.max(W, H) / size), w = Math.max(1, Math.round(W / scale)), h = Math.max(1, Math.round(H / scale));
  const out = new Float32Array(w * h * 3), sx = W / w, sy = H / h;
  if (scale === 1) {
    for (let i = 0, k = 0; i < w * h * ch; i += ch, k += 3) {
      out[k] = data[i];
      out[k + 1] = data[i + 1];
      out[k + 2] = data[i + 2];
    }
    return { w, h, scale: 1, px: out };
  }
  // Which output column a source column feeds, and how much of it.
  const col = new Int32Array(W), part = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const a = x / sx, c = Math.min(w - 1, Math.floor(a)), end = (c + 1) * sx;
    col[x] = c * 3;
    part[x] = Math.min(1, end - x);
  }
  const row = new Float32Array(w * 3 + 3);
  const norm = 1 / (sx * sy);
  for (let y = 0; y < H; y++) {
    row.fill(0);
    let i = y * W * ch;
    for (let x = 0; x < W; x++, i += ch) {
      const c = col[x], p = part[x], q = 1 - p;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      row[c] += r * p;
      row[c + 1] += g * p;
      row[c + 2] += b * p;
      if (q > 0) {
        row[c + 3] += r * q;
        row[c + 4] += g * q;
        row[c + 5] += b * q;
      }
    }
    const v = Math.min(h - 1, Math.floor(y / sy)), p = Math.min(1, (v + 1) * sy - y) * norm, q = norm - p;
    const o = v * w * 3;
    for (let k = 0; k < w * 3; k++) out[o + k] += row[k] * p;
    if (q > 1e-9 && v + 1 < h) for (let k = 0; k < w * 3; k++) out[o + w * 3 + k] += row[k] * q;
  }
  return { w, h, scale: (sx + sy) / 2, px: out };
}

function soften(px: Float32Array, w: number, h: number): Float32Array {
  const a = new Float32Array(px.length), b = new Float32Array(px.length), s = w * 3;
  for (let y = 0; y < h; y++) {
    const o = y * s;
    for (let k = 0; k < s; k++) {
      const l = k >= 3 ? k - 3 : k, r = k + 3 < s ? k + 3 : k;
      a[o + k] = (px[o + l] + 2 * px[o + k] + px[o + r]) / 4;
    }
  }
  for (let y = 0; y < h; y++) {
    const o = y * s, u = y ? o - s : o, d = y + 1 < h ? o + s : o;
    for (let k = 0; k < s; k++) b[o + k] = (a[u + k] + 2 * a[o + k] + a[d + k]) / 4;
  }
  return b;
}

// ---------------------------------------------------------------------------------------------------------------- ground

interface Ground {
  /** Colour distance of each work pixel from the ground, in grey levels. 0 outside the region. */
  far: Float32Array;
  /** 2 = ground, 1 = ground in shadow, 0 = something else. */
  like: Uint8Array;
  /** Marks the thin gaps found between prints. No print may reach over them. */
  gap: Uint8Array;
  /** Distances above this are surely not ground. */
  base: number;
  /** Usual difference between neighbouring ground pixels: how rough the ground looks. */
  grain: number;
  /** Usual distance of ground pixels from the model. */
  noise: number;
  /** Colour in the middle of the region. */
  mean: number[];
  /** Ground colour at a work pixel. */
  at: (x: number, y: number, channel: number) => number;
}

function solve6(m: Float64Array[], v: Float64Array): number[] {
  const n = 6, a = m.map((r, i) => [...r, v[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(a[j][i]) > Math.abs(a[p][i])) p = j;
    [a[i], a[p]] = [a[p], a[i]];
    const d = a[i][i] || 1e-12;
    for (let k = i; k <= n; k++) a[i][k] /= d;
    for (let j = 0; j < n; j++) if (j !== i) {
      const f = a[j][i];
      for (let k = i; k <= n; k++) a[j][k] -= f * a[i][k];
    }
  }
  return a.map((r) => r[n]);
}

const quantile = (list: Float32Array, q: number) => list[Math.min(list.length - 1, Math.floor(list.length * q))];

/** Learn the ground from the rim of the region: the colour that fills most of the rim. */
function learnGround(work: Work, region: Uint8Array, rim: Uint8Array): Ground | null {
  const { w, h, soft } = work, bins = 24, step = 256 / bins, count = new Float32Array(bins * bins * bins);
  const bin = (k: number) => Math.min(bins - 1, Math.floor(soft[k * 3] / step)) * bins * bins + Math.min(bins - 1, Math.floor(soft[k * 3 + 1] / step)) * bins + Math.min(bins - 1, Math.floor(soft[k * 3 + 2] / step));
  for (let k = 0; k < w * h; k++) if (region[k]) count[bin(k)] += rim[k] ? 1 : 0.12;
  let top = 0, best = -1;
  for (let r = 0; r < bins; r++) for (let g = 0; g < bins; g++) for (let b = 0; b < bins; b++) {
    let s = 0;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let l = 0; l < 2; l++) if (r + i < bins && g + j < bins && b + l < bins) s += count[((r + i) * bins + g + j) * bins + b + l];
    if (s > best) {
      best = s;
      top = (r * bins + g) * bins + b;
    }
  }
  let c = [Math.floor(top / bins / bins) + 1, (Math.floor(top / bins) % bins) + 1, (top % bins) + 1].map((v) => v * step);
  for (let i = 0; i < 8; i++) {
    let n = 1e-9, r = 0, g = 0, b = 0;
    for (let k = 0; k < w * h; k += 5) if (region[k]) {
      const p = k * 3, d = Math.max(Math.abs(soft[p] - c[0]), Math.abs(soft[p + 1] - c[1]), Math.abs(soft[p + 2] - c[2]));
      if (d < 16) {
        const u = rim[k] ? 1 : 0.12;
        n += u;
        r += soft[p] * u;
        g += soft[p + 1] * u;
        b += soft[p + 2] * u;
      }
    }
    if (n < 5) return null;
    c = [r / n, g / n, b / n];
  }

  // A slowly changing colour: first level, then slope, then curve.
  const fit = [0, 1, 2].map((q) => [c[q], 0, 0, 0, 0, 0]);
  const at = (x: number, y: number, q: number) => {
    const f = fit[q], u = x / w - 0.5, v = y / h - 0.5;
    return f[0] + f[1] * u + f[2] * v + f[3] * u * u + f[4] * u * v + f[5] * v * v;
  };
  const away = (k: number, x: number, y: number) => {
    const p = k * 3, r = soft[p] - at(x, y, 0), g = soft[p + 1] - at(x, y, 1), b = soft[p + 2] - at(x, y, 2);
    return Math.sqrt((r * r + g * g + b * b) / 3);
  };
  let limit = 16, noise = 1, base = 4;
  for (let round = 0; round < 6; round++) {
    const terms = round < 2 ? 3 : 6;
    const m = Array.from({ length: 6 }, () => new Float64Array(6)), v = [0, 1, 2].map(() => new Float64Array(6));
    const seen: number[] = [], edge: number[] = [];
    let n = 0;
    for (let y = 1; y < h; y += 3) for (let x = (y % 2) + 1; x < w; x += 3) {
      const k = y * w + x;
      if (!region[k]) continue;
      const d = away(k, x, y);
      if (d > limit) continue;
      seen.push(d);
      if (rim[k]) edge.push(d);
      const wt = (rim[k] ? 1 : 0.06) / (1 + (d / (limit / 3)) ** 2);
      n += wt;
      const u0 = x / w - 0.5, v0 = y / h - 0.5, f = [1, u0, v0, u0 * u0, u0 * v0, v0 * v0];
      for (let i = 0; i < terms; i++) {
        for (let j = 0; j < terms; j++) m[i][j] += wt * f[i] * f[j];
        for (let q = 0; q < 3; q++) v[q][i] += wt * f[i] * soft[k * 3 + q];
      }
    }
    if (seen.length < 40) return null;
    for (let i = 0; i < 6; i++) m[i][i] += i < terms ? n * 1e-4 * (i > 2 ? 10 : 1) : 1;
    for (let q = 0; q < 3; q++) fit[q] = solve6(m, v[q]);
    const sorted = Float32Array.from(edge.length > 300 ? edge : seen).sort();
    noise = Math.max(0.25, quantile(sorted, 0.4));
    limit = Math.min(60, Math.max(4, noise * 5));
    base = Math.max(2, Math.min(noise * 3.6, quantile(sorted, 0.95) * 1.1, 60));
  }
  const rough: number[] = [];
  for (let y = 3; y < h - 3; y += 4) for (let x = 3; x < w - 3; x += 4) {
    const k = y * w + x;
    if (!region[k] || !region[k + 3] || !region[k + 3 * w] || away(k, x, y) > base || away(k + 3, x + 3, y) > base || away(k + 3 * w, x, y + 3) > base) continue;
    for (const o of [3, 3 * w]) rough.push(Math.sqrt(((soft[k * 3] - soft[(k + o) * 3]) ** 2 + (soft[k * 3 + 1] - soft[(k + o) * 3 + 1]) ** 2 + (soft[k * 3 + 2] - soft[(k + o) * 3 + 2]) ** 2) / 3));
  }
  const grain = rough.length ? Math.max(0.2, quantile(Float32Array.from(rough).sort(), 0.5)) : noise;
  const far = new Float32Array(w * h), like = new Uint8Array(w * h);
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k++) {
    if (!region[k]) continue;
    const p = k * 3, g0 = at(x, y, 0), g1 = at(x, y, 1), g2 = at(x, y, 2), r = soft[p], g = soft[p + 1], b = soft[p + 2];
    const d = Math.sqrt(((r - g0) ** 2 + (g - g1) ** 2 + (b - g2) ** 2) / 3);
    far[k] = d;
    if (d < base) like[k] = 2;
    else {
      const t = (r * g0 + g * g1 + b * g2) / (g0 * g0 + g1 * g1 + g2 * g2 + 1e-6);
      if (t > 0.5 && t < 1.02 && Math.sqrt(((r - t * g0) ** 2 + (g - t * g1) ** 2 + (b - t * g2) ** 2) / 3) < base + 1.5) like[k] = 1;
    }
  }
  return { far, like, gap: new Uint8Array(w * h), base, noise, grain, mean: fit.map((f) => f[0]), at };
}

// --------------------------------------------------------------------------------------------------------------- shapes

/** Grow or shrink a 0/1 mask by a square of radius r. Pixels outside the picture do not count. */
function spread(mask: Uint8Array, w: number, h: number, r: number, grow: boolean): Uint8Array {
  const half = new Uint8Array(mask.length), out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let sum = 0;
    for (let x = 0; x < Math.min(r, w); x++) sum += mask[o + x];
    for (let x = 0; x < w; x++) {
      if (x + r < w) sum += mask[o + x + r];
      if (x - r - 1 >= 0) sum -= mask[o + x - r - 1];
      half[o + x] = grow ? (sum > 0 ? 1 : 0) : sum === Math.min(w, x + r + 1) - Math.max(0, x - r) ? 1 : 0;
    }
  }
  const sums = new Int32Array(w);
  for (let y = 0; y < Math.min(r, h); y++) for (let x = 0, o = y * w; x < w; x++) sums[x] += half[o + x];
  for (let y = 0; y < h; y++) {
    if (y + r < h) for (let x = 0, o = (y + r) * w; x < w; x++) sums[x] += half[o + x];
    if (y - r - 1 >= 0) for (let x = 0, o = (y - r - 1) * w; x < w; x++) sums[x] -= half[o + x];
    const all = Math.min(h, y + r + 1) - Math.max(0, y - r), o = y * w;
    if (grow) for (let x = 0; x < w; x++) out[o + x] = sums[x] > 0 ? 1 : 0;
    else for (let x = 0; x < w; x++) out[o + x] = sums[x] === all ? 1 : 0;
  }
  return out;
}

function blobs(mask: Uint8Array, w: number, h: number, least: number): Int32Array[] {
  const seen = new Uint8Array(mask.length), stack = new Int32Array(mask.length), out: Int32Array[] = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue;
    let head = 0, tail = 0;
    stack[tail++] = s;
    seen[s] = 1;
    while (head < tail) {
      const k = stack[head++], x = k % w;
      if (x > 0 && mask[k - 1] && !seen[k - 1]) seen[(stack[tail++] = k - 1)] = 1;
      if (x < w - 1 && mask[k + 1] && !seen[k + 1]) seen[(stack[tail++] = k + 1)] = 1;
      if (k >= w && mask[k - w] && !seen[k - w]) seen[(stack[tail++] = k - w)] = 1;
      if (k < w * (h - 1) && mask[k + w] && !seen[k + w]) seen[(stack[tail++] = k + w)] = 1;
    }
    if (tail >= least) out.push(stack.slice(0, tail));
  }
  return out;
}

interface Box {
  angle: number;
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  fill: number;
}

/** Rectangle around a blob. Thin tails (a hair, a pen stroke, a neighbour's shadow) are left out. */
function boxAround(blob: Int32Array, w: number, h: number): Box | null {
  const lo = new Int32Array(h).fill(w), hi = new Int32Array(h).fill(-1);
  for (let i = 0; i < blob.length; i++) {
    const k = blob[i], y = (k / w) | 0, x = k - y * w;
    if (x < lo[y]) lo[y] = x;
    if (x > hi[y]) hi[y] = x;
  }
  const pts: Pt[] = [];
  for (let y = 0; y < h; y++) if (hi[y] >= 0) pts.push([lo[y], y], [lo[y], y + 1], [hi[y] + 1, y], [hi[y] + 1, y + 1]);
  const hl = hull(pts);
  if (hl.length < 3) return null;
  const angle = smallestRectAngle(hl), c = Math.cos(angle), s = Math.sin(angle);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, y] of hl) {
    const u = x * c + y * s, v = -x * s + y * c;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  // How many blob pixels lie in each row and column of the turned rectangle.
  const nu = Math.ceil(u1 - u0) + 1, nv = Math.ceil(v1 - v0) + 1, cu = new Float32Array(nu), cv = new Float32Array(nv);
  for (let i = 0; i < blob.length; i++) {
    const k = blob[i], y = (k / w) | 0, x = k - y * w;
    cu[((x + 0.5) * c + (y + 0.5) * s - u0) | 0]++;
    cv[(-(x + 0.5) * s + (y + 0.5) * c - v0) | 0]++;
  }
  const ends = (a: Float32Array): [number, number] => {
    const m = quantile(a.slice().sort(), 0.6) * 0.3;
    let i = 0, j = a.length - 1;
    while (i < j && a[i] < m) i++;
    while (j > i && a[j] < m) j--;
    return [i, j + 1];
  };
  const [a0, a1] = ends(cu), [b0, b1] = ends(cv);
  let n = 0;
  for (let i = a0; i < a1; i++) n += cu[i];
  return { angle, u0: u0 + a0, u1: u0 + a1, v0: v0 + b0, v1: v0 + b1, fill: n / ((a1 - a0) * (b1 - b0)) };
}

/**
 * Prints that touch only at a corner or along a short stretch hang together by a narrow neck. Shrink the blob until it falls apart,
 * then give every pixel back to the part that is nearest. Returns the parts, or null when it is all one piece.
 */
function atNeck(blob: Int32Array, w: number, h: number, least: number): Int32Array[] | null {
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (const k of blob) {
    const y = (k / w) | 0, x = k - y * w;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  // A copy with an empty rim all round, so that the holes inside the pictures can be filled from outside.
  const bw = x1 - x0 + 3, bh = y1 - y0 + 3, solid = new Uint8Array(bw * bh).fill(1), own = new Uint8Array(bw * bh);
  const local = (k: number) => (((k / w) | 0) - y0 + 1) * bw + (k % w) - x0 + 1;
  for (const k of blob) own[local(k)] = 1;
  const queue = new Int32Array(bw * bh);
  let head = 0, tail = 1, body: Uint8Array | null = null;
  solid[0] = 0;
  while (head < tail) {
    const k = queue[head++], x = k % bw;
    for (const n of [x > 0 ? k - 1 : -1, x < bw - 1 ? k + 1 : -1, k - bw, k + bw]) if (n >= 0 && n < solid.length && solid[n] && !own[n]) {
      solid[n] = 0;
      queue[tail++] = n;
    }
  }
  for (const r of [2, 4, 7, 11, 16, 22, 30, 40, 52, 66]) {
    const cores = blobs(spread(solid, bw, bh, r, false), bw, bh, 1).filter((c) => c.length >= Math.max(0.4 * least, least - 2 * r) ** 2 * 0.5);
    if (cores.length < 2) {
      if (cores.length === 0) break;
      // Something narrow may hang on it, such as the edge of the scanner lid.
      if (!body && r <= least * 0.35) {
        const core = new Uint8Array(bw * bh);
        for (const k of cores[0]) core[k] = 1;
        const fat = spread(core, bw, bh, r, true);
        let all = 0, kept = 0;
        for (let k = 0; k < fat.length; k++) if (solid[k]) {
          all++;
          if (fat[k]) kept++;
        }
        if (kept < 0.92 * all) body = fat;
      }
      continue;
    }
    const part = new Uint8Array(bw * bh);
    head = tail = 0;
    cores.forEach((c, i) => {
      for (const k of c) {
        part[k] = i + 1;
        queue[tail++] = k;
      }
    });
    while (head < tail) {
      const k = queue[head++];
      for (const n of [k - 1, k + 1, k - bw, k + bw]) if (solid[n] && !part[n]) {
        part[n] = part[k];
        queue[tail++] = n;
      }
    }
    return cores.map((_, i) => blob.filter((k) => part[local(k)] === i + 1));
  }
  return body ? [blob.filter((k) => body[local(k)])] : null;
}

/** Finds thin ground-coloured lines that run right through a blob: the gaps between prints that nearly touch. */
class GapFinder {
  readonly work: Work;
  readonly ground: Ground;
  /** For eight directions: 1 = no gap here, 2 = the pixel differs from both of its sides in the same way. 0 = not looked at yet. */
  readonly seen: (Uint8Array | null)[] = Array(8).fill(null);
  readonly member: Uint8Array;
  constructor(work: Work, ground: Ground) {
    this.work = work;
    this.ground = ground;
    this.member = new Uint8Array(work.w * work.h);
  }

  private look(dir: number, x: number, y: number): number {
    const { w, h, raw } = this.work, map = (this.seen[dir] ??= new Uint8Array(w * h)), k = y * w + x;
    if (map[k]) return map[k];
    const t = (dir * Math.PI) / 8, cx = Math.cos(t), cy = Math.sin(t), thr = Math.max(6, this.ground.grain * 4), lim = 3 * thr * thr;
    const m = k * 3;
    let v = 1;
    for (const r of [2, 3, 5]) {
      const dx = Math.round(cx * r), dy = Math.round(cy * r);
      if (x - dx < 0 || x + dx >= w || y - dy < 0 || y + dy >= h || y + dy < 0 || y - dy >= h) continue;
      const a = m + (dy * w + dx) * 3, b = m - (dy * w + dx) * 3;
      let da = 0, db = 0, ab = 0;
      for (let q = 0; q < 3; q++) {
        const p = raw[a + q] - raw[m + q], s = raw[b + q] - raw[m + q];
        da += p * p;
        db += s * s;
        ab += p * s;
      }
      if (da > lim && db > lim && ab > 0) {
        v = 2;
        break;
      }
    }
    return (map[k] = v);
  }

  /**
   * Water, grass and horizons are full of thin straight lines too. A real gap is a strong line from end to end,
   * and there is nothing like it close by.
   */
  private clear(near: Int8Array, nu: number, nv: number, j: number, sl: number, hits: number, pixel: (i: number, across: number) => number): boolean {
    const { raw } = this.work, steps = new Float32Array(nu), light = (k: number) => (raw[k * 3] + raw[k * 3 + 1] + raw[k * 3 + 2]) / 3;
    for (let i = 0; i < nu; i++) {
      const a = light(pixel(i, -4)), b = light(pixel(i, 4));
      for (const q of [-1, 0, 1]) {
        const m = light(pixel(i, q));
        steps[i] = Math.max(steps[i], Math.min(Math.abs(m - a), Math.abs(m - b)));
      }
    }
    if (steps.sort()[nu >> 1] < Math.max(14, 5 * this.ground.grain)) return false;
    if (hits < 0.82) return false;
    if (hits >= 0.93) return true;
    let rival = 0;
    for (let d = -40; d <= 40; d++) {
      if (Math.abs(d) < 7) continue;
      let n = 0, ok = 0;
      for (let i = 0; i < nu; i++) {
        const v = (j + d - sl / 2 + 0.5 + (i * sl) / (nu - 1)) | 0;
        if (v < 0 || v >= nv || near[i * nv + v] < 0) continue;
        n++;
        if (near[i * nv + v] === 2) ok++;
      }
      if (n > nu * 0.25) rival = Math.max(rival, ok / n);
    }
    return rival < 0.55;
  }

  /** Does this single pixel look like ground, also like ground in deep shadow? Thin gaps mix a little with their sides. */
  private dim(k: number): boolean {
    const { raw } = this.work, { mean, noise } = this.ground, r = raw[k * 3], g = raw[k * 3 + 1], b = raw[k * 3 + 2];
    const t = Math.min(1.03, Math.max(0.15, (r * mean[0] + g * mean[1] + b * mean[2]) / (mean[0] ** 2 + mean[1] ** 2 + mean[2] ** 2 + 1e-6)));
    return Math.sqrt(((r - t * mean[0]) ** 2 + (g - t * mean[1]) ** 2 + (b - t * mean[2]) ** 2) / 3) < 7 + 2.5 * noise;
  }

  find(blob: Int32Array, box: Box, least: number): { nx: number; ny: number; at: number } | null {
    let path: number[] = [];
    const { w, h } = this.work, { like } = this.ground, member = this.member;
    for (let i = 0; i < blob.length; i++) member[blob[i]] = 1;
    let best: { nx: number; ny: number; at: number } | null = null, top = 0.76;
    const du = 4;
    for (const turn of [0, 1]) {
      const angle = box.angle + (turn * Math.PI) / 2, c = Math.cos(angle), s = Math.sin(angle);
      // u runs along the gap, v across it.
      const [u0, u1, v0, v1] = turn ? [box.v0, box.v1, -box.u1, -box.u0] : [box.u0, box.u1, box.v0, box.v1];
      const nu = Math.floor((u1 - u0) / du), nv = Math.floor(v1 - v0), across = ((Math.round((Math.atan2(c, -s) * 8) / Math.PI) % 8) + 8) % 8;
      if (nv < 2 * least || nu < 12) continue;
      // -1 = outside the blob, 0 = no gap here, 1 = plain ground, 2 = a thin line unlike both sides. One pixel to either side is allowed.
      const hit = new Int8Array(nu * nv).fill(-1), near = new Int8Array(nu * nv);
      for (let i = 0; i < nu; i++) {
        const u = u0 + (i + 0.5) * du;
        for (let j = 0; j < nv; j++) {
          const v = v0 + j + 0.5, x = (u * c - v * s) | 0, y = (u * s + v * c) | 0;
          if (x < 0 || y < 0 || x >= w || y >= h || !member[y * w + x]) continue;
          hit[i * nv + j] = this.look(across, x, y) === 2 ? 2 : like[y * w + x] === 2 ? 1 : 0;
        }
        for (let j = 0; j < nv; j++) {
          const o = i * nv + j;
          near[o] = Math.max(hit[o], j ? hit[o - 1] : -1, j + 1 < nv ? hit[o + 1] : -1);
        }
      }
      const slopes = Math.min(40, Math.ceil((u1 - u0) * 0.035));
      for (let sl = -slopes; sl <= slopes; sl += 2) for (let j = least; j < nv - least; j++) {
        let n = 0, ok = 0, line = 0;
        const give = (1 - top) * nu + 1, lean = sl / (nu - 1), first = j - sl / 2 + 0.5;
        for (let i = 0; i < nu; i++) {
          const v = (first + i * lean) | 0;
          if (v < 0 || v >= nv) continue;
          const a = near[i * nv + v];
          if (a < 0) continue;
          n++;
          if (a === 2) {
            ok++;
            line++;
          } else if (a === 1) ok += 0.8;
          if (n - ok > give) break;
        }
        if (n < nu * 0.3 || n * du < least || ok / n <= top + 0.004 || line < n * 0.45) continue;
        // The gap must have the colour of the ground, perhaps darker because it lies in shadow.
        const here: number[] = [];
        let shade = 0, count = 0;
        for (let i = 0; i < nu; i++) {
          const u = u0 + (i + 0.5) * du, v = v0 + j + 0.5 + (i / (nu - 1) - 0.5) * sl;
          const x = Math.min(w - 2, Math.max(1, (u * c - v * s) | 0)), y = Math.min(h - 2, Math.max(1, (u * s + v * c) | 0)), k = y * w + x;
          for (let q = -2; q <= 2; q++) here.push(Math.min(h - 1, Math.max(0, (y - q * s) | 0)) * w + Math.min(w - 1, Math.max(0, (x + q * c) | 0)));
          if (!member[k]) continue;
          count++;
          if (this.dim(k) || this.dim(k - 1) || this.dim(k + 1) || this.dim(k - w) || this.dim(k + w)) shade++;
        }
        if (shade < count * 0.6 || !this.clear(near, nu, nv, j, sl, ok / n, (i, q) => {
          const u = u0 + (i + 0.5) * du, v = v0 + j + 0.5 + (i / (nu - 1) - 0.5) * sl + q;
          return Math.min(h - 1, Math.max(0, (u * s + v * c) | 0)) * w + Math.min(w - 1, Math.max(0, (u * c - v * s) | 0));
        })) continue;
        top = ok / n;
        path = here;
        const vm = v0 + j + 0.5, t = Math.atan2(sl, (nu - 1) * du), nx = -Math.sin(angle + t), ny = Math.cos(angle + t), um = (u0 + u1) / 2;
        best = { nx, ny, at: (um * c - vm * s) * nx + (um * s + vm * c) * ny };
      }
    }
    for (const k of path) if (member[k]) {
      this.ground.gap[k] = 1;
      if (!like[k]) like[k] = 1;
    }
    for (let i = 0; i < blob.length; i++) member[blob[i]] = 0;
    return best;
  }
}

// ---------------------------------------------------------------------------------------------------------------- sides

interface Side {
  /** Part of the side where a step from print to ground is really there. */
  seen: number;
  /** Mean size of the step in grey levels. */
  step: number;
  /** The side lies on the edge of the scan. */
  cut: boolean;
}

interface Line {
  /** Distance outward from the old side, at its middle. */
  at: number;
  /** Change of that distance from the first corner to the second. */
  lean: number;
  /** 0..1 how well the whole line separates print and ground. */
  fit: number;
  step: number;
}

type Strip = ReturnType<Finder['strip']>;

export class Finder {
  readonly work: Work;
  readonly ground: Ground;
  readonly region: Uint8Array;
  constructor(work: Work, ground: Ground, region: Uint8Array) {
    this.work = work;
    this.ground = ground;
    this.region = region;
  }

  /** Sides within this many work pixels of the edge of the scan lie on it. */
  onEdge(a: Pt, b: Pt): boolean {
    const { w, h } = this.work, m = 2.6;
    return (a[0] < m && b[0] < m) || (a[1] < m && b[1] < m) || (a[0] > w - m && b[0] > w - m) || (a[1] > h - m && b[1] > h - m);
  }

  /** Look at a strip along the side a-b, from `from` to `to` pixels outward, and rate every straight line in it. */
  strip(a: Pt, b: Pt, from: number, to: number, trim = 0.04) {
    const { w, h, soft } = this.work, { like, gap, grain } = this.ground;
    const L = dist(a, b), ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L, nx = ey, ny = -ex;
    const m = Math.max(16, Math.min(110, Math.round(L / 4))), pad = 6, no = to - from + 1, span = no + 2 * pad;
    const C = new Float32Array(m * span * 3), G = new Uint8Array(m * span);
    // First place, going outward, where a known gap to a neighbour lies.
    const stop = new Int32Array(m).fill(span);
    for (let i = 0; i < m; i++) {
      const t = trim * L + ((1 - 2 * trim) * L * (i + 0.5)) / m, bx = a[0] + ex * t, by = a[1] + ey * t;
      for (let j = 0; j < span; j++) {
        const o = from - pad + j, x = bx + nx * o - 0.5, y = by + ny * o - 0.5, c = (i * span + j) * 3;
        if (x < 0 || y < 0 || x > w - 1 || y > h - 1) {
          G[i * span + j] = 3;
          C[c] = C[c + 1] = C[c + 2] = NaN;
          continue;
        }
        const x0 = Math.min(w - 2, x | 0), y0 = Math.min(h - 2, y | 0), fx = x - x0, fy = y - y0, k = y0 * w + x0;
        for (let q = 0; q < 3; q++) {
          const p = k * 3 + q;
          C[c + q] = (soft[p] * (1 - fx) + soft[p + 3] * fx) * (1 - fy) + (soft[p + w * 3] * (1 - fx) + soft[p + w * 3 + 3] * fx) * fy;
        }
        const n = Math.round(y) * w + Math.round(x);
        G[i * span + j] = this.region[n] ? like[n] : 0;
        if (gap[n]) {
          if (stop[i] === span && j > 0) stop[i] = j;
        }
      }
    }
    // Step across every place, and how much of it is sharp. A soft shadow is a slope, not a step.
    const step = new Float32Array(m * no), good = new Float32Array(m * no), out = new Uint8Array(m * no);
    const jump = (i: number, j: number) => {
      const p = (i * span + j) * 3;
      let d = 0;
      for (let q = 0; q < 3; q++) {
        const v = (C[p - 3 + q] + C[p - 6 + q] - C[p + 3 + q] - C[p + 6 + q]) / 2;
        d += v * v;
      }
      return Math.sqrt(d / 3);
    };
    const all = new Float32Array(span);
    const soften = 1.9 * grain + 0.5;
    for (let i = 0; i < m; i++) {
      for (let j = 2; j < span - 2; j++) {
        const d = jump(i, j);
        all[j] = d === d ? d : 0;
      }
      all[0] = all[1] = all[2];
      all[span - 1] = all[span - 2] = all[span - 3];
      for (let j = 0; j < no; j++) {
        const p = j + pad, sharp = Math.max(0, all[p] - 0.5 * (all[Math.max(0, p - 4)] + all[Math.min(span - 1, p + 4)]));
        step[i * no + j] = sharp;
        good[i * no + j] = sharp / (sharp + soften);
        let g = 0;
        for (let k = 1; k <= 5; k++) g = Math.max(g, G[i * span + p + k]);
        out[i * no + j] = p > stop[i] + 2 ? 0 : g;
        if (p > stop[i] + 2) good[i * no + j] = 0;
      }
    }
    return { m, no, from, pad, span, C, G, step, good, out, L };
  }

  lines(s: Strip, lean: number): Line[] {
    const { m, no, good, out, step, from } = s, best = new Float32Array(no), slope = new Int32Array(no), lm = Math.round(lean);
    const inc = lm > 24 ? 2 : 1;
    const value = new Float32Array(m * no);
    for (let k = 0; k < value.length; k++) value[k] = good[k] * (out[k] >= 2 ? 1 : out[k] === 1 ? 0.95 : 0.22) * (0.84 + 0.16 * Math.min(1, step[k] / 45));
    for (let j = 0; j < no; j++) for (let l = -lm; l <= lm; l += inc) {
      let sum = 0;
      for (let i = 0; i < m; i++) {
        const v = Math.round(j + ((i + 0.5) / m - 0.5) * l);
        if (v >= 0 && v < no) sum += value[i * no + v];
      }
      sum /= m;
      sum -= Math.abs(l) * 0.0004;
      if (sum > best[j]) {
        best[j] = sum;
        slope[j] = l;
      }
    }
    const list: Line[] = [];
    for (let j = 0; j < no; j++) {
      const f = best[j];
      if (f < 0.12) continue;
      let peak = true;
      for (let k = Math.max(0, j - 2); k <= Math.min(no - 1, j + 2); k++) if (best[k] > f || (best[k] === f && k < j)) peak = false;
      if (!peak) continue;
      let st = 0;
      for (let i = 0; i < m; i++) {
        const v = Math.round(j + ((i + 0.5) / m - 0.5) * slope[j]);
        if (v >= 0 && v < no) st += Math.min(60, step[i * no + v]);
      }
      list.push({ at: from + j, lean: slope[j], fit: f, step: st / m });
    }
    return list;
  }

  /** Mean colour between two lines, or in a thin band beside one line. */
  private tone(s: Strip, l: Line, from: number, m: Line, to: number): { colour: number[]; ground: number; spread: number } | null {
    const colour = [0, 0, 0], rows: number[] = [];
    let n = 0, ground = 0;
    const length = Math.round(m.at + to - (l.at + from));
    for (let r = 0; r <= length; r++) {
      let sum = 0, c = 0;
      for (let i = 0; i < s.m; i++) {
        const t = (i + 0.5) / s.m - 0.5, a = l.at + l.lean * t + from, e = m.at + m.lean * t + to, j = Math.round(a + (length ? ((e - a) * r) / length : 0)) - s.from + s.pad;
        if (j < 0 || j >= s.span) continue;
        const p = i * s.span + j, v = s.C[p * 3];
        if (v !== v) continue;
        n++;
        c++;
        if (s.G[p] === 1 || s.G[p] === 2) ground++;
        sum += (s.C[p * 3] + s.C[p * 3 + 1] + s.C[p * 3 + 2]) / 3;
        for (let q = 0; q < 3; q++) colour[q] += s.C[p * 3 + q];
      }
      if (c) rows.push(sum / c);
    }
    return n ? { colour: colour.map((v) => v / n), ground: ground / n, spread: rows.length > 2 ? Math.max(...rows) - Math.min(...rows) : 0 } : null;
  }

  /**
   * What lies between two parallel lines, going outward? A strip of picture, the paper border of the print,
   * or the gap to whatever comes next. A border has one even colour and is not the ground. A gap is ground, often with a shadow on it.
   */
  between(s: Strip, l: Line, m: Line): 'picture' | 'border' | 'gap' {
    const strip = m.at - l.at > 7 ? this.tone(s, l, 2.5, m, -3) : this.tone(s, l, 2, m, -1.5), into = this.tone(s, m, -4, m, -2), out = this.tone(s, m, 2, m, 4);
    if (!strip || !into || !out || strip.ground < 0.7) return 'picture';
    const { mean, grain } = this.ground, off = (c: number[]) => Math.sqrt(((c[0] - mean[0]) ** 2 + (c[1] - mean[1]) ** 2 + (c[2] - mean[2]) ** 2) / 3);
    const light = (c: number[]) => (c[0] + c[1] + c[2]) / 3;
    if (strip.spread > Math.max(2.5, 2 * grain, 0.4 * m.step)) return 'gap';
    // Leaving paper: from paper to ground, or from paper into its own shadow. Arriving at a neighbour: from shadow or ground to paper.
    const shadow = light(into.colour) - light(out.colour);
    return shadow > 1.2 || off(into.colour) > off(out.colour) + 0.4 ? 'border' : 'gap';
  }

  /** Two lines close together with darkened ground between them: the inner one is the paper, the outer one is where its shadow ends. */
  private darkSeam(s: Strip, l: Line, m: Line): boolean {
    if (l.fit < 0.4 || l.step < 3) return false;
    const near = m.at - l.at < 3.5, mid = this.tone(s, l, near ? 1 : 1.5, m, -1), out = this.tone(s, m, 2, m, 4);
    if (!mid || !out || mid.ground < 0.6 || out.ground < 0.6) return false;
    const light = (c: number[]) => c[0] + c[1] + c[2];
    return light(out.colour) - light(mid.colour) > 3 * Math.max(2, 2 * this.ground.grain);
  }

  /** Walk outward over the clear lines near a side, over picture and border, until a gap comes. */
  pick(s: Strip, list: Line[], start?: Line): Line | null {
    if (!list.length) return null;
    const top = Math.max(...list.map((l) => l.fit));
    if (top < 0.2) return null;
    const clear = list.filter((l) => l.fit >= Math.max(0.2, top * 0.72)).sort((p, q) => p.at - q.at);
    let cur = start ?? clear.shift()!;
    for (const l of clear) {
      if (l.at - cur.at < 9 && this.darkSeam(s, cur, l)) break;
      if (l.at - cur.at < 4) {
        if (l.step * l.fit > cur.step * cur.fit) cur = l;
      } else {
        const kind = this.between(s, cur, l);
        if (kind === 'gap') break;
        if (kind === 'border' || !start) cur = l;
      }
    }
    return cur === start ? null : cur;
  }

  refine(q: Quad, reach: number, leanDeg: number): Quad {
    const lines: [Pt, Pt][] = [];
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4];
      if (this.onEdge(a, b)) {
        lines.push([a, b]);
        continue;
      }
      const L = dist(a, b), s = this.strip(a, b, -reach, reach), l = this.pick(s, this.lines(s, L * Math.tan((leanDeg * Math.PI) / 180)));
      lines.push(l ? shift(a, b, l) : [a, b]);
    }
    return cross(lines) ?? q;
  }

  /** Is the step really there along the side? Looks one pixel to either side. */
  side(a: Pt, b: Pt, trim = 0.03): Side {
    if (this.onEdge(a, b)) return { seen: 1, step: 20, cut: true };
    const s = this.strip(a, b, -2, 2, trim);
    let n = 0, st = 0;
    for (let i = 0; i < s.m; i++) {
      let ok = false, d = 0;
      for (let j = 0; j < s.no; j++) {
        const k = i * s.no + j;
        if (s.good[k] > 0.5 && s.out[k] >= 1) ok = true;
        d = Math.max(d, s.step[k]);
      }
      if (ok) n++;
      st += Math.min(60, d);
    }
    return { seen: n / s.m, step: st / s.m, cut: false };
  }

  /** How much of the inside is not ground. */
  filled(q: Quad): number {
    const { w, h } = this.work, { far, base } = this.ground;
    let n = 0;
    for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
      const u = (i + 0.5) / 20, v = (j + 0.5) / 20;
      const x = (q[0][0] * (1 - u) + q[1][0] * u) * (1 - v) + (q[3][0] * (1 - u) + q[2][0] * u) * v;
      const y = (q[0][1] * (1 - u) + q[1][1] * u) * (1 - v) + (q[3][1] * (1 - u) + q[2][1] * u) * v;
      const k = Math.min(h - 1, Math.max(0, y | 0)) * w + Math.min(w - 1, Math.max(0, x | 0));
      if (far[k] > base) n++;
    }
    return n / 400;
  }

  rate(q: Quad): { score: number; sides: Side[] } {
    const sides = [0, 1, 2, 3].map((i) => this.side(q[i], q[(i + 1) % 4]));
    const seen = sides.map((s) => s.seen).sort((a, b) => a - b), fill = this.filled(q);
    const mean = (seen[0] + seen[1] + seen[2] + seen[3]) / 4;
    return { score: (0.65 * mean + 0.35 * seen[0]) * Math.min(1, fill / 0.3), sides };
  }

  /** Try to move single sides outward to a faint line: a white border on white, or a sky as bright as the lid. */
  widen(q: Quad, others: Quad[]): Quad {
    let cur = q, now = this.rate(cur);
    const { w, h } = this.work;
    for (let round = 0; round < 2; round++) {
      let changed = false;
      // First all four sides together: a white border has much the same width all round.
      const size = Math.min(dist(cur[0], cur[1]), dist(cur[1], cur[2]));
      const near = [0, 1, 2, 3].map((i) => this.farLine(cur[i], cur[(i + 1) % 4], 5, Math.round(Math.max(18, size * 0.16)), 0.3));
      if (near.filter((l, i) => l || this.onEdge(cur[i], cur[(i + 1) % 4])).length >= 3) {
        const next = cross([0, 1, 2, 3].map((i) => (near[i] ? shift(cur[i], cur[(i + 1) % 4], near[i]!) : [cur[i], cur[(i + 1) % 4]])));
        if (next && isConvex(next)) {
          const r = this.rate(next);
          if (r.score > Math.max(0.55, now.score - 0.12) && !others.some((o) => overlap(o, next) > 0.02 * Math.abs(area(o)))) {
            cur = next;
            now = r;
            changed = true;
          }
        }
      }
      for (let i = 0; i < 4; i++) {
        const a = cur[i], b = cur[(i + 1) % 4], c = cur[(i + 2) % 4], d = cur[(i + 3) % 4];
        if (this.onEdge(a, b)) continue;
        const depth = Math.round(Math.min(Math.hypot(w, h), Math.max(dist(a, d), dist(a, b) * 1.2)));
        const strip = this.strip(a, b, 6, depth, 0.02), found = this.lines(strip, Math.min(14, dist(a, b) * 0.025)).filter((l) => l.fit >= 0.36).sort((x, y) => y.fit - x.fit);
        for (const l of found.slice(0, 4)) {
          if (!this.paper(strip, l)) continue;
          const [p, r] = shift(a, b, l), na = meet(p, r, d, a), nb = meet(p, r, b, c);
          if (!na || !nb) continue;
          // The new pieces of the two neighbour sides must be visible too.
          const s1 = this.side(na, a, 0.06), s2 = this.side(b, nb, 0.06), top = this.side(na, nb);
          if (top.seen < 0.55 || Math.min(s1.seen, s2.seen) < 0.5) continue;
          const next = cur.slice() as Quad;
          next[i] = na;
          next[(i + 1) % 4] = nb;
          const fresh = this.rate(next);
          if (!isConvex(next) || fresh.score < now.score - 0.1 || fresh.score < 0.55) continue;
          // Stay clear of neighbours: the start of a neighbour's shadow looks like an edge too.
          const [e, g] = shift(a, b, { ...l, at: l.at + 12 }), wideA = meet(e, g, d, a), wideB = meet(e, g, b, c);
          if (!wideA || !wideB) continue;
          const guard = next.slice() as Quad;
          guard[i] = wideA;
          guard[(i + 1) % 4] = wideB;
          if (others.some((o) => overlap(o, guard) > 0)) continue;
          cur = next;
          now = fresh;
          changed = true;
          break;
        }
      }
      if (!changed) break;
    }
    return cur;
  }

  /** Is the strip from the old side out to this line paper, and not just more ground? */
  private paper(s: Strip, l: Line): boolean {
    const start = { at: 0, lean: 0, fit: 1, step: 60 }, kind = this.between(s, start, l);
    if (kind === 'gap') return false;
    if (kind === 'picture') return true;
    const strip = this.tone(s, start, 3, l, -3), out = this.tone(s, l, 2, l, 4), { mean, grain } = this.ground;
    if (!strip || !out) return false;
    const diff = (p: number[], q: number[]) => Math.sqrt(((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2) / 3);
    return diff(strip.colour, mean) > Math.max(1.5, 1.2 * grain) || (l.fit > 0.6 && diff(strip.colour, out.colour) > Math.max(6, 4 * grain));
  }

  farLine(a: Pt, b: Pt, from: number, to: number, least: number): Line | null {
    if (this.onEdge(a, b)) return null;
    const s = this.strip(a, b, from, to, 0.02);
    return this.pick(s, this.lines(s, Math.min(14, dist(a, b) * 0.025)).filter((l) => l.fit >= least), { at: 0, lean: 0, fit: 1, step: 60 });
  }
}

/** The side a-b moved to a line found in its strip. */
function shift(a: Pt, b: Pt, l: Line): [Pt, Pt] {
  const L = dist(a, b), nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L, o0 = l.at - l.lean / 2, o1 = l.at + l.lean / 2;
  return [[a[0] + nx * o0, a[1] + ny * o0], [b[0] + nx * o1, b[1] + ny * o1]];
}

function cross(lines: [Pt, Pt][]): Quad | null {
  const out: Pt[] = [];
  for (let i = 0; i < 4; i++) {
    const p = meet(...lines[(i + 3) % 4], ...lines[i]);
    if (!p) return null;
    out.push(p);
  }
  return out as Quad;
}

// --------------------------------------------------------------------------------------------------------------- search

interface Candidate {
  quad: Quad;
  score: number;
  sides: Side[];
}

export interface Trace {
  (stage: string, quads: Quad[], note?: string): void;
}

/** For the second look: only this area is searched, and the prints that were found before stay as they are. */
interface Again {
  ground: Ground;
  area: Uint8Array;
  taken: Quad[];
  /** A frame that may hold two prints. It is not offered again. */
  not?: Quad;
}

function search(work: Work, region: Uint8Array, rim: Uint8Array, regionArea: number, tiltFree: number, trace?: Trace, again?: Again): { found: Candidate[]; pages: Candidate[]; ground: Ground | null } {
  const ground = again?.ground ?? learnGround(work, region, rim);
  if (!ground) return { found: [], pages: [], ground };
  const { w, h } = work, f = new Finder(work, ground, region), long = Math.sqrt(regionArea);
  const leastSide = long * 0.07, leastArea = regionArea * 0.006;
  const raw: Quad[] = [];
  const add = (q: Quad) => {
    const s = [dist(q[0], q[1]), dist(q[1], q[2])];
    if (Math.min(...s) < leastSide || Math.max(...s) / Math.min(...s) > 4 || Math.abs(area(q)) < leastArea) return;
    if (!raw.some((r) => iou(r, q) > 0.965)) raw.push(q);
  };

  const levels: number[] = [];
  for (const m of [1, 1.8, 3.2, 6, 11, 20]) {
    const t = ground.base * m;
    if (t < 110) levels.push(t);
  }
  const gaps = new GapFinder(work, ground), joined: Quad[] = [];
  const known: { quad: Quad; fill: number }[] = [];
  const explain = (blob: Int32Array, depth: number) => {
    const box = boxAround(blob, w, h);
    if (!box || Math.min(box.u1 - box.u0, box.v1 - box.v0) < leastSide) return;
    const here = turnedRect(box.angle, box.u0, box.v0, box.u1, box.v1);
    if (known.some((k) => Math.abs(k.fill - box.fill) < 0.08 && iou(k.quad, here) > 0.97)) return;
    known.push({ quad: here, fill: box.fill });
    const parts = again && depth < 4 ? atNeck(blob, w, h, leastSide) : null;
    if (parts) for (const part of parts) explain(part, depth + 1);
    const gap = !parts && depth < 6 && Math.max(box.u1 - box.u0, box.v1 - box.v0) > 2 * leastSide ? gaps.find(blob, box, Math.round(leastSide)) : null;
    if (gap) {
      const side = (k: number) => ((k % w) + 0.5) * gap.nx + (Math.floor(k / w) + 0.5) * gap.ny < gap.at;
      explain(blob.filter(side), depth + 1);
      explain(blob.filter((k) => !side(k)), depth + 1);
      joined.push(here);
      if (depth > 0) return;
    }
    if (box.fill > 0.45) add(here);
  };
  for (const t of levels) {
    const mask = new Uint8Array(w * h);
    for (let k = 0; k < mask.length; k++) if (ground.far[k] > t && (!again || again.area[k])) mask[k] = 1;
    const open = spread(spread(mask, w, h, 2, false), w, h, 2, true);
    const shut = spread(spread(mask, w, h, 4, true), w, h, 4, false);
    for (const m of t === levels[0] ? [open, shut] : [mask, open, shut]) for (const b of blobs(m, w, h, leastArea * 0.4)) explain(b, 0);
  }
  trace?.('blobs', raw, `base ${ground.base.toFixed(1)} noise ${ground.noise.toFixed(2)}`);

  let list: Candidate[] = [];
  for (const q0 of raw) {
    const size = Math.min(dist(q0[0], q0[1]), dist(q0[1], q0[2]));
    let q = f.refine(q0, Math.round(Math.max(8, Math.min(22, size * 0.07))), tiltFree);
    q = f.refine(q, 5, 1.2);
    if (!isConvex(q) || Math.min(dist(q[0], q[1]), dist(q[1], q[2])) < leastSide) continue;
    if (Math.abs(area(q)) < leastArea || Math.abs(area(q)) > regionArea * 1.02) continue;
    const r = f.rate(q);
    if (r.score < 0.4) continue;
    if (list.some((c) => iou(c.quad, q) > 0.985 && c.score >= r.score)) continue;
    list.push({ quad: q, ...r });
  }
  trace?.('rated', list.map((c) => c.quad), list.map((c) => c.score.toFixed(2)).join(' '));

  // A rectangle that is mostly ground with several good prints in it is not a print.
  const inner = (a: Candidate) => {
    const kids: Candidate[] = [], aa = Math.abs(area(a.quad));
    for (const b of list.filter((c) => c !== a && c.score > 0.62 && Math.abs(area(c.quad)) < aa * 0.8).sort((x, y) => y.score - x.score)) {
      const ab = Math.abs(area(b.quad));
      if (overlap(a.quad, b.quad) < ab * 0.93 || kids.some((k) => overlap(k.quad, b.quad) > ab * 0.1)) continue;
      kids.push(b);
    }
    return kids;
  };
  const loose = new Set<Candidate>();
  for (const a of list) {
    const kids = inner(a);
    if (kids.length < 2) continue;
    let rest = 0, plain = 0;
    for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
      const u = (i + 0.5) / 40, v = (j + 0.5) / 40, q = a.quad;
      const x = (q[0][0] * (1 - u) + q[1][0] * u) * (1 - v) + (q[3][0] * (1 - u) + q[2][0] * u) * v, y = (q[0][1] * (1 - u) + q[1][1] * u) * (1 - v) + (q[3][1] * (1 - u) + q[2][1] * u) * v;
      if (kids.some((k) => inside(k.quad, x, y))) continue;
      rest++;
      if (ground.like[Math.min(h - 1, Math.max(0, y | 0)) * w + Math.min(w - 1, Math.max(0, x | 0))]) plain++;
    }
    const covered = kids.reduce((s, k) => s + Math.abs(area(k.quad)), 0) / Math.abs(area(a.quad));
    const split = joined.some((q) => iou(q, a.quad) > 0.9);
    if (rest === 0 || plain / rest > 0.5 || covered > 0.9 || (split && covered > 0.4)) loose.add(a);
  }
  list = list.filter((c) => !loose.has(c));
  const pages = [...loose].filter((c) => c.score > 0.75 && Math.abs(area(c.quad)) > regionArea * 0.22 && !joined.some((q) => iou(q, c.quad) > 0.9)).sort((x, y) => y.score - x.score);

  const value = (c: Candidate) => c.score * Math.pow(Math.abs(area(c.quad)) / regionArea, 0.12);
  list.sort((a, b) => value(b) - value(a));
  const keep: Candidate[] = [], taken = again?.taken ?? [];
  /** Three sides are clear, and the fourth runs along the lid or a print that was found before. It will be marked as unsure. */
  const hidden = (c: Candidate) => {
    const weak = c.sides.reduce((s, side, i) => (side.seen < c.sides[s].seen ? i : s), 0), a = c.quad[weak], b = c.quad[(weak + 1) % 4], L = dist(a, b) || 1;
    if (c.sides.some((s, i) => i !== weak && s.seen < 0.85)) return false;
    let n = 0;
    for (let i = 0; i < 20; i++) {
      const t = (i + 0.5) / 20, x = a[0] + (b[0] - a[0]) * t + (4 * (b[1] - a[1])) / L, y = a[1] + (b[1] - a[1]) * t - (4 * (b[0] - a[0])) / L;
      if (x < 0 || y < 0 || x >= w || y >= h || !region[(y | 0) * w + (x | 0)] || taken.some((q) => inside(q, x, y))) n++;
    }
    return n >= 10;
  };
  for (const c of list) {
    if (c.score < (again ? 0.6 : 0.5) && !(again && c.score > 0.42 && hidden(c))) continue;
    const ac = Math.abs(area(c.quad));
    if (again?.not && iou(again.not, c.quad) > 0.75) continue;
    if (taken.some((q) => overlap(q, c.quad) > 0.08 * Math.min(ac, Math.abs(area(q))))) continue;
    if (keep.some((k) => overlap(k.quad, c.quad) > (again ? 0.14 : 0.08) * Math.min(ac, Math.abs(area(k.quad))))) continue;
    keep.push(c);
  }
  trace?.('kept', keep.map((c) => c.quad), keep.map((c) => c.score.toFixed(2)).join(' '));
  for (const c of keep) {
    const q = f.widen(c.quad, [...taken, ...keep.filter((k) => k !== c).map((k) => k.quad)]);
    if (q !== c.quad) {
      c.quad = f.refine(q, 3, 0.8);
      Object.assign(c, f.rate(c.quad));
    }
  }
  trace?.('wide', keep.map((c) => c.quad), keep.map((c) => c.score.toFixed(2)).join(' '));
  return { found: keep, pages, ground };
}

function wholeRegion(w: number, h: number): { region: Uint8Array; rim: Uint8Array } {
  const region = new Uint8Array(w * h).fill(1), rim = new Uint8Array(w * h), m = Math.max(4, Math.round(Math.min(w, h) * 0.03));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < m || y < m || x >= w - m || y >= h - m) rim[y * w + x] = 1;
  return { region, rim };
}

function quadRegion(w: number, h: number, q: Quad): { region: Uint8Array; rim: Uint8Array } {
  const region = new Uint8Array(w * h), rim = new Uint8Array(w * h), size = Math.min(dist(q[0], q[1]), dist(q[1], q[2]));
  const lines = [0, 1, 2, 3].map((i) => {
    const a = q[i], b = q[(i + 1) % 4], L = dist(a, b), nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    return [nx, ny, nx * a[0] + ny * a[1]];
  });
  const inset = Math.max(4, size * 0.008), band = Math.max(8, size * 0.035);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let d = Infinity;
    for (const l of lines) d = Math.min(d, l[0] * (x + 0.5) + l[1] * (y + 0.5) - l[2]);
    if (d > inset) {
      region[y * w + x] = 1;
      if (d < inset + band) rim[y * w + x] = 1;
    }
  }
  return { region, rim };
}

/** Marks everything inside the quads, and a little around them. */
function covered(w: number, h: number, quads: Quad[], margin: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (const q of quads) {
    const lines = [0, 1, 2, 3].map((i) => {
      const a = q[i], b = q[(i + 1) % 4], L = dist(a, b) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
      return [nx, ny, nx * a[0] + ny * a[1] - margin];
    });
    const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
    for (let y = Math.max(0, Math.floor(Math.min(...ys) - margin)); y < Math.min(h, Math.max(...ys) + margin); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs) - margin)); x < Math.min(w, Math.max(...xs) + margin); x++) {
      if (lines.every((l) => l[0] * (x + 0.5) + l[1] * (y + 0.5) >= l[2])) out[y * w + x] = 1;
    }
  }
  return out;
}

/** Without the edge of the scanner lid: a strip that is not background along nearly a whole side of the scan. */
function withoutLid(work: Work, ground: Ground, region: Uint8Array): Uint8Array {
  const { w, h } = work, out = region.slice(), limit = Math.max(ground.base * LEFT.level, ground.base + LEFT.more);
  for (const [along, deep, at] of [[w, h, (i: number, d: number) => d * w + i], [w, h, (i: number, d: number) => (h - 1 - d) * w + i], [h, w, (i: number, d: number) => i * w + d], [h, w, (i: number, d: number) => i * w + w - 1 - d]] as [number, number, (i: number, d: number) => number][]) {
    let lid = 0;
    for (let d = 0; d < deep * 0.15; d++) {
      let n = 0;
      for (let i = 0; i < along; i++) if (!region[at(i, d)] || ground.far[at(i, d)] > limit) n++;
      if (n > 0.93 * along) lid = d + 1;
      else if (d > lid + 3) break;
    }
    // Deeper than that it is a picture.
    if (lid && lid < deep * 0.12) for (let d = 0; d < lid + 3; d++) for (let i = 0; i < along; i++) out[at(i, d)] = 0;
  }
  return out;
}

/** This area and everything that hangs together with it and is neither background nor covered. */
function joinedTo(work: Work, ground: Ground, region: Uint8Array, cover: Uint8Array, from: Uint8Array): Uint8Array {
  const { w, h } = work, out = from.slice(), limit = ground.base * LEFT.level, queue: number[] = [];
  for (let k = 0; k < out.length; k++) if (out[k]) queue.push(k);
  while (queue.length) {
    const k = queue.pop()!, x = k % w;
    for (const n of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) if (n >= 0 && n < w * h && !out[n] && region[n] && !cover[n] && ground.far[n] > limit) {
      out[n] = 1;
      queue.push(n);
    }
  }
  return out;
}

/** Larger areas of the region that are neither ground nor covered. Dust, pen strokes and shadows are too thin or too close to the ground. */
function leftOver(work: Work, ground: Ground, region: Uint8Array, cover: Uint8Array, regionArea: number): Quad[] {
  const { w, h } = work, long = Math.sqrt(regionArea), mask = new Uint8Array(w * h), limit = Math.max(ground.base * LEFT.level, ground.base + LEFT.more);
  for (let k = 0; k < mask.length; k++) if (region[k] && !cover[k] && !ground.like[k] && ground.far[k] > limit) mask[k] = 1;
  const r = Math.max(2, Math.round(long * LEFT.thin)), thick = spread(spread(spread(mask, w, h, 3, true), w, h, 3 + r, false), w, h, r, true);
  const out: Quad[] = [];
  for (const b of blobs(thick, w, h, regionArea * LEFT.area)) {
    const box = boxAround(b, w, h);
    if (!box || Math.min(box.u1 - box.u0, box.v1 - box.v0) < long * LEFT.side) continue;
    // The frame is a first offer to a person: rather a little too large than too small.
    const du = 4 + 0.03 * (box.u1 - box.u0), dv = 4 + 0.03 * (box.v1 - box.v0);
    out.push(turnedRect(box.angle, box.u0 - du, box.v0 - dv, box.u1 + du, box.v1 + dv));
  }
  return out;
}
/** Limits for a leftover, as parts of the size of the place. On the working sets, half as thick and half as large gave no false warning either. */
const LEFT = { level: 1.8, more: 3, thin: 0.007, area: 0.004, side: 0.04 };

/**
 * A shadow is ground that gets darker and darker towards the paper. Follow it inward from the ground and return where it ends,
 * as a distance outward from the side a-b (negative = further in), or null when there is no shadow here.
 */
function underShadow(img: Pixels, a: Pt, b: Pt, scale: number, ground: Ground, work: Work): number | null {
  const { width: W, height: H, data, channels: ch } = img, L = dist(a, b), ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L, nx = ey, ny = -ex;
  const step = Math.max(0.5, scale / 3), from = 6 * scale, n = Math.round((17 * scale) / step), m = 48;
  const tone = new Float32Array(n), off = new Float32Array(n), num = new Float32Array(n), all = new Float32Array(n * m).fill(NaN);
  for (let k = 0; k < m; k++) {
    const t = L * (0.05 + (0.9 * (k + 0.5)) / m);
    for (let j = 0; j < n; j++) {
      const o = from - j * step;
      let r = 0, g = 0, bl = 0, c = 0;
      for (let q = -2; q <= 2; q++) {
        const x = Math.floor(a[0] + ex * (t + q * 1.3) + nx * o), y = Math.floor(a[1] + ey * (t + q * 1.3) + ny * o);
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const p = (y * W + x) * ch;
        r += data[p];
        g += data[p + 1];
        bl += data[p + 2];
        c++;
      }
      if (c < 5) continue;
      r /= c;
      g /= c;
      bl /= c;
      const wx = ((a[0] + ex * t + nx * o) * work.w) / W, wy = ((a[1] + ey * t + ny * o) * work.h) / H, g0 = ground.at(wx, wy, 0), g1 = ground.at(wx, wy, 1), g2 = ground.at(wx, wy, 2);
      const v = (r * g0 + g * g1 + bl * g2) / (g0 * g0 + g1 * g1 + g2 * g2 + 1e-6);
      tone[j] += v;
      all[j * m + k] = v;
      off[j] += Math.min(40, Math.sqrt(((r - v * g0) ** 2 + (g - v * g1) ** 2 + (bl - v * g2) ** 2) / 3));
      num[j]++;
    }
  }
  const lag = Math.max(1, Math.round(scale / step)), bad = Math.max(3, 3 * ground.grain + 1.5);
  let j = 0;
  while (j < n && num[j] < m * 0.5) j++;
  for (let i = 0; i < n; i++) if (num[i]) {
    tone[i] /= num[i];
    off[i] /= num[i];
  }
  // How much the brightness jumps from one spot to the next along the side. Shadow is smooth, gravel or leaves are not.
  const vary = (i: number) => {
    const v: number[] = [];
    for (let k = 1; k < m; k++) {
      const d = Math.abs(all[i * m + k] - all[i * m + k - 1]);
      if (d === d) v.push(d);
    }
    return v.length < 8 ? 0 : v.sort((p, q) => p - q)[v.length >> 1];
  };
  // Start on real ground.
  while (j < n && (off[j] > bad || tone[j] < 0.965)) j++;
  const calm = j < n ? vary(j) : 0;
  let low = tone[j], end = -1;
  for (; j < n; j++) {
    const drop = j >= lag ? tone[j - lag] - tone[j] : 0;
    if (off[j] > bad || tone[j] > low + 0.02 || drop > 0.2 || tone[j] < 0.25 || vary(j) > calm * 2.5 + 0.035) {
      end = j;
      break;
    }
    low = Math.min(low, tone[j]);
  }
  return end > 0 && low < 0.94 ? from - (end - 0.5) * step : null;
}

/** Distance in scan pixels from the side a-b outward to the middle of a known gap, if one lies right there. */
function gapAhead(a: Pt, b: Pt, ground: Ground, work: Work, W: number, H: number, scale: number): number | null {
  const L = dist(a, b), nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L, list: number[] = [];
  for (let k = 0; k < 40; k++) {
    const t = 0.05 + (0.9 * k) / 39;
    for (let o = -3; o < 7; o += 0.5) {
      const x = Math.floor(((a[0] + (b[0] - a[0]) * t + nx * o * scale) * work.w) / W), y = Math.floor(((a[1] + (b[1] - a[1]) * t + ny * o * scale) * work.h) / H);
      if (x >= 0 && y >= 0 && x < work.w && y < work.h && ground.gap[y * work.w + x]) {
        list.push(o + 2);
        break;
      }
    }
  }
  return list.length < 20 ? null : list.sort((p, q) => p - q)[list.length >> 1] * scale;
}

/** Place every side again on the full-size scan, to a part of a pixel. */
function sharpen(img: Pixels, q: Quad, scale: number, ground: Ground, work: Work, edge: (a: Pt, b: Pt) => boolean): Quad {
  const { width: W, height: H, data, channels: ch } = img, step = Math.max(0.5, scale / 3), half = Math.max(1, scale * 0.6);
  const lines: [Pt, Pt][] = [];
  for (let i = 0; i < 4; i++) {
    let a = q[i], b = q[(i + 1) % 4];
    if (edge(a, b)) {
      lines.push([a, b]);
      continue;
    }
    let reach = Math.max(3, 2.2 * scale);
    const wall = gapAhead(a, b, ground, work, W, H, scale);
    const paper = underShadow(img, a, b, scale, ground, work);
    if (paper !== null) {
      [a, b] = shift(a, b, { at: paper, lean: 0, fit: 1, step: 0 });
      reach = Math.max(2, 1.3 * scale);
    }
    const limit = wall === null ? Infinity : wall - (paper ?? 0);
    const L = dist(a, b), ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L, nx = ey, ny = -ex;
    const m = Math.min(260, Math.max(30, Math.round(L / Math.max(2, scale * 2)))), n = Math.round((2 * (reach + half)) / step) + 1;
    const prof = new Float32Array(n * 3), ts: number[] = [], os: number[] = [], ws: number[] = [];
    const wide = Math.min(6, Math.max(1, Math.round((0.9 * L) / m / 1.5))), lag = Math.max(1, Math.round(half / step));
    const jump = (j: number) => Math.hypot(prof[(j - lag) * 3] - prof[(j + lag) * 3], prof[(j - lag) * 3 + 1] - prof[(j + lag) * 3 + 1], prof[(j - lag) * 3 + 2] - prof[(j + lag) * 3 + 2]);
    for (let k = 0; k < m; k++) {
      const t = L * (0.03 + (0.94 * (k + 0.5)) / m);
      prof.fill(0);
      let bad = false;
      for (let r = 0; r < wide && !bad; r++) {
        const tt = t + (r - (wide - 1) / 2) * 1.5;
        for (let j = 0; j < n; j++) {
          const o = -reach - half + j * step, x = a[0] + ex * tt + nx * o - 0.5, y = a[1] + ey * tt + ny * o - 0.5;
          if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) {
            bad = true;
            break;
          }
          const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, p = (y0 * W + x0) * ch, d = W * ch;
          for (let c = 0; c < 3; c++) prof[j * 3 + c] += (data[p + c] * (1 - fx) + data[p + ch + c] * fx) * (1 - fy) + (data[p + d + c] * (1 - fx) + data[p + d + ch + c] * fx) * fy;
        }
      }
      if (bad) continue;
      let best = 0, at = 0;
      for (let j = lag; j < n - lag; j++) {
        const o = -reach - half + j * step, d = jump(j) * (1 - 0.35 * Math.abs(o / reach));
        if (o > limit) break;
        if (d > best) {
          best = d;
          at = j;
        }
      }
      if (best <= 0 || at <= lag || at >= n - lag - 1) continue;
      const l = jump(at - 1), c = jump(at), r = jump(at + 1), den = l - 2 * c + r;
      ts.push(t / L - 0.5);
      os.push(-reach - half + (at + (den < 0 ? (0.5 * (l - r)) / den : 0)) * step);
      ws.push(Math.min(c / wide, 40));
    }
    // Straight line through the points; points far from it lose their weight.
    let c0 = 0, c1 = 0;
    if (ts.length >= m * 0.3) {
      const s = os.slice().sort((x, y) => x - y);
      c0 = s[s.length >> 1];
      for (let round = 0; round < 12; round++) {
        const lim = Math.max(0.35 * scale, reach * Math.pow(0.7, round));
        let sw = 1e-9, st = 0, so = 0, stt = 0, sto = 0;
        for (let k = 0; k < ts.length; k++) {
          const e = Math.abs(os[k] - c0 - c1 * ts[k]), u = ws[k] / (1 + (e / lim) ** 4);
          sw += u;
          st += u * ts[k];
          so += u * os[k];
          stt += u * ts[k] * ts[k];
          sto += u * ts[k] * os[k];
        }
        const den = sw * stt - st * st;
        c1 = den > 1e-9 ? (sw * sto - st * so) / den : 0;
        c0 = (so - c1 * st) / sw;
      }
      if (Math.abs(c0) > reach || Math.abs(c1) > reach * 2) c0 = c1 = 0;
    }
    lines.push(shift(a, b, { at: c0, lean: c1, fit: 0, step: 0 }));
  }
  const out = cross(lines);
  return out && isConvex(out) ? out : q;
}

/** Find all prints on one scan. */
export function detect(img: Pixels, trace?: Trace): Detection {
  const { found, missed } = examine(img, trace);
  return { found, missed };
}

/** The same, with a function that tells which larger areas would be left over if only these prints had been cut out. */
export function examine(img: Pixels, trace?: Trace): Detection & { left: (cut: Quad[]) => Quad[] } {
  const small = shrink(img), work: Work = { w: small.w, h: small.h, scale: small.scale, raw: small.px, soft: soften(small.px, small.w, small.h) };
  const { w, h } = work, whole = wholeRegion(w, h);
  const first = search(work, whole.region, whole.rim, w * h, 4, trace);
  const result: { c: Candidate; page: boolean; ground: Ground }[] = [];
  /** The scan itself and every album page that was opened: places with a ground of their own. */
  interface Place { quad: Quad | null; region: Uint8Array; rim: Uint8Array; size: number; tilt: number; ground: Ground }
  const pages: Place[] = [];
  /** Look for prints inside a big rectangle. Only an album page is mostly its own plain ground once the prints are taken out. */
  const openPage = (c: Candidate): Candidate[] | null => {
    const size = Math.abs(area(c.quad));
    if (size < w * h * 0.22) return null;
    const r = quadRegion(w, h, c.quad), again = search(work, r.region, r.rim, size, 9, trace), kids = again.found.filter((k) => k.score > 0.6);
    if (!again.ground || !kids.length) return null;
    let rest = 0, plain = 0;
    for (let k = 0; k < w * h; k += 7) {
      if (!r.region[k] || kids.some((q) => inside(q.quad, k % w, Math.floor(k / w)))) continue;
      rest++;
      if (again.ground.like[k]) plain++;
    }
    const covered = kids.reduce((s, k) => s + Math.abs(area(k.quad)), 0) / size, share = rest ? plain / rest : 1;
    if (!((kids.length >= 2 && share > 0.72) || (kids.length === 1 && covered < 0.42 && share > 0.9))) return null;
    for (const k of kids) result.push({ c: k, page: kids.length === 1, ground: again.ground });
    pages.push({ quad: c.quad, ...r, size, tilt: 9, ground: again.ground });
    return kids;
  };
  let loose = first.found, opened = false;
  for (const p of first.pages.slice(0, 1)) {
    const on = loose.filter((c) => overlap(c.quad, p.quad) > 0.8 * Math.abs(area(c.quad))), before = result.length, kids = openPage(p);
    if (!kids) continue;
    opened = true;
    if (kids.length >= on.length) loose = loose.filter((c) => !on.includes(c));
    else {
      result.length = before;
      pages.pop();
    }
  }
  for (const c of loose) if (openPage(c)) opened = true;
  else result.push({ c, page: false, ground: first.ground! });

  // A second look at what is left over. What was found before stays as it is.
  const places: Place[] = first.ground ? [{ quad: null, region: withoutLid(work, first.ground, whole.region), rim: whole.rim, size: w * h, tilt: 4, ground: first.ground }, ...pages] : [];
  const takenIn = (p: Place, list: { c: Candidate }[]) => [...list.map((r) => r.c.quad), ...pages.filter((o) => o !== p && p.quad === null).map((o) => o.quad!)];
  const more: typeof result = [];
  const unclear = (c: Candidate) => {
    const a = dist(c.quad[0], c.quad[1]) + dist(c.quad[2], c.quad[3]), b = dist(c.quad[1], c.quad[2]) + dist(c.quad[3], c.quad[0]);
    return Math.min(...c.sides.map((s) => s.seen)) < 0.6 || Math.max(a, b) / Math.min(a, b) > 1.95;
  };
  // A doubtful frame may hold two prints that touch. It gives way only to clear prints that fill it.
  for (const p of places) for (const r of result.filter((x) => x.ground === p.ground && unclear(x.c))) {
    const taken = takenIn(p, result.filter((x) => x !== r)), cover = covered(w, h, taken, 6), here = joinedTo(work, p.ground, p.region, cover, covered(w, h, [r.c.quad], 6)), size = Math.abs(area(r.c.quad));
    const two = search(work, p.region, p.rim, p.size, p.tilt, trace && ((stage, quads, note) => trace(`inside ${stage}`, quads, note)), { ground: p.ground, area: here.map((v, k) => (v && p.region[k] && !cover[k] ? 1 : 0)), taken, not: r.c.quad }).found;
    // Or it is a part of one print, and the second look sees all of it.
    const better = two.length === 1 && two[0].score > r.c.score + 0.1 && overlap(two[0].quad, r.c.quad) > 0.93 * size;
    if (!better && (two.length < 2 || two.some((c) => c.score < Math.min(0.8, r.c.score + 0.2) || c.score < r.c.score - 0.05 || (unclear(c) && c.score < r.c.score + 0.2)))) continue;
    if (!leftOver(work, p.ground, here, covered(w, h, two.map((c) => c.quad), 6), p.size).length && two.reduce((s, c) => s + Math.abs(area(c.quad)), 0) > 0.6 * size) result.splice(result.indexOf(r), 1, ...two.map((c) => ({ ...r, c })));
  }
  for (const p of places) {
    const taken = takenIn(p, [...result, ...more]), cover = covered(w, h, taken, 6);
    if (!leftOver(work, p.ground, p.region, cover, p.size).length) continue;
    const second = search(work, p.region, p.rim, p.size, p.tilt, trace && ((stage, quads, note) => trace(`second ${stage}`, quads, note)), { ground: p.ground, area: p.region.map((v, k) => (cover[k] ? 0 : v)), taken });
    for (const c of second.found) more.push({ c, page: false, ground: p.ground });
  }

  const finder = first.ground ? new Finder(work, first.ground, whole.region) : null;
  // A photo that was cut out before has no background. Keep it as it is, do not cut the sky out of it.
  if (first.ground && !opened && result.length < 4) {
    const like = first.ground.like;
    let rim = 0, calm = 0;
    for (let k = 0; k < w * h; k += 7) if (whole.rim[k]) {
      rim++;
      if (like[k]) calm++;
    }
    /** How much of the area outside these prints is background. */
    const plain = (list: typeof result) => {
      let rest = 0, n = 0;
      for (let k = 0; k < w * h; k += 7) if (!list.some((q) => inside(q.c.quad, k % w, Math.floor(k / w)))) {
        rest++;
        if (like[k]) n++;
      }
      return n / Math.max(1, rest);
    };
    const share = plain(result), weak = (c: Candidate) => c.score < 0.9 || share < 0.7 || c.quad.filter((p, i) => finder!.onEdge(p, c.quad[(i + 1) % 4])).length >= 3;
    if (Math.min(w, h) > 60 && (share < 0.955 || calm < 0.55 * rim) && result.every((r) => weak(r.c))) {
      // Unless the second look explains all of it. Two prints that touch hide a part of each other's side, so they may score less.
      const all = [...result, ...more], clear = more.length > 0 && calm >= 0.55 * rim && more.every((r) => r.c.score > (all.length > 1 ? 0.7 : 0.85)) && plain(all) >= (all.length > 1 ? 0.97 : 0.955);
      if (!clear) return { found: [{ quad: [[0, 0], [img.width, 0], [img.width, img.height], [0, img.height]], score: 0.5, doubts: ['whole'] }], missed: [], left: () => [] };
    }
  }
  result.push(...more);
  const toScan = (q: Quad) => q.map(([x, y]) => [Math.min(img.width, Math.max(0, (x * img.width) / w)), Math.min(img.height, Math.max(0, (y * img.height) / h))] as Pt) as Quad;
  const left = (cut: Quad[]) => {
    const small = cut.map((q) => q.map(([x, y]) => [(x * w) / img.width, (y * h) / img.height] as Pt) as Quad);
    return places.flatMap((p) => leftOver(work, p.ground, p.region, covered(w, h, [...small, ...(p.quad ? [] : pages.map((o) => o.quad!))], 6), p.size)).map((q) => upright(toScan(q)));
  };
  const found: Found[] = result.map(({ c, page, ground }) => {
    const full = c.quad.map(([x, y]) => [(x * img.width) / w, (y * img.height) / h] as Pt) as Quad;
    const quad = upright(sharpen(img, full, small.scale, ground, work, (a, b) => {
      const s: [Pt, Pt] = [[(a[0] * w) / img.width, (a[1] * h) / img.height], [(b[0] * w) / img.width, (b[1] * h) / img.height]];
      return finder ? finder.onEdge(...s) : false;
    }));
    for (const p of quad) {
      p[0] = Math.min(img.width, Math.max(0, p[0]));
      p[1] = Math.min(img.height, Math.max(0, p[1]));
    }
    const doubts: Doubt[] = [], a = (dist(quad[0], quad[1]) + dist(quad[2], quad[3])) / 2, b = (dist(quad[1], quad[2]) + dist(quad[3], quad[0])) / 2;
    if (Math.min(...c.sides.map((s) => s.seen)) < 0.6) doubts.push('faint-side');
    if (Math.max(a, b) / Math.min(a, b) > 1.95) doubts.push(Math.max(a, b) / Math.min(a, b) < 3.4 ? 'maybe-two' : 'odd-shape');
    if (page) doubts.push('page-or-print');
    return { quad, score: c.score, doubts };
  });
  // Reading order: rows from the top, each from the left.
  const mid = (f: Found) => [(f.quad[0][0] + f.quad[2][0]) / 2, (f.quad[0][1] + f.quad[2][1]) / 2];
  const high = found.map((f) => dist(f.quad[1], f.quad[2])).sort((a, b) => a - b)[found.length >> 1] ?? 1;
  found.sort((a, b) => mid(a)[1] - mid(b)[1]);
  const rows: Found[][] = [];
  for (const f of found) {
    const r = rows[rows.length - 1];
    if (r && mid(f)[1] - mid(r[0])[1] < high * 0.5) r.push(f);
    else rows.push([f]);
  }
  return { found: rows.flatMap((r) => r.sort((a, b) => mid(a)[0] - mid(b)[0])), missed: left(found.map((f) => f.quad)), left };
}
