// "Fix the edges": the whole scan, large, with corners that can be moved by mouse, finger or arrow keys.
import { area, dist, isConvex, upright } from '../core/geometry.ts';
import type { Pt, Quad } from '../core/types.ts';
import { $, el, paint, say, svg } from './dom.ts';
import { canUndo, makePrint, refreshPrint, remember, stillMissed, undo, type Print, type ScanItem } from './state.ts';

const why: Record<string, string> = {
  'faint-side': 'One side of this photo was hard to see. Please check its four corners.',
  'maybe-two': 'This may be two photos next to each other. If so, press "Cut in two".',
  'odd-shape': 'This has an unusual shape. Please check its four corners.',
  'page-or-print': 'This may be a photo, or a part of the page around it. Please check.',
  whole: 'No empty space was found around the photo, so the whole picture was kept.',
};
export const reason = (p: Print) => why[p.doubts[0]] ?? '';

const dialog = $<HTMLDialogElement>('fix'), stage = $('stage'), note = $('fix-note'), picks = $('picks');
let scan: ScanItem, current: Print | null = null, spot: Quad | null = null, scale = 1, adding = false, strength = 0, closed: () => void = () => {};
const sheet = el('div', { class: 'sheetview' }), picture = el('canvas'), lines = svg('svg'), loupe = el('canvas', { class: 'loupe', width: 296, height: 296, hidden: true });
sheet.append(picture, lines as unknown as Node);
stage.append(sheet, loupe);

const names = ['Top left corner', 'Top right corner', 'Bottom right corner', 'Bottom left corner'];
const corners = names.map((name, i) => {
  const b = el('button', { type: 'button', class: 'corner', 'aria-label': `${name}. Move it with the arrow keys.` });
  b.addEventListener('pointerdown', (e) => {
    if (e.button || !current) return;
    e.preventDefault();
    b.focus();
    b.setPointerCapture(e.pointerId);
    remember(scan);
    const from: Pt = [...current.quad[i]], x = e.clientX, y = e.clientY;
    const move = (m: PointerEvent) => {
      place(i, [from[0] + (m.clientX - x) / scale, from[1] + (m.clientY - y) / scale]);
      magnify(i, m);
    };
    const end = () => {
      b.removeEventListener('pointermove', move);
      loupe.hidden = true;
      changed();
    };
    magnify(i, e);
    b.addEventListener('pointermove', move);
    b.addEventListener('lostpointercapture', end, { once: true });
  });
  b.addEventListener('keydown', (e) => {
    const step: Record<string, Pt> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }, d = step[e.key];
    if (!d || !current) return;
    e.preventDefault();
    remember(scan, `key${current.key}`);
    // One press moves by one pixel of the screen, with Shift by ten.
    const far = (e.shiftKey ? 10 : 1) / scale, c = current.quad[i];
    place(i, [c[0] + d[0] * far, c[1] + d[1] * far]);
    changed();
  });
  sheet.append(b);
  return b;
});

const fit = (p: Pt): Pt => [Math.min(scan.facts!.width, Math.max(0, p[0])), Math.min(scan.facts!.height, Math.max(0, p[1]))];

function place(i: number, to: Pt): void {
  const q = current!.quad.map((c, k) => (k === i ? fit(to) : c)) as Quad;
  // The four corners must stay a proper shape.
  if (!isConvex(q) || Math.abs(area(q)) < 100) return;
  current!.quad = q;
  touch(current!);
  layout();
}

/** After a change by hand there is nothing to be unsure about any more. */
function touch(p: Print): void {
  p.byHand = true;
  p.doubts = [];
}

let waiting = 0;
function changed(moved = true): void {
  if (current && moved) {
    const p = current;
    cancelAnimationFrame(waiting);
    waiting = requestAnimationFrame(() => {
      refreshPrint(scan, p, true);
      if (p === current) show();
    });
  }
  draw();
}
const show = () => {
  $('result').parentElement!.hidden = !current;
  if (current) paint($<HTMLCanvasElement>('result'), current.cut, current.repair, current.strength);
};

