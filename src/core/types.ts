export type Pt = [number, number];
/** Four corners, clockwise: top left, top right, bottom right, bottom left of the straight photo. */
export type Quad = [Pt, Pt, Pt, Pt];

/** Plain pixels, 8 bits a channel. `channels` is 3 (RGB) or 4 (RGBA, alpha ignored). */
export interface Pixels {
  width: number;
  height: number;
  channels: 3 | 4;
  data: Uint8Array | Uint8ClampedArray;
}
