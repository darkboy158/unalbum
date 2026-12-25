// Messages between the page and its worker.
import type { Doubt } from '../core/detect.ts';
import type { PhotoDate } from '../core/meta.ts';
import type { Repair } from '../core/repair.ts';
import type { Pixels, Quad } from '../core/types.ts';

export interface ScanFacts {
  width: number;
  height: number;
  dpi: number | null;
  /** Name of the colour profile that saved photos will carry, or null. */
  profile: string | null;
  /** Plain sentences about anything that is lost or unusual. */
  notes: string[];
}

export interface PhotoJob {
  key: number;
  quad: Quad;
  turns: number;
  /** Background trimmed from each side, in scan pixels. */
  trim: number;
  repair: Repair | null;
  strength: number;
}

export type ToWorker =
  | { type: 'open'; id: number; source: File; preview: number }
  | { type: 'save'; id: number; source: File; photos: PhotoJob[]; as: 'jpg' | 'png'; date: PhotoDate | null; album: string };

export type FromWorker =
  | { type: 'progress'; id: number; done: number; step: 'reading' | 'finding' | 'saving' }
  | { type: 'preview'; id: number; preview: Pixels; facts: ScanFacts }
  | { type: 'found'; id: number; prints: { quad: Quad; doubts: Doubt[]; cut: Pixels }[]; missed: Quad[] }
  | { type: 'photo'; id: number; key: number; bytes: Uint8Array; width: number; height: number }
  | { type: 'done'; id: number }
  | { type: 'failed'; id: number; message: string };
