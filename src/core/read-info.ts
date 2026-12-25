// Finds out what kind of file a scan is and reads its extra data.
import { isJpeg, readJpegInfo } from './jpeg.ts';
import { readExif, text, view, type ScanInfo } from './meta.ts';
import { isPng, readPngInfo } from './png.ts';
import { isTiff } from './tiff.ts';

export type FileKind = 'jpeg' | 'png' | 'webp' | 'tiff' | 'other';

export function fileKind(b: Uint8Array): FileKind {
  if (isJpeg(b)) return 'jpeg';
  if (isPng(b)) return 'png';
  if (isTiff(b)) return 'tiff';
  if (text(b.subarray(0, 4)) === 'RIFF' && text(b.subarray(8, 12)) === 'WEBP') return 'webp';
  return 'other';
}

function readWebpInfo(b: Uint8Array): ScanInfo {
  const out: ScanInfo = { dpi: null, icc: null, scanned: null, orientation: 1 }, v = view(b);
  for (let p = 12; p + 8 <= b.length;) {
    const type = text(b.subarray(p, p + 4)), n = v.getUint32(p + 4, true), d = b.subarray(p + 8, p + 8 + n);
    if (type === 'ICCP') out.icc = d.slice();
    if (type === 'EXIF') Object.assign(out, readExif(text(d.subarray(0, 4)) === 'Exif' ? d.subarray(6) : d));
    p += 8 + n + (n % 2);
  }
  return out;
}

export interface FileInfo extends ScanInfo { kind: FileKind; width: number; height: number; depth: number; /** Colour channels of a JPEG: 1 grey, 3 colour, 4 CMYK. */ parts: number }

/** For JPEG and PNG the first few megabytes are enough. TIFF is read by its own reader. */
export async function readInfo(b: Uint8Array): Promise<FileInfo> {
  const kind = fileKind(b), none = { dpi: null, icc: null, scanned: null, orientation: 1, width: 0, height: 0, depth: 8, parts: 3 };
  if (kind === 'jpeg') return { ...none, ...readJpegInfo(b), kind };
  if (kind === 'png') return { ...none, ...(await readPngInfo(b)), kind };
  if (kind === 'webp') return { ...none, ...readWebpInfo(b), kind };
  return { ...none, kind };
}
