// Drives the real page (index.html, opened from disk) in Chrome.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import codec from 'jpeg-js';
import type { Browser, Page } from 'puppeteer-core';
import { writeJpeg } from '../../src/core/jpeg.ts';
import { writePng, readPng } from '../../src/core/png.ts';
import { wideProfile } from '../../src/core/profile.ts';
import { readInfo } from '../../src/core/read-info.ts';
import { drawScan } from '../../src/gen/scan.ts';
import type { Pixels } from '../../src/core/types.ts';
import { differ, fourPrints, info, oval } from '../helpers.ts';
import { chrome, openPage, start } from './browser.ts';

const work = fileURLToPath(new URL('../../.work/page-test/', import.meta.url)), down = join(work, 'down');
rmSync(work, { recursive: true, force: true });
mkdirSync(down, { recursive: true });

let browser: Browser;
const spec = fourPrints('white'), drawn = drawScan(spec), scan: Pixels = { width: drawn.width, height: drawn.height, channels: 3, data: drawn.rgb };
const files = { jpg: join(work, 'Page one.jpg'), png: join(work, 'wide.png'), odd: join(work, 'notes.jpg') };

before(async () => {
  assert.ok(chrome, 'Chrome was not found. Set CHROME to its path.');
  writeFileSync(files.jpg, writeJpeg(scan, 95, info({ dpi: 300 })));
  writeFileSync(files.png, await writePng(scan, info({ dpi: 600, icc: wideProfile(), srgb: false })));
  writeFileSync(files.odd, 'this is not a picture');
  browser = await start();
});
after(() => browser?.close());

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Drop files on the page as a person does. */
async function drop(page: Page, paths: string[]): Promise<void> {
  await page.evaluate(() => {
    const i = document.createElement('input');
    i.type = 'file';
    i.multiple = true;
    i.id = 'from-test';
    document.body.append(i);
  });
  const input = (await page.$('#from-test')) as import('puppeteer-core').ElementHandle<HTMLInputElement>;
  await input.uploadFile(...paths);
  await page.evaluate(() => {
    const i = document.querySelector<HTMLInputElement>('#from-test')!, data = new DataTransfer();
    for (const f of i.files!) data.items.add(f);
    i.remove();
    for (const type of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }));
  });
}
const found = (page: Page, scans = 1) => page.waitForFunction((n) => document.querySelectorAll('.rail').length === n, { timeout: 60000 }, scans);
async function saveInto(page: Page, folder: string, click: () => Promise<void>): Promise<string> {
  const dir = join(down, folder);
  mkdirSync(dir, { recursive: true });
  const cdp = await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir, eventsEnabled: true });
  const done = new Promise<void>((ok) => cdp.on('Browser.downloadProgress', (e) => e.state === 'completed' && ok()));
  await click();
  await done;
  const files = readdirSync(dir).filter((f) => !f.endsWith('.crdownload'));
  assert.equal(files.length, 1);
  assert.ok(statSync(join(dir, files[0])).size > 0);
  return join(dir, files[0]);
}
/** Reads a ZIP by its index and checks every checksum. */
function unzip(path: string): Map<string, Uint8Array> {
  const b = readFileSync(path), out = new Map<string, Uint8Array>(), end = b.length - 22;
  assert.equal(b.readUInt32LE(end), 0x06054b50);
  for (let p = b.readUInt32LE(end + 16), i = 0; i < b.readUInt16LE(end + 10); i++) {
    const size = b.readUInt32LE(p + 24), n = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), body = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), data = b.subarray(body, body + size);
    assert.equal(crc32(data), b.readUInt32LE(p + 16));
    out.set(b.subarray(p + 46, p + 46 + n).toString('utf8'), new Uint8Array(data));
    p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return out;
}
const pixels = (jpg: Uint8Array) => codec.decode(jpg, { useTArray: true, formatAsRGBA: false });

