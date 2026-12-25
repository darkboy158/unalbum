// Photo-like pictures drawn by code: seaside, hills, people, night, snow, rooms and so on.
// They only need to be photo-like enough to be difficult: soft skies, dark nights, straight lines inside the picture.
import { Canvas, clamp, makeNoise, mix, mixRgb, rng, smooth, type RGB, type Rng } from './paint.ts';

const pick = <T,>(r: Rng, list: T[]): T => list[Math.floor(r() * list.length)];
const vary = (r: Rng, c: RGB, amount: number): RGB => [clamp(c[0] + (r() - 0.5) * amount), clamp(c[1] + (r() - 0.5) * amount), clamp(c[2] + (r() - 0.5) * amount)];

const SKIN: RGB[] = [[0.87, 0.69, 0.57], [0.78, 0.57, 0.44], [0.6, 0.41, 0.3], [0.92, 0.76, 0.66]];
const HAIR: RGB[] = [[0.16, 0.1, 0.07], [0.3, 0.18, 0.1], [0.55, 0.38, 0.2], [0.72, 0.7, 0.68], [0.09, 0.08, 0.08]];
const CLOTH: RGB[] = [[0.72, 0.2, 0.17], [0.2, 0.33, 0.52], [0.85, 0.68, 0.25], [0.32, 0.45, 0.3], [0.88, 0.85, 0.78], [0.5, 0.28, 0.42], [0.25, 0.25, 0.28]];

function person(c: Canvas, r: Rng, x: number, foot: number, tall: number, opts: { coat?: RGB; sit?: boolean } = {}) {
  const skin = pick(r, SKIN), hair = pick(r, HAIR), top = opts.coat ?? vary(r, pick(r, CLOTH), 0.1), legs = vary(r, pick(r, CLOTH), 0.1);
  const head = tall * 0.075, y0 = foot - tall;
  const shade = (col: RGB) => (px: number) => mixRgb([col[0] * 1.08, col[1] * 1.08, col[2] * 1.05], [col[0] * 0.55, col[1] * 0.55, col[2] * 0.58], smooth(x - tall * 0.12, x + tall * 0.14, px));
  c.ellipse(x + tall * 0.05, foot, tall * 0.2, tall * 0.025, [0.08, 0.08, 0.07], tall * 0.02, 0.45);
  c.poly([[x - tall * 0.09, y0 + tall * 0.52], [x + tall * 0.09, y0 + tall * 0.52], [x + tall * 0.075, foot], [x + tall * 0.012, foot], [x, y0 + tall * 0.62], [x - tall * 0.075, foot]], shade(legs));
  c.poly([[x - tall * 0.075, y0 + tall * 0.52], [x - 0.004, y0 + tall * 0.52], [x - 0.004, foot], [x - tall * 0.07, foot]], shade(legs));
  c.poly([[x - tall * 0.12, y0 + tall * 0.2], [x - tall * 0.05, y0 + tall * 0.155], [x + tall * 0.05, y0 + tall * 0.155], [x + tall * 0.12, y0 + tall * 0.2], [x + tall * 0.1, y0 + tall * 0.55], [x - tall * 0.1, y0 + tall * 0.55]], shade(top));
  c.poly([[x - tall * 0.12, y0 + tall * 0.2], [x - tall * 0.075, y0 + tall * 0.2], [x - tall * 0.1, y0 + tall * 0.5], [x - tall * 0.145, y0 + tall * 0.5]], shade(top));
  c.poly([[x + tall * 0.075, y0 + tall * 0.2], [x + tall * 0.12, y0 + tall * 0.2], [x + tall * 0.15, y0 + tall * 0.5], [x + tall * 0.105, y0 + tall * 0.5]], shade(top));
  c.rect(x - head * 0.35, y0 + head * 1.6, head * 0.7, head * 0.8, [skin[0] * 0.75, skin[1] * 0.7, skin[2] * 0.68]);
  c.ellipse(x, y0 + head * 0.95, head * 0.95, head * 1.15, hair);
  c.ellipse(x, y0 + head * 1.15, head * 0.76, head * 0.98, (px) => mixRgb(skin, [skin[0] * 0.7, skin[1] * 0.62, skin[2] * 0.58], smooth(x - head * 0.2, x + head, px)));
}

