// The scans, their prints, and the way back.
import type { Doubt } from '../core/detect.ts';
import { area, overlap, quadSize } from '../core/geometry.ts';
import { plan, type Repair } from '../core/repair.ts';
import type { Pixels, Quad } from '../core/types.ts';
import { safeTrim, trimQuad, warp } from '../core/warp.ts';
import type { ScanFacts } from './protocol.ts';

export interface Print {
  key: number;
  quad: Quad;
  turns: number;
  doubts: Doubt[];
  /** Placed or corrected by a person: nothing more is trimmed from it. */
  byHand: boolean;
  /** 0 = as scanned, 1 = full repair. */
  strength: number;
  repair: Repair;
  /** Small straight copy for the screen. */
  cut: Pixels;
}

export interface ScanItem {
  id: number;
  file: File;
  name: string;
  /** Small copy of the scan for the screen. */
  preview: Pixels | null;
  facts: ScanFacts | null;
  prints: Print[] | null;
  /** Areas that are not background and were not cut out. A person can add a photo there or say that nothing is missing. */
  missed: Quad[];
  error: string;
}

export const scans: ScanItem[] = [];
let keys = 0;
export const newKey = () => ++keys;

export const trimOf = (p: Pick<Print, 'quad' | 'byHand' | 'doubts'>) => (p.byHand || p.doubts.includes('whole') ? 0 : safeTrim(p.quad));

export function cutPreview(scan: ScanItem, p: Pick<Print, 'quad' | 'byHand' | 'doubts' | 'turns'>): Pixels {
  const s = scan.preview!.width / scan.facts!.width, q = trimQuad(p.quad, trimOf(p)).map(([x, y]) => [x * s, y * s]) as Quad;
  return warp(scan.preview!, q, p.turns);
}

export function makePrint(scan: ScanItem, quad: Quad, doubts: Doubt[], byHand: boolean, strength: number, cut?: Pixels): Print {
  const p = { key: newKey(), quad, turns: 0, doubts, byHand, strength }, small = cut ?? cutPreview(scan, p);
  return { ...p, cut: small, repair: plan(small) };
}

/** Make the small copy again after a change of corners or turns. */
export function refreshPrint(scan: ScanItem, p: Print, moved: boolean): void {
  p.cut = cutPreview(scan, p);
  if (moved) p.repair = plan(p.cut);
}

/** Size of the saved photo in pixels. */
export function photoSize(p: Print): { w: number; h: number } {
  const { w, h } = quadSize(trimQuad(p.quad, trimOf(p)));
  return p.turns % 2 ? { w: h, h: w } : { w, h };
}

/** The missed areas that no print covers by now. */
export const stillMissed = (scan: ScanItem) => scan.missed.filter((q) => !scan.prints!.some((p) => overlap(p.quad, q) > 0.5 * Math.abs(area(q))));

// Undo keeps a copy of the prints of one scan before every change.
interface Step { scan: ScanItem; prints: Print[]; missed: Quad[]; tag: string; at: number }
const steps: Step[] = [];
const copy = (list: Print[]) => list.map((p) => ({ ...p, quad: p.quad.map((c) => [...c]) as Quad, doubts: [...p.doubts] }));

/** Call before a change. Changes with the same tag that follow each other quickly count as one. */
export function remember(scan: ScanItem, tag = ''): void {
  const last = steps[steps.length - 1], now = performance.now();
  if (tag && last && last.scan === scan && last.tag === tag && now - last.at < 900) {
    last.at = now;
    return;
  }
  steps.push({ scan, prints: copy(scan.prints!), missed: scan.missed, tag, at: now });
  if (steps.length > 200) steps.shift();
}
export const canUndo = (scan?: ScanItem) => (scan ? steps.some((s) => s.scan === scan) : steps.length > 0);
/** Take back the last change, of one scan or of all. Returns the scan that changed. */
export function undo(scan?: ScanItem): ScanItem | null {
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    if (scan && s.scan !== scan) continue;
    steps.splice(i, 1);
    if (!scans.includes(s.scan)) continue;
    s.scan.prints = s.prints;
    s.scan.missed = s.missed;
    return s.scan;
  }
  return null;
}