test('drop a scan, name the album, save the ZIP, and the pictures inside are right', async () => {
  const { page, requests, errors } = await openPage(browser);
  await drop(page, [files.jpg]);
  await found(page);
  assert.equal(await page.$$eval('.card', (c) => c.length), 4);
  await page.type('#album', 'Şuşa 1974');
  await page.type('#year', '1974');
  const zip = unzip(await saveInto(page, 'zip', () => page.click('#save')));
  assert.deepEqual([...zip.keys()], [1, 2, 3, 4].map((n) => `1974 Şuşa 1974 0${n}.jpg`));
  const order = [0, 1, 2, 3];
  for (const [i, bytes] of [...zip.values()].entries()) {
    const p = spec.prints[order[i]], meta = await readInfo(bytes), img = pixels(bytes);
    assert.equal(meta.dpi, 300);
    assert.ok(Math.abs(img.width - p.w) < 9 && Math.abs(img.height - p.h) < 9, `photo ${i + 1} is ${img.width} x ${img.height}, the print is ${p.w} x ${p.h}`);
    assert.ok(Buffer.from(bytes).includes('1974:01:01 00:00:00'));
    // The middle of the photo has the colour of the middle of the print on the scan.
    const at = (d: ArrayLike<number>, w: number, x: number, y: number) => {
      const sum = [0, 0, 0];
      for (let dy = -4; dy < 5; dy++) for (let dx = -4; dx < 5; dx++) for (let c = 0; c < 3; c++) sum[c] += d[((Math.round(y) + dy) * w + Math.round(x) + dx) * 3 + c] / 81;
      return sum;
    };
    assert.ok(differ(at(img.data, img.width, img.width / 2, img.height / 2), at(drawn.rgb, drawn.width, p.cx, p.cy)).max < 14);
  }
  // Nothing but the page itself, its own fonts and its own worker was asked for.
  for (const r of requests) assert.match(r, /^(file:|blob:|data:)/);
  assert.equal(requests.filter((r) => r.startsWith('file:')).length, 1);
  assert.deepEqual(errors, []);
  await page.close();
});

test('the page cannot reach the network even if its code tried', async () => {
  const { page } = await openPage(browser);
  const tried = await page.evaluate(async () => {
    const out: string[] = [];
    document.addEventListener('securitypolicyviolation', (e) => out.push(e.effectiveDirective));
    await fetch('https://example.invalid/').catch(() => {});
    new Image().src = 'https://example.invalid/x.png';
    await new Promise((r) => setTimeout(r, 200));
    return out;
  });
  assert.deepEqual(tried.sort(), ['connect-src', 'img-src']);
  await page.close();
});

