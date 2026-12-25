import { parentPort, workerData } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import codec from 'jpeg-js';
import { examine } from '../src/core/detect.ts';
import { drawScan, type Scan, type ScanSpec } from '../src/gen/scan.ts';
import { area, overlap } from '../src/core/geometry.ts';
import { compare, GOOD } from './score.ts';

const { cache, jpeg } = workerData as { cache: string; jpeg: number };
mkdirSync(cache, { recursive: true });

/** Drawing takes longer than finding, so drawn scans are kept on disk between runs. */
export function cached(spec: ScanSpec): Scan {
  const key = join(cache, `${spec.name}-${createHash('sha1').update(JSON.stringify(spec)).digest('hex').slice(0, 10)}`);
  if (existsSync(`${key}.json`)) return { ...JSON.parse(readFileSync(`${key}.json`, 'utf8')), rgb: new Uint8Array(readFileSync(`${key}.rgb`)) };
  const s = drawScan(spec);
  writeFileSync(`${key}.rgb`, s.rgb);
  writeFileSync(`${key}.json`, JSON.stringify({ name: s.name, width: s.width, height: s.height, truth: s.truth }));
  return s;
}

/** Through a JPEG file and back. */
function squeeze(s: Scan, quality: number): Uint8Array {
  const rgba = Buffer.alloc(s.width * s.height * 4, 255);
  for (let i = 0, j = 0; i < s.rgb.length; i += 3, j += 4) {
    rgba[j] = s.rgb[i];
    rgba[j + 1] = s.rgb[i + 1];
    rgba[j + 2] = s.rgb[i + 2];
  }
  return codec.decode(codec.encode({ data: rgba, width: s.width, height: s.height }, quality).data, { useTArray: true, formatAsRGBA: false }).data;
}

parentPort!.on('message', (spec: ScanSpec) => {
  const scan = cached(spec), data = jpeg ? squeeze(scan, jpeg) : scan.rgb, t = performance.now();
  const { found, missed, left } = examine({ width: scan.width, height: scan.height, channels: 3, data }), ms = performance.now() - t, score = compare(scan.truth, found);
  // Take away one well cut print at a time: would the warning point to it?
  const seen = score.matches.filter((m) => m.iou >= GOOD).map((m) => left(found.filter((f) => f !== m.found).map((f) => f.quad)).some((q) => overlap(q, m.truth) > 0.3 * Math.abs(area(m.truth))));
  parentPort!.postMessage({ name: spec.name, ms, found, missed, seen, ...score });
});
