declare module '*.jpg' {
  /** The file as base64 text. */
  const data: string;
  export default data;
}
declare module 'jpeg-js/lib/decoder.js' {
  export default function decode(data: Uint8Array, options: { useTArray: true; formatAsRGBA: boolean; maxMemoryUsageInMB?: number; maxResolutionInMP?: number }): { width: number; height: number; data: Uint8Array };
}
