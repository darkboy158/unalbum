// Deflate with the streams that browsers and Node both have.
async function through(parts: Uint8Array[], stream: GenericTransformStream): Promise<Uint8Array> {
  const w = stream.writable.getWriter(), chunks: Uint8Array[] = [];
  const feed = (async () => {
    for (const p of parts) await w.write(p);
    await w.close();
  })();
  feed.catch(() => {});
  const r = stream.readable.getReader();
  let n = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    chunks.push(value as Uint8Array);
    n += (value as Uint8Array).length;
  }
  await feed;
  const out = new Uint8Array(n);
  n = 0;
  for (const c of chunks) {
    out.set(c, n);
    n += c.length;
  }
  return out;
}
export const deflate = (...parts: Uint8Array[]) => through(parts, new CompressionStream('deflate'));
export const inflate = (...parts: Uint8Array[]) => through(parts, new DecompressionStream('deflate'));

let table: Uint32Array | null = null;
/** CRC-32 as used by PNG and ZIP. */
export function crc32(b: Uint8Array, start = 0): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c;
    }
  }
  let c = ~start;
  for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}
