import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the page is one file that may not talk to anybody', () => {
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(page)![1];
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /connect-src 'none'/);
  assert.doesNotMatch(csp, /unsafe|https?:|\*/);
  assert.doesNotMatch(page, /<(?:script|link|img|iframe)[^>]+(?:src|href)="(?!data:)/);
  // Web addresses may appear only as names inside XMP, SVG and JPEG data.
  const names = new Set(['www.w3.org', 'ns.adobe.com', 'purl.org']);
  for (const [, host] of page.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) assert.ok(names.has(host), host);
});

test('the checksums in the policy fit the script and the styles', () => {
  const hash = (s: string) => createHash('sha256').update(s).digest('base64');
  assert.ok(page.includes(`script-src 'sha256-${hash(/<script>([\s\S]*)<\/script>/.exec(page)![1])}'`));
  assert.ok(page.includes(`style-src 'sha256-${hash(/<style>([\s\S]*?)<\/style>/.exec(page)![1])}'`));
});
