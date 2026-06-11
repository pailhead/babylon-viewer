import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { isWireframeOverlayMesh } from "../WireframeOverlay";

/** Plain, enabled, non-instanced meshes that carry geometry — candidates for instancing. */
export function instanceableMeshes(scene: Scene): Mesh[] {
  return scene.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh &&
      m.isEnabled() &&
      m.getTotalVertices() > 0 &&
      !(m.thinInstanceCount > 0) &&
      !isWireframeOverlayMesh(m)
  );
}

/** Group meshes by `${geometryHash}:${materialId}`. `hashes[i]` corresponds to `meshes[i]`. */
export function groupMeshesBySignature(meshes: Mesh[], hashes: number[]): Mesh[][] {
  const groups = new Map<string, Mesh[]>();
  meshes.forEach((m, i) => {
    const sig = `${hashes[i]}:${m.material?.uniqueId ?? -1}`;
    let g = groups.get(sig);
    if (!g) { g = []; groups.set(sig, g); }
    g.push(m);
  });
  return [...groups.values()];
}
