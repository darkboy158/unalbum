// A small TIFF reader for what scanner programs write: grey, palette or RGB, 1 to 16 bits, plain, PackBits, LZW or Deflate,
// in strips or tiles. Only the first page is read. JPEG inside TIFF, CMYK and Lab are refused with a clear message.
import { inflate } from './flate.ts';
import { readExif, view, type ScanInfo } from './meta.ts';
import type { Pixels } from './types.ts';

export const isTiff = (b: Uint8Array) => (b[0] === 0x49 && b[1] === 0x49 && b[2] === 42 && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 42);

function packBits(src: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  for (let p = 0, n = 0; p < src.length && n < size;) {
    const c = (src[p++] << 24) >> 24;
    if (c >= 0) {
      out.set(src.subarray(p, p + Math.min(c + 1, size - n)), n);
      p += c + 1;
      n += c + 1;
    } else if (c > -128) {
      out.fill(src[p++], n, n + 1 - c);
      n += 1 - c;
    }
  }
  return out;
}

function lzw(src: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size), from = new Int32Array(4097), len = new Int32Array(4097);
  let n = 0, next = 258, width = 9, acc = 0, bits = 0, old = -1;
  for (let p = 0; n < size;) {
    while (bits < width) {
      if (p >= src.length) return out;
      acc = ((acc << 8) | src[p++]) & 0xffffff;
      bits += 8;
    }
    const code = (acc >> (bits - width)) & ((1 << width) - 1);
    bits -= width;
    if (code === 257) break;
    if (code === 256) {
      next = 258;
      width = 9;
      old = -1;
      continue;
    }
    const start = n;
    if (code < 256) out[n++] = code;
    else if (code < next) {
      const f = from[code], l = len[code];
      for (let i = 0; i < l && n < size; i++) out[n++] = out[f + i];
    } else {
      // The code that is just being made: the last string and its own first byte.
      if (old < 0) throw new Error('This TIFF file is damaged.');
      const l = start - old;
      for (let i = 0; i < l && n < size; i++) out[n++] = out[old + i];
      if (n < size) out[n++] = out[start];
    }
    if (old >= 0 && next < 4096) {
      from[next] = old;
      len[next++] = start - old + 1;
    }
    old = start;
    width = next >= 2047 ? 12 : next >= 1023 ? 11 : next >= 511 ? 10 : 9;
  }
  return out;
}