function skyAndClouds(c: Canvas, seed: number, top: RGB, low: RGB, cloud: number) {
  const n = makeNoise(seed);
  c.shade((x, y) => {
    const base = mixRgb(top, low, Math.pow(clamp(y / 0.62), 0.8));
    const k = smooth(0.02, 0.4, n.fbm(x * 2.2 + 9, y * 5 + 4, 5) + cloud) * (1 - smooth(0.4, 0.75, y));
    return mixRgb(base, [0.97, 0.96, 0.95], k * 0.8);
  });
}

function tree(c: Canvas, r: Rng, x: number, y: number, s: number, col: RGB) {
  c.rect(x - s * 0.05, y - s * 0.4, s * 0.1, s * 0.4, [0.24, 0.17, 0.12]);
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * s * 0.3, k = 0.6 + r() * 0.6;
    c.ellipse(x + Math.cos(a) * d, y - s * 0.68 + Math.sin(a) * d * 0.9, s * (0.1 + r() * 0.09), s * (0.09 + r() * 0.08), [col[0] * k, col[1] * k, col[2] * k], s * 0.02);
  }
}

function house(c: Canvas, x: number, y: number, s: number, wall: RGB, roof: RGB) {
  c.rect(x, y - s * 0.55, s, s * 0.55, (px) => mixRgb(wall, [wall[0] * 0.7, wall[1] * 0.7, wall[2] * 0.75], smooth(x + s * 0.3, x + s, px)));
  c.poly([[x - s * 0.08, y - s * 0.55], [x + s * 0.18, y - s * 0.95], [x + s * 0.82, y - s * 0.95], [x + s * 1.08, y - s * 0.55]], roof);
  for (const [wx, wy] of [[0.12, 0.42], [0.68, 0.42]]) {
    c.rect(x + s * wx, y - s * wy, s * 0.2, s * 0.2, [0.93, 0.92, 0.88]);
    c.rect(x + s * (wx + 0.02), y - s * (wy - 0.02), s * 0.16, s * 0.16, [0.2, 0.25, 0.3]);
  }
  c.rect(x + s * 0.42, y - s * 0.34, s * 0.17, s * 0.34, [roof[0] * 0.6, roof[1] * 0.5, roof[2] * 0.45]);
}

type Painter = (c: Canvas, r: Rng, seed: number) => void;

const seaside: Painter = (c, r, seed) => {
  const n = makeNoise(seed + 1), a = c.aspect, line = 0.42 + r() * 0.12;
  skyAndClouds(c, seed, [0.36, 0.58, 0.82], [0.83, 0.9, 0.93], -0.1 + r() * 0.2);
  c.below(() => line, (x, y) => {
    const d = (y - line) / 0.3, w = n.noise(x * 14 / (d + 0.12), y * 160) * 0.07;
    const base = mixRgb([0.16, 0.38, 0.52], [0.36, 0.62, 0.64], clamp(d));
    return [base[0] + w, base[1] + w, base[2] + w];
  });
  c.below((x) => line + 0.26 + n.fbm(x * 2, 3) * 0.05, (x, y) => {
    const k = n.noise(x * 60, y * 60) * 0.03 + n.fbm(x * 6, y * 9) * 0.08;
    return [0.87 + k, 0.77 + k, 0.59 + k];
  }, 0.004);
  const ux = a * (0.2 + r() * 0.6), uy = 0.84, us = 0.23, tone = pick(r, CLOTH);
  c.rect(ux - 0.005, uy - us * 1.2, 0.011, us * 1.25, [0.9, 0.88, 0.82]);
  for (let i = 0; i < 6; i++) {
    const t0 = -1 + i / 3, t1 = -1 + (i + 1) / 3;
    c.poly([[ux, uy - us * 1.75], [ux + t1 * us, uy - us * (1.12 - 0.12 * Math.abs(t1))], [ux + t0 * us, uy - us * (1.12 - 0.12 * Math.abs(t0))]], i % 2 ? [0.95, 0.93, 0.88] : tone);
  }
  c.poly([[a * 0.78, line - 0.01], [a * 0.78, line - 0.12], [a * 0.83, line - 0.01]], [0.96, 0.95, 0.92]);
  person(c, r, ux + (ux > a / 2 ? -0.34 : 0.34), 0.93, 0.4);
  if (r() > 0.4) person(c, r, ux + (ux > a / 2 ? -0.47 : 0.48), 0.95, 0.27);
};