function magnify(i: number, e: PointerEvent): void {
  const [x, y] = current!.quad[i], s = scan.preview!.width / scan.facts!.width, r = stage.getBoundingClientRect(), g = loupe.getContext('2d')!, n = loupe.width, zoom = Math.max(4, (scale / s) * 3.2) * 2, span = n / zoom;
  loupe.hidden = false;
  const lx = e.clientX - r.left, ly = e.clientY - r.top, high = ly > 190;
  loupe.style.left = `${Math.min(r.width - 150, Math.max(0, lx - 74))}px`;
  loupe.style.top = `${high ? ly - 200 : ly + 56}px`;
  g.imageSmoothingEnabled = true;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, n, n);
  g.drawImage(picture, x * s - span / 2, y * s - span / 2, span, span, 0, 0, n, n);
  g.lineWidth = 3;
  g.strokeStyle = '#e0532a';
  g.beginPath();
  for (const k of [(i + 3) % 4, (i + 1) % 4]) {
    const [ox, oy] = current!.quad[k], l = dist([x, y], [ox, oy]) || 1;
    g.moveTo(n / 2, n / 2);
    g.lineTo(n / 2 + ((ox - x) / l) * n, n / 2 + ((oy - y) / l) * n);
  }
  g.stroke();
}

/** Put everything where it belongs on the screen. */
function layout(): void {
  const { width: w, height: h } = scan.facts!, r = stage.getBoundingClientRect();
  scale = Math.min(r.width / w, r.height / h);
  sheet.style.width = `${w * scale}px`;
  sheet.style.height = `${h * scale}px`;
  corners.forEach((b, i) => {
    b.hidden = !current;
    if (!current) return;
    b.style.left = `${current.quad[i][0] * scale}px`;
    b.style.top = `${current.quad[i][1] * scale}px`;
  });
  const list = scan.prints!;
  sheet.querySelectorAll<HTMLElement>('.num').forEach((b, i) => {
    const q = list[i]?.quad;
    if (!q) return;
    b.style.left = `${((q[0][0] + q[2][0]) / 2) * scale}px`;
    b.style.top = `${((q[0][1] + q[2][1]) / 2) * scale}px`;
  });
  const lost = stillMissed(scan);
  sheet.querySelectorAll<HTMLElement>('.ask').forEach((b, i) => {
    const q = lost[i];
    if (!q) return;
    b.style.left = `${((q[0][0] + q[2][0]) / 2) * scale}px`;
    b.style.top = `${((q[0][1] + q[2][1]) / 2) * scale}px`;
  });
  lines.querySelectorAll('polygon').forEach((p, i) => list[i] && p.setAttribute('points', list[i].quad.map((c) => c.join()).join(' ')));
}

