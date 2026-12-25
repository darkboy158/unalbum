// Puts made-up prints on a made-up scanner bed or album page and knows the true position of every corner.
import { clamp, makeNoise, rng, smooth, type RGB } from './paint.ts';
import { rectToQuad } from '../core/geometry.ts';
import type { Pt, Quad } from '../core/types.ts';
import { drawPicture, type Look, type PictureName } from './pictures.ts';

export type { Pt, Quad } from '../core/types.ts';

export interface PrintSpec {
  picture: PictureName;
  seed: number;
  /** Centre and size in scan pixels. The size is the whole paper, with its border. */
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** Clockwise turn in degrees. */
  angle: number;
  /** Border width in pixels, 0 for none. */
  border?: number;
  borderColour?: RGB;
  look?: Look;
  fade?: number;
  /** Wavy paper edge, as on prints from the 1950s: amplitude in pixels. */
  deckle?: number;
  /** Rounded paper corners: radius in pixels. */
  round?: number;
  /** Black paper photo corners stuck over the print. */
  mounts?: number;
}

export type Ground = 'white' | 'blown' | 'grey' | 'black' | 'card' | 'page' | 'kraft' | 'blackpage' | 'sticky' | 'wood' | 'cloth' | 'felt';

export interface ScanSpec {
  name: string;
  seed: number;
  width: number;
  height: number;
  ground: Ground;
  colour?: RGB;
  /** Unevenness of the light, 0..1. */
  uneven?: number;
  noise?: number;
  dust?: number;
  /** Shadow length in pixels and darkness 0..1. */
  shadow?: { dx: number; dy: number; blur: number; dark: number };
  prints: PrintSpec[];
  /** Pen strokes under the prints, as on an album page. */
  captions?: number;
  /** A photographed page: corners of the page inside the picture, with a table around it. */
  page?: { corners: Quad; w: number; h: number; table: Ground; tableColour?: RGB };
  /** A dark strip where the scanner lid stood open. */
  lid?: number;
}

export interface Scan {
  name: string;
  width: number;
  height: number;
  /** RGB, 8 bits, three bytes per pixel. */
  rgb: Uint8Array;
  truth: Quad[];
}

const GROUND: Record<Ground, RGB> = {
  white: [0.962, 0.964, 0.955], blown: [1, 1, 1], grey: [0.76, 0.76, 0.75], black: [0.07, 0.068, 0.072], card: [0.2, 0.36, 0.5],
  page: [0.9, 0.86, 0.76], kraft: [0.62, 0.48, 0.33], blackpage: [0.14, 0.13, 0.125], sticky: [0.93, 0.9, 0.78], wood: [0.5, 0.33, 0.2],
  cloth: [0.3, 0.38, 0.5], felt: [0.14, 0.3, 0.2],
};

function groundShader(kind: Ground, colour: RGB, seed: number): (x: number, y: number) => RGB {
  const n = makeNoise(seed + 501);
  const flat = (k: number): RGB => [colour[0] + k, colour[1] + k, colour[2] + k];
  switch (kind) {
    case 'page': return (x, y) => flat(n.fbm(x / 26, y / 26, 3) * 0.03 + n.noise(x / 2.2, y / 2.2) * 0.008);
    case 'kraft': return (x, y) => flat(n.noise(x / 24, y / 3) * 0.018 + n.noise(x / 2.4, y / 9) * 0.026 + n.fbm(x / 60, y / 60, 2) * 0.03);
    case 'blackpage': return (x, y) => flat(n.noise(x / 2, y / 2) * 0.016 + n.fbm(x / 40, y / 40, 3) * 0.02);
    case 'sticky': return (x, y) => flat((Math.sin(y / 3.1) > 0.35 ? -0.022 : 0.004) + n.fbm(x / 80, y / 80, 3) * 0.05);
    case 'wood': return (x, y) => {
      const k = n.fbm(x / 160, y / 14, 4) * 0.2 + n.noise(x / 50, y / 2.5) * 0.03;
      return [colour[0] + k, colour[1] + k * 0.8, colour[2] + k * 0.6];
    };
    case 'cloth': return (x, y) => flat(Math.sin(x * 0.9) * Math.sin(y * 0.9) * 0.03 + n.fbm(x / 50, y / 50, 3) * 0.06);
    case 'felt': return (x, y) => flat(n.noise(x / 1.7, y / 1.7) * 0.035 + n.fbm(x / 8, y / 8, 3) * 0.04);
    default: return () => colour;
  }
}

export function invert3(m: number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
}

