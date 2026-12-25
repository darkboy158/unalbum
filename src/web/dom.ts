// Small helpers for the page.
import { apply, type Repair } from '../core/repair.ts';
import type { Pixels } from '../core/types.ts';

export const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') e.className = v as string;
    else if (k.includes('-') || k === 'role') e.setAttribute(k, String(v));
    else (e as unknown as Record<string, unknown>)[k] = v;
  }
  e.append(...kids);
  return e;
}
export function svg(tag: string, props: Record<string, string | number> = {}): SVGElement {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, String(v));
  return e;
}

/** Put pixels on a canvas, with the colour repair if there is one. */
export function paint(canvas: HTMLCanvasElement, img: Pixels, repair: Repair | null = null, strength = 0): void {
  canvas.width = img.width;
  canvas.height = img.height;
  const d = new ImageData(img.width, img.height);
  if (repair && strength > 0) apply(repair, strength, img.data, d.data, 3, 4);
  else for (let i = 0, o = 0; o < d.data.length; i += 3, o += 4) {
    d.data[o] = img.data[i];
    d.data[o + 1] = img.data[i + 1];
    d.data[o + 2] = img.data[i + 2];
    d.data[o + 3] = 255;
  }
  canvas.getContext('2d')!.putImageData(d, 0, 0);
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const say = (text: string) => { $('live').textContent = text; };