test('pull a corner: the photo changes, undo brings it back', async () => {
  const { page, errors } = await openPage(browser, 1360, 900, true);
  await drop(page, [files.jpg]);
  await found(page);
  await page.click('.sheet .plain');
  const size = () => page.$eval('#result', (c) => [(c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height]);
  await pause(100);
  const first = await size(), box = (await (await page.$('.corner'))!.boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 6, { steps: 5 });
  assert.equal(await page.$eval('.loupe', (l) => (l as HTMLElement).hidden), false, 'the magnifier shows while pulling');
  await page.mouse.up();
  await pause(150);
  const pulled = await size();
  assert.ok(pulled[0] < first[0] - 15, `width ${first[0]} became ${pulled[0]}`);
  await page.click('#fix-undo');
  await pause(150);
  assert.deepEqual(await size(), first);
  await page.click('#fix-done');
  assert.deepEqual(errors, []);
  await page.close();
});

test('add a missed photo, cut one in two, remove one', async () => {
  const { page, errors } = await openPage(browser, 1360, 900, true);
  await drop(page, [files.jpg]);
  await found(page);
  const count = () => page.$$eval('#picks button', (b) => b.length);
  await page.click('.sheet .plain');
  await page.click('#fix-remove');
  assert.equal(await count(), 3);
  await page.click('#fix-add');
  const box = (await (await page.$('.sheetview'))!.boundingBox())!, k = box.width / drawn.width, p = spec.prints[0];
  await page.mouse.move(box.x + (p.cx - p.w / 2) * k, box.y + (p.cy - p.h / 2) * k);
  await page.mouse.down();
  await page.mouse.move(box.x + (p.cx + p.w / 2) * k, box.y + (p.cy + p.h / 2) * k, { steps: 6 });
  await page.mouse.up();
  assert.equal(await count(), 4);
  await pause(150);
  const [w, h] = await page.$eval('#result', (c) => [(c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height]);
  assert.ok(Math.abs(w - p.w) < 6 && Math.abs(h - p.h) < 6, `${w} x ${h}`);
  await page.click('#fix-split');
  assert.equal(await count(), 5);
  await page.click('#fix-done');
  // The browser reports a closed dialog a moment later.
  await page.waitForFunction(() => document.querySelectorAll('.card').length === 5, { timeout: 3000 });
  assert.deepEqual(errors, []);
  await page.close();
});

test('everything works with the keyboard alone', async () => {
  const { page, errors } = await openPage(browser, 1360, 900, true);
  const press = async (key: import('puppeteer-core').KeyInput, times = 1) => { for (let i = 0; i < times; i++) await page.keyboard.press(key); };
  const focus = () => page.evaluate(() => (document.activeElement as HTMLElement)?.textContent?.trim() || document.activeElement?.getAttribute('aria-label') || document.activeElement?.id || '');
  const tabTo = async (want: string, most = 60) => {
    for (let i = 0; i < most; i++) {
      await press('Tab');
      if ((await focus()).startsWith(want)) return;
    }
    assert.fail(`Tab never reached "${want}"`);
  };
  await tabTo('Choose your scans');
  await tabTo('No scan at hand?');
  await press('Enter');
  await found(page);
  await tabTo('Fix the edges');
  await press('Enter');
  await tabTo('Bottom right corner');
  const at = () => page.$$eval('.corner', (c) => parseFloat((c[2] as HTMLElement).style.left)), was = await at();
  await press('ArrowRight', 3);
  assert.ok(Math.abs((await at()) - was - 3) < 0.01);
  await page.keyboard.down('Shift');
  await press('ArrowLeft');
  await page.keyboard.up('Shift');
  assert.ok(Math.abs((await at()) - was + 7) < 0.01);
  await page.keyboard.down('Control');
  await press('z');
  await page.keyboard.up('Control');
  assert.ok(Math.abs((await at()) - was) < 0.01, 'the quick key presses are undone together');
  await tabTo('Add a missed photo');
  await press('Enter');
  assert.equal(await page.$$eval('#picks button', (b) => b.length), 7);
  await press('Delete');
  assert.equal(await page.$$eval('#picks button', (b) => b.length), 6);
  await press('Escape');
  assert.equal(await page.$eval('#fix', (d) => (d as HTMLDialogElement).open), false);
  await tabTo('Turn');
  const shape = () => page.$eval('.pic canvas', (c) => (c as HTMLCanvasElement).width > (c as HTMLCanvasElement).height), wide = await shape();
  await press('Enter');
  assert.equal(await shape(), !wide);
  assert.equal(await focus(), 'Turn', 'the focus stays on the button');
  await tabTo('refresh');
  await press('Space');
  await tabTo('Save all 6 photos');
  const zip = await saveInto(page, 'keys', () => press('Enter'));
  assert.equal(unzip(zip).size, 6);
  assert.deepEqual(errors, []);
  await page.close();
});

test('compare and strength: the wipe shows the scan on one side, strength 0 gives back the scan', async () => {
  const { page, errors } = await openPage(browser, 1360, 900, true);
  await page.click('#sample');
  await found(page);
  await page.click('.pic');
  const same = () => page.evaluate(() => {
    const d = (id: string) => { const c = document.getElementById(id) as HTMLCanvasElement; return c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; };
    const a = d('was'), b = d('now');
    return a.every((v, i) => v === b[i]);
  });
  assert.equal(await same(), true);
  const set = (id: string, v: string) => page.$eval(`#${id}`, (e, value) => { (e as HTMLInputElement).value = value; e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  await set('strength', '80');
  assert.equal(await same(), false);
  await set('slide', '25');
  assert.equal(await page.$eval('#now', (c) => (c as HTMLElement).style.clipPath), 'inset(0px 75% 0px 0px)');
  await set('strength', '0');
  assert.equal(await same(), true);
  assert.deepEqual(errors, []);
  await page.close();
});

test('phone: no sideways scrolling, large targets, corners by finger', async () => {
  const { page, errors } = await openPage(browser, 375, 720, true);
  const checkSize = async (where: string) => {
    const r = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth, small: [...document.querySelectorAll<HTMLElement>('button, select, input:not([type=file]):not([type=checkbox]):not([type=range])')].filter((e) => e.checkVisibility() && !e.closest('[hidden]')).map((e) => ({ t: e.textContent || e.id, h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width })).filter((e) => e.h < 44 || e.w < 44) }));
    assert.ok(r.wide <= 375, `${where} is ${r.wide} pixels wide`);
    assert.deepEqual(r.small, [], where);
  };
  await checkSize('the first screen');
  await page.tap('#sample');
  await found(page);
  await checkSize('the photos');
  await page.tap('#fold');
  await checkSize('the options');
  await page.tap('#fold');
  await page.tap('.sheet .plain');
  await pause(100);
  await checkSize('the editor');
  const left = () => page.$eval('.corner', (c) => parseFloat((c as HTMLElement).style.left)), was = await left(), box = (await (await page.$('.corner'))!.boundingBox())!, x = box.x + 26, y = box.y + 26;
  const touch = await page.touchscreen.touchStart(x, y);
  await touch.move(x + 20, y + 4);
  await touch.move(x + 32, y + 8);
  await touch.end();
  assert.ok(Math.abs((await left()) - was - 32) < 2, `moved by ${(await left()) - was}`);
  assert.deepEqual(errors, []);
  await page.close();
});

test('a colour profile goes through unchanged, and so do the pixels', async () => {
  const { page, errors } = await openPage(browser, 1360, 900, true);
  await drop(page, [files.png]);
  await found(page);
  assert.match(await page.$eval('.sheet', (s) => s.textContent!), /Colour profile kept: Wide test profile/);
  await page.select('#kind', 'png');
  const file = await saveInto(page, 'png', () => page.click('[aria-label="Save photo 3"]')), bytes = new Uint8Array(readFileSync(file)), meta = await readInfo(bytes);
  assert.match(file, /wide 03\.png$/);
  assert.ok(Math.abs(meta.dpi! - 600) < 0.02);
  assert.deepEqual([...meta.icc!], [...wideProfile()]);
  // Same colour in the middle as on the scan: nothing was converted on the way.
  const img = await readPng(bytes), p = spec.prints[2], mean = (d: ArrayLike<number>, w: number, x: number, y: number) => {
    const s = [0, 0, 0];
    for (let dy = -6; dy < 7; dy++) for (let dx = -6; dx < 7; dx++) for (let c = 0; c < 3; c++) s[c] += d[((Math.round(y) + dy) * w + Math.round(x) + dx) * 3 + c] / 169;
    return s;
  };
  assert.ok(differ(mean(img.data, img.width, img.width * 0.5, img.height * 0.5), mean(drawn.rgb, drawn.width, p.cx, p.cy)).max < 4);
  assert.deepEqual(errors, []);
  await page.close();
});

test('several files at once, one of them broken: a plain message, the others still work', async () => {
  const { page } = await openPage(browser, 1360, 900, true);
  await drop(page, [files.odd, files.jpg]);
  await found(page);
  await page.waitForSelector('.failed');
  assert.match(await page.$eval('.failed', (e) => e.textContent!), /notes\.jpg.*cannot be opened here/);
  assert.equal(await page.$$eval('.card', (c) => c.length), 4);
  await page.click('.failed button');
  assert.equal(await page.$$eval('.scan', (c) => c.length), 1);
  await page.close();
});

test('WebP and TIFF scans open, and a doubtful photo asks to be checked', async () => {
  const { page, errors } = await openPage(browser, 1360, 900, true);
  // Chrome itself makes the WebP file.
  const base64 = await page.evaluate(async (jpg) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(jpg), (c) => c.charCodeAt(0))])), canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
    return canvas.toDataURL('image/webp', 0.95).split(',')[1];
  }, readFileSync(files.jpg).toString('base64'));
  const webp = join(work, 'four.webp');
  writeFileSync(webp, Buffer.from(base64, 'base64'));
  assert.equal(readFileSync(webp).toString('latin1', 8, 12), 'WEBP');
  await drop(page, [webp, fileURLToPath(new URL('../fixtures/rgb-lzw.tif', import.meta.url))]);
  await found(page, 2);
  assert.deepEqual(await page.$$eval('.rail', (r) => r.map((x) => x.querySelectorAll('.card').length)), [4, 1]);
  // The small TIFF is a single picture without any background.
  await page.click('.check');
  assert.match(await page.$eval('#fix-note', (e) => e.textContent!), /whole picture was kept/);
  await page.click('#fix-note button');
  await page.click('#fix-done');
  await page.waitForFunction(() => !document.querySelector('.check'), { timeout: 3000 });
  assert.deepEqual(errors, []);
  await page.close();
});