const project = (m: number[], x: number, y: number): Pt => {
  const w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
};

export function printCorners(p: PrintSpec): Quad {
  const a = (p.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Pt[]).map(([u, v]) => {
    const x = (u * p.w) / 2, y = (v * p.h) / 2;
    return [p.cx + x * c - y * s, p.cy + x * s + y * c] as Pt;
  }) as Quad;
}

export function drawScan(spec: ScanSpec): Scan {
  const { width: W, height: H, seed } = spec;
  const r = rng(seed * 31 + 7), base = spec.colour ?? GROUND[spec.ground];
  // Page plane: the scanner bed itself, or the album page in a photograph.
  const pw = spec.page?.w ?? W, ph = spec.page?.h ?? H;
  const toImage = spec.page ? rectToQuad(pw, ph, spec.page.corners) : [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const toPage = invert3(toImage);
  const ground = groundShader(spec.ground, base, seed);
  const table = spec.page ? groundShader(spec.page.table, spec.page.tableColour ?? GROUND[spec.page.table], seed + 77) : ground;
  const buf = new Float32Array(W * H * 3);
  const px = new Float32Array(W * H), py = new Float32Array(W * H);
  const pageDist = (x: number, y: number) => Math.max(-x, x - pw, -y, y - ph);

  for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k++) {
    const [x, y] = spec.page ? project(toPage, i + 0.5, j + 0.5) : [i + 0.5, j + 0.5];
    px[k] = x;
    py[k] = y;
    let c = ground(x, y);
    if (spec.page) {
      const d = pageDist(x, y);
      if (d > -1) {
        const t = table(i, j), shade = 1 - 0.45 * (1 - smooth(0, 14, d));
        const a = smooth(-0.7, 0.7, d);
        c = [c[0] + (t[0] * shade - c[0]) * a, c[1] + (t[1] * shade - c[1]) * a, c[2] + (t[2] * shade - c[2]) * a];
      }
    }
    buf[k * 3] = c[0];
    buf[k * 3 + 1] = c[1];
    buf[k * 3 + 2] = c[2];
  }

  // Pen strokes: short wavy lines, like captions in an album.
  for (let s = 0; s < (spec.captions ?? 0); s++) {
    const x0 = r() * pw * 0.8, y0 = ph * (0.05 + r() * 0.9), len = pw * (0.06 + r() * 0.14), ph0 = r() * 9;
    const dark = base[0] < 0.3 ? 0.75 : 0.18;
    for (let k = 0; k < W * H; k++) {
      const x = px[k], y = py[k];
      if (x < x0 || x > x0 + len || y < y0 - 12 || y > y0 + 12) continue;
      const line = y0 + Math.sin(x * 0.35 + ph0) * 5 + Math.sin(x * 0.13) * 3;
      const a = (1 - smooth(0.8, 1.9, Math.abs(y - line) / (1 + Math.abs(Math.cos(x * 0.35 + ph0)) * 0.9))) * 0.85;
      for (let c = 0; c < 3; c++) buf[k * 3 + c] += (dark - buf[k * 3 + c]) * a;
    }
  }

  const truth: Quad[] = [];
  for (const p of spec.prints) {
    const flat = printCorners(p), quad = (spec.page ? flat.map(([x, y]) => project(toImage, x, y)) : flat) as Quad;
    truth.push(quad);
    const border = p.border ?? 0, iw = Math.max(8, Math.round(p.w - 2 * border)), ih = Math.max(8, Math.round(p.h - 2 * border));
    const pic = drawPicture(p.picture, iw, ih, p.seed, p.look, p.fade);
    const bc = p.borderColour ?? [0.94, 0.93, 0.9];
    const a = (p.angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    const wave = makeNoise(p.seed + 3);
    const reach = spec.shadow ? Math.abs(spec.shadow.dx) + Math.abs(spec.shadow.dy) + spec.shadow.blur * 2 + 2 : 3;
    const xs = quad.map((q) => q[0]), ys = quad.map((q) => q[1]);
    const i0 = Math.max(0, Math.floor(Math.min(...xs) - reach)), i1 = Math.min(W, Math.ceil(Math.max(...xs) + reach));
    const j0 = Math.max(0, Math.floor(Math.min(...ys) - reach)), j1 = Math.min(H, Math.ceil(Math.max(...ys) + reach));
    const box = (u: number, v: number, round: number) => {
      const qx = Math.abs(u) - p.w / 2 + round, qy = Math.abs(v) - p.h / 2 + round;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - round;
    };
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const k = j * W + i, dx = px[k] - p.cx, dy = py[k] - p.cy;
      const u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
      if (spec.shadow) {
        const sx = dx - spec.shadow.dx, sy = dy - spec.shadow.dy;
        const ds = box(sx * ca + sy * sa, -sx * sa + sy * ca, 0);
        const m = 1 - spec.shadow.dark * (1 - smooth(-spec.shadow.blur, spec.shadow.blur, ds));
        for (let c = 0; c < 3; c++) buf[k * 3 + c] *= m;
      }
      let d = box(u, v, p.round ?? 0);
      if (p.deckle) d += Math.abs(wave.noise((u + v) / 7, (u - v) / 7)) * p.deckle;
      const cover = clamp(0.5 - d);
      if (cover <= 0) continue;
      const s = u + iw / 2, t = v + ih / 2;
      let col: RGB = [bc[0], bc[1], bc[2]];
      const inside = clamp(0.5 - Math.max(-s, s - iw, -t, t - ih));
      if (inside > 0 || !border) {
        const fx = clamp(s - 0.5, 0, iw - 1.001), fy = clamp(t - 0.5, 0, ih - 1.001), x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
        const o = (y0 * iw + x0) * 3, q = pic.px;
        const inn = border ? inside : 1;
        for (let c = 0; c < 3; c++) {
          const val = (q[o + c] * (1 - ax) + q[o + 3 + c] * ax) * (1 - ay) + (q[o + iw * 3 + c] * (1 - ax) + q[o + iw * 3 + 3 + c] * ax) * ay;
          col[c] = col[c] + (val - col[c]) * inn;
        }
      }
      // The cut side of the paper is a little darker.
      const rim = 1 - 0.05 * smooth(-1.6, -0.2, d);
      if (p.mounts) {
        const m = p.w / 2 + p.h / 2 - Math.abs(u) - Math.abs(v);
        if (m < p.mounts) col = base[0] < 0.3 ? [0.55, 0.53, 0.48] : [0.09, 0.09, 0.09];
      }
      for (let c = 0; c < 3; c++) buf[k * 3 + c] += (col[c] * rim - buf[k * 3 + c]) * cover;
    }
  }

  // Dust and hairs lie on the glass, over everything.
  for (let s = 0; s < (spec.dust ?? 0); s++) {
    const x = r() * W, y = r() * H, hair = r() > 0.75, tone = r() > 0.4 ? 0.25 : 0.9;
    const steps = hair ? 40 + r() * 60 : 1;
    let a = r() * 6.3, hx = x, hy = y;
    for (let q = 0; q < steps; q++) {
      const rad = hair ? 0.8 : 0.8 + r() * 1.6;
      for (let j = Math.floor(hy - 3); j < hy + 3; j++) for (let i = Math.floor(hx - 3); i < hx + 3; i++) {
        if (i < 0 || j < 0 || i >= W || j >= H) continue;
        const m = (1 - smooth(rad - 0.6, rad + 0.6, Math.hypot(i + 0.5 - hx, j + 0.5 - hy))) * 0.6, k = (j * W + i) * 3;
        for (let c = 0; c < 3; c++) buf[k + c] += (tone - buf[k + c]) * m;
      }
      a += (r() - 0.5) * 0.35;
      hx += Math.cos(a);
      hy += Math.sin(a);
    }
  }

  const rgb = new Uint8Array(W * H * 3), noise = (spec.noise ?? 1.2) / 255, un = spec.uneven ?? 0.02;
  const lx = r() * 2 - 1, ly = r() * 2 - 1;
  let seed32 = (seed * 2654435761) >>> 0;
  const rand = () => {
    seed32 ^= seed32 << 13;
    seed32 >>>= 0;
    seed32 ^= seed32 >>> 17;
    seed32 ^= seed32 << 5;
    seed32 >>>= 0;
    return seed32 / 4294967296;
  };
  for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k++) {
    const light = 1 + un * (lx * (i / W - 0.5) + ly * (j / H - 0.5) - 0.5 * ((i / W - 0.5) ** 2 + (j / H - 0.5) ** 2));
    const lid = spec.lid && i > W - spec.lid ? 0.35 + 0.25 * smooth(W - spec.lid + 8, W - spec.lid, i) : 1;
    for (let c = 0; c < 3; c++) {
      const g = (rand() + rand() + rand() - 1.5) * 2 * noise;
      rgb[k * 3 + c] = Math.round(clamp(buf[k * 3 + c] * light * lid + g) * 255);
    }
  }
  return { name: spec.name, width: W, height: H, rgb, truth };
}
