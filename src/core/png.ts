// PNG: reads pixels and extra data, writes 8-bit RGB files.
import { crc32, deflate, inflate } from './flate.ts';
import { join, latin, readExif, text, view, writeExif, writeXmp, type PhotoInfo, type ScanInfo } from './meta.ts';
import type { Pixels } from './types.ts';

const SIGN = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10);
export const isPng = (b: Uint8Array) => SIGN.every((v, i) => b[i] === v);

function* chunks(b: Uint8Array): Generator<[type: string, data: Uint8Array]> {
  const v = view(b);
  for (let p = 8; p + 12 <= b.length;) {
    const n = v.getUint32(p), type = text(b.subarray(p + 4, p + 8));
    yield [type, b.subarray(p + 8, Math.min(b.length, p + 8 + n))];
    if (type === 'IEND') return;
    p += 12 + n;
  }
}

export async function readPngInfo(b: Uint8Array): Promise<ScanInfo & { width: number; height: number; depth: number }> {
  const out: ScanInfo & { width: number; height: number; depth: number } = { dpi: null, icc: null, scanned: null, orientation: 1, width: 0, height: 0, depth: 8 };
  for (const [type, d] of chunks(b)) {
    if (type === 'IHDR') {
      out.width = view(d).getUint32(0);
      out.height = view(d).getUint32(4);
      out.depth = d[8];
    } else if (type === 'pHYs' && d[8] === 1 && view(d).getUint32(0) === view(d).getUint32(4)) out.dpi = view(d).getUint32(0) * 0.0254;
    else if (type === 'iCCP') {
      const z = d.indexOf(0);
      try {
        out.icc = await inflate(d.subarray(z + 2));
      } catch { /* a damaged profile is ignored */ }
    } else if (type === 'eXIf') {
      const e = readExif(d);
      out.scanned = e.scanned ?? null;
      out.dpi ??= e.dpi ?? null;
    } else if (type === 'IDAT') break;
  }
  return out;
}

/** All PNG kinds. More than 8 bits a channel are cut to 8, and see-through parts are laid on white. */
export async function readPng(b: Uint8Array): Promise<Pixels> {
  let w = 0, h = 0, depth = 8, kind = 2, lace = 0, pal: Uint8Array | null = null, clear: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  for (const [type, d] of chunks(b)) {
    if (type === 'IHDR') {
      w = view(d).getUint32(0);
      h = view(d).getUint32(4);
      [depth, kind, , , lace] = d.subarray(8);
    } else if (type === 'PLTE') pal = d;
    else if (type === 'tRNS') clear = d;
    else if (type === 'IDAT') idat.push(d);
  }
  const per = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind];
  if (!w || !h || !per || (kind === 3 && !pal)) throw new Error('This PNG file is damaged.');
  const raw = await inflate(...idat), out = new Uint8Array(w * h * 3).fill(255), bpp = Math.max(1, (per * depth) >> 3), max = (1 << Math.min(depth, 8)) - 1;
  let at = 0;
  const pass = (x0: number, y0: number, dx: number, dy: number) => {
    const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy), stride = Math.ceil((pw * per * depth) / 8);
    if (pw <= 0 || ph <= 0) return;
    let up: Uint8Array = new Uint8Array(stride);
    for (let y = 0; y < ph; y++) {
      const f = raw[at++], row = raw.subarray(at, at + stride);
      at += stride;
      if (row.length < stride) return;
      if (f === 1) for (let i = bpp; i < stride; i++) row[i] += row[i - bpp];
      else if (f === 2) for (let i = 0; i < stride; i++) row[i] += up[i];
      else if (f === 3) for (let i = 0; i < stride; i++) row[i] += ((i >= bpp ? row[i - bpp] : 0) + up[i]) >> 1;
      else if (f === 4) for (let i = 0; i < stride; i++) {
        const l = i >= bpp ? row[i - bpp] : 0, u = up[i], c = i >= bpp ? up[i - bpp] : 0, p = l + u - c, a1 = Math.abs(p - l), a2 = Math.abs(p - u), a3 = Math.abs(p - c);
        row[i] += a1 <= a2 && a1 <= a3 ? l : a2 <= a3 ? u : c;
      }
      up = row;
      const get = (i: number) => (depth === 8 ? row[i] : depth === 16 ? row[i * 2] : (row[(i * depth) >> 3] >> (8 - depth - ((i * depth) & 7))) & max);
      const wide = (i: number) => (depth === 16 ? (row[i * 2] << 8) | row[i * 2 + 1] : get(i));
      for (let x = 0, o = ((y0 + y * dy) * w + x0) * 3; x < pw; x++, o += dx * 3) {
        let r: number, g: number, bl: number, a = 255;
        const i = x * per;
        if (kind === 3) {
          const k = get(i);
          r = pal![k * 3];
          g = pal![k * 3 + 1];
          bl = pal![k * 3 + 2];
          if (clear && k < clear.length) a = clear[k];
        } else if (per < 3) {
          r = g = bl = depth < 8 ? (get(i) * 255) / max : get(i);
          if (per === 2) a = get(i + 1);
          else if (clear && wide(i) === ((clear[0] << 8) | clear[1])) a = 0;
        } else {
          r = get(i);
          g = get(i + 1);
          bl = get(i + 2);
          if (per === 4) a = get(i + 3);
          else if (clear && [0, 1, 2].every((c) => wide(i + c) === ((clear![c * 2] << 8) | clear![c * 2 + 1]))) a = 0;
        }
        const e = 255 - a;
        out[o] = (r * a + 255 * e) / 255;
        out[o + 1] = (g * a + 255 * e) / 255;
        out[o + 2] = (bl * a + 255 * e) / 255;
      }
    }
  };
  if (lace) for (const p of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]) pass(p[0], p[1], p[2], p[3]);
  else pass(0, 0, 1, 1);
  return { width: w, height: h, channels: 3, data: out };
}

