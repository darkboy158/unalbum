// The two sets of generated scans.
// "tune" was looked at while the detector was written. "heldout" was written on the first day, before the detector existed,
// and uses other seeds, other page materials and print shapes that "tune" does not have (round corners, felt, cloth, kraft paper).
import { rng, type RGB } from '../src/gen/paint.ts';
import { layout, type LayoutOptions } from '../src/gen/layout.ts';
import type { Ground, PrintSpec, Quad, ScanSpec } from '../src/gen/scan.ts';

const W = 1240, H = 1754; // A4 at 150 dpi

interface Recipe {
  name: string;
  ground: Ground;
  colour?: RGB;
  lay: LayoutOptions;
  more?: Partial<ScanSpec>;
}

function scans(recipes: Recipe[], first: number, each: number): ScanSpec[] {
  const out: ScanSpec[] = [];
  let seed = first;
  for (const q of recipes) for (let i = 0; i < each; i++, seed++) {
    const { name, ground, colour, lay, more } = q;
    out.push({ name: `${name}-${i + 1}`, seed, width: W, height: H, ground, colour, noise: 1.2, uneven: 0.02, ...more, prints: layout(W, H, seed, lay) });
  }
  return out;
}

/** Album page photographed by hand: a little perspective, a table around it. */
function photographed(name: string, seed: number, ground: Ground, table: Ground, lay: LayoutOptions, strength = 0.05, more: Partial<ScanSpec> = {}): ScanSpec {
  const r = rng(seed * 17), w = 1600, h = 1200, m = 70, j = () => r() * strength * 1600;
  const corners: Quad = [[m + j(), m + j()], [w - m - j(), m + j()], [w - m - j() * 0.4, h - m - j() * 0.4], [m + j() * 0.4, h - m - j() * 0.4]];
  const pw = 1400, ph = 1010;
  const prints: PrintSpec[] = layout(pw, ph, seed, lay);
  return { name, seed, width: w, height: h, ground, noise: 2, uneven: 0.14, prints, page: { corners, w: pw, h: ph, table }, ...more };
}

/** Prints laid in a tight grid, with a chosen gap between them. */
function tight(name: string, seed: number, ground: Ground, gapPx: number, cols: number, rows: number, tilt: number, border: number, more: Partial<ScanSpec> = {}): ScanSpec {
  const r = rng(seed * 13), names = ['seaside', 'hills', 'portrait', 'car', 'garden', 'family', 'street', 'cake', 'sunset', 'room'] as const;
  const w = Math.floor((W - 90 - gapPx * (cols - 1)) / cols), h = Math.floor(Math.min((H - 90 - gapPx * (rows - 1)) / rows, w / 1.4));
  const prints: PrintSpec[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) prints.push({
    picture: names[Math.floor(r() * names.length)], seed: Math.floor(r() * 1e6), w, h, border,
    cx: 45 + w / 2 + i * (w + gapPx), cy: 45 + h / 2 + j * (h + gapPx), angle: (r() * 2 - 1) * tilt,
  });
  return { name, seed, width: W, height: H, ground, noise: 1.2, uneven: 0.02, prints, ...more };
}

/** Prints pushed into the corners of the glass, as many people do. Their outer sides lie on the edge of the scan. */
function flush(name: string, seed: number, ground: Ground, border: number, more: Partial<ScanSpec> = {}): ScanSpec {
  const r = rng(seed * 19), names = ['seaside', 'hills', 'portrait', 'car', 'garden', 'family', 'street', 'cake', 'sunset', 'room', 'snow'] as const;
  const prints: PrintSpec[] = [];
  for (const [right, low] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const w = Math.round(W * (0.4 + r() * 0.07)), h = Math.round(w / (r() > 0.5 ? 1.5 : 0.8));
    prints.push({ picture: names[Math.floor(r() * names.length)], seed: Math.floor(r() * 1e6), w, h, border, cx: right ? W - w / 2 : w / 2, cy: low ? H - h / 2 : h / 2, angle: 0 });
  }
  return { name, seed, width: W, height: H, ground, noise: 1.2, uneven: 0.02, prints, ...more };
}

const soft = { shadow: { dx: 3, dy: 4, blur: 5, dark: 0.35 } };
const faint = { shadow: { dx: 1.5, dy: 2, blur: 2.5, dark: 0.16 } };

