// JPEG: reads the extra data of a scan, and writes baseline JPEG files with full colour detail (4:4:4).
import { join, latin, readExif, text, view, writeExif, writeXmp, type PhotoInfo, type ScanInfo } from './meta.ts';
import type { Pixels } from './types.ts';

export const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8;

export function readJpegInfo(b: Uint8Array): ScanInfo & { width: number; height: number; parts: number } {
  const out: ScanInfo & { width: number; height: number; parts: number } = { dpi: null, icc: null, scanned: null, orientation: 1, width: 0, height: 0, parts: 3 };
  const v = view(b), icc: Uint8Array[] = [];
  let jfif: number | null = null, exif: Partial<ScanInfo> = {};
  for (let p = 2; p + 4 <= b.length;) {
    if (b[p] !== 0xff) break;
    const m = b[p + 1];
    if (m === 0xff) {
      p++;
      continue;
    }
    if (m === 0xda || m === 0xd9) break;
    const len = v.getUint16(p + 2), d = b.subarray(p + 4, p + 2 + len);
    if (m === 0xe0 && text(d.subarray(0, 5)) === 'JFIF\0' && d.length >= 12) {
      const x = (d[8] << 8) | d[9], y = (d[10] << 8) | d[11];
      if (d[7] && x === y && x > 1) jfif = d[7] === 2 ? x * 2.54 : x;
    } else if (m === 0xe1 && text(d.subarray(0, 6)) === 'Exif\0\0') exif = readExif(d.subarray(6));
    else if (m === 0xe2 && text(d.subarray(0, 12)) === 'ICC_PROFILE\0') icc[d[12]] = d.subarray(14);
    else if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      out.height = (d[1] << 8) | d[2];
      out.width = (d[3] << 8) | d[4];
      out.parts = d[5];
    }
    p += 2 + len;
  }
  const parts = icc.filter(Boolean);
  if (parts.length) out.icc = join(parts);
  out.scanned = exif.scanned ?? null;
  out.orientation = exif.orientation ?? 1;
  // 72 in the JFIF part is as empty as in EXIF.
  out.dpi = exif.dpi ?? (jfif !== null && Math.abs(jfif - 72) > 0.5 ? jfif : null);
  return out;
}

