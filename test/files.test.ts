import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { crc32 as nodeCrc, deflateSync } from 'node:zlib';
import codec from 'jpeg-js';
import { crc32 } from '../src/core/flate.ts';
import { writeJpeg } from '../src/core/jpeg.ts';
import { exifDate, parseDate, profileName, xmpDate } from '../src/core/meta.ts';
import { photoName, safe } from '../src/core/names.ts';
import { readPng, writePng } from '../src/core/png.ts';
import { wideProfile } from '../src/core/profile.ts';
import { readInfo } from '../src/core/read-info.ts';
import { readTiff } from '../src/core/tiff.ts';
import { zip, zipEntry } from '../src/core/zip.ts';
import { differ, info, picture } from './helpers.ts';

const photo = picture('street', 203, 131), text = (b: Uint8Array) => Buffer.from(b).toString('latin1');

test('JPEG: another decoder reads it back with small errors, also for odd sizes', () => {
  for (const [w, h] of [[203, 131], [8, 8], [1, 1], [17, 200]]) {
    const img = picture('garden', w, h), back = codec.decode(writeJpeg(img, 95, info()), { useTArray: true, formatAsRGBA: false });
    assert.deepEqual([back.width, back.height], [w, h]);
    assert.ok(differ(back.data, img.data).rms < (w * h < 100 ? 6 : 3), `${w} x ${h}: ${differ(back.data, img.data).rms.toFixed(2)}`);
  }
});

test('JPEG and PNG keep resolution, profile and dates', async () => {
  const icc = wideProfile(), more = info({ dpi: 600, icc, srgb: false, date: { year: 1974 }, scanned: '2024:05:06 07:08:09', album: 'Şuşa & <co>' });
  for (const bytes of [writeJpeg(photo, 95, more), await writePng(photo, more)]) {
    const back = await readInfo(bytes);
    assert.ok(Math.abs(back.dpi! - 600) < 0.02, `dpi ${back.dpi}`);
    assert.deepEqual([...back.icc!], [...icc]);
    assert.equal(profileName(back.icc!), 'Wide test profile');
    assert.equal(back.scanned, '2024:05:06 07:08:09');
    assert.ok(text(bytes).includes('1974:01:01 00:00:00'));
    assert.ok(text(bytes).includes('<photoshop:DateCreated>1974</photoshop:DateCreated>'));
    assert.ok(Buffer.from(bytes).toString('utf8').includes('Şuşa &amp; &lt;co&gt;'));
  }
});

test('without a date nothing pretends to know one', async () => {
  for (const bytes of [writeJpeg(photo, 95, info({ dpi: null })), await writePng(photo, info({ dpi: null }))]) {
    assert.ok(!/\d{4}:\d\d:\d\d/.test(text(bytes)));
    assert.ok(!text(bytes).includes('xpacket'));
    assert.equal((await readInfo(bytes)).dpi, null);
  }
});

test('PNG: the same pixels come back', async () => {
  assert.equal(differ((await readPng(await writePng(photo, info()))).data, photo.data).max, 0);
});

test('PNG: grey, palette, 16-bit, see-through and interlaced files', async () => {
  const chunk = (type: string, d: Uint8Array) => {
    const b = Buffer.alloc(d.length + 12);
    b.writeUInt32BE(d.length);
    b.write(type, 4, 'latin1');
    b.set(d, 8);
    b.writeUInt32BE(nodeCrc(b.subarray(4, d.length + 8)), d.length + 8);
    return b;
  };
  const make = (w: number, h: number, depth: number, kind: number, raw: number[], extra: Buffer[] = [], lace = 0) => {
    const head = Buffer.alloc(13);
    head.writeUInt32BE(w);
    head.writeUInt32BE(h, 4);
    head.set([depth, kind, 0, 0, lace], 8);
    return new Uint8Array(Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), ...extra, chunk('IDAT', deflateSync(Uint8Array.from(raw))), chunk('IEND', Buffer.alloc(0))]));
  };
  const px = async (b: Uint8Array) => [...(await readPng(b)).data];
  assert.deepEqual(await px(make(4, 1, 2, 0, [0, 0b00011011])), [0, 0, 0, 85, 85, 85, 170, 170, 170, 255, 255, 255]);
  assert.deepEqual(await px(make(2, 1, 1, 3, [0, 0b10000000], [chunk('PLTE', Uint8Array.of(1, 2, 3, 40, 50, 60))])), [40, 50, 60, 1, 2, 3]);
  assert.deepEqual(await px(make(1, 1, 16, 2, [0, 200, 9, 100, 9, 50, 9])), [200, 100, 50]);
  assert.deepEqual(await px(make(2, 1, 8, 6, [0, 10, 20, 30, 0, 10, 20, 30, 255])), [255, 255, 255, 10, 20, 30]);
  // Interlaced 2 x 2 grey: pass 1 has the first pixel, pass 6 the second, pass 7 the lower row.
  assert.deepEqual(await px(make(2, 2, 8, 0, [0, 1, 0, 2, 0, 3, 4], [], 1)), [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4]);
});

