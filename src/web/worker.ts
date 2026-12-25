// Does all heavy work away from the page: opens scans, finds prints, cuts and saves photos.
import { detect } from '../core/detect.ts';
import { writeJpeg } from '../core/jpeg.ts';
import { profileName, profileSpace, type PhotoInfo } from '../core/meta.ts';
import { writePng } from '../core/png.ts';
import { swappedProfile } from '../core/profile.ts';
import { readInfo, type FileInfo } from '../core/read-info.ts';
import { apply } from '../core/repair.ts';
import { readTiff } from '../core/tiff.ts';
import type { Pixels } from '../core/types.ts';
import { orient, reduce, safeTrim, trimQuad, warp } from '../core/warp.ts';
import type { FromWorker, ScanFacts, ToWorker } from './protocol.ts';

const post = (m: FromWorker, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move);

interface Scan { image: Pixels; facts: ScanFacts; info: Pick<PhotoInfo, 'dpi' | 'icc' | 'srgb' | 'scanned'> }

/** Copy a decoded picture into plain RGB, strip by strip, so that only one big copy exists beside it. */
function toRgb(bitmap: ImageBitmap): Pixels {
  const { width: w, height: h } = bitmap, rows = Math.max(1, Math.min(h, Math.floor(2e6 / w))), data = new Uint8Array(w * h * 3);
  const canvas = new OffscreenCanvas(w, rows), ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false })!;
  for (let y = 0; y < h; y += rows) {
    const n = Math.min(rows, h - y);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, n);
    ctx.drawImage(bitmap, 0, y, w, n, 0, 0, w, n);
    const p = ctx.getImageData(0, 0, w, n).data;
    for (let i = 0, o = y * w * 3; i < p.length; i += 4, o += 3) {
      data[o] = p[i];
      data[o + 1] = p[i + 1];
      data[o + 2] = p[i + 2];
    }
  }
  return { width: w, height: h, channels: 3, data };
}

/** Some browsers convert colours without being asked, and some change pixels on purpose against tracking. Find out once. */
let checked: Promise<{ raw: boolean; exact: boolean }> | null = null;
const check = () => (checked ??= (async () => {
  const w = 16, h = 16, data = new Uint8Array(w * h * 3).map((_, i) => (i * 37 + (i >> 4) * 11) & 255), image: Pixels = { width: w, height: h, channels: 3, data };
  const plain: PhotoInfo = { dpi: null, icc: null, srgb: false, date: null, scanned: null, album: '' };
  const trip = async (icc: Uint8Array | null) => {
    const b = await createImageBitmap(new Blob([(await writePng(image, { ...plain, icc })) as BlobPart], { type: 'image/png' }), { colorSpaceConversion: 'none' });
    const out = toRgb(b).data;
    b.close();
    return data.reduce((m, v, i) => Math.max(m, Math.abs(v - out[i])), 0);
  };
  try {
    return { exact: (await trip(null)) === 0, raw: (await trip(swappedProfile())) <= 1 };
  } catch {
    return { exact: true, raw: false };
  }
})());

