// Cuts one print out of the scan and lays it straight, at the full size of the scan.
import { area, dist, isConvex, meet, quadSize, rectToQuad } from './geometry.ts';
import type { Pixels, Pt, Quad } from './types.ts';

/** Move every side of the quad inward by `by` pixels. */
export function trimQuad(q: Quad, by: number): Quad {
  const { w, h } = quadSize(q);
  if (by <= 0 || by * 4 > Math.min(w, h)) return q;
  const lines = q.map((a, i) => {
    const b = q[(i + 1) % 4], l = dist(a, b) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    return [[a[0] + nx * by, a[1] + ny * by], [b[0] + nx * by, b[1] + ny * by]] as [Pt, Pt];
  });
  const out: Pt[] = [];
  for (let i = 0; i < 4; i++) {
    const p = meet(...lines[(i + 3) % 4], ...lines[i]);
    if (!p) return q;
    out.push(p);
  }
  return isConvex(out as Quad) && Math.abs(area(out)) > 4 ? (out as Quad) : q;
}

/** How much is cut from each side so that no thin line of background stays: 0.2% of the short side, at least half a pixel. */
export function safeTrim(q: Quad): number {
  const { w, h } = quadSize(q);
  return Math.max(0.5, Math.min(w, h) * 0.002);
}

/** Start the quad `turns` quarter turns later, so that the photo comes out turned clockwise. */
export function turnQuad(q: Quad, turns: number): Quad {
  const k = (((4 - turns) % 4) + 4) % 4;
  return [q[k], q[(k + 1) % 4], q[(k + 2) % 4], q[(k + 3) % 4]];
}

/** Cut out and straighten. Catmull-Rom interpolation, one scan pixel stays one photo pixel. */
export function warp(img: Pixels, quad: Quad, turns = 0, maxSide = Infinity, onRow?: (done: number) => void): Pixels {
  const q = turnQuad(quad, turns);
  let { w, h } = quadSize(q);
  const shrink = Math.min(1, maxSide / Math.max(w, h));
  w = Math.max(1, Math.round(w * shrink));
  h = Math.max(1, Math.round(h * shrink));
  const m = rectToQuad(w, h, q), out = new Uint8ClampedArray(w * h * 3), { width: W, height: H, data, channels: ch } = img;
  const wx = new Float32Array(4), wy = new Float32Array(4);
  const weigh = (t: number, o: Float32Array) => {
    const t2 = t * t, t3 = t2 * t;
    o[0] = -0.5 * t3 + t2 - 0.5 * t;
    o[1] = 1.5 * t3 - 2.5 * t2 + 1;
    o[2] = -1.5 * t3 + 2 * t2 + 0.5 * t;
    o[3] = 0.5 * t3 - 0.5 * t2;
  };
  for (let y = 0, k = 0; y < h; y++) {
    for (let x = 0; x < w; x++, k += 3) {
      const u = x + 0.5, v = y + 0.5, d = m[6] * u + m[7] * v + 1;
      const sx = (m[0] * u + m[1] * v + m[2]) / d - 0.5, sy = (m[3] * u + m[4] * v + m[5]) / d - 0.5;
      const ix = Math.floor(sx), iy = Math.floor(sy);
      weigh(sx - ix, wx);
      weigh(sy - iy, wy);
      let r = 0, g = 0, b = 0;
      if (ix >= 1 && iy >= 1 && ix < W - 2 && iy < H - 2) {
        let p = ((iy - 1) * W + ix - 1) * ch;
        const jump = (W - 4) * ch;
        for (let j = 0; j < 4; j++, p += jump) {
          const f = wy[j];
          for (let i = 0; i < 4; i++, p += ch) {
            const e = f * wx[i];
            r += e * data[p];
            g += e * data[p + 1];
            b += e * data[p + 2];
          }
        }
      } else {
        for (let j = 0; j < 4; j++) {
          const yy = Math.min(H - 1, Math.max(0, iy - 1 + j));
          for (let i = 0; i < 4; i++) {
            const p = (yy * W + Math.min(W - 1, Math.max(0, ix - 1 + i))) * ch, e = wy[j] * wx[i];
            r += e * data[p];
            g += e * data[p + 1];
            b += e * data[p + 2];
          }
        }
      }
      out[k] = r;
      out[k + 1] = g;
      out[k + 2] = b;
    }
    if (onRow && y % 64 === 63) onRow((y + 1) / h);
  }
  return { width: w, height: h, channels: 3, data: out };
}

/** A smaller copy, every pixel the mean of the ones it covers. */
export function reduce(img: Pixels, maxSide: number): Pixels {
  const { width: W, height: H, channels: ch, data } = img, s = Math.max(1, Math.max(W, H) / maxSide), w = Math.max(1, Math.round(W / s)), h = Math.max(1, Math.round(H / s));
  const out = new Uint8ClampedArray(w * h * 3), sum = new Float64Array(w * 3), left = new Int32Array(w + 1);
  for (let x = 0; x <= w; x++) left[x] = Math.floor((x * W) / w);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * H) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * H) / h));
    sum.fill(0);
    for (let j = y0; j < y1; j++) for (let x = 0, o = 0; x < w; x++, o += 3) {
      const e = Math.max(left[x] + 1, left[x + 1]);
      for (let p = (j * W + left[x]) * ch, q = (j * W + e) * ch; p < q; p += ch) {
        sum[o] += data[p];
        sum[o + 1] += data[p + 1];
        sum[o + 2] += data[p + 2];
      }
    }
    for (let x = 0, o = 0, k = y * w * 3; x < w; x++) {
      const n = (y1 - y0) * (Math.max(left[x] + 1, left[x + 1]) - left[x]);
      for (let c = 0; c < 3; c++) out[k++] = sum[o++] / n;
    }
  }
  return { width: w, height: h, channels: 3, data: out };
}

/** Turn and mirror a picture as its EXIF orientation (1..8) asks. */
export function orient(img: Pixels, o: number): Pixels {
  if (o < 2 || o > 8) return img;
  const { width: W, height: H, channels: ch, data } = img, side = o > 4, w = side ? H : W, h = side ? W : H, out = new Uint8ClampedArray(w * h * 3);
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 3) {
    const sx = o === 2 || o === 3 ? W - 1 - x : o === 5 || o === 6 ? y : o === 7 || o === 8 ? W - 1 - y : x;
    const sy = o === 3 || o === 4 ? H - 1 - y : o === 5 || o === 8 ? x : o === 6 || o === 7 ? H - 1 - x : y;
    const p = (sy * W + sx) * ch;
    out[k] = data[p];
    out[k + 1] = data[p + 1];
    out[k + 2] = data[p + 2];
  }
  return { width: w, height: h, channels: 3, data: out };
}
