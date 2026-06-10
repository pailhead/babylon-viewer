import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * Geometry-correctness guard for the committed IFC→glTF assets.
 *
 * This caught a real bug: ifcopenshell tessellated Schependomlaan's solids with
 * reversed (clockwise) winding, so back-face culling hid every front face — the
 * building rendered inside-out. The converter now normalizes winding to outward.
 * See tools/ifc2gltf/convert.py.
 */

type Gltf = {
  meshes: { primitives: { attributes: Record<string, number>; indices?: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
};

const COMPONENT = {
  5123: Uint16Array, // UNSIGNED_SHORT
  5125: Uint32Array, // UNSIGNED_INT
  5126: Float32Array, // FLOAT
} as const;
const NUM_COMPONENTS: Record<string, number> = { SCALAR: 1, VEC3: 3 };

function parseGlb(path: string): { json: Gltf; bin: Buffer } {
  const buf = readFileSync(path);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  const binOffset = 20 + jsonLen; // glTF chunk lengths are 4-aligned, so this is the BIN chunk header
  const binLen = buf.readUInt32LE(binOffset);
  const binStart = binOffset + 8;
  return { json, bin: buf.subarray(binStart, binStart + binLen) };
}

function readAccessor(json: Gltf, bin: Buffer, index: number): Float32Array | Uint32Array | Uint16Array {
  const a = json.accessors[index];
  const bv = json.bufferViews[a.bufferView];
  const byteOffset = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const Ctor = COMPONENT[a.componentType as keyof typeof COMPONENT];
  // Assets are tightly packed (no interleaving), so a contiguous view is valid.
  return new Ctor(bin.buffer, bin.byteOffset + byteOffset, a.count * NUM_COMPONENTS[a.type]);
}

/** Signed volume × 6. Positive ⇒ counter-clockwise / outward winding (glTF-correct). */
function signedVolume(pos: ArrayLike<number>, idx: ArrayLike<number>): number {
  let v = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const x0 = pos[a], y0 = pos[a + 1], z0 = pos[a + 2];
    const x1 = pos[b], y1 = pos[b + 1], z1 = pos[b + 2];
    const x2 = pos[c], y2 = pos[c + 1], z2 = pos[c + 2];
    v += x0 * (y1 * z2 - z1 * y2) + y0 * (z1 * x2 - x1 * z2) + z0 * (x1 * y2 - y1 * x2);
  }
  return v;
}

const ASSETS = ["assets/bim/fzk-haus.glb", "assets/bim/schependomlaan.glb"];

describe.each(ASSETS)("BIM asset geometry: %s", (path) => {
  const { json, bin } = parseGlb(path);

  it("no closed solid is wound inside-out (all signed volumes ≥ 0)", () => {
    let reversed = 0;
    for (const mesh of json.meshes) {
      for (const prim of mesh.primitives) {
        if (prim.indices == null) continue;
        const pos = readAccessor(json, bin, prim.attributes.POSITION);
        const idx = readAccessor(json, bin, prim.indices);
        if (signedVolume(pos, idx) < -1e-6) reversed++;
      }
    }
    expect(reversed, `${reversed} primitives wound inside-out`).toBe(0);
  });
});