const hills: Painter = (c, r, seed) => {
  const a = c.aspect;
  skyAndClouds(c, seed, [0.4, 0.6, 0.83], [0.86, 0.91, 0.93], r() * 0.25);
  const tones: RGB[] = [[0.55, 0.66, 0.72], [0.4, 0.55, 0.45], [0.35, 0.5, 0.25], [0.45, 0.56, 0.24]];
  tones.forEach((t, i) => {
    const n = makeNoise(seed + 10 + i), y0 = 0.42 + i * 0.12;
    c.below((x) => y0 + n.fbm(x * (1.6 + i * 0.4) + i * 7, i * 3, 4) * (0.2 - i * 0.035), (x, y) => {
      const k = n.fbm(x * 18, y * 30, 3) * 0.12 * (0.4 + i * 0.3);
      return [t[0] + k, t[1] + k, t[2] + k * 0.6];
    }, 0.003);
  });
  house(c, a * (0.12 + r() * 0.5), 0.86, 0.26, [0.92, 0.88, 0.78], pick(r, [[0.62, 0.25, 0.18], [0.45, 0.2, 0.16], [0.35, 0.36, 0.4]] as RGB[]));
  for (let i = 0; i < 3; i++) tree(c, r, a * (0.08 + 0.84 * r()), 0.9 + r() * 0.05, 0.3 + r() * 0.14, [0.24, 0.42, 0.16]);
};

const portrait: Painter = (c, r, seed) => {
  const n = makeNoise(seed), a = c.aspect, x = a * (0.45 + r() * 0.1);
  const b0 = pick(r, [[0.35, 0.45, 0.32], [0.55, 0.5, 0.42], [0.3, 0.4, 0.5], [0.72, 0.62, 0.5]] as RGB[]);
  c.shade((px, y) => {
    const k = n.fbm(px * 3, y * 3, 3) * 0.35 + (0.5 - y) * 0.15;
    return [clamp(b0[0] + k), clamp(b0[1] + k), clamp(b0[2] + k)];
  });
  c.blur(0.03);
  const skin = pick(r, SKIN), hair = pick(r, HAIR), top = pick(r, CLOTH), s = 0.2 + r() * 0.03, y = 0.42;
  const lit = (col: RGB) => (px: number, py: number): RGB => {
    const k = mix(1.08, 0.55, smooth(x - s, x + s * 1.2, px)) + n.noise(px * 30, py * 30) * 0.03;
    return [clamp(col[0] * k), clamp(col[1] * k), clamp(col[2] * (k * 0.95 + 0.03))];
  };
  c.ellipse(x, 1.12, s * 2.1, s * 2.1, lit(top), 0.004);
  c.ellipse(x, y - s * 0.12, s * 1.08, s * 1.3, lit(hair), 0.01);
  if (r() > 0.5) c.rect(x - s * 1.06, y, s * 2.12, s * 1.5, lit(hair), 0.02);
  c.rect(x - s * 0.36, y + s * 0.7, s * 0.72, s * 0.9, lit([skin[0] * 0.8, skin[1] * 0.75, skin[2] * 0.72]), 0.012);
  c.ellipse(x, y + s * 0.12, s * 0.8, s * 1.08, lit(skin), 0.006);
  c.ellipse(x - s * 0.1, y - s * 0.85, s * 0.85, s * 0.42, lit(hair), 0.02, 1, -0.2);
  for (const e of [-1, 1]) {
    c.ellipse(x + e * s * 0.33, y + s * 0.02, s * 0.12, s * 0.06, [0.93, 0.92, 0.9], 0.003);
    c.ellipse(x + e * s * 0.33, y + s * 0.02, s * 0.055, s * 0.06, [0.12, 0.09, 0.08], 0.002);
    c.ellipse(x + e * s * 0.33, y - s * 0.14, s * 0.16, s * 0.03, hair, 0.004, 0.8, e * 0.12);
  }
  c.ellipse(x + s * 0.06, y + s * 0.34, s * 0.09, s * 0.12, [skin[0] * 0.66, skin[1] * 0.55, skin[2] * 0.5], 0.015, 0.5);
  c.ellipse(x, y + s * 0.66, s * 0.26, s * 0.075, [0.66, 0.3, 0.28], 0.006);
};

