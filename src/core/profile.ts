// Builds a small RGB colour profile (ICC v2, three primaries and one gamma). Used to check whether a browser hands out
// the true pixel values of a picture, and in the tests.
import { join, latin, view } from './meta.ts';

const s15 = (n: number) => {
  const b = new Uint8Array(4);
  view(b).setInt32(0, Math.round(n * 65536));
  return b;
};
const u32 = (n: number) => {
  const b = new Uint8Array(4);
  view(b).setUint32(0, n);
  return b;
};

/** `primaries` are the XYZ values (for the D50 white of profiles) of full red, green and blue. */
export function rgbProfile(name: string, primaries: [number, number, number][], gamma: number): Uint8Array {
  const xyz = (v: number[]) => join([latin('XYZ \0\0\0\0'), ...v.map(s15)]);
  const pad = (b: Uint8Array) => (b.length % 4 ? join([b, new Uint8Array(4 - (b.length % 4))]) : b);
  const curve = pad(join([latin('curv\0\0\0\0'), u32(1), Uint8Array.of(Math.floor(gamma), Math.round((gamma % 1) * 256) & 255)]));
  const desc = pad(join([latin('desc\0\0\0\0'), u32(name.length + 1), latin(`${name}\0`), new Uint8Array(78)]));
  const tags: [string, Uint8Array][] = [['desc', desc], ['cprt', pad(latin('text\0\0\0\0CC0\0'))], ['wtpt', xyz([0.9642, 1, 0.8249])], ['rXYZ', xyz(primaries[0])], ['gXYZ', xyz(primaries[1])], ['bXYZ', xyz(primaries[2])], ['rTRC', curve], ['gTRC', curve], ['bTRC', curve]];
  let at = 128 + 4 + tags.length * 12;
  const rows: Uint8Array[] = [];
  for (const [sig, d] of tags) {
    rows.push(latin(sig), u32(at), u32(d.length));
    at += d.length;
  }
  const head = new Uint8Array(128);
  head.set(u32(at), 0);
  head.set([2, 0x10, 0, 0], 8);
  head.set(latin('mntrRGB XYZ '), 12);
  head.set([7, 230, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0], 24);
  head.set(latin('acsp'), 36);
  head.set(join([s15(0.9642), s15(1), s15(0.8249)]), 68);
  return join([head, u32(tags.length), ...rows, ...tags.map((t) => t[1])]);
}

const SRGB: [number, number, number][] = [[0.4361, 0.2225, 0.0139], [0.3851, 0.7169, 0.0971], [0.1431, 0.0606, 0.7141]];
/** sRGB with red and green swapped: a reader that converts colours must visibly change the pixels. */
export const swappedProfile = () => rgbProfile('swapped', [SRGB[1], SRGB[0], SRGB[2]], 2.2);
/** Close to Adobe RGB (1998). */
export const wideProfile = () => rgbProfile('Wide test profile', [[0.6097, 0.3111, 0.0195], [0.2053, 0.6257, 0.0609], [0.1492, 0.0632, 0.7446]], 2.2);
