// A ZIP writer that only stores: photos are packed already.
import { crc32 } from './flate.ts';
import { view } from './meta.ts';

export interface ZipEntry { name: string; data: Uint8Array | Blob; size: number; crc: number }
export const zipEntry = (name: string, data: Uint8Array): ZipEntry => ({ name, data, size: data.length, crc: crc32(data) });

/** The parts of a ZIP file in order. A plain ZIP must stay under 4 GB. */
export function zip(files: ZipEntry[], when = new Date()): (Uint8Array | Blob)[] {
  const enc = new TextEncoder(), out: (Uint8Array | Blob)[] = [], index: Uint8Array[] = [];
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1), day = ((Math.max(1980, when.getFullYear()) - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  let at = 0;
  for (const f of files) {
    const name = enc.encode(f.name), head = new Uint8Array(30 + name.length), h = view(head), row = new Uint8Array(46 + name.length), r = view(row);
    h.setUint32(0, 0x04034b50, true);
    r.setUint32(0, 0x02014b50, true);
    r.setUint16(4, 20, true);
    // Shared fields: version 2.0, UTF-8 names, stored, time, day, CRC, sizes, name length.
    const same = (v: DataView, o: number) => {
      v.setUint16(o, 20, true);
      v.setUint16(o + 2, 0x0800, true);
      v.setUint16(o + 4, 0, true);
      v.setUint16(o + 6, time, true);
      v.setUint16(o + 8, day, true);
      v.setUint32(o + 10, f.crc, true);
      v.setUint32(o + 14, f.size, true);
      v.setUint32(o + 18, f.size, true);
      v.setUint16(o + 22, name.length, true);
    };
    same(h, 4);
    same(r, 6);
    r.setUint32(42, at, true);
    head.set(name, 30);
    row.set(name, 46);
    out.push(head, f.data);
    index.push(row);
    at += head.length + f.size;
  }
  const size = index.reduce((s, r) => s + r.length, 0), end = new Uint8Array(22), e = view(end);
  if (at + size > 0xfffffffe || files.length > 65534) throw new Error('Too much for one ZIP file.');
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, size, true);
  e.setUint32(16, at, true);
  return [...out, ...index, end];
}