// Tables from Annex K of the JPEG standard (ITU-T T.81).
const ZIG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const LUMA = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const CHROMA = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, ...Array<number>(32).fill(99)];
const DC0 = [[0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
const DC1 = [[0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
const hex = (s: string) => s.match(/../g)!.map((h) => parseInt(h, 16));
const AC0 = [[0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125], hex('01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa')];
const AC1 = [[0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 119], hex('0001020311040521310612415107617113223281081442 91a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa'.replace(/ /g, ''))];

function codes([counts, values]: number[][]): Int32Array {
  const t = new Int32Array(256);
  let code = 0, k = 0;
  for (let l = 1; l <= 16; l++) {
    for (let i = 0; i < counts[l - 1]; i++) t[values[k++]] = (code++ << 5) | l;
    code <<= 1;
  }
  return t;
}

const segment = (marker: number, ...parts: Uint8Array[]) => {
  const d = join(parts);
  return join([Uint8Array.of(0xff, marker, (d.length + 2) >> 8, (d.length + 2) & 255), d]);
};

/** Write a photo as JPEG. Quality 1..100 as in most programs. */
export function writeJpeg(img: Pixels, quality: number, info: PhotoInfo, onRow?: (done: number) => void): Uint8Array {
  const { width: w, height: h, channels: ch, data } = img;
  if (w > 65535 || h > 65535) throw new Error('A JPEG cannot be larger than 65535 pixels on a side.');
  const s = quality < 50 ? 5000 / quality : 200 - quality * 2, scale = (t: number[]) => t.map((v) => Math.min(255, Math.max(1, Math.floor((v * s + 50) / 100))));
  const ql = scale(LUMA), qc = scale(CHROMA);
  // The fast cosine transform (Arai, Agui, Nakajima) leaves a known factor on every value; it goes into the divisors.
  const aan = [1, 1.387039845, 1.306562965, 1.175875602, 1, 0.785694958, 0.541196100, 0.275899379];
  const div = (q: number[]) => Float32Array.from(q, (v, i) => 1 / (v * aan[i >> 3] * aan[i & 7] * 8));
  const dl = div(ql), dc = div(qc), hdl = codes(DC0), hdc = codes(DC1), hal = codes(AC0), hac = codes(AC1);

  const dpi = info.dpi ? Math.round(info.dpi) : 0;
  const head: Uint8Array[] = [Uint8Array.of(0xff, 0xd8), segment(0xe0, latin('JFIF\0'), Uint8Array.of(1, 1, dpi ? 1 : 0, dpi ? dpi >> 8 : 0, dpi ? dpi & 255 : 1, dpi ? dpi >> 8 : 0, dpi ? dpi & 255 : 1, 0, 0))];
  head.push(segment(0xe1, latin('Exif\0\0'), writeExif(info)));
  const xmp = writeXmp(info);
  if (xmp) head.push(segment(0xe1, latin('http://ns.adobe.com/xap/1.0/\0'), new TextEncoder().encode(xmp)));
  if (info.icc) {
    const n = Math.ceil(info.icc.length / 65519);
    for (let i = 0; i < n; i++) head.push(segment(0xe2, latin('ICC_PROFILE\0'), Uint8Array.of(i + 1, n), info.icc.subarray(i * 65519, (i + 1) * 65519)));
  }
  head.push(segment(0xdb, Uint8Array.of(0), Uint8Array.from(ZIG, (z) => ql[z]), Uint8Array.of(1), Uint8Array.from(ZIG, (z) => qc[z])));
  head.push(segment(0xc0, Uint8Array.of(8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1)));
  const huff = (id: number, t: number[][]) => Uint8Array.of(id, ...t[0], ...t[1]);
  head.push(segment(0xc4, huff(0x00, DC0), huff(0x10, AC0), huff(0x01, DC1), huff(0x11, AC1)));
  head.push(segment(0xda, Uint8Array.of(3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0)));

  let out = new Uint8Array(Math.max(4096, (w * h) >> 1)), n = 0, acc = 0, bits = 0;
  const put = (code: number, len: number) => {
    acc = (acc << len) | code;
    bits += len;
    while (bits >= 8) {
      const b = (acc >>> (bits - 8)) & 255;
      out[n++] = b;
      if (b === 255) out[n++] = 0;
      bits -= 8;
    }
    acc &= (1 << bits) - 1;
  };
  const f = new Float32Array(64), z = new Int32Array(64);
  const line = (o: number, k: number) => {
    const a0 = f[o] + f[o + 7 * k], a7 = f[o] - f[o + 7 * k], a1 = f[o + k] + f[o + 6 * k], a6 = f[o + k] - f[o + 6 * k], a2 = f[o + 2 * k] + f[o + 5 * k], a5 = f[o + 2 * k] - f[o + 5 * k], a3 = f[o + 3 * k] + f[o + 4 * k], a4 = f[o + 3 * k] - f[o + 4 * k];
    const b0 = a0 + a3, b3 = a0 - a3, b1 = a1 + a2, b2 = a1 - a2;
    f[o] = b0 + b1;
    f[o + 4 * k] = b0 - b1;
    const z1 = (b2 + b3) * 0.707106781;
    f[o + 2 * k] = b3 + z1;
    f[o + 6 * k] = b3 - z1;
    const c0 = a4 + a5, c1 = a5 + a6, c2 = a6 + a7, z5 = (c0 - c2) * 0.382683433, z2 = 0.541196100 * c0 + z5, z4 = 1.306562965 * c2 + z5, z3 = c1 * 0.707106781;
    const z11 = a7 + z3, z13 = a7 - z3;
    f[o + 5 * k] = z13 + z2;
    f[o + 3 * k] = z13 - z2;
    f[o + k] = z11 + z4;
    f[o + 7 * k] = z11 - z4;
  };
  const block = (d: Float32Array, prev: number, dcT: Int32Array, acT: Int32Array): number => {
    for (let i = 0; i < 64; i += 8) line(i, 1);
    for (let i = 0; i < 8; i++) line(i, 8);
    for (let i = 0; i < 64; i++) {
      const p = ZIG[i];
      z[i] = Math.round(f[p] * d[p]);
    }
    const diff = z[0] - prev;
    let size = 32 - Math.clz32(Math.abs(diff)), c = dcT[size];
    put(c >> 5, c & 31);
    if (size) put(diff < 0 ? diff + (1 << size) - 1 : diff, size);
    let last = 63;
    while (last > 0 && !z[last]) last--;
    for (let i = 1, run = 0; i <= last; i++) {
      const v = z[i];
      if (!v) {
        run++;
        continue;
      }
      while (run > 15) {
        c = acT[0xf0];
        put(c >> 5, c & 31);
        run -= 16;
      }
      size = 32 - Math.clz32(Math.abs(v));
      c = acT[(run << 4) | size];
      put(c >> 5, c & 31);
      put(v < 0 ? v + (1 << size) - 1 : v, size);
      run = 0;
    }
    if (last < 63) put(acT[0] >> 5, acT[0] & 31);
    return z[0];
  };
  const Y = new Float32Array(64), U = new Float32Array(64), V = new Float32Array(64);
  let py = 0, pu = 0, pv = 0;
  for (let by = 0; by < h; by += 8) {
    for (let bx = 0; bx < w; bx += 8) {
      if (n + 4096 > out.length) {
        const more = new Uint8Array(out.length * 2);
        more.set(out);
        out = more;
      }
      for (let j = 0, k = 0; j < 8; j++) {
        const y = Math.min(h - 1, by + j) * w;
        for (let i = 0; i < 8; i++, k++) {
          const p = (y + Math.min(w - 1, bx + i)) * ch, r = data[p], g = data[p + 1], b = data[p + 2];
          Y[k] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
          U[k] = -0.168735892 * r - 0.331264108 * g + 0.5 * b;
          V[k] = 0.5 * r - 0.418687589 * g - 0.081312411 * b;
        }
      }
      f.set(Y);
      py = block(dl, py, hdl, hal);
      f.set(U);
      pu = block(dc, pu, hdc, hac);
      f.set(V);
      pv = block(dc, pv, hdc, hac);
    }
    if (onRow && by % 64 === 0) onRow(by / h);
  }
  if (bits) put((1 << (8 - bits)) - 1, 8 - bits);
  return join([...head, out.subarray(0, n), Uint8Array.of(0xff, 0xd9)]);
}
