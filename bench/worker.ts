import { parentPort, workerData } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import codec from 'jpeg-js';
import { detect } from '../src/core/detect.ts';
import { drawScan, type Scan, type ScanSpec } from '../src/gen/scan.ts';
import { compare } from './score.ts';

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
  const found = detect({ width: scan.width, height: scan.height, channels: 3, data });
  parentPort!.postMessage({ name: spec.name, ms: performance.now() - t, found, ...compare(scan.truth, found) });
});