export function tuneSet(): ScanSpec[] {
  return [
    ...scans([
      { name: 'white', ground: 'white', lay: { count: 5, tilt: 8, minGap: 25 }, more: soft },
      { name: 'white-border', ground: 'white', lay: { count: 5, tilt: 7, minGap: 25, border: 18 }, more: faint },
      { name: 'white-sky-snow', ground: 'white', lay: { count: 4, tilt: 6, minGap: 30, pictures: ['snow', 'seaside', 'lake', 'hills'] }, more: faint },
      { name: 'white-blown', ground: 'blown', lay: { count: 5, tilt: 8, minGap: 25, border: [0, 16] }, more: { ...soft, dust: 25 } },
      { name: 'black', ground: 'black', lay: { count: 5, tilt: 9, minGap: 25, border: [0, 16] }, more: { dust: 40 } },
      { name: 'black-night', ground: 'black', lay: { count: 4, tilt: 7, minGap: 30, pictures: ['night', 'cake', 'sunset', 'hills'] } },
      { name: 'colour-card', ground: 'card', lay: { count: 5, tilt: 10, minGap: 25, border: [0, 14] }, more: soft },
      { name: 'red-card', ground: 'card', colour: [0.62, 0.16, 0.13], lay: { count: 4, tilt: 14, minGap: 20, looks: ['faded', 'colour'] }, more: soft },
      { name: 'album-cream', ground: 'page', lay: { count: 5, tilt: 4, minGap: 25, border: [0, 14], looks: ['faded', 'bw', 'colour'], mounts: 34 }, more: { ...soft, captions: 5 } },
      { name: 'album-black', ground: 'blackpage', lay: { count: 5, tilt: 4, minGap: 25, border: 12, looks: ['bw', 'sepia'], deckle: 3, mounts: 34 }, more: { captions: 4 } },
      { name: 'album-sticky', ground: 'sticky', lay: { count: 4, tilt: 3, minGap: 25, looks: ['faded', 'colour'] }, more: { ...faint, uneven: 0.08 } },
      { name: 'any-angle', ground: 'white', lay: { count: 4, tilt: 90, minGap: 25 }, more: { ...soft, dust: 20 } },
      { name: 'any-angle-dark', ground: 'black', lay: { count: 4, tilt: 90, minGap: 25, border: 14 } },
      { name: 'rooms', ground: 'white', lay: { count: 4, tilt: 7, minGap: 25, pictures: ['room', 'street', 'lake', 'family'], border: [0, 16] }, more: soft },
      { name: 'one-print', ground: 'white', lay: { count: 1, tilt: 6, minGap: 25, size: [0.6, 0.8] }, more: soft },
      { name: 'eight', ground: 'grey', lay: { count: 8, tilt: 6, minGap: 18, size: [0.3, 0.38] }, more: soft },
      { name: 'lid-edge', ground: 'white', lay: { count: 4, tilt: 5, minGap: 25, margin: 45 }, more: { ...soft, lid: 26, dust: 60 } },
    ], 1000, 3),
    tight('gap4', 2001, 'white', 4, 2, 3, 0.15, 0, soft), tight('gap4-black', 2002, 'black', 4, 2, 3, 0.15, 0), tight('gap8', 2003, 'white', 8, 2, 4, 0.5, 14, soft),
    tight('gap3-card', 2004, 'card', 3, 2, 3, 0.1, 12), tight('gap6', 2005, 'white', 6, 3, 4, 0.4, 0, faint), tight('gap2', 2006, 'white', 2, 2, 3, 0, 0, soft),
    flush('flush', 2501, 'white', 0, soft), flush('flush-black', 2502, 'black', 14), flush('flush-border', 2503, 'grey', 14, soft),
    photographed('photo-page', 3001, 'page', 'wood', { count: 4, tilt: 4, minGap: 25, size: [0.3, 0.4], border: 12, looks: ['faded', 'colour'] }, 0.05, soft),
    photographed('photo-black', 3002, 'blackpage', 'wood', { count: 4, tilt: 4, minGap: 25, size: [0.3, 0.4], border: 12, looks: ['bw', 'sepia'] }, 0.07),
    photographed('photo-cloth', 3003, 'page', 'cloth', { count: 5, tilt: 5, minGap: 25, size: [0.26, 0.34], looks: ['faded', 'colour'] }, 0.06, faint),
    photographed('photo-sticky', 3004, 'sticky', 'wood', { count: 4, tilt: 3, minGap: 25, size: [0.28, 0.36], looks: ['faded', 'colour'] }, 0.04, soft),
  ];
}

