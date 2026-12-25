import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readInfo } from '../src/core/read-info.ts';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url)), sample = fileURLToPath(new URL('../src/web/sample.jpg', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'unalbum-')), scans = join(dir, 'scans'), out = join(dir, 'photos');
mkdirSync(scans);
copyFileSync(sample, join(scans, 'page.jpg'));
after(() => rmSync(dir, { recursive: true, force: true }));

test('cuts a folder of scans and never replaces a file', async () => {
  const args = [cli, scans, '--out', out, '--year', '1974', '--album', 'Lake'];
  const text = execFileSync(process.execPath, args, { encoding: 'utf8' });
  assert.match(text, /page\.jpg: 6 photos, 200 dpi/);
  const names = readdirSync(out).sort();
  assert.deepEqual(names, [1, 2, 3, 4, 5, 6].map((n) => `1974 Lake 0${n}.jpg`));
  const first = readFileSync(join(out, names[0])), info = await readInfo(new Uint8Array(first));
  assert.equal(info.dpi, 200);
  assert.ok(Math.abs(info.width - 718) <= 4 && Math.abs(info.height - 508) <= 4, `${info.width} x ${info.height}`);
  execFileSync(process.execPath, args);
  assert.equal(readdirSync(out).length, 12);
  assert.equal(Buffer.compare(readFileSync(join(out, names[0])), first), 0);
});

test('says what it cannot read and ends with an error code', () => {
  writeFileSync(join(dir, 'x.jpg'), 'no picture');
  const r = spawnSync(process.execPath, [cli, join(dir, 'x.jpg'), '--out', out], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /x\.jpg: not read/);
  assert.equal(spawnSync(process.execPath, [cli, join(dir, 'nowhere')]).status, 2);
  assert.equal(spawnSync(process.execPath, [cli, scans, '--year', 'soon']).status, 2);
});