/** Build the outlines, numbers and buttons again. */
function draw(): void {
  const list = scan.prints!, lost = stillMissed(scan);
  if (spot && !lost.includes(spot)) spot = null;
  lines.setAttribute('viewBox', `0 0 ${scan.facts!.width} ${scan.facts!.height}`);
  lines.replaceChildren(...list.map((p) => {
    const e = svg('polygon', { class: p === current ? 'on' : '' });
    e.addEventListener('pointerdown', (ev) => grab(ev as PointerEvent, p));
    return e;
  }), ...lost.map((q) => svg('polygon', { class: q === spot ? 'lost on' : 'lost', points: q.map((c) => c.join()).join(' ') })));
  sheet.querySelectorAll('.num, .ask').forEach((n) => n.remove());
  sheet.insertBefore(document.createDocumentFragment(), corners[0]);
  list.forEach((p, i) => {
    const kind = `${p === current ? ' on' : ''}${p.doubts.length ? ' doubt' : ''}`;
    if (p !== current) sheet.insertBefore(el('button', { type: 'button', class: `num${kind}`, tabIndex: -1, 'aria-hidden': 'true', onclick: () => select(p) }, String(i + 1)), corners[0]);
    else sheet.insertBefore(el('span', { class: 'num', hidden: true }), corners[0]);
  });
  for (const q of lost) sheet.insertBefore(el('button', { type: 'button', class: q === spot ? 'ask on' : 'ask', tabIndex: -1, 'aria-hidden': 'true', onclick: () => ask(q) }, '?'), corners[0]);
  const had = picks.contains(document.activeElement);
  picks.replaceChildren(...list.map((p, i) => el('button', { type: 'button', class: p === current ? 'on' : '', 'aria-pressed': p === current, 'aria-label': `Photo ${i + 1}${p.doubts.length ? ', please check' : ''}`, onclick: () => select(p) }, `${i + 1}${p.doubts.length ? ' ?' : ''}`)), ...lost.map((q) => el('button', { type: 'button', class: q === spot ? 'ask on' : 'ask', 'aria-pressed': q === spot, 'aria-label': 'Part of the scan that was not cut out', onclick: () => ask(q) }, '?')));
  if (had) (picks.children[spot ? list.length + lost.indexOf(spot) : Math.max(0, list.indexOf(current!))] as HTMLElement | undefined)?.focus();
  for (const id of ['fix-turn', 'fix-split', 'fix-remove']) $<HTMLButtonElement>(id).disabled = !current;
  $<HTMLButtonElement>('fix-undo').disabled = !canUndo(scan);
  $('fix-add').setAttribute('aria-pressed', String(adding));
  sheet.classList.toggle('adding', adding);
  note.className = 'note';
  if (adding) note.replaceChildren('Press on one corner of the photo and pull to the opposite corner.');
  else if (current?.doubts.length) {
    note.classList.add('warn');
    note.replaceChildren(reason(current), el('button', { type: 'button', onclick: () => {
      remember(scan);
      current!.doubts = [];
      draw();
    } }, 'It is right as it is'));
  } else if (spot) {
    const q = spot;
    note.classList.add('warn');
    note.replaceChildren('This part of the scan was not cut out. Is there a photo?', el('button', { type: 'button', id: 'lost-add', onclick: () => add(q.map((c) => [...c]) as Quad) }, 'Yes, cut it out'), el('button', { type: 'button', id: 'lost-none', onclick: () => {
      remember(scan);
      scan.missed = scan.missed.filter((m) => m !== q);
      const next = stillMissed(scan)[0];
      if (next) ask(next);
      else select(scan.prints![0] ?? null);
      (picks.querySelector<HTMLElement>('.on') ?? $('fix-add')).focus();
    } }, 'No, nothing is missing'));
  } else note.replaceChildren(current ? 'Pull a round corner to where the corner of the photo is.' : list.length ? 'Choose a photo to change it.' : 'Press "Add a missed photo" to begin.');
  layout();
  show();
}

function select(p: Print | null): void {
  current = p;
  spot = null;
  draw();
}
/** Look at a part that was not cut out. */
function ask(q: Quad): void {
  adding = false;
  current = null;
  spot = q;
  draw();
}

/** Press on a print: choose it. Pull: move the whole frame. */
function grab(e: PointerEvent, p: Print): void {
  if (e.button || adding) return;
  e.preventDefault();
  if (p !== current) select(p);
  const from = p.quad, x = e.clientX, y = e.clientY;
  let moving = false;
  const move = (m: PointerEvent) => {
    let dx = (m.clientX - x) / scale, dy = (m.clientY - y) / scale;
    if (!moving && Math.hypot(m.clientX - x, m.clientY - y) < 6) return;
    if (!moving) remember(scan);
    moving = true;
    const xs = from.map((c) => c[0]), ys = from.map((c) => c[1]);
    dx = Math.min(scan.facts!.width - Math.max(...xs), Math.max(-Math.min(...xs), dx));
    dy = Math.min(scan.facts!.height - Math.max(...ys), Math.max(-Math.min(...ys), dy));
    p.quad = from.map((c) => [c[0] + dx, c[1] + dy]) as Quad;
    touch(p);
    layout();
  };
  const end = () => {
    stage.removeEventListener('pointermove', move);
    if (moving) changed();
  };
  stage.setPointerCapture(e.pointerId);
  stage.addEventListener('pointermove', move);
  stage.addEventListener('lostpointercapture', end, { once: true });
}

function add(quad: Quad): void {
  remember(scan);
  const p = makePrint(scan, quad, [], true, strength);
  scan.prints!.push(p);
  adding = false;
  select(p);
  corners[0].focus();
  say(`Photo ${scan.prints!.length} added. Move its corners to the corners of the photo.`);
}
function addMiddle(): void {
  const { width: w, height: h } = scan.facts!, a = Math.min(w, h) * 0.2;
  add([[w / 2 - a * 1.3, h / 2 - a], [w / 2 + a * 1.3, h / 2 - a], [w / 2 + a * 1.3, h / 2 + a], [w / 2 - a * 1.3, h / 2 + a]]);
}