test('something that was not cut out is shown, and can be added from there or dismissed', async () => {
  const half = drawScan({ ...spec, prints: spec.prints.slice(0, 3) }), file = join(work, 'oval.jpg');
  writeFileSync(file, writeJpeg(oval({ width: half.width, height: half.height, channels: 3, data: half.rgb }, 720, 990, 170, 210), 95, info()));
  const { page, errors } = await openPage(browser, 390, 844, true), cards = () => page.$$eval('.card', (c) => c.length), alerts = () => page.$$eval('.alert', (c) => c.length);
  await drop(page, [file]);
  await found(page);
  assert.equal(await cards(), 3);
  assert.match(await page.$eval('.alert', (e) => e.textContent!), /Something on this scan was not cut out\. Please check\./);
  // Say that there is a photo.
  await page.tap('.alert button');
  assert.equal(await page.evaluate(() => document.activeElement!.id), 'lost-add');
  await page.keyboard.press('Enter');
  assert.equal(await page.$$eval('#picks button', (b) => b.length), 4);
  await page.tap('#fix-done');
  await page.waitForFunction(() => document.querySelectorAll('.card').length === 4, { timeout: 3000 });
  assert.equal(await alerts(), 0);
  const [w, h] = await page.$eval('.card:last-child canvas', (c) => [(c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height]);
  assert.ok(w > 335 && w < 400 && h > 415 && h < 490, `${w} x ${h}`);
  // Take that back, and say that nothing is missing.
  await page.keyboard.down('Control');
  await page.keyboard.press('z');
  await page.keyboard.up('Control');
  assert.deepEqual([await cards(), await alerts()], [3, 1]);
  await page.tap('.alert button');
  await page.tap('#lost-none');
  await page.tap('#fix-done');
  await page.waitForFunction(() => !document.querySelector('.alert'), { timeout: 3000 });
  assert.equal(await cards(), 3);
  assert.deepEqual(errors, []);
  await page.close();
});

test('motion is left out when the person asked for less of it', async () => {
  const motions = async (reduced: boolean) => {
    const { page } = await openPage(browser, 1360, 900, reduced);
    await page.evaluate(() => {
      const w = window as unknown as { runs: number };
      w.runs = 0;
      const was = Element.prototype.animate;
      Element.prototype.animate = function (...a) { w.runs++; return was.apply(this, a); };
    });
    await page.click('#sample');
    await found(page);
    await pause(200);
    const n = await page.evaluate(() => (window as unknown as { runs: number }).runs);
    await page.close();
    return n;
  };
  assert.equal(await motions(true), 0);
  assert.ok((await motions(false)) > 0);
});

test('a year that makes no sense stops the saving with a hint', async () => {
  const { page } = await openPage(browser, 1360, 900, true);
  await page.click('#sample');
  await found(page);
  await page.type('#year', '74');
  assert.equal(await page.$eval('#save', (b) => (b as HTMLButtonElement).disabled), true);
  assert.match(await page.$eval('#name', (e) => e.textContent!), /four digits/);
  await page.close();
});
