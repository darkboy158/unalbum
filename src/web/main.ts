// The page: opens scans, shows the photos and saves them.
import { dist, quadSize, tilt } from '../core/geometry.ts';
import { exifDate, parseDate, type PhotoDate } from '../core/meta.ts';
import { photoName, safe } from '../core/names.ts';
import { zip, zipEntry, type ZipEntry } from '../core/zip.ts';
import { $, calm, el, paint, say, svg } from './dom.ts';
import { openFix, reason } from './fix.ts';
import { openLook, type LookActions } from './look.ts';
import type { FromWorker, PhotoJob, ToWorker } from './protocol.ts';
import { makePrint, photoSize, refreshPrint, remember, scans, stillMissed, trimOf, undo, type Print, type ScanItem } from './state.ts';
import SAMPLE from './sample.jpg';

declare const WORKER: string;
const PREVIEW = 1600, GENTLE = 0.6;
const start = $('start'), holder = $('scans'), bar = $<HTMLFormElement>('bar'), album = $<HTMLInputElement>('album'), year = $<HTMLInputElement>('year'), refresh = $<HTMLInputElement>('refresh'), kind = $<HTMLSelectElement>('kind'), save = $<HTMLButtonElement>('save'), pick = $<HTMLInputElement>('file');
const workerUrl = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
const sampleFile = new File([Uint8Array.from(atob(SAMPLE), (c) => c.charCodeAt(0))], 'Sample page.jpg', { type: 'image/jpeg' });
$<HTMLImageElement>('sample-picture').src = URL.createObjectURL(sampleFile);

const LOST = 'Something on this scan was not cut out. Please check.';
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const allPrints = () => scans.flatMap((scan) => (scan.prints ?? []).map((print) => ({ scan, print })));

// ---- Opening ----

let opener: Worker | null = null, serial = 0, open = 0, saved = true;
const views = new Map<number, HTMLElement>();

function addFiles(files: File[]): void {
  if (!files.length) return;
  start.hidden = true;
  $('more').hidden = false;
  for (const file of files) {
    const scan: ScanItem = { id: ++serial, file, name: file.name.replace(/\.[a-z0-9]{2,5}$/i, ''), preview: null, facts: null, prints: null, missed: [], error: '' };
    scans.push(scan);
    const view = el('section', { class: 'scan', 'aria-label': scan.name });
    views.set(scan.id, view);
    holder.append(view);
    render(scan);
    opener ??= listen(new Worker(workerUrl));
    open++;
    opener.postMessage({ type: 'open', id: scan.id, source: file, preview: PREVIEW } satisfies ToWorker);
  }
  say(files.length === 1 ? 'Opening the scan.' : `Opening ${files.length} scans.`);
  if (scans.length === files.length) scrollTo({ top: 0 });
  else views.get(scans[scans.length - files.length].id)!.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' });
}

function listen(w: Worker): Worker {
  w.onmessage = (e: MessageEvent<FromWorker>) => {
    const m = e.data, scan = scans.find((s) => s.id === m.id);
    if (m.type === 'failed' || m.type === 'found') {
      open--;
      // Give the memory of the big scan back when nothing is left to open.
      if (!open) {
        opener?.terminate();
        opener = null;
      }
    }
    if (!scan) return;
    const view = views.get(scan.id)!;
    if (m.type === 'progress') {
      view.style.setProperty('--done', String(m.step === 'reading' ? m.done * 0.25 : 0.25 + m.done * 0.75));
      const text = view.querySelector('.doing');
      if (text) text.textContent = m.step === 'reading' ? 'Opening the scan…' : 'Looking for the photos…';
    } else if (m.type === 'preview') {
      scan.preview = m.preview;
      scan.facts = m.facts;
      render(scan);
    } else if (m.type === 'found') {
      scan.prints = m.prints.map((p) => makePrint(scan, p.quad, p.doubts, false, refresh.checked ? GENTLE : 0, p.cut));
      scan.missed = m.missed;
      saved = false;
      render(scan, true);
      const unsure = scan.prints.filter((p) => p.doubts.length).length;
      say(`${many(scan.prints.length, 'photo')} found on ${scan.name}.${unsure ? ` Please check ${unsure}.` : ''}${scan.missed.length ? ` ${LOST}` : ''}`);
    } else if (m.type === 'failed') {
      scan.error = m.message;
      render(scan);
      say(`${scan.name}: ${m.message}`);
    }
  };
  w.onerror = (e) => say(e.message);
  return w;
}

