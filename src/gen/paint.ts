// A very small software painter. It draws the made-up photographs that the tests and the sample page use.
// Everything is drawn by code: no picture files are read anywhere.

export type RGB = [number, number, number];
export type Rng = () => number;

/** Small seeded random generator (mulberry32), so every test picture can be made again exactly. */
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
export const mixRgb = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Value noise with its own lattice, -1..1. */
export function makeNoise(seed: number) {
  const size = 256;
  const r = rng(seed);
  const lattice = new Float32Array(size * size);
  for (let i = 0; i < lattice.length; i++) lattice[i] = r() * 2 - 1;
  const at = (x: number, y: number) => lattice[(y & 255) * size + (x & 255)];
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const fbm = (x: number, y: number, octaves = 4) => {
    let sum = 0, amp = 0.5, f = 1;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise(x * f, y * f);
      amp *= 0.5;
      f *= 2.03;
    }
    return sum;
  };
  return { noise, fbm };
}

/** Float RGB picture, values 0..1. Coordinates of all shapes are in units of the picture height. */
export class Canvas {
  readonly w: number;
  readonly h: number;
  readonly aspect: number;
  readonly px: Float32Array;
  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.aspect = w / h;
    this.px = new Float32Array(w * h * 3);
  }

  /** Fill every pixel from a function of (x, y); x goes 0..aspect, y goes 0..1. */
  shade(fn: (x: number, y: number) => RGB) {
    const { w, h, px } = this;
    for (let j = 0, k = 0; j < h; j++) {
      const y = (j + 0.5) / h;
      for (let i = 0; i < w; i++, k += 3) {
        const c = fn((i + 0.5) / h, y);
        px[k] = c[0];
        px[k + 1] = c[1];
        px[k + 2] = c[2];
      }
    }
  }

  /** Blend a colour where the signed distance (negative inside) says so. */
  sdf(x0: number, y0: number, x1: number, y1: number, dist: (x: number, y: number) => number,
      colour: RGB | ((x: number, y: number) => RGB), soft = 0, alpha = 1) {
    const { w, h, px } = this;
    const edge = Math.max(soft, 0.75 / h);
    const i0 = Math.max(0, Math.floor((x0 - edge) * h)), i1 = Math.min(w, Math.ceil((x1 + edge) * h));
    const j0 = Math.max(0, Math.floor((y0 - edge) * h)), j1 = Math.min(h, Math.ceil((y1 + edge) * h));
    for (let j = j0; j < j1; j++) {
      const y = (j + 0.5) / h;
      for (let i = i0; i < i1; i++) {
        const x = (i + 0.5) / h;
        const a = alpha * (1 - smooth(-edge, edge, dist(x, y)));
        if (a <= 0) continue;
        const c = typeof colour === 'function' ? colour(x, y) : colour;
        const k = (j * w + i) * 3;
        px[k] += (c[0] - px[k]) * a;
        px[k + 1] += (c[1] - px[k + 1]) * a;
        px[k + 2] += (c[2] - px[k + 2]) * a;
      }
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, colour: RGB | ((x: number, y: number) => RGB), soft = 0, alpha = 1, rot = 0) {
    const m = Math.max(rx, ry), c = Math.cos(rot), s = Math.sin(rot);
    this.sdf(cx - m, cy - m, cx + m, cy + m, (x, y) => {
      const dx = x - cx, dy = y - cy;
      const u = (dx * c + dy * s) / rx, v = (-dx * s + dy * c) / ry;
      return (Math.hypot(u, v) - 1) * Math.min(rx, ry);
    }, colour, soft, alpha);
  }

  /** Convex polygon, points in order. */
  poly(pts: [number, number][], colour: RGB | ((x: number, y: number) => RGB), soft = 0, alpha = 1) {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    const sgn = area > 0 ? 1 : -1;
    const sides = pts.map((a, i) => {
      const b = pts[(i + 1) % pts.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = (sgn * (b[1] - a[1])) / l, ny = (-sgn * (b[0] - a[0])) / l;
      return [nx, ny, nx * a[0] + ny * a[1]];
    });
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    this.sdf(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y) => {
      let d = -Infinity;
      for (const s of sides) d = Math.max(d, s[0] * x + s[1] * y - s[2]);
      return d;
    }, colour, soft, alpha);
  }

  rect(x: number, y: number, w: number, h: number, colour: RGB | ((x: number, y: number) => RGB), soft = 0, alpha = 1) {
    this.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], colour, soft, alpha);
  }

  /** Fill everything below a height line y = f(x). */
  below(f: (x: number) => number, colour: RGB | ((x: number, y: number) => RGB), soft = 0, alpha = 1) {
    const cache = new Float32Array(this.w);
    for (let i = 0; i < this.w; i++) cache[i] = f((i + 0.5) / this.h);
    this.sdf(0, 0, this.aspect, 1, (x, y) => cache[Math.min(this.w - 1, Math.max(0, Math.floor(x * this.h)))] - y, colour, soft, alpha);
  }

  /** Box blur, three passes, radius in units of the picture height. */
  blur(radius: number) {
    const r = Math.round(radius * this.h);
    if (r < 1) return;
    const { w, h, px } = this;
    const line = new Float32Array(Math.max(w, h) + 2 * r + 2);
    const pass = (start: number, step: number, n: number) => {
      for (let i = -r; i < n + r + 1; i++) line[i + r] = px[start + Math.min(n - 1, Math.max(0, i)) * step];
      let sum = 0;
      for (let i = 0; i < 2 * r + 1; i++) sum += line[i];
      for (let i = 0; i < n; i++) {
        px[start + i * step] = sum / (2 * r + 1);
        sum += line[i + 2 * r + 1] - line[i];
      }
    };
    for (let k = 0; k < 2; k++) {
      for (let c = 0; c < 3; c++) {
        for (let y = 0; y < h; y++) pass(y * w * 3 + c, 3, w);
        for (let x = 0; x < w; x++) pass(x * 3 + c, w * 3, h);
      }
    }
  }
}
