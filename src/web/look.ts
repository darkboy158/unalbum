// One photo, large: compare it with the scan and choose how much colour repair it gets.
import { $, paint } from './dom.ts';
import { refreshPrint, remember, type Print, type ScanItem } from './state.ts';

const dialog = $<HTMLDialogElement>('look'), was = $<HTMLCanvasElement>('was'), now = $<HTMLCanvasElement>('now'), wipe = $('wipe'), slide = $<HTMLInputElement>('slide'), strength = $<HTMLInputElement>('strength');
export interface LookActions { list: () => { scan: ScanItem; print: Print }[]; changed: (scan: ScanItem) => void; fix: (scan: ScanItem, print: Print) => void; save: (scan: ScanItem, print: Print) => void }
let at = 0, act: LookActions;
const here = () => act.list()[at];

function layout(): void {
  const r = wipe.parentElement!.getBoundingClientRect(), { width: w, height: h } = here().print.cut, s = Math.min((r.width - 8) / w, (r.height - 8) / h, 2.2);
  wipe.style.width = `${w * s}px`;
  wipe.style.height = `${h * s}px`;
}
const words = (v: number) => (v === 0 ? 'Off, as scanned' : v < 40 ? 'A little' : v < 75 ? 'Gentle' : 'Strong');
function colour(): void {
  const { print } = here();
  paint(now, print.cut, print.repair, print.strength);
  strength.value = String(Math.round(print.strength * 100));
  $('strength-text').textContent = words(print.strength * 100);
  strength.setAttribute('aria-valuetext', words(print.strength * 100));
  wipe.classList.toggle('plainlook', print.strength === 0);
  split();
}
function split(): void {
  const v = here().print.strength ? Number(slide.value) : 100;
  now.style.clipPath = `inset(0 ${100 - v}% 0 0)`;
  $('edge').style.left = `${v}%`;
}
function show(): void {
  const list = act.list(), { print } = here();
  $('look-title').textContent = `Photo ${at + 1} of ${list.length}`;
  paint(was, print.cut);
  $<HTMLButtonElement>('look-back').disabled = at === 0;
  $<HTMLButtonElement>('look-next').disabled = at === list.length - 1;
  colour();
  layout();
}
slide.addEventListener('input', split);
strength.addEventListener('input', () => {
  const { scan, print } = here();
  remember(scan, `strength${print.key}`);
  print.strength = Number(strength.value) / 100;
  colour();
});
strength.addEventListener('change', () => act.changed(here().scan));
$('look-back').addEventListener('click', () => { at--; show(); });
$('look-next').addEventListener('click', () => { at++; show(); });
$('look-turn').addEventListener('click', () => {
  const { scan, print } = here();
  remember(scan);
  print.turns = (print.turns + 1) % 4;
  refreshPrint(scan, print, false);
  act.changed(scan);
  show();
});
$('look-fix').addEventListener('click', () => {
  const { scan, print } = here();
  dialog.close();
  act.fix(scan, print);
});
$('look-save').addEventListener('click', () => act.save(here().scan, here().print));
$('look-done').addEventListener('click', () => dialog.close());
new ResizeObserver(() => dialog.open && layout()).observe(wipe.parentElement!);

export function openLook(actions: LookActions, print: Print): void {
  act = actions;
  at = Math.max(0, act.list().findIndex((x) => x.print === print));
  slide.value = '50';
  dialog.showModal();
  show();
  (print.strength ? slide : strength).focus();
}