function dropScan(scan: ScanItem): void {
  scans.splice(scans.indexOf(scan), 1);
  views.get(scan.id)!.remove();
  views.delete(scan.id);
  if (!scans.length) {
    start.hidden = false;
    $('more').hidden = true;
  }
  update();
}

// ---- Drawing ----

function facts(scan: ScanItem): string[] {
  const f = scan.facts!, size = scan.prints?.length ? (() => {
    const { w, h } = photoSize(scan.prints[0]);
    return f.dpi ? `, ${Math.round(f.dpi)} dpi` : `. Photo 1 has ${w} × ${h} pixels`;
  })() : '';
  return [`Saved at full size${size}.`, ...(f.profile ? [`Colour profile kept: ${f.profile}.`] : []), ...f.notes];
}

function render(scan: ScanItem, arrive = false): void {
  const view = views.get(scan.id)!;
  if (scan.error) {
    view.replaceChildren(el('div', { class: 'failed' }, el('p', {}, el('b', {}, scan.file.name)), el('p', {}, scan.error), el('button', { type: 'button', onclick: () => dropScan(scan) }, 'Take it away')));
    return update();
  }
  const paper = el('button', { type: 'button', class: 'paper', 'aria-label': 'Fix the edges on this scan', disabled: !scan.prints, onclick: () => fix(scan, null) });
  const sheet = el('div', { class: 'sheet' }, paper, el('h2', {}, scan.name));
  if (scan.preview) {
    const c = el('canvas');
    paint(c, scan.preview);
    paper.append(c);
  }
  if (!scan.prints) {
    paper.append(el('i', { class: 'lamp' }));
    sheet.append(el('p', { class: 'doing' }, scan.preview ? 'Looking for the photos…' : 'Waiting for its turn…'));
    view.replaceChildren(sheet);
    return update();
  }
  const { width: w, height: h } = scan.facts!, marks = svg('svg', { viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true' });
  for (const [i, p] of scan.prints.entries()) {
    marks.append(svg('polygon', { points: p.quad.map((c) => c.join()).join(' ') }));
    const t = svg('text', { x: (p.quad[0][0] + p.quad[2][0]) / 2, y: (p.quad[0][1] + p.quad[2][1]) / 2 });
    t.style.fontSize = `${w * 0.07}px`;
    t.textContent = String(i + 1);
    marks.append(t);
  }
  const lost = stillMissed(scan);
  for (const q of lost) {
    const t = svg('text', { class: 'lost', x: (q[0][0] + q[2][0]) / 2, y: (q[0][1] + q[2][1]) / 2 });
    t.style.fontSize = `${w * 0.07}px`;
    t.textContent = '?';
    marks.append(svg('polygon', { class: 'lost', points: q.map((c) => c.join()).join(' ') }), t);
  }
  paper.append(marks as unknown as Node);
  sheet.append(el('p', {}, `${many(scan.prints.length, 'photo')} found`), ...facts(scan).map((t) => el('p', { class: 'facts' }, t)), el('button', { type: 'button', class: 'plain', onclick: () => fix(scan, null) }, 'Fix the edges'));
  if (!scan.prints.length) {
    view.replaceChildren(sheet, el('div', { class: 'nothing' }, el('p', {}, 'No photo was found on this scan. You can draw the frames yourself.'), el('button', { type: 'button', class: 'go', onclick: () => fix(scan, null, !lost.length, lost.length > 0) }, 'Draw a frame')));
    return update();
  }
  const rail = el('ul', { class: 'rail' }, ...scan.prints.map((p, i) => card(scan, p, i)));
  view.replaceChildren(sheet, lost.length ? el('div', { class: 'found' }, el('div', { class: 'alert' }, el('p', {}, LOST), el('button', { type: 'button', class: 'plain', onclick: () => fix(scan, null, false, true) }, 'Show me')), rail) : rail);
  update();
  if (arrive) liftOff(scan, paper, rail);
}

function card(scan: ScanItem, p: Print, i: number): HTMLElement {
  const c = el('canvas'), name = `photo ${i + 1}`;
  paint(c, p.cut, p.repair, p.strength);
  const li = el('li', { class: 'card' }, el('button', { type: 'button', class: 'pic', 'aria-label': `Look at ${name}`, onclick: () => openLook(actions, p) }, c));
  li.dataset.key = String(p.key);
  if (p.doubts.length) li.append(el('button', { type: 'button', class: 'check', title: reason(p), 'aria-label': `Please check ${name}. ${reason(p)}`, onclick: () => fix(scan, p) }, 'Please check'));
  li.append(el('div', { class: 'under' }, el('b', {}, String(i + 1)),
    el('button', { type: 'button', 'aria-label': `Turn ${name}`, onclick: () => turn(scan, p) }, 'Turn'),
    el('button', { type: 'button', 'aria-label': `Save ${name}`, onclick: () => void saveSome([{ scan, print: p }]) }, 'Save')));
  return li;
}

/** The prints rise from the scan, swing straight and line up on the stripes. */
function liftOff(scan: ScanItem, paper: HTMLElement, rail: HTMLElement): void {
  const box = paper.getBoundingClientRect();
  if (calm() || box.bottom < 0 || box.top > innerHeight) return;
  rail.classList.add('rolling');
  const s = box.width / scan.facts!.width, marks = paper.querySelectorAll<SVGElement>('polygon, text');
  scan.prints!.forEach((p, i) => {
    const li = rail.children[i] as HTMLElement, pic = li.querySelector<HTMLElement>('.pic')!, to = pic.getBoundingClientRect(), q = p.quad, size = quadSize(q);
    const dx = box.left + ((q[0][0] + q[2][0]) / 2) * s - (to.left + to.width / 2), dy = box.top + ((q[0][1] + q[2][1]) / 2) * s - (to.top + to.height / 2), k = (size.w * s) / to.width, a = tilt(q);
    const wait = 60 + i * 85, high = Math.min(60, 26 + dist([0, 0], [dx, dy]) * 0.05);
    li.style.zIndex = String(50 - i);
    const low = '0 1px 2px rgb(18 58 46/.35)', air = '0 26px 34px rgb(18 58 46/.34)', rest = '0 1px 2px rgb(18 58 46/.35),0 8px 16px rgb(18 58 46/.22)';
    const run = pic.animate([
      { transform: `translate(${dx}px,${dy}px) rotate(${a}deg) scale(${k})`, boxShadow: low, easing: 'cubic-bezier(.2,.7,.3,1)' },
      { transform: `translate(${dx}px,${dy - 12}px) rotate(${a}deg) scale(${k * 1.07})`, boxShadow: air, offset: 0.24, easing: 'cubic-bezier(.45,0,.3,1)' },
      { transform: `translate(${dx * 0.3}px,${dy * 0.3 - high}px) rotate(${-a * 0.12}deg) scale(${1 + (k - 1) * 0.25})`, boxShadow: air, offset: 0.68, easing: 'cubic-bezier(.3,.2,.2,1)' },
      { transform: 'none', boxShadow: rest },
    ], { duration: 1050, delay: wait, fill: 'backwards' });
    run.onfinish = () => { li.style.zIndex = ''; };
    for (const e of [...li.querySelectorAll<HTMLElement>('.under, .check')]) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: wait + 900, fill: 'backwards' });
    for (const e of [marks[i * 2], marks[i * 2 + 1]]) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: wait + 120, fill: 'backwards' });
  });
  setTimeout(() => rail.classList.remove('rolling'), 1200);
}

