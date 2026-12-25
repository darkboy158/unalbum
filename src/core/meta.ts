// What travels with the pixels: resolution, colour profile, date and album name.
// Reads it from the scan, writes it into every saved photo.

export interface ScanInfo {
  /** Scan pixels per inch, or null when the file does not say. */
  dpi: number | null;
  /** Colour profile as stored in the file. */
  icc: Uint8Array | null;
  /** When the scan was made, "YYYY:MM:DD HH:MM:SS", if the file says so. */
  scanned: string | null;
  /** EXIF orientation 1..8. */
  orientation: number;
}

export interface PhotoInfo {
  dpi: number | null;
  /** Only an RGB profile may be passed here. */
  icc: Uint8Array | null;
  /** True when the pixels are known to be sRGB. */
  srgb: boolean;
  date: PhotoDate | null;
  scanned: string | null;
  album: string;
}

export interface PhotoDate { year: number; month?: number; day?: number }

export const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
export const text = (b: Uint8Array) => String.fromCharCode(...b);
export function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
export const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
export const two = (n: number) => String(n).padStart(2, '0');

// ---- Dates ----

/** Accepts 1974, 1974-08 and 1974-08-15 (also with dots or slashes, year first). Anything else is null. */
export function parseDate(s: string): PhotoDate | null {
  const m = /^\s*(\d{4})(?:[-./](\d{1,2})(?:[-./](\d{1,2}))?)?\s*$/.exec(s);
  if (!m) return null;
  const year = Number(m[1]), month = m[2] ? Number(m[2]) : undefined, day = m[3] ? Number(m[3]) : undefined;
  if (year < 1826 || year > 2100) return null;
  if (month !== undefined && (month < 1 || month > 12)) return null;
  if (day !== undefined && (day < 1 || day > new Date(Date.UTC(year, month!, 0)).getUTCDate())) return null;
  return { year, month, day };
}

/** EXIF has no way to say "only the year", so a missing month or day becomes the first one. */
export const exifDate = (d: PhotoDate) => `${d.year}:${two(d.month ?? 1)}:${two(d.day ?? 1)} 00:00:00`;
/** XMP dates may stop after the year or the month. */
export const xmpDate = (d: PhotoDate) => [String(d.year), d.month && two(d.month), d.month && d.day && two(d.day)].filter(Boolean).join('-');

// ---- Colour profiles ----

/** Colour space a profile is made for, such as "RGB ", "GRAY" or "CMYK". */
export const profileSpace = (icc: Uint8Array) => (icc.length > 132 && text(icc.subarray(36, 40)) === 'acsp' ? text(icc.subarray(16, 20)) : '');

/** The name written inside a profile. */
export function profileName(icc: Uint8Array): string {
  try {
    const v = view(icc), n = v.getUint32(128);
    for (let i = 0; i < n && i < 100; i++) {
      const p = 132 + i * 12;
      if (text(icc.subarray(p, p + 4)) !== 'desc') continue;
      const o = v.getUint32(p + 4), type = text(icc.subarray(o, o + 4));
      if (type === 'desc') return text(icc.subarray(o + 12, o + 12 + Math.min(200, v.getUint32(o + 8)))).replace(/\0.*$/s, '').trim();
      if (type === 'mluc') {
        const len = v.getUint32(o + 20), at = v.getUint32(o + 24);
        let s = '';
        for (let k = 0; k + 1 < Math.min(len, 400); k += 2) s += String.fromCharCode(v.getUint16(o + at + k));
        return s.replace(/\0.*$/s, '').trim();
      }
    }
  } catch { /* a broken profile has no name */ }
  return '';
}

// ---- EXIF ----

