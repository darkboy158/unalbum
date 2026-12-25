// Gentle colour repair for faded prints. It only moves tones: every pixel is changed by the same smooth curves.
// It never looks at what is in the picture and never adds anything.
import type { Pixels } from './types.ts';

export interface Repair {
  /** 'colour': a curve for each of red, green and blue. 'tone': only the light changes, so a brown or grey print keeps its tint. */
  kind: 'colour' | 'tone';
  /** Darkest and lightest tone found in the picture, per channel (0..255). For 'tone' all three are the same. */
  low: [number, number, number];
  high: [number, number, number];
  /** Where these tones go at full strength. */
  toLow: [number, number, number];
  toHigh: [number, number, number];
  /** Extra saturation at full strength, 0 = none. */
  richer: number;
  /** 0..1: how faded the print looks. */
  faded: number;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ramp = (v: number, a: number, b: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Width of an even, light paper border on every side (0 when there is none), in pixels. */
export function paperBorder(img: Pixels): number {
  const { width: w, height: h, channels: ch, data } = img, most = Math.floor(Math.min(w, h) * 0.12);
  // Colour of the outermost ring but one.
  const ring = (d: number) => {
    const list: number[][] = [];
    const step = Math.max(1, Math.floor((w + h) / 300));
    const add = (x: number, y: number) => {
      const p = (y * w + x) * ch;
      list.push([data[p], data[p + 1], data[p + 2]]);
    };
    for (let x = d; x < w - d; x += step) {
      add(x, d);
      add(x, h - 1 - d);
    }
    for (let y = d; y < h - d; y += step) {
      add(d, y);
      add(w - 1 - d, y);
    }
    return list;
  };
  const first = ring(Math.max(1, Math.round(Math.min(w, h) * 0.012)));
  const mid = [0, 1, 2].map((c) => first.map((p) => p[c]).sort((a, b) => a - b)[first.length >> 1]);
  if ((mid[0] + mid[1] + mid[2]) / 3 < 165) return 0;
  const like = (d: number) => {
    const r = ring(d);
    return r.filter((p) => Math.abs(p[0] - mid[0]) < 14 && Math.abs(p[1] - mid[1]) < 14 && Math.abs(p[2] - mid[2]) < 16).length / r.length;
  };
  let d = Math.max(1, Math.round(Math.min(w, h) * 0.012));
  if (like(d) < 0.93) return 0;
  while (d < most && like(d) >= 0.93) d++;
  return d < most ? d + Math.max(1, Math.round(Math.min(w, h) * 0.006)) : 0;
}

/** Look at a small copy of the photo and decide how to repair it. */
export function plan(img: Pixels): Repair {
  const { width: w, height: h, channels: ch, data } = img;
  const edge = Math.max(paperBorder(img), Math.round(Math.min(w, h) * 0.02));
  const hist = [new Float64Array(256), new Float64Array(256), new Float64Array(256)], light = new Float64Array(256);
  let n = 0, spread = 0, cr = 0, cb = 0, crr = 0, cbb = 0, crb = 0;
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 250000)));
  for (let y = edge; y < h - edge; y += step) for (let x = edge; x < w - edge; x += step) {
    const p = (y * w + x) * ch, r = data[p], g = data[p + 1], b = data[p + 2], l = 0.3 * r + 0.59 * g + 0.11 * b;
    hist[0][r]++;
    hist[1][g]++;
    hist[2][b]++;
    light[Math.round(l)]++;
    const u = r - l, v = b - l;
    cr += u;
    cb += v;
    crr += u * u;
    cbb += v * v;
    crb += u * v;
    n++;
  }
  const none: Repair = { kind: 'tone', low: [0, 0, 0], high: [255, 255, 255], toLow: [0, 0, 0], toHigh: [255, 255, 255], richer: 0, faded: 0 };
  if (n < 64) return none;
  const at = (hs: Float64Array, q: number) => {
    let s = 0;
    for (let v = 0; v < 256; v++) {
      s += hs[v];
      if (s >= n * q) return v;
    }
    return 255;
  };
  // How much the colours differ from one single tint: small for black-and-white and brown prints.
  const a = crr / n - (cr / n) ** 2, d = cbb / n - (cb / n) ** 2, c = crb / n - (cr / n) * (cb / n);
  spread = Math.sqrt(Math.max(0, a + d));
  const tinted = spread < 6.5 || (spread < 11 && Math.abs(c) > 0.93 * Math.sqrt(a * d));
  const lo = at(light, 0.004), hi = at(light, 0.996);
  if (tinted) {
    // One curve for all. Open the tones only as far as a print of that kind usually reaches.
    const faded = clamp(ramp(lo, 22, 70) + ramp(228 - hi, 0, 60), 0, 1), toLow = lo - (lo - 14) * 0.7 * ramp(lo, 14, 40), toHigh = hi + (240 - hi) * 0.45 * ramp(240 - hi, 0, 24);
    return { ...none, low: [lo, lo, lo], high: [hi, hi, hi], toLow: [toLow, toLow, toLow], toHigh: [toHigh, toHigh, toHigh], faded };
  }
  const low = hist.map((q) => at(q, 0.004)) as [number, number, number], high = hist.map((q) => at(q, 0.996)) as [number, number, number];
  // A healthy print has a deep, neutral black. Lifted or tinted darks are the sign of fading; a warm sunset alone is not.
  const lifted = ramp(lo, 16, 52), cast = ramp(Math.max(...low) - Math.min(...low), 10, 40) * ramp(Math.max(...low), 26, 60), faded = clamp(Math.max(lifted, cast * 0.9), 0, 1);
  const black = 10, toLow = low.map((v) => v - Math.max(0, v - black) * 0.92 * faded) as [number, number, number];
  const top = Math.max(...high), aim = top + Math.max(0, 246 - top) * 0.45;
  const toHigh = high.map((v) => v + (aim - v) * 0.8 * faded) as [number, number, number];
  // No curve may get steeper than 1.6, or grain and dust would jump out.
  for (let i = 0; i < 3; i++) {
    const gain = (toHigh[i] - toLow[i]) / Math.max(1, high[i] - low[i]);
    if (gain > 1.6) {
      const over = (toHigh[i] - toLow[i] - 1.6 * (high[i] - low[i])) / 2;
      toHigh[i] -= over;
      toLow[i] += over;
    }
  }
  return { kind: 'colour', low, high, toLow, toHigh, richer: 0.16 * faded, faded };
}