// ---- Changing ----

function fix(scan: ScanItem, p: Print | null, add = false, lost = false): void {
  openFix(scan, p, { add, lost, strength: refresh.checked ? GENTLE : 0, done: () => {
    saved = false;
    render(scan);
  } });
}

function turn(scan: ScanItem, p: Print): void {
  remember(scan);
  p.turns = (p.turns + 1) % 4;
  refreshPrint(scan, p, false);
  saved = false;
  const old = views.get(scan.id)!.querySelector<HTMLElement>(`[data-key="${p.key}"]`)!, fresh = card(scan, p, scan.prints!.indexOf(p));
  old.replaceWith(fresh);
  fresh.querySelector<HTMLElement>('.under button')!.focus();
  if (!calm()) {
    const pic = fresh.querySelector<HTMLElement>('.pic')!, r = pic.getBoundingClientRect();
    pic.animate([{ transform: `rotate(-90deg) scale(${r.height / r.width})` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.3,0,.2,1)' });
  }
  say(`Photo ${scan.prints!.indexOf(p) + 1} turned.`);
}

const actions: LookActions = {
  list: allPrints,
  changed: (scan) => {
    saved = false;
    render(scan);
  },
  fix,
  save: (scan, print) => void saveSome([{ scan, print }]),
};

refresh.addEventListener('change', () => {
  for (const scan of scans) {
    if (!scan.prints) continue;
    remember(scan, 'refresh');
    for (const p of scan.prints) p.strength = refresh.checked ? GENTLE : 0;
    render(scan);
  }
  saved = false;
  say(refresh.checked ? 'Faded colours refreshed. Look at a photo to compare.' : 'Colours are as scanned.');
});

function goBack(): void {
  const scan = undo();
  if (!scan) return;
  render(scan);
  say('Undone.');
}
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || document.querySelector('dialog[open]') || (e.target as HTMLElement).matches('input[type=text]')) return;
  e.preventDefault();
  goBack();
});

