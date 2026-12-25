import type { Pt, Quad } from './types.ts';

export const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Positive for a clockwise quad on screen (y points down). */
export function area(poly: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

/** Part of `subject` inside the convex clockwise polygon `clipper`. */
export function clip(subject: readonly Pt[], clipper: readonly Pt[]): Pt[] {
  let out = subject.slice();
  for (let i = 0; i < clipper.length && out.length; i++) {
    const a = clipper[i], b = clipper[(i + 1) % clipper.length];
    const side = (p: Pt) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j], q = input[(j + 1) % input.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
  }
  return out;
}

export function overlap(a: Quad, b: Quad): number {
  const c = clip(a, b);
  return c.length < 3 ? 0 : Math.abs(area(c));
}

export function iou(a: Quad, b: Quad): number {
  const o = overlap(a, b);
  return o / (Math.abs(area(a)) + Math.abs(area(b)) - o);
}

export function inside(q: Quad, x: number, y: number): boolean {
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4];
    if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false;
  }
  return true;
}

export function isConvex(q: Quad): boolean {
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) <= 0) return false;
  }
  return true;
}

/** Point where the line a-b meets the line c-d. */
export function meet(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  return [a[0] + rx * t, a[1] + ry * t];
}

export function hull(points: Pt[]): Pt[] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Pt[]) => {
    const h: Pt[] = [];
    for (const q of list) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return half(p).concat(half(p.reverse()));
}

/** Angle (radians, 0..90 degrees) of the smallest rectangle around a convex polygon. */
export function smallestRectAngle(h: Pt[]): number {
  let best = Infinity, angle = 0;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], t = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(t), s = Math.sin(t);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of h) {
      const u = x * c + y * s, v = -x * s + y * c;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    const ar = (u1 - u0) * (v1 - v0);
    if (ar < best) {
      best = ar;
      angle = t;
    }
  }
  const q = Math.PI / 2;
  return ((angle % q) + q) % q;
}

/** Rectangle given in turned coordinates (u along the angle, v across it). */
export function turnedRect(angle: number, u0: number, v0: number, u1: number, v1: number): Quad {
  const c = Math.cos(angle), s = Math.sin(angle);
  return ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as Pt[]).map(([u, v]) => [u * c - v * s, u * s + v * c] as Pt) as Quad;
}

/** Start the quad at the corner that makes the photo lie as upright as possible (turned by 45 degrees at most). */
export function upright(q: Quad): Quad {
  let best = 0, score = -Infinity;
  for (let k = 0; k < 4; k++) {
    const a = q[k], b = q[(k + 1) % 4], c = q[(k + 2) % 4], d = q[(k + 3) % 4];
    const x = b[0] - a[0] + (c[0] - d[0]), y = b[1] - a[1] + (c[1] - d[1]), t = x / Math.hypot(x, y);
    if (t > score + 1e-9) {
      score = t;
      best = k;
    }
  }
  return [q[best], q[(best + 1) % 4], q[(best + 2) % 4], q[(best + 3) % 4]];
}

/** Matrix that sends the rectangle (0,0)-(w,h) to a quad. */
export function rectToQuad(w: number, h: number, q: Quad): number[] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den, k = (dx1 * sy - sx * dy1) / den;
  return [(x1 - x0 + g * x1) / w, (x3 - x0 + k * x3) / h, x0, (y1 - y0 + g * y1) / w, (y3 - y0 + k * y3) / h, y0, g / w, k / h, 1];
}

/** Size of the straight photo that a quad gives: the mean of the opposite sides. */
export function quadSize(q: Quad): { w: number; h: number } {
  return { w: Math.max(1, Math.round((dist(q[0], q[1]) + dist(q[3], q[2])) / 2)), h: Math.max(1, Math.round((dist(q[1], q[2]) + dist(q[0], q[3])) / 2)) };
}

/** Tilt of a quad in degrees. */
export function tilt(q: Quad): number {
  const x = q[1][0] - q[0][0] + q[2][0] - q[3][0], y = q[1][1] - q[0][1] + q[2][1] - q[3][1];
  return (Math.atan2(y, x) * 180) / Math.PI;
}