const night: Painter = (c, r, seed) => {
  const n = makeNoise(seed), a = c.aspect;
  c.shade((x, y) => {
    const k = n.fbm(x * 2, y * 2, 3) * 0.012;
    return mixRgb([0.045 + k, 0.045 + k, 0.06 + k], [0.075 + k, 0.06 + k, 0.06 + k], y);
  });
  let x = 0;
  while (x < a) {
    const w = 0.1 + r() * 0.16, h = 0.2 + r() * 0.35;
    c.rect(x, 0.78 - h, w, h, [0.05, 0.05, 0.062]);
    for (let j = 0; j < 9; j++) if (r() > 0.45) {
      const wx = x + 0.015 + r() * (w - 0.04), wy = 0.79 - r() * h * 0.9 - 0.02;
      c.rect(wx, wy, 0.012, 0.017, [0.75, 0.6 + r() * 0.1, 0.3], 0.002, 0.8);
    }
    x += w + r() * 0.04;
  }
  c.below(() => 0.78, (px, y) => {
    const k = Math.max(0, n.noise(px * 9, y * 70)) * 0.08 * (1 - (y - 0.78) * 3);
    return [0.05 + k, 0.045 + k * 0.8, 0.045 + k * 0.4];
  });
  for (let i = 0; i < 6; i++) {
    const lx = a * r(), ly = 0.35 + r() * 0.35, s = 0.012 + r() * 0.02;
    c.ellipse(lx, ly, s * 4, s * 4, [0.9, 0.62, 0.3], s * 4, 0.35);
    c.ellipse(lx, ly, s, s, [1, 0.9, 0.7], s * 0.3);
  }
};

const snow: Painter = (c, r, seed) => {
  const n = makeNoise(seed), a = c.aspect;
  c.shade((x, y) => {
    const k = n.fbm(x * 1.6, y * 2, 3) * 0.025;
    return [0.925 + k + y * 0.02, 0.935 + k + y * 0.015, 0.95 + k];
  });
  c.below((x) => 0.55 + n.fbm(x * 1.7, 8) * 0.1, (x, y) => {
    const k = n.fbm(x * 5, y * 11, 4) * 0.09;
    return [0.88 + k, 0.905 + k, 0.945 + k];
  }, 0.01);
  for (let i = 0; i < 5; i++) {
    const x = a * r(), s = 0.25 + r() * 0.25, y = 0.6 + r() * 0.16;
    c.rect(x - 0.008, y - s * 0.25, 0.016, s * 0.25, [0.2, 0.15, 0.12]);
    for (let j = 0; j < 4; j++) c.poly([[x, y - s * (0.55 + j * 0.15)], [x + s * (0.24 - j * 0.045), y - s * (0.16 + j * 0.17)], [x - s * (0.24 - j * 0.045), y - s * (0.16 + j * 0.17)]], [0.15 + j * 0.05, 0.24 + j * 0.05, 0.2 + j * 0.05], 0.004);
  }
  person(c, r, a * (0.3 + r() * 0.4), 0.9, 0.42, { coat: [0.75, 0.16, 0.14] });
};