test('TIFF files written by Windows are read exactly', async () => {
  const want = picture('seaside', 97, 64);
  const load = async (n: string) => readTiff(new Uint8Array(readFileSync(new URL(`./fixtures/${n}.tif`, import.meta.url))));
  for (const n of ['rgb-none', 'rgb-lzw', 'rgb-zip', 'rgb16-zip']) {
    const t = await load(n);
    assert.equal(differ(t.image.data, want.data).max, 0, n);
    assert.ok(Math.abs(t.info.dpi! - 300) < 0.01);
  }
  const grey = await load('grey-lzw');
  for (let i = 0; i < want.data.length; i += 3) {
    assert.equal(grey.image.data[i], grey.image.data[i + 2]);
    // Windows weighs the colours in its own way; the light must still match.
    assert.ok(Math.abs(grey.image.data[i] - (0.3 * want.data[i] + 0.59 * want.data[i + 1] + 0.11 * want.data[i + 2])) < 12);
  }
  const bw = await load('bw');
  assert.ok([...bw.image.data].every((v) => v === 0 || v === 255));
});

/** A one-line grey TIFF, made by hand. */
function tiny(width: number, body: number[], more: [tag: number, value: number][]): Uint8Array {
  const tags = new Map<number, number>([[256, width], [257, 1], [258, 8], [259, 1], [262, 1], [273, 8], [277, 1], [278, 1], [279, body.length], ...more]), list = [...tags].filter(([, v]) => v >= 0).sort((a, b) => a[0] - b[0]);
  const at = 8 + body.length + (body.length % 2), b = Buffer.alloc(at + 6 + list.length * 12);
  b.write('MM', 0);
  b.writeUInt16BE(42, 2);
  b.writeUInt32BE(at, 4);
  b.set(body, 8);
  b.writeUInt16BE(list.length, at);
  list.forEach(([tag, v], i) => {
    b.writeUInt16BE(tag, at + 2 + i * 12);
    b.writeUInt16BE(4, at + 4 + i * 12);
    b.writeUInt32BE(1, at + 6 + i * 12);
    b.writeUInt32BE(v, at + 10 + i * 12);
  });
  return new Uint8Array(b);
}

test('TIFF: PackBits, tiles, and white counted from zero', async () => {
  const grey = async (b: Uint8Array) => { const { image } = await readTiff(b); return Array.from({ length: image.width }, (_, i) => image.data[i * 3]); };
  // The worked example that Apple gives for PackBits.
  const packed = [0xfe, 0xaa, 0x02, 0x80, 0x00, 0x2a, 0xfd, 0xaa, 0x03, 0x80, 0x00, 0x2a, 0x22, 0xf7, 0xaa];
  const plain = [0xaa, 0xaa, 0xaa, 0x80, 0x00, 0x2a, 0xaa, 0xaa, 0xaa, 0xaa, 0x80, 0x00, 0x2a, 0x22, ...Array<number>(10).fill(0xaa)];
  assert.deepEqual(await grey(tiny(24, packed, [[259, 32773]])), plain);
  assert.deepEqual(await grey(tiny(3, [1, 2, 3, 9], [[273, -1], [278, -1], [279, -1], [322, 4], [323, 1], [324, 8], [325, 4]])), [1, 2, 3]);
  assert.deepEqual(await grey(tiny(3, [0, 100, 255], [[262, 0]])), [255, 155, 0]);
});

