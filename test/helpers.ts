import { drawPicture, type Look, type PictureName } from '../src/gen/pictures.ts';
import type { ScanSpec } from '../src/gen/scan.ts';
import type { PhotoInfo } from '../src/core/meta.ts';
import type { Pixels } from '../src/core/types.ts';

/** A drawn picture as 8-bit pixels. */
export function picture(name: PictureName, w: number, h: number, seed = 5, look: Look = 'colour', fade = 0.65): Pixels {
  const px = drawPicture(name, w, h, seed, look, fade).px, data = new Uint8Array(px.length);
  for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(255, Math.round(px[i] * 255)));
  return { width: w, height: h, channels: 3, data };
}
export const info = (more: Partial<PhotoInfo> = {}): PhotoInfo => ({ dpi: 300, icc: null, srgb: true, date: null, scanned: null, album: '', ...more });

/** Largest and root-mean-square difference. */
export function differ(a: ArrayLike<number>, b: ArrayLike<number>): { max: number; rms: number } {
  if (a.length !== b.length) return { max: Infinity, rms: Infinity };
  let max = 0, sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    max = Math.max(max, d);
    sum += d * d;
  }
  return { max, rms: Math.sqrt(sum / a.length) };
}

const shadow = { dx: 3, dy: 4, blur: 5, dark: 0.35 };
/** Puts an oval photo on a drawn scan: a picture that no straight cut fits. */
export function oval(img: Pixels, cx: number, cy: number, rx: number, ry: number): Pixels {
  const data = img.data.slice(), p = picture('garden', rx * 2, ry * 2, 9);
  for (let y = 0; y < ry * 2; y++) for (let x = 0; x < rx * 2; x++) if (((x - rx) / rx) ** 2 + ((y - ry) / ry) ** 2 < 1) data.set(p.data.subarray((y * rx * 2 + x) * 3, (y * rx * 2 + x) * 3 + 3), ((y + cy - ry) * img.width + x + cx - rx) * 3);
  return { ...img, data };
}

/** Four prints that do not touch, on the ground asked for. */
export const fourPrints = (ground: ScanSpec['ground'], more: Partial<ScanSpec> = {}): ScanSpec => ({
  name: `four on ${ground}`, seed: 900, width: 1000, height: 1300, ground, noise: 1.2, uneven: 0.02, dust: 5, shadow,
  prints: [
    { picture: 'snow', seed: 3, cx: 270, cy: 230, w: 400, h: 280, angle: 6 },
    { picture: 'room', seed: 4, cx: 730, cy: 290, w: 300, h: 430, angle: -4, border: 14 },
    { picture: 'night', seed: 5, cx: 280, cy: 760, w: 430, h: 300, angle: -11 },
    { picture: 'garden', seed: 6, cx: 740, cy: 1000, w: 380, h: 270, angle: 33 },
  ], ...more,
});