/** A room with a bright window and a framed picture: straight rectangles inside the photo that must not be cut out. */
const room: Painter = (c, r, seed) => {
  const n = makeNoise(seed), a = c.aspect, wall = pick(r, [[0.72, 0.62, 0.45], [0.55, 0.6, 0.52], [0.68, 0.5, 0.42]] as RGB[]);
  c.shade((x, y) => {
    const k = n.fbm(x * 2, y * 2, 3) * 0.05 - y * 0.12 + (Math.sin(x * 60) > 0.6 ? 0.025 : 0);
    return [wall[0] + k, wall[1] + k, wall[2] + k];
  });
  const wx = a * (0.1 + r() * 0.12), ww = a * 0.33, wy = 0.12, wh = 0.5;
  c.rect(wx - 0.03, wy - 0.03, ww + 0.06, wh + 0.06, [0.93, 0.91, 0.86]);
  c.rect(wx, wy, ww, wh, (x, y) => mixRgb([0.8, 0.9, 0.97], [0.62, 0.74, 0.5], smooth(wy + wh * 0.5, wy + wh * 0.75, y + n.noise(x * 20, 4) * 0.03)));
  c.rect(wx + ww / 2 - 0.012, wy, 0.024, wh, [0.92, 0.9, 0.85]);
  c.rect(wx, wy + wh * 0.42, ww, 0.022, [0.92, 0.9, 0.85]);
  const fx = a * 0.62, fw = a * 0.24, fy = 0.16, fh = 0.3;
  c.rect(fx, fy, fw, fh, [0.3, 0.19, 0.1]);
  c.rect(fx + 0.022, fy + 0.022, fw - 0.044, fh - 0.044, (x, y) => mixRgb([0.6, 0.7, 0.72], [0.32, 0.4, 0.25], smooth(0.28, 0.34, y + n.noise(x * 12, 1) * 0.02)));
  c.below(() => 0.8, (x, y) => {
    const k = n.noise(x * 3, y * 60) * 0.05;
    return [0.42 + k, 0.26 + k, 0.15 + k];
  });
  c.rect(a * 0.45, 0.66, a * 0.5, 0.035, [0.5, 0.31, 0.18]);
  c.rect(a * 0.48, 0.69, 0.03, 0.3, [0.36, 0.22, 0.13]);
  c.rect(a * 0.9, 0.69, 0.03, 0.3, [0.36, 0.22, 0.13]);
  c.ellipse(a * 0.68, 0.61, 0.035, 0.055, [0.3, 0.42, 0.55]);
  for (let i = 0; i < 9; i++) c.ellipse(a * 0.68 + (r() - 0.5) * 0.14, 0.53 + (r() - 0.5) * 0.09, 0.022, 0.022, vary(r, [0.85, 0.35, 0.35], 0.4), 0.004);
  person(c, r, a * 0.5, 0.98, 0.62);
};

const cake: Painter = (c, r, seed) => {
  const n = makeNoise(seed), a = c.aspect, x = a * 0.5;
  c.shade((px, y) => {
    const g = Math.exp(-((px - x) ** 2 + (y - 0.5) ** 2) * 3.5), k = n.fbm(px * 3, y * 3, 3) * 0.05;
    return [0.1 + g * 0.52 + k, 0.065 + g * 0.3 + k, 0.05 + g * 0.13 + k];
  });
  for (const [px, t] of [[0.2, 0.62], [0.36, 0.55], [0.67, 0.6], [0.84, 0.66]]) person(c, r, a * px, 1.0 + t * 0.35, t * 1.25);
  c.below(() => 0.78, (px, y) => {
    const g = Math.exp(-((px - x) ** 2) * 2), k = n.noise(px * 40, y * 40) * 0.02;
    return [0.45 * g + 0.25 + k, 0.36 * g + 0.17 + k, 0.28 * g + 0.12 + k];
  });
  c.ellipse(x, 0.86, 0.23, 0.05, [0.88, 0.86, 0.8]);
  c.rect(x - 0.17, 0.7, 0.34, 0.14, (px) => mixRgb([0.97, 0.88, 0.8], [0.68, 0.5, 0.42], smooth(x - 0.05, x + 0.17, px)));
  c.ellipse(x, 0.84, 0.17, 0.035, [0.75, 0.6, 0.5]);
  c.ellipse(x, 0.7, 0.17, 0.035, [0.99, 0.93, 0.87]);
  for (let i = 0; i < 7; i++) {
    const cx = x - 0.13 + i * 0.0433;
    c.rect(cx - 0.004, 0.62, 0.008, 0.08, vary(r, [0.7, 0.55, 0.6], 0.5));
    c.ellipse(cx, 0.6, 0.03, 0.035, [1, 0.72, 0.3], 0.03, 0.5);
    c.ellipse(cx, 0.603, 0.006, 0.014, [1, 0.97, 0.8], 0.003);
  }
};

