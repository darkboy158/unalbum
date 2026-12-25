// Opens an A4 scan at 600 dpi (4960 x 7016, 34.8 megapixels) in the real page and measures time and memory.
//   node bench/big.ts
// The scan is drawn once and kept in .work/. Memory is the peak of the browser process that holds the page and its workers.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { writeJpeg } from '../src/core/jpeg.ts';
import { drawScan, type ScanSpec } from '../src/gen/scan.ts';
import { openPage, start } from '../test/page/browser.ts';

const file = fileURLToPath(new URL('../.work/a4-600dpi.jpg', import.meta.url));
if (!existsSync(file)) {
  const big: ScanSpec = {
    name: 'a4 at 600 dpi', seed: 77, width: 4960, height: 7016, ground: 'white', noise: 1.2, uneven: 0.02, dust: 14, shadow: { dx: 12, dy: 16, blur: 20, dark: 0.35 },
    prints: [
      { picture: 'seaside', seed: 1, cx: 1290, cy: 960, w: 2100, h: 1480, angle: 3.2, border: 70 }, { picture: 'hills', seed: 2, cx: 3650, cy: 1010, w: 2100, h: 1480, angle: -4.4 },
      { picture: 'family', seed: 3, cx: 1270, cy: 2800, w: 2100, h: 1480, angle: -2.1, look: 'faded' }, { picture: 'garden', seed: 4, cx: 3680, cy: 2790, w: 2100, h: 1480, angle: 5 },
      { picture: 'street', seed: 5, cx: 1290, cy: 4600, w: 2100, h: 1480, angle: 1.4, border: 60, look: 'bw' }, { picture: 'cake', seed: 6, cx: 3660, cy: 4590, w: 2100, h: 1480, angle: -3 },
      { picture: 'lake', seed: 7, cx: 1280, cy: 6180, w: 1900, h: 1340, angle: 2.2 }, { picture: 'car', seed: 8, cx: 3640, cy: 6190, w: 1900, h: 1340, angle: -1.2, look: 'faded' },
    ],
  };
  console.log('Drawing the scan, this takes a few minutes the first time...');
  const s = drawScan(big);
  mkdirSync(new URL('../.work/', import.meta.url), { recursive: true });
  writeFileSync(file, writeJpeg({ width: s.width, height: s.height, channels: 3, data: s.rgb }, 90, { dpi: 600, icc: null, srgb: true, date: null, scanned: null, album: '' }));
}
console.log(`Scan: 4960 x 7016, ${(readFileSync(file).length / 1e6).toFixed(1)} MB JPEG. Processor: ${cpus()[0].model.trim()}, ${cpus().length} threads.`);

const browser = await start('big');
try {
  const { page, errors } = await openPage(browser);
  const cdp = await browser.target().createCDPSession();
  const peak = async (): Promise<number> => {
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo'), ids = processInfo.filter((p) => p.type === 'renderer').map((p) => p.id);
    if (process.platform === 'win32') return Math.max(...execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${ids.join()}).PeakWorkingSet64`], { encoding: 'utf8' }).trim().split(/\s+/).map(Number)) / 1048576;
    if (process.platform === 'linux') return Math.max(...ids.map((id) => Number(/VmHWM:\s+(\d+)/.exec(readFileSync(`/proc/${id}/status`, 'utf8'))![1]))) / 1024;
    return NaN;
  };
  const before = await peak();
  // The longest time the page could not react, measured by a clock in the page.
  await page.evaluate(() => {
    const w = window as unknown as { worst: number };
    w.worst = 0;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      w.worst = Math.max(w.worst, now - last);
      last = now;
      setTimeout(tick, 4);
    };
    tick();
  });
  const input = await page.$('#file');
  let t = performance.now();
  await (input as unknown as { uploadFile: (f: string) => Promise<void> }).uploadFile(file);
  await page.waitForSelector('.paper canvas', { timeout: 120000 });
  const shown = performance.now() - t;
  await page.waitForSelector('.rail', { timeout: 120000 });
  const found = performance.now() - t, n = await page.$$eval('.card', (c) => c.length), stall = await page.evaluate(() => (window as unknown as { worst: number }).worst), peakFound = await peak();
  console.log(`Scan shown after ${(shown / 1000).toFixed(1)} s, ${n} of 8 prints found after ${(found / 1000).toFixed(1)} s.`);
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'deny' });
  for (const kind of ['jpg', 'png']) {
    await page.select('#kind', kind);
    t = performance.now();
    await page.click('#save');
    await page.waitForFunction(() => /ZIP file/.test(document.querySelector('#toast')!.textContent!) && !document.querySelector('#save')!.hasAttribute('data-busy'), { timeout: 240000 });
    console.log(`All ${n} photos cut and saved as ${kind.toUpperCase()} in ${((performance.now() - t) / 1000).toFixed(1)} s.`);
    await page.evaluate(() => { document.querySelector('#toast-text')!.textContent = ''; });
  }
  console.log(`Longest time the page did not react while finding: ${stall.toFixed(0)} ms.`);
  console.log(`Peak memory of the page: ${before.toFixed(0)} MB empty, ${peakFound.toFixed(0)} MB while finding, ${(await peak()).toFixed(0)} MB while saving.`);
  if (errors.length) console.log(errors);
} finally {
  await browser.close();
}
