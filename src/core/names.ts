// File names that work on Windows, macOS, Linux and phones.
import { two, xmpDate, type PhotoDate } from './meta.ts';

/** Letters of every language stay; only what file systems refuse is taken out. */
export const safe = (s: string) => s.normalize('NFC').replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80).trim();

/** "1974 Summer at the lake 03.jpg". Without a year and album name the scan's own name is used. */
export function photoName(date: PhotoDate | null, album: string, scan: string, number: number, total: number, ext: string): string {
  const given = [date ? xmpDate(date) : '', safe(album)].filter(Boolean).join(' '), base = given || safe(scan.replace(/\.[a-z0-9]{2,5}$/i, '')) || 'photo';
  // Names that Windows keeps for itself.
  const ok = /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base) ? `${base} photo` : base;
  return `${ok} ${total > 99 ? String(number).padStart(3, '0') : two(number)}.${ext}`;
}