const car: Painter = (c, r, seed) => {
  const n = makeNoise(seed), a = c.aspect, x = a * 0.5, col = pick(r, [[0.7, 0.18, 0.13], [0.3, 0.5, 0.62], [0.9, 0.82, 0.55], [0.36, 0.48, 0.32]] as RGB[]);
  skyAndClouds(c, seed, [0.55, 0.7, 0.85], [0.9, 0.92, 0.92], 0.1);
  c.below((px) => 0.45 + n.fbm(px * 3, 2) * 0.12, (px, y) => {
    const k = n.fbm(px * 14, y * 14, 4) * 0.25;
    return [0.28 + k, 0.4 + k, 0.2 + k * 0.6];
  }, 0.004);
  c.below(() => 0.72, (px, y) => {
    const k = n.noise(px * 90, y * 90) * 0.035 + n.fbm(px * 3, y * 8) * 0.05;
    return [0.52 + k, 0.5 + k, 0.47 + k];
  });
  const s = Math.min(0.42, a * 0.38), y = 0.82;
  c.ellipse(x, y + 0.012, s * 1.08, 0.03, [0.1, 0.1, 0.1], 0.02, 0.7);
  const lit = (_px: number, py: number): RGB => mixRgb([clamp(col[0] * 1.25), clamp(col[1] * 1.25), clamp(col[2] * 1.25)], [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5], smooth(y - s * 0.62, y, py));
  c.poly([[x - s * 0.62, y - s * 0.4], [x - s * 0.38, y - s * 0.72], [x + s * 0.32, y - s * 0.72], [x + s * 0.6, y - s * 0.4]], lit);
  c.poly([[x - s * 0.53, y - s * 0.42], [x - s * 0.34, y - s * 0.67], [x - 0.012, y - s * 0.67], [x - 0.012, y - s * 0.42]], [0.62, 0.72, 0.76]);
  c.poly([[x + 0.012, y - s * 0.42], [x + 0.012, y - s * 0.67], [x + s * 0.29, y - s * 0.67], [x + s * 0.5, y - s * 0.42]], [0.42, 0.52, 0.56]);
  c.poly([[x - s, y - s * 0.32], [x - s * 0.9, y - s * 0.42], [x + s * 0.92, y - s * 0.42], [x + s, y - s * 0.3], [x + s, y - s * 0.08], [x - s, y - s * 0.08]], lit);
  for (const w of [-0.58, 0.6]) {
    c.ellipse(x + s * w, y - s * 0.07, s * 0.17, s * 0.17, [0.07, 0.07, 0.08]);
    c.ellipse(x + s * w, y - s * 0.07, s * 0.09, s * 0.09, [0.75, 0.75, 0.76]);
  }
  c.rect(x - s * 1.02, y - s * 0.13, s * 2.04, s * 0.045, [0.85, 0.85, 0.86]);
  person(c, r, a * (r() > 0.5 ? 0.09 : 0.91), 0.9, 0.5);
};

