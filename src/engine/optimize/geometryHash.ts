/** FNV-1a 32-bit hash over the raw bytes of a buffer. Used as a geometry signature. */
export function hashGeometry(buffer: ArrayBuffer): number {
  const bytes = new Uint8Array(buffer);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