let toastTimer = 0;
function toast(text: string, back = false): void {
  $('toast-text').textContent = text;
  $('toast-undo').hidden = !back;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { $('toast').hidden = true; }, 7000);
}
$('toast-undo').addEventListener('click', () => {
  $('toast').hidden = true;
  goBack();
});

// ---- Saving ----

const date = (): PhotoDate | null => parseDate(year.value);
let busy = false;

function update(): void {
  const list = allPrints(), n = list.length, bad = year.value.trim() !== '' && !date();
  bar.hidden = !n;
  year.setAttribute('aria-invalid', String(bad));
  if (!busy) save.textContent = n === 1 ? 'Save this photo' : `Save all ${n} photos`;
  save.disabled = !n || bad || busy;
  const d = date();
  $('name').textContent = bad ? 'Write the year with four digits, like 1974. A full date looks like 1974-08-15.'
    : n ? `Named “${fileNames(list, kind.value)[0]}”${d && (!d.month || !d.day) ? `. The photo date becomes ${exifDate(d).slice(0, 10).replaceAll(':', '-')}.` : ''}` : '';
}

/** Names for all photos. Without an album name and year they follow the name of their scan. */
function fileNames(list: { scan: ScanItem; print: Print }[], ext: string): string[] {
  const all = allPrints(), given = Boolean(date() || safe(album.value)), used = new Set<string>();
  return list.map(({ scan, print }) => {
    const own = scan.prints!, i = given ? all.findIndex((x) => x.print === print) : own.indexOf(print);
    let name = photoName(date(), album.value, scan.name, i + 1, given ? all.length : own.length, ext);
    for (let k = 2; used.has(name.toLowerCase()); k++) name = photoName(date(), album.value, scan.name, i + 1, given ? all.length : own.length, ext).replace(/(\.\w+)$/, ` (${k})$1`);
    used.add(name.toLowerCase());
    return name;
  });
}