async function open(source: File, onDone: (done: number) => void): Promise<Scan> {
  const notes: string[] = [], first = new Uint8Array(await source.slice(0, 6e6).arrayBuffer());
  let info: FileInfo = await readInfo(first);
  if (info.kind === 'webp' && source.size > first.length) info = await readInfo(new Uint8Array(await source.arrayBuffer()));
  onDone(0.1);
  if (info.kind === 'tiff') {
    const t = await readTiff(new Uint8Array(await source.arrayBuffer()), (d) => onDone(0.1 + 0.9 * d));
    if (t.pages > 1) notes.push(`This file has ${t.pages} pages. Only the first page is used.`);
    if (t.depth > 8) notes.push(`The scan has ${t.depth} bits of colour depth. Photos are saved with 8.`);
    const rgb = t.info.icc && profileSpace(t.info.icc) === 'RGB ' ? t.info.icc : null;
    if (t.info.icc && !rgb) notes.push('The colour profile of this scan cannot be kept.');
    const image = orient(t.image, t.info.orientation);
    return { image, facts: { width: image.width, height: image.height, dpi: t.info.dpi, profile: rgb && profileName(rgb), notes }, info: { dpi: t.info.dpi, icc: rgb, srgb: false, scanned: t.info.scanned } };
  }
  const { raw, exact } = await check();
  if (!exact) notes.push('This browser changes the pixels of pictures a little, to protect against tracking. Another browser will give cleaner photos.');
  // An RGB profile is kept as it is: the pixels stay untouched and the profile goes into every photo.
  // Anything else is turned into plain sRGB by the browser, which knows how.
  const rgb = info.icc && profileSpace(info.icc) === 'RGB ' ? info.icc : null, keep = raw && (rgb !== null || info.icc === null);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(source, { colorSpaceConversion: keep ? 'none' : 'default' });
  } catch {
    if (info.kind === 'other') throw new Error('This kind of file cannot be opened here. Please use JPEG, PNG, WebP or TIFF.');
    throw new Error(info.width * info.height > 120e6 ? 'This picture is too large for the browser. Scan it at 600 dpi or less.' : 'This file seems to be damaged and could not be opened.');
  }
  onDone(0.7);
  const image = toRgb(bitmap);
  bitmap.close();
  if (info.depth > 8) notes.push(`The scan has ${info.depth} bits of colour depth. Photos are saved with 8.`);
  if (info.icc && !keep) notes.push('The colours were changed from the profile of this scan to standard sRGB.');
  return {
    image, facts: { width: image.width, height: image.height, dpi: info.dpi, profile: keep && rgb ? profileName(rgb) || 'RGB profile' : null, notes },
    info: { dpi: info.dpi, icc: keep ? rgb : null, srgb: !keep || !info.icc, scanned: info.scanned },
  };
}

async function handle(m: ToWorker): Promise<void> {
  const { id } = m;
  if (m.type === 'open') {
    const scan = await open(m.source, (done) => post({ type: 'progress', id, step: 'reading', done }));
    const preview = reduce(scan.image, m.preview);
    post({ type: 'preview', id, preview, facts: scan.facts });
    const steps: Record<string, number> = { blobs: 0.4, rated: 0.75, kept: 0.8, wide: 0.92 };
    const { found, missed } = detect(scan.image, (name) => post({ type: 'progress', id, step: 'finding', done: steps[name] ?? 0.95 }));
    const s = preview.width / scan.image.width;
    const prints = found.map(({ quad, doubts }) => {
      const trim = doubts.includes('whole') ? 0 : safeTrim(quad), small = trimQuad(quad, trim).map(([x, y]) => [x * s, y * s]) as typeof quad;
      return { quad, doubts, cut: warp(preview, small) };
    });
    post({ type: 'found', id, prints, missed }, prints.map((p) => p.cut.data.buffer as ArrayBuffer));
    return;
  }
  const scan = await open(m.source, (done) => post({ type: 'progress', id, step: 'reading', done }));
  for (const [i, p] of m.photos.entries()) {
    const part = (done: number) => post({ type: 'progress', id, step: 'saving', done: (i + done) / m.photos.length });
    const photo = warp(scan.image, trimQuad(p.quad, p.trim), p.turns, Infinity, (d) => part(d * 0.4));
    if (p.repair && p.strength > 0) apply(p.repair, p.strength, photo.data, photo.data);
    const info: PhotoInfo = { ...scan.info, date: m.date, album: m.album }, bytes = m.as === 'png' ? await writePng(photo, info, (d) => part(0.4 + d * 0.6)) : writeJpeg(photo, 95, info, (d) => part(0.4 + d * 0.6));
    post({ type: 'photo', id, key: p.key, bytes, width: photo.width, height: photo.height }, [bytes.buffer as ArrayBuffer]);
  }
  post({ type: 'done', id });
}

// One thing at a time, in the order asked.
let last = Promise.resolve();
self.onmessage = (e: MessageEvent<ToWorker>) => {
  last = last.then(() => handle(e.data)).catch((err: unknown) => {
    const text = err instanceof RangeError || /allocat|memory/i.test(String(err)) ? 'There was not enough memory for this scan. Close other tabs and try it alone.' : err instanceof Error ? err.message : String(err);
    post({ type: 'failed', id: e.data.id, message: text });
  });
};