test('a TIFF with a JPEG inside is refused with a clear message', async () => {
  const b = Buffer.from(readFileSync(new URL('./fixtures/rgb-none.tif', import.meta.url))), first = b.readUInt32LE(4);
  for (let i = 0; i < b.readUInt16LE(first); i++) if (b.readUInt16LE(first + 2 + i * 12) === 259) b.writeUInt16LE(7, first + 2 + i * 12 + 8);
  await assert.rejects(readTiff(new Uint8Array(b)), /JPEG inside/);
});

test('72 dpi in EXIF means "not known"', async () => {
  assert.equal((await readInfo(writeJpeg(photo, 90, info({ dpi: 72 })))).dpi, null);
  assert.equal((await readInfo(writeJpeg(photo, 90, info({ dpi: 96 })))).dpi, 96);
});

test('ZIP: names, sizes and checksums are right', () => {
  const a = Uint8Array.of(1, 2, 3), b = photo.data as Uint8Array, bytes = Buffer.concat(zip([zipEntry('a 01.jpg', a), zipEntry('Şəkil 02.jpg', b)], new Date(2024, 4, 6, 7, 8, 10)) as Uint8Array[]);
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  assert.equal(bytes.readUInt16LE(end + 10), 2);
  let p = bytes.readUInt32LE(end + 16);
  for (const [name, data] of [['a 01.jpg', a], ['Şəkil 02.jpg', b]] as const) {
    assert.equal(bytes.readUInt32LE(p), 0x02014b50);
    const n = bytes.readUInt16LE(p + 28), at = bytes.readUInt32LE(p + 42);
    assert.equal(bytes.subarray(p + 46, p + 46 + n).toString('utf8'), name);
    assert.equal(bytes.readUInt16LE(p + 8) & 0x800, 0x800, 'the names are marked as UTF-8');
    assert.equal(bytes.readUInt32LE(p + 16), nodeCrc(data));
    const body = at + 30 + bytes.readUInt16LE(at + 26);
    assert.equal(Buffer.compare(bytes.subarray(body, body + data.length), Buffer.from(data)), 0);
    p += 46 + n;
  }
  assert.equal(crc32(b), nodeCrc(b));
});

test('dates', () => {
  assert.deepEqual(parseDate(' 1974 '), { year: 1974, month: undefined, day: undefined });
  assert.equal(exifDate(parseDate('1974')!), '1974:01:01 00:00:00');
  assert.equal(xmpDate(parseDate('1974')!), '1974');
  assert.equal(xmpDate(parseDate('1974-8')!), '1974-08');
  assert.equal(exifDate(parseDate('1972.2.29')!), '1972:02:29 00:00:00');
  for (const bad of ['', '74', '1973-02-29', '1974-13', '1974-00', '15.08.1974', '3000', '1974-08-15x', 'summer 1974']) assert.equal(parseDate(bad), null, bad);
});

test('file names', () => {
  assert.equal(photoName({ year: 1974 }, 'Summer at the lake', 'Scan1.jpg', 3, 12, 'jpg'), '1974 Summer at the lake 03.jpg');
  assert.equal(photoName(null, '', 'Scan 004.tiff', 1, 5, 'png'), 'Scan 004 01.png');
  assert.equal(photoName(null, '../../a\\b:c*?', 's.jpg', 1, 2, 'jpg'), 'a b c 01.jpg');
  assert.equal(photoName(null, 'con', 's.jpg', 1, 2, 'jpg'), 'con photo 01.jpg');
  assert.equal(photoName(null, '...', '.jpg', 7, 200, 'jpg'), 'photo 007.jpg');
  assert.equal(safe('Nənəmin şəkilləri 1974'), 'Nənəmin şəkilləri 1974');
});
