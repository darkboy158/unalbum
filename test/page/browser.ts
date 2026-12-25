// Starts Chrome with a profile of its own inside this project (.chrome-profile, not in git).
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';

const places = [
  process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
];
export const chrome = places.find((p) => p && existsSync(p));
export const pageUrl = new URL('../../index.html', import.meta.url).href;
const profile = fileURLToPath(new URL('../../.chrome-profile', import.meta.url));

export const start = (name = 'tests', args: string[] = []): Promise<Browser> => puppeteer.launch({ executablePath: chrome!, headless: true, userDataDir: `${profile}/${name}`, args: ['--no-first-run', '--disable-background-networking', '--disable-component-update', '--disable-sync', ...args] });

/** Opens the page and notes every request and every error. */
export async function openPage(browser: Browser, width = 1360, height = 900, reduced = false): Promise<{ page: Page; requests: string[]; errors: string[] }> {
  const page = await browser.newPage(), requests: string[] = [], errors: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => void d.accept());
  await page.setViewport({ width, height, deviceScaleFactor: 1, hasTouch: width < 800, isMobile: width < 800 });
  if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto(pageUrl);
  return { page, requests, errors };
}