// Draw a new frame.
stage.addEventListener('pointerdown', (e) => {
  if (!adding || e.button) return;
  e.preventDefault();
  const r = sheet.getBoundingClientRect(), at = (m: PointerEvent) => fit([(m.clientX - r.left) / scale, (m.clientY - r.top) / scale]), a = at(e);
  const box = svg('polygon', { class: 'on' });
  lines.append(box);
  stage.setPointerCapture(e.pointerId);
  let b = a;
  const quad = (): Quad => {
    const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])], [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  };
  const move = (m: PointerEvent) => {
    b = at(m);
    box.setAttribute('points', quad().map((c) => c.join()).join(' '));
  };
  stage.addEventListener('pointermove', move);
  stage.addEventListener('lostpointercapture', () => {
    stage.removeEventListener('pointermove', move);
    box.remove();
    // A short tap sets a frame of a usual size around the finger.
    if (Math.abs(b[0] - a[0]) * scale < 24 || Math.abs(b[1] - a[1]) * scale < 24) {
      const { width: w, height: h } = scan.facts!, d = Math.min(w, h) * 0.17, lo = fit([a[0] - d * 1.3, a[1] - d]);
      b = fit([a[0] + d * 1.3, a[1] + d]);
      add([lo, [b[0], lo[1]], b, [lo[0], b[1]]]);
    } else add(quad());
  }, { once: true });
});

$('fix-add').addEventListener('click', (e) => {
  // From the keyboard there is nothing to pull, so the frame appears in the middle.
  if ((e as MouseEvent).detail === 0) return addMiddle();
  adding = !adding;
  current = null;
  spot = null;
  draw();
});
$('fix-turn').addEventListener('click', () => {
  if (!current) return;
  remember(scan);
  current.turns = (current.turns + 1) % 4;
  refreshPrint(scan, current, false);
  draw();
});
$('fix-split').addEventListener('click', () => {
  if (!current) return;
  remember(scan);
  const [a, b, c, d] = current.quad, mid = (p: Pt, q: Pt): Pt => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], wide = dist(a, b) + dist(d, c) > dist(b, c) + dist(a, d);
  const halves: Quad[] = wide ? [[a, mid(a, b), mid(d, c), d], [mid(a, b), b, c, mid(d, c)]] : [[a, b, mid(b, c), mid(a, d)], [mid(a, d), mid(b, c), c, d]];
  const two = halves.map((q) => makePrint(scan, upright(q.map((p) => [...p]) as Quad), [], true, current!.strength));
  scan.prints!.splice(scan.prints!.indexOf(current), 1, ...two);
  say('Cut in two. Move the corners between them if needed.');
  select(two[0]);
});
function removeCurrent(): void {
  if (!current) return;
  remember(scan);
  const i = scan.prints!.indexOf(current);
  scan.prints!.splice(i, 1);
  say(`Photo ${i + 1} removed.`);
  select(scan.prints![Math.min(i, scan.prints!.length - 1)] ?? null);
  (current ? (picks.children[Math.min(i, scan.prints!.length - 1)] as HTMLElement) : $('fix-add')).focus();
}
$('fix-remove').addEventListener('click', removeCurrent);
function back(): void {
  const key = current?.key;
  if (!undo(scan)) return;
  select(scan.prints!.find((p) => p.key === key) ?? scan.prints![0] ?? null);
  say('Undone.');
}
$('fix-undo').addEventListener('click', back);
dialog.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    e.stopPropagation();
    back();
  } else if (e.key === 'Delete' || (e.key === 'Backspace' && e.metaKey)) removeCurrent();
  else if (e.key === 'Escape' && adding) {
    e.preventDefault();
    adding = false;
    select(scan.prints![0] ?? null);
  }
});
$('fix-done').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  loupe.hidden = true;
  closed();
});
new ResizeObserver(() => dialog.open && layout()).observe(stage);

export function openFix(item: ScanItem, print: Print | null, options: { add?: boolean; lost?: boolean; strength: number; done: () => void }): void {
  scan = item;
  strength = options.strength;
  closed = options.done;
  adding = Boolean(options.add);
  spot = options.lost ? (stillMissed(item)[0] ?? null) : null;
  current = adding || spot ? null : (print ?? item.prints!.find((p) => p.doubts.length) ?? item.prints![0] ?? null);
  paint(picture, item.preview!);
  dialog.showModal();
  draw();
  if (spot) $('lost-add').focus();
  else if (!adding) (picks.children[Math.max(0, item.prints!.indexOf(current!))] as HTMLElement | undefined)?.focus();
}