const garden: Painter = (c, r, seed) => {
  const n = makeNoise(seed), a = c.aspect;
  c.shade((x, y) => {
    const k = n.fbm(x * 7, y * 7, 5) * 0.5;
    return [clamp(0.26 + k * 0.7), clamp(0.42 + k), clamp(0.17 + k * 0.45)];
  });
  for (let i = 0; i < 70; i++) {
    const x = a * r(), y = Math.sqrt(r()), s = 0.008 + y * 0.03, col = vary(r, pick(r, [[0.9, 0.3, 0.35], [0.95, 0.8, 0.3], [0.93, 0.9, 0.9], [0.7, 0.4, 0.7]] as RGB[]), 0.15);
    for (let j = 0; j < 5; j++) c.ellipse(x + Math.cos(j * 1.257) * s * 0.7, y + Math.sin(j * 1.257) * s * 0.7, s * 0.55, s * 0.55, col, 0.002);
    c.ellipse(x, y, s * 0.35, s * 0.35, [0.85, 0.65, 0.2], 0.002);
  }
  person(c, r, a * (0.35 + r() * 0.3), 0.93, 0.62);
};

const family: Painter = (c, r, seed) => {
  const n = makeNoise(seed), a = c.aspect, w = pick(r, [[0.7, 0.6, 0.48], [0.62, 0.42, 0.34], [0.78, 0.75, 0.68]] as RGB[]);
  c.shade((x, y) => {
    const row = Math.floor(y * 26), brick = (x * 13 + (row % 2) * 0.5) % 1;
    const joint = (y * 26) % 1 < 0.1 || brick < 0.05 ? 0.09 : 0, k = n.noise(Math.floor(x * 13 + (row % 2) * 0.5) * 3, row * 5) * 0.05 + n.fbm(x * 9, y * 9) * 0.06;
    return [w[0] + k + joint, w[1] + k + joint, w[2] + k + joint];
  });
  c.below(() => 0.83, (x, y) => {
    const k = n.fbm(x * 20, y * 30, 3) * 0.14;
    return [0.4 + k, 0.46 + k, 0.25 + k];
  }, 0.01);
  const count = 3 + Math.floor(r() * 3);
  for (let i = 0; i < count; i++) person(c, r, a * (0.5 + (i - (count - 1) / 2) * (0.62 / count)), 0.92 + r() * 0.03, 0.5 + r() * 0.24);
};

const sunset: Painter = (c, r, seed) => {
  const n = makeNoise(seed), a = c.aspect, sx = a * (0.3 + r() * 0.4);
  c.shade((x, y) => {
    const g = Math.exp(-((x - sx) ** 2 + (y - 0.5) ** 2) * 5), k = n.fbm(x * 1.6, y * 7, 4) * 0.12;
    const b = mixRgb([0.32, 0.2, 0.36], [0.95, 0.5, 0.2], smooth(0.05, 0.6, y + k));
    return [clamp(b[0] + g * 0.4), clamp(b[1] + g * 0.4), clamp(b[2] + g * 0.25)];
  });
  c.ellipse(sx, 0.52, 0.055, 0.055, [1, 0.93, 0.72], 0.012);
  c.below(() => 0.6, (x, y) => {
    const g = Math.exp(-((x - sx) ** 2) * 30), k = n.noise(x * 9, y * 90) * 0.1;
    return [0.3 + g * 0.55 + k, 0.17 + g * 0.35 + k * 0.7, 0.18 + g * 0.1 + k * 0.4];
  });
  c.below((x) => 0.88 + n.fbm(x * 2, 1) * 0.08, [0.05, 0.035, 0.04], 0.003);
  tree(c, r, a * 0.85, 0.95, 0.5, [0.05, 0.04, 0.04]);
};

/** Street with tall straight walls: long straight lines that run from edge to edge of the photo. */
const street: Painter = (c, r, seed) => {
  const n = makeNoise(seed), a = c.aspect;
  skyAndClouds(c, seed, [0.62, 0.74, 0.86], [0.92, 0.93, 0.92], 0.2);
  let x = -0.05;
  while (x < a) {
    const w = 0.24 + r() * 0.2, h = 0.45 + r() * 0.28, col = vary(r, pick(r, [[0.78, 0.68, 0.52], [0.68, 0.48, 0.4], [0.82, 0.8, 0.74], [0.6, 0.62, 0.6]] as RGB[]), 0.08);
    c.rect(x, 0.85 - h, w, h, (px, y) => {
      const k = n.fbm(px * 8, y * 8, 3) * 0.06 - (y - 0.4) * 0.1;
      return [col[0] + k, col[1] + k, col[2] + k];
    });
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) c.rect(x + w * (0.12 + i * 0.29), 0.85 - h + 0.05 + j * 0.15, w * 0.17, 0.09, [0.2, 0.23, 0.27]);
    x += w;
  }
  c.below(() => 0.85, (px, y) => {
    const k = n.noise(px * 50, y * 50) * 0.04;
    return [0.44 + k, 0.43 + k, 0.42 + k];
  });
  person(c, r, a * (0.25 + r() * 0.5), 0.95, 0.42);
};