export async function readTiff(b: Uint8Array, onPart?: (done: number) => void): Promise<{ image: Pixels; info: ScanInfo; pages: number; depth: number }> {
  const v = view(b), le = b[0] === 0x49, u16 = (o: number) => v.getUint16(o, le), u32 = (o: number) => v.getUint32(o, le);
  const tags = new Map<number, { type: number; count: number; at: number }>(), sizes = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
  const first = u32(4), n = u16(first);
  for (let i = 0; i < n; i++) {
    const e = first + 2 + i * 12, type = u16(e + 2), count = u32(e + 4);
    tags.set(u16(e), { type, count, at: (sizes[type] ?? 1) * count <= 4 ? e + 8 : u32(e + 8) });
  }
  let pages = 1;
  for (let next = u32(first + 2 + n * 12); next && next + 2 < b.length && pages < 1000; next = u32(next + 2 + u16(next) * 12)) pages++;
  const list = (tag: number, other: number[] = []) => {
    const t = tags.get(tag);
    if (!t) return other;
    return Array.from({ length: t.count }, (_, i) => (t.type === 3 ? u16(t.at + i * 2) : t.type === 1 ? b[t.at + i] : u32(t.at + i * 4)));
  };
  const one = (tag: number, other: number) => list(tag, [other])[0] ?? other;
  const w = one(256, 0), h = one(257, 0), depth = one(258, 1), pack = one(259, 1), kind = one(262, 1), per = one(277, 1), planar = one(284, 1), predict = one(317, 1), format = one(339, 1);
  if (!w || !h) throw new Error('This TIFF file is damaged.');
  if (pack === 6 || pack === 7) throw new Error('This TIFF file has a JPEG inside, which is not supported. Save it as JPEG or PNG and try again.');
  if (![1, 5, 8, 32773, 32946].includes(pack)) throw new Error('This TIFF file is packed in a way that is not supported. Save it as JPEG or PNG and try again.');
  if (kind > 3 || format > 1 || ![1, 4, 8, 16].includes(depth)) throw new Error('This TIFF file has a colour type that is not supported. Save it as JPEG or PNG and try again.');
  if (w * h > 400e6) throw new Error('This picture is too large.');
  const tiled = tags.has(322), pw = tiled ? one(322, w) : w, ph = tiled ? one(323, h) : Math.min(h, one(278, h));
  const at = list(tiled ? 324 : 273), bytes = list(tiled ? 325 : 279), across = Math.ceil(w / pw), down = Math.ceil(h / ph);
  const colours = kind === 3 ? list(320) : [], out = new Uint8Array(w * h * 3), planes = planar === 2 ? per : 1, inOne = planar === 2 ? 1 : per;
  const stride = Math.ceil((pw * inOne * depth) / 8), max = (1 << depth) - 1;
  for (let plane = 0; plane < Math.min(planes, kind === 2 ? 3 : 1); plane++) for (let ty = 0; ty < down; ty++) for (let tx = 0; tx < across; tx++) {
    const k = plane * across * down + ty * across + tx, rows = tiled ? ph : Math.min(ph, h - ty * ph), size = stride * rows, src = b.subarray(at[k], at[k] + (bytes[k] ?? size));
    let d = pack === 5 ? lzw(src, size) : pack === 32773 ? packBits(src, size) : pack === 1 ? src : await inflate(src);
    if (d.length < size) {
      const full = new Uint8Array(size);
      full.set(d);
      d = full;
    }
    if (predict === 2) {
      if (pack === 1) d = d.slice();
      const dv = view(d);
      for (let y = 0; y < rows; y++) {
        if (depth === 8) for (let i = y * stride + inOne; i < (y + 1) * stride; i++) d[i] += d[i - inOne];
        else if (depth === 16) for (let i = y * stride + inOne * 2; i < (y + 1) * stride; i += 2) dv.setUint16(i, dv.getUint16(i, le) + dv.getUint16(i - inOne * 2, le), le);
      }
    }
    const hi = depth === 16 && le ? 1 : 0;
    for (let y = 0; y < rows && ty * ph + y < h; y++) for (let x = 0; x < pw && tx * pw + x < w; x++) {
      const o = ((ty * ph + y) * w + tx * pw + x) * 3, s = y * stride;
      const get = (c: number) => {
        const i = x * inOne + c;
        return depth === 8 ? d[s + i] : depth === 16 ? d[s + i * 2 + hi] : (d[s + ((i * depth) >> 3)] >> (8 - depth - ((i * depth) & 7))) & max;
      };
      if (kind === 2) {
        if (planes > 1) out[o + plane] = get(0);
        else {
          out[o] = get(0);
          out[o + 1] = get(1);
          out[o + 2] = get(2);
        }
      } else if (kind === 3) {
        const c = get(0), m = max + 1;
        out[o] = colours[c] >> 8;
        out[o + 1] = colours[m + c] >> 8;
        out[o + 2] = colours[2 * m + c] >> 8;
      } else {
        let g = depth < 8 ? (get(0) * 255) / max : get(0);
        if (kind === 0) g = 255 - g;
        out[o] = out[o + 1] = out[o + 2] = g;
      }
    }
    onPart?.((k + 1) / (planes * across * down));
  }
  const e = readExif(b), profile = tags.get(34675);
  return { image: { width: w, height: h, channels: 3, data: out }, info: { dpi: e.dpi ?? null, scanned: e.scanned ?? null, orientation: e.orientation ?? 1, icc: profile ? b.slice(profile.at, profile.at + profile.count) : null }, pages, depth };
}