function give(parts: BlobPart[], name: string, type: string): void {
  const url = URL.createObjectURL(new Blob(parts, { type })), a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function saveSome(list: { scan: ScanItem; print: Print }[]): Promise<void> {
  if (busy || !list.length || save.disabled) return;
  busy = true;
  const as = kind.value as 'jpg' | 'png', names = fileNames(list, as), entries: ZipEntry[] = new Array(list.length), type = as === 'png' ? 'image/png' : 'image/jpeg';
  save.disabled = true;
  save.dataset.busy = '';
  const label = (done: number) => {
    save.textContent = list.length === 1 ? 'Saving…' : `Saving ${Math.min(list.length, Math.floor(done) + 1)} of ${list.length}…`;
    save.style.setProperty('--done', `${(100 * done) / list.length}%`);
  };
  label(0);
  const worker = new Worker(workerUrl);
  let ready = 0;
  try {
    for (const scan of scans) {
      const mine = list.filter((x) => x.scan === scan);
      if (!mine.length) continue;
      await new Promise<void>((done, fail) => {
        worker.onerror = (e) => fail(new Error(e.message));
        worker.onmessage = (e: MessageEvent<FromWorker>) => {
          const m = e.data;
          if (m.type === 'progress' && m.step === 'saving') label(ready + (m.done * mine.length) % 1);
          else if (m.type === 'photo') {
            const i = list.findIndex((x) => x.print.key === m.key), z = zipEntry(names[i], m.bytes);
            // As a Blob the bytes can move out of the page's memory.
            entries[i] = { ...z, data: new Blob([m.bytes as BlobPart], { type }) };
            label(++ready);
          } else if (m.type === 'done') done();
          else if (m.type === 'failed') fail(new Error(m.message));
        };
        const photos: PhotoJob[] = mine.map(({ print: p }) => ({ key: p.key, quad: p.quad, turns: p.turns, trim: trimOf(p), repair: p.strength ? p.repair : null, strength: p.strength }));
        worker.postMessage({ type: 'save', id: scan.id, source: scan.file, photos, as, date: date(), album: safe(album.value) } satisfies ToWorker);
      });
    }
    if (entries.length === 1) give([entries[0].data as Blob], names[0], type);
    else {
      // One ZIP holds up to 3.5 GB; more goes into a second one.
      const packs: ZipEntry[][] = [[]];
      let size = 0;
      for (const e of entries) {
        if (size + e.size > 3.5e9) {
          packs.push([]);
          size = 0;
        }
        packs[packs.length - 1].push(e);
        size += e.size;
      }
      const base = names[0].replace(/ \d+\.\w+$/, '');
      packs.forEach((p, i) => give(zip(p) as BlobPart[], `${base}${packs.length > 1 ? ` part ${i + 1}` : ''}.zip`, 'application/zip'));
    }
    if (list.length === allPrints().length) saved = true;
    toast(list.length === 1 ? 'Saved. Look in your downloads.' : `${list.length} photos saved in one ZIP file. Look in your downloads.`);
    say(`${many(list.length, 'photo')} saved.`);
  } catch (err) {
    toast(`Not saved. ${err instanceof Error ? err.message : err}`);
  } finally {
    worker.terminate();
    busy = false;
    delete save.dataset.busy;
    update();
  }
}

bar.addEventListener('submit', (e) => {
  e.preventDefault();
  void saveSome(allPrints());
});
for (const e of [album, year, kind]) e.addEventListener('input', update);
// On a phone the options open on request and close when something else is touched.
const unfold = (open: boolean) => {
  $('options').classList.toggle('open', open);
  $('fold').setAttribute('aria-expanded', String(open));
};
$('fold').addEventListener('click', () => unfold(!$('options').classList.contains('open')));
addEventListener('pointerdown', (e) => { if (!bar.contains(e.target as Node)) unfold(false); });

// ---- Getting files ----

for (const id of ['choose', 'more']) $(id).addEventListener('click', () => pick.click());
$('sample').addEventListener('click', () => addFiles([sampleFile]));
pick.addEventListener('change', () => {
  addFiles([...pick.files!]);
  pick.value = '';
});
let depth = 0;
const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files'));
addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  depth++;
  $('drop').hidden = false;
});
addEventListener('dragleave', () => { if (--depth <= 0) $('drop').hidden = true; });
addEventListener('dragover', (e) => hasFiles(e) && e.preventDefault());
addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  depth = 0;
  $('drop').hidden = true;
  if (!document.querySelector('dialog[open]')) addFiles([...e.dataTransfer!.files]);
});
addEventListener('beforeunload', (e) => { if (!saved && allPrints().length) e.preventDefault(); });