/** Water filling the lower half, plain sky above: a horizon that runs from edge to edge and looks like a cut. */
const lake: Painter = (c, r, seed) => {
  const n = makeNoise(seed), a = c.aspect, line = 0.48 + r() * 0.06;
  c.shade((x, y) => {
    const k = n.fbm(x * 1.2, y * 3, 3) * 0.03;
    return mixRgb([0.6 + k, 0.7 + k, 0.8 + k], [0.86 + k, 0.86 + k, 0.83 + k], y / line);
  });
  c.below(() => line, (x, y) => {
    const k = n.noise(x * 6, y * 70) * 0.045;
    return [0.3 + k, 0.42 + k, 0.5 + k];
  });
  c.ellipse(a * (0.3 + r() * 0.4), line + 0.17, 0.12, 0.018, [0.25, 0.16, 0.1]);
  person(c, r, a * 0.5, line + 0.17, 0.2);
};

export const PICTURES: Record<string, Painter> = { seaside, hills, portrait, night, snow, room, cake, car, garden, family, sunset, street, lake };
export type PictureName = keyof typeof PICTURES & string;

export type Look = 'colour' | 'faded' | 'bw' | 'sepia';

/** Draw one picture. The fade works on dye density, which is not how the repair in the tool works, so the test is fair. */
export function drawPicture(name: PictureName, w: number, h: number, seed: number, look: Look = 'colour', fade = 0.6): Canvas {
  const c = new Canvas(w, h);
  const r = rng(seed * 7919 + 13);
  PICTURES[name](c, r, seed);
  c.blur(0.0012);
  const n = makeNoise(seed + 99), px = c.px;
  const g = rng(seed + 5);
  const yellow = 0.5 + g(), red = 0.6 + g() * 0.6;
  for (let j = 0, k = 0; j < h; j++) {
    for (let i = 0; i < w; i++, k += 3) {
      const dx = (i / w - 0.5), dy = (j / h - 0.5), vig = 1 - 0.35 * (dx * dx + dy * dy);
      const grain = n.noise(i * 0.9, j * 0.9) * 0.012 + (g() - 0.5) * 0.012;
      let R = clamp(px[k] * vig + grain), G = clamp(px[k + 1] * vig + grain), B = clamp(px[k + 2] * vig + grain);
      if (look === 'bw' || look === 'sepia') {
        const l = clamp(0.3 * R + 0.59 * G + 0.11 * B);
        const t = look === 'bw' ? 0.035 + l * 0.9 : 0.12 + l * 0.8;
        [R, G, B] = look === 'bw' ? [t, t, t * 0.985] : [t * 1.02, t * 0.92 + 0.015, t * 0.74 + 0.02];
      }
      if (look === 'faded') {
        // Paper black is about density 2. Dyes lose strength (cyan the most), and the paper yellows.
        const d = (v: number) => -Math.log10(Math.max(0.012, Math.pow(v, 2.2)));
        const dr = d(R) * mix(1, 0.52, fade * red), dg = d(G) * mix(1, 0.66, fade), db = d(B) * mix(1, 0.6, fade) + 0.09 * fade * yellow;
        const p = (v: number) => Math.pow(10, -(v + 0.015 * fade) / 2.2);
        [R, G, B] = [p(dr), p(dg), p(db)];
      }
      px[k] = R;
      px[k + 1] = G;
      px[k + 2] = B;
    }
  }
  return c;
}
