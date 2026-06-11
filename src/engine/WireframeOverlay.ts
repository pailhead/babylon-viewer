import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import type { Node } from "@babylonjs/core/node";
import type { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";

/** Name suffix on overlay clones; also the marker used to exclude them everywhere else. */
export const WIREFRAME_OVERLAY_SUFFIX = "__wireframe";
/** Depth offset applied to the solid fill so the wireframe lines sit on the surface. */
export const WIREFRAME_FILL_ZOFFSET = 1;

/** True for clones created by WireframeOverlay — used to keep them out of picking,
 *  the hierarchy tree, the perf/instancing passes, and GLB export. */
export function isWireframeOverlayMesh(node: Node): boolean {
  const meta = node.metadata as { wireframeOverlay?: boolean } | null | undefined;
  return meta?.wireframeOverlay === true;
}

/**
 * Draws a black wireframe over the solid fill. For each model mesh it creates a clone that
 * SHARES the source geometry (no vertex duplication), parents it to the source so it follows
 * transforms / visibility / isolation, and assigns one shared black `wireframe` material. The
 * source fill is pushed back with `Material.zOffset` so the lines do not z-fight. Reversible.
 */
export class WireframeOverlay {
  applied = false;
  private clones: Mesh[] = [];
  private material: StandardMaterial | null = null;
  private offsets: { material: Material; previous: number }[] = [];

  apply(meshes: Mesh[], scene: Scene): void {
    if (this.applied) return;

    const lineMaterial = new StandardMaterial("wireframe-overlay", scene);
    lineMaterial.wireframe = true;
    lineMaterial.disableLighting = true;
    lineMaterial.diffuseColor = Color3.Black();
    lineMaterial.emissiveColor = Color3.Black();
    this.material = lineMaterial;

    const offsetSeen = new Set<number>();
    for (const mesh of meshes) {
      // doNotCloneChildren=true: we already iterate every mesh, so cloning subtrees would double them.
      const clone = mesh.clone(`${mesh.name}${WIREFRAME_OVERLAY_SUFFIX}`, mesh, true);
      // The clone copied the source's LOCAL transform; under the source as parent that would apply
      // it twice. Zero the local transform so the clone exactly overlaps the source.
      clone.position.copyFromFloats(0, 0, 0);
      clone.scaling.copyFromFloats(1, 1, 1);
      clone.rotationQuaternion = null;
      clone.rotation.copyFromFloats(0, 0, 0);
      clone.material = lineMaterial;
      clone.isPickable = false;
      clone.metadata = { wireframeOverlay: true };
      this.clones.push(clone);

      const base = mesh.material;
      if (base && !offsetSeen.has(base.uniqueId)) {
        offsetSeen.add(base.uniqueId);
        this.offsets.push({ material: base, previous: base.zOffset });
        base.zOffset = WIREFRAME_FILL_ZOFFSET;
      }
    }
    this.applied = true;
  }

  revert(): void {
    for (const clone of this.clones) clone.dispose();
    this.clones = [];
    for (const { material, previous } of this.offsets) material.zOffset = previous;
    this.offsets = [];
    this.material?.dispose();
    this.material = null;
    this.applied = false;
  }
}