/** The three curves for a strength of 0..1. */
export function curves(r: Repair, strength: number): Uint8ClampedArray[] {
  return [0, 1, 2].map((c) => {
    const t = new Uint8ClampedArray(256), l = r.low[c], h = Math.max(l + 1, r.high[c]), l2 = l + (r.toLow[c] - l) * strength, h2 = h + (r.toHigh[c] - h) * strength;
    for (let v = 0; v < 256; v++) {
      let o: number;
      // Below the darkest and above the lightest tone, run softly to 0 and 255 so nothing is cut off.
      if (v <= l) o = l ? (v / l) * l2 : l2;
      else if (v >= h) o = h < 255 ? h2 + ((v - h) / (255 - h)) * (255 - h2) : h2;
      else o = l2 + (h2 - l2) * ((v - l) / (h - l));
      t[v] = o;
    }
    return t;
  });
}

/** Apply the repair to `src` and write to `out` (they may be the same). */
export function apply(r: Repair, strength: number, src: Uint8Array | Uint8ClampedArray, out: Uint8Array | Uint8ClampedArray, inCh: 3 | 4 = 3, outCh: 3 | 4 = 3): void {
  const [cr, cg, cb] = curves(r, strength), s = 1 + r.richer * strength, tone = r.kind === 'tone', n = Math.floor(src.length / inCh);
  for (let i = 0, p = 0, o = 0; i < n; i++, p += inCh, o += outCh) {
    let R = src[p], G = src[p + 1], B = src[p + 2];
    if (tone) {
      const l = Math.round(0.3 * R + 0.59 * G + 0.11 * B), d = cr[l] - l;
      R = Math.min(255, Math.max(0, R + d));
      G = Math.min(255, Math.max(0, G + d));
      B = Math.min(255, Math.max(0, B + d));
    } else {
      R = cr[R];
      G = cg[G];
      B = cb[B];
    }
    if (s !== 1) {
      const l = 0.3 * R + 0.59 * G + 0.11 * B;
      R = l + (R - l) * s;
      G = l + (G - l) * s;
      B = l + (B - l) * s;
      R = R < 0 ? 0 : R > 255 ? 255 : R;
      G = G < 0 ? 0 : G > 255 ? 255 : G;
      B = B < 0 ? 0 : B > 255 ? 255 : B;
    }
    out[o] = R;
    out[o + 1] = G;
    out[o + 2] = B;
    if (outCh === 4) out[o + 3] = 255;
  }
}