export function heldoutSet(): ScanSpec[] {
  return [
    ...scans([
      { name: 'white', ground: 'white', lay: { count: 6, tilt: 10, minGap: 20, size: [0.3, 0.44] }, more: { ...soft, dust: 30 } },
      { name: 'white-border', ground: 'white', lay: { count: 5, tilt: 9, minGap: 20, border: [14, 24] }, more: faint },
      { name: 'white-sky-snow', ground: 'white', colour: [0.975, 0.975, 0.98], lay: { count: 4, tilt: 8, minGap: 25, pictures: ['snow', 'seaside', 'lake', 'car', 'street'] }, more: faint },
      { name: 'blown', ground: 'blown', lay: { count: 5, tilt: 10, minGap: 20, border: [0, 20] }, more: { ...soft, dust: 40 } },
      { name: 'black', ground: 'black', lay: { count: 6, tilt: 10, minGap: 20, size: [0.3, 0.42], border: [0, 14] }, more: { dust: 50 } },
      { name: 'black-night', ground: 'black', lay: { count: 4, tilt: 9, minGap: 25, pictures: ['night', 'cake', 'sunset', 'portrait'] } },
      { name: 'kraft', ground: 'kraft', lay: { count: 5, tilt: 5, minGap: 20, border: [0, 14], looks: ['faded', 'bw', 'colour'], mounts: 30 }, more: { ...soft, captions: 5 } },
      { name: 'felt', ground: 'felt', lay: { count: 5, tilt: 12, minGap: 20, border: [0, 12] }, more: soft },
      { name: 'cloth', ground: 'cloth', lay: { count: 4, tilt: 12, minGap: 20, border: [0, 12] }, more: soft },
      { name: 'yellow-card', ground: 'card', colour: [0.86, 0.68, 0.25], lay: { count: 5, tilt: 11, minGap: 20, looks: ['faded', 'colour'] }, more: soft },
      { name: 'round-corners', ground: 'white', lay: { count: 5, tilt: 7, minGap: 20, round: 22, looks: ['faded', 'colour'] }, more: soft },
      { name: 'album-black', ground: 'blackpage', lay: { count: 5, tilt: 5, minGap: 20, border: 14, looks: ['bw', 'sepia'], deckle: 4, mounts: 30 }, more: { captions: 6 } },
      { name: 'album-sticky', ground: 'sticky', lay: { count: 5, tilt: 4, minGap: 20, size: [0.3, 0.42], looks: ['faded', 'colour', 'bw'] }, more: { ...soft, uneven: 0.1 } },
      { name: 'any-angle', ground: 'white', lay: { count: 5, tilt: 90, minGap: 20, size: [0.3, 0.42], border: [0, 16] }, more: soft },
      { name: 'rooms', ground: 'grey', lay: { count: 5, tilt: 8, minGap: 20, pictures: ['room', 'street', 'lake', 'family'] }, more: faint },
      { name: 'small-many', ground: 'white', lay: { count: 10, tilt: 8, minGap: 15, size: [0.22, 0.3] }, more: soft },
    ], 7000, 3),
    tight('gap4', 8001, 'white', 4, 2, 3, 0.2, 0, soft), tight('gap5-black', 8002, 'black', 5, 2, 4, 0.3, 0), tight('gap3-border', 8003, 'white', 3, 2, 3, 0.1, 14, soft),
    tight('gap6-felt', 8004, 'felt', 6, 3, 3, 0.4, 10, soft), tight('gap2-card', 8005, 'card', 2, 2, 4, 0, 0), tight('gap7', 8006, 'grey', 7, 3, 4, 0.6, 0, soft),
    flush('flush', 8501, 'white', 0, soft), flush('flush-border', 8502, 'white', 16, soft), flush('flush-black', 8503, 'black', 0),
    photographed('photo-page', 9001, 'page', 'cloth', { count: 5, tilt: 5, minGap: 25, size: [0.27, 0.36], border: [0, 12], looks: ['faded', 'colour'] }, 0.08, soft),
    photographed('photo-black', 9002, 'blackpage', 'wood', { count: 5, tilt: 5, minGap: 25, size: [0.27, 0.36], border: 12, looks: ['bw', 'sepia'] }, 0.06),
    photographed('photo-kraft', 9003, 'kraft', 'cloth', { count: 4, tilt: 5, minGap: 25, size: [0.28, 0.36], border: [0, 12], looks: ['faded', 'colour'] }, 0.07, soft),
    photographed('photo-white', 9004, 'page', 'wood', { count: 6, tilt: 4, minGap: 20, size: [0.24, 0.32] }, 0.05, { ...faint, captions: 4 }),
  ];
}
