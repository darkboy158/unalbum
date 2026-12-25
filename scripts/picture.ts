// Makes docs/lift-off.jpg for the README: the real page with its sample scan, stopped while the prints lift off.
//   node scripts/picture.ts
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openPage, start } from '../test/page/browser.ts';

const out = fileURLToPath(new URL('../docs/', import.meta.url));
mkdirSync(out, { recursive: true });
const browser = await start('picture');
try {
  const { page } = await openPage(browser, 1440, 860);
  await page.click('#sample');
  await page.waitForSelector('.rail', { timeout: 60000 });
  await page.evaluate((ms) => {
    for (const a of document.getAnimations()) {
      a.pause();
      a.currentTime = ms;
    }
  }, Number(process.argv[2] ?? 830));
  await page.screenshot({ path: `${out}lift-off.jpg`, type: 'jpeg', quality: 88 });
} finally {
  await browser.close();
}
