// Run-length codec for chunk block data: repeating [value, lenLo, lenHi] triples. Pure.
export function rleEncode(src: Uint8Array): Uint8Array {
  const out: number[] = [];
  const n = src.length;
  for (let i = 0; i < n;) {
    const v = src[i];
    let j = i + 1;
    while (j < n && src[j] === v && j - i < 65535) j++;
    const len = j - i;
    out.push(v, len & 255, len >> 8);
    i = j;
  }
  return Uint8Array.from(out);
}

/** Returns null if the data is malformed or doesn't decode to exactly `size` bytes. */
export function rleDecode(src: Uint8Array, size: number): Uint8Array | null {
  if (src.length % 3 !== 0) return null;
  const out = new Uint8Array(size);
  let p = 0;
  for (let i = 0; i < src.length; i += 3) {
    const len = src[i + 1] | (src[i + 2] << 8);
    if (len === 0 || p + len > size) return null;
    out.fill(src[i], p, p + len);
    p += len;
  }
  return p === size ? out : null;
}