/** Reads resolution, orientation and the scan date from an EXIF (TIFF) block. */
export function readExif(b: Uint8Array): Partial<ScanInfo> {
  const out: Partial<ScanInfo> = {};
  try {
    const v = view(b), le = b[0] === 0x49, u16 = (o: number) => v.getUint16(o, le), u32 = (o: number) => v.getUint32(o, le);
    let x = 0, y = 0, unit = 2, sub = 0, made = '', taken = '', digitised = '';
    const str = (o: number, n: number) => text(b.subarray(o, o + n)).replace(/\0.*$/s, '').trim();
    const walk = (at: number) => {
      const n = u16(at);
      for (let i = 0; i < n; i++) {
        const e = at + 2 + i * 12, tag = u16(e), count = u32(e + 4), val = e + 8;
        if (tag === 0x0112) out.orientation = u16(val);
        else if (tag === 0x011a) x = u32(u32(val)) / u32(u32(val) + 4);
        else if (tag === 0x011b) y = u32(u32(val)) / u32(u32(val) + 4);
        else if (tag === 0x0128) unit = u16(val);
        else if (tag === 0x0132) made = str(u32(val), count);
        else if (tag === 0x8769) sub = u32(val);
        else if (tag === 0x9003) taken = str(u32(val), count);
        else if (tag === 0x9004) digitised = str(u32(val), count);
      }
    };
    walk(u32(4));
    if (sub) walk(sub);
    const dpi = unit === 3 ? x * 2.54 : x;
    // EXIF tells writers to put 72 when they do not know the resolution, so 72 means nothing here.
    if (unit !== 1 && Number.isFinite(dpi) && dpi > 0 && Math.abs(x - y) < 0.02 * x && Math.abs(dpi - 72) > 0.5) out.dpi = dpi;
    const when = [digitised, taken, made].find((s) => /^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d$/.test(s) && !s.startsWith('0000'));
    if (when) out.scanned = when;
  } catch { /* damaged EXIF is ignored */ }
  return out;
}

/** A small EXIF block (without the "Exif\0\0" that JPEG puts before it). */
export function writeExif(p: PhotoInfo): Uint8Array {
  type Entry = [tag: number, type: number, count: number, value: Uint8Array | number];
  const ascii = (s: string) => latin(`${s}\0`), dpi = p.dpi ?? 72;
  const ratio = (n: number) => {
    const b = new Uint8Array(8), whole = Math.abs(n - Math.round(n)) < 1e-4;
    view(b).setUint32(0, whole ? Math.round(n) : Math.round(n * 1000));
    view(b).setUint32(4, whole ? 1 : 1000);
    return b;
  };
  const sub: Entry[] = [[0x9000, 7, 4, latin('0232')]];
  if (p.date) sub.push([0x9003, 2, 20, ascii(exifDate(p.date))]);
  if (p.scanned) sub.push([0x9004, 2, 20, ascii(p.scanned)]);
  sub.push([0xa001, 3, 1, p.srgb ? 1 : 0xffff]);
  const main: Entry[] = [[0x0112, 3, 1, 1], [0x011a, 5, 1, ratio(dpi)], [0x011b, 5, 1, ratio(dpi)], [0x0128, 3, 1, 2], [0x0131, 2, 8, ascii('unalbum')], [0x8769, 4, 1, 0]];
  const size = (list: Entry[]) => 2 + list.length * 12 + 4;
  const at0 = 8, at1 = at0 + size(main);
  let heap = at1 + size(sub);
  const chunks: Uint8Array[] = [];
  const table = (list: Entry[]) => {
    const b = new Uint8Array(size(list)), v = view(b);
    v.setUint16(0, list.length);
    list.forEach(([tag, type, count, value], i) => {
      const o = 2 + i * 12;
      v.setUint16(o, tag);
      v.setUint16(o + 2, type);
      v.setUint32(o + 4, count);
      if (typeof value === 'number') type === 3 ? v.setUint16(o + 8, value) : v.setUint32(o + 8, value);
      else if (value.length <= 4) b.set(value, o + 8);
      else {
        v.setUint32(o + 8, heap);
        const even = value.length % 2 ? join([value, new Uint8Array(1)]) : value;
        chunks.push(even);
        heap += even.length;
      }
    });
    return b;
  };
  main[main.length - 1][3] = at1;
  const a = table(main), b = table(sub);
  return join([latin('MM\0*'), Uint8Array.of(0, 0, 0, 8), a, b, ...chunks]);
}

const esc = (s: string) => s.replace(/[\u0000-\u001f]/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** XMP with the true precision of the date and the album name, or '' when there is nothing to say. */
export function writeXmp(p: PhotoInfo): string {
  if (!p.date && !p.album) return '';
  const date = p.date ? `<photoshop:DateCreated>${xmpDate(p.date)}</photoshop:DateCreated>` : '';
  const album = p.album ? `<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${esc(p.album)}</rdf:li></rdf:Alt></dc:description>` : '';
  return `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">${date}${album}</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="r"?>`;
}
