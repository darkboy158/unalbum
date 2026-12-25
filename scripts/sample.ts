// Draws the sample page that the web page offers. The people and places do not exist.
//   node scripts/sample.ts
import { writeFileSync } from 'node:fs';
import { writeJpeg } from '../src/core/jpeg.ts';
import { drawScan, type ScanSpec } from '../src/gen/scan.ts';

export const SAMPLE: ScanSpec = {
  name: 'sample', seed: 41, width: 1654, height: 2126, ground: 'white', noise: 1.1, uneven: 0.02, dust: 9,
  shadow: { dx: 4, dy: 5, blur: 6, dark: 0.34 },
  prints: [
    { picture: 'seaside', seed: 12, cx: 470, cy: 372, w: 720, h: 510, angle: -5.5, border: 26, look: 'faded', fade: 0.62 },
    { picture: 'street', seed: 8, cx: 1215, cy: 455, w: 520, h: 730, angle: 4.2, border: 24, look: 'sepia', borderColour: [0.93, 0.89, 0.8] },
    { picture: 'car', seed: 31, cx: 500, cy: 1035, w: 780, h: 540, angle: 3.6, look: 'faded', fade: 0.72 },
    { picture: 'cake', seed: 19, cx: 1230, cy: 1155, w: 600, h: 425, angle: -7.5, border: 22 },
    { picture: 'hills', seed: 44, cx: 430, cy: 1695, w: 640, h: 455, angle: -2.4, border: 20, look: 'bw', borderColour: [0.95, 0.945, 0.92], deckle: 3 },
    { picture: 'family', seed: 25, cx: 1160, cy: 1745, w: 690, h: 480, angle: 6.3, look: 'faded', fade: 0.6 },
  ],
};
const s = drawScan(SAMPLE);
const file = new URL('../src/web/sample.jpg', import.meta.url);
writeFileSync(file, writeJpeg({ width: s.width, height: s.height, channels: 3, data: s.rgb }, 84, { dpi: 200, icc: null, srgb: true, date: null, scanned: null, album: '' }));
console.log(`src/web/sample.jpg ${s.width} x ${s.height}`);