export async function writePng(img: Pixels, info: PhotoInfo, onRow?: (done: number) => void): Promise<Uint8Array> {
  const { width: w, height: h, channels: ch, data } = img, stride = w * 3, raw = new Uint8Array((stride + 1) * h);
  const row = new Uint8Array(stride), prev = new Uint8Array(stride), tries = [new Uint8Array(stride), new Uint8Array(stride), new Uint8Array(stride)];
  for (let y = 0; y < h; y++) {
    for (let x = 0, p = y * w * ch, o = 0; x < w; x++, p += ch, o += 3) {
      row[o] = data[p];
      row[o + 1] = data[p + 1];
      row[o + 2] = data[p + 2];
    }
    // Sub, Up or Paeth: take the one with the smallest rests.
    const [s, u, q] = tries;
    let cs = 0, cu = 0, cq = 0;
    for (let i = 0; i < stride; i++) {
      const v = row[i], l = i > 2 ? row[i - 3] : 0, t = prev[i], c = i > 2 ? prev[i - 3] : 0;
      const p = l + t - c, a1 = Math.abs(p - l), a2 = Math.abs(p - t), a3 = Math.abs(p - c);
      const ds = (s[i] = v - l), du = (u[i] = v - t), dq = (q[i] = v - (a1 <= a2 && a1 <= a3 ? l : a2 <= a3 ? t : c));
      cs += Math.abs((ds << 24) >> 24);
      cu += Math.abs((du << 24) >> 24);
      cq += Math.abs((dq << 24) >> 24);
    }
    const best = cq <= cs && cq <= cu ? 2 : cs <= cu ? 0 : 1;
    raw[y * (stride + 1)] = [1, 2, 4][best];
    raw.set(tries[best], y * (stride + 1) + 1);
    prev.set(row);
    if (onRow && y % 64 === 63) onRow((0.6 * (y + 1)) / h);
  }
  const chunk = (type: string, d: Uint8Array) => {
    const b = new Uint8Array(d.length + 12), v = view(b);
    v.setUint32(0, d.length);
    b.set(latin(type), 4);
    b.set(d, 8);
    v.setUint32(d.length + 8, crc32(b.subarray(4, d.length + 8)));
    return b;
  };
  const head = new Uint8Array(13);
  view(head).setUint32(0, w);
  view(head).setUint32(4, h);
  head.set([8, 2, 0, 0, 0], 8);
  const parts = [SIGN, chunk('IHDR', head)];
  if (info.icc) parts.push(chunk('iCCP', join([latin('profile\0\0'), await deflate(info.icc)])));
  else if (info.srgb) parts.push(chunk('sRGB', Uint8Array.of(0)));
  if (info.dpi) {
    const d = new Uint8Array(9), per = Math.round(info.dpi / 0.0254);
    view(d).setUint32(0, per);
    view(d).setUint32(4, per);
    d[8] = 1;
    parts.push(chunk('pHYs', d));
  }
  parts.push(chunk('eXIf', writeExif(info)));
  const xmp = writeXmp(info);
  if (xmp) parts.push(chunk('iTXt', join([latin('XML:com.adobe.xmp\0\0\0\0\0'), new TextEncoder().encode(xmp)])));
  parts.push(chunk('IDAT', await deflate(raw)), chunk('IEND', new Uint8Array(0)));
  return join(parts);
}
