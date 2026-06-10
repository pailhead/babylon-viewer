import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";

/**
 * Freeze (or thaw) per-frame world-matrix recomputation for a set of meshes —
 * Babylon's equivalent of three.js `matrixAutoUpdate = false`.
 *
 * When frozen, `computeWorldMatrix()` early-returns the cached matrix instead of
 * re-synchronizing position/rotation/scale every frame:
 *   `if (_isWorldMatrixFrozen && !_isDirty) return _worldMatrix`  (TransformNode.computeWorldMatrix)
 * For a static BIM model with thousands of meshes this removes the per-frame matrix
 * walk inside `Scene._evaluateActiveMeshes` that dominates CPU frame time.
 *
 * Note this does NOT stop frustum culling — `_evaluateActiveMeshes` still iterates the
 * meshes every frame. To also skip that walk you need `scene.freezeActiveMeshes()`, which
 * pins the active set (and so can hide meshes that were culled at freeze time).
 *
 * A frozen mesh ignores *in-place* transform edits (e.g. `position.addInPlace(...)`, the way
 * gizmos write) because those mark the Vector3 dirty, not the node's `_isDirty`. Thaw the mesh
 * while it is being edited — see `Viewer.holdForEdit` / `Viewer.releaseAfterEdit`.
 */
export function setMeshesFrozen(meshes: readonly AbstractMesh[], frozen: boolean): void {
  for (const mesh of meshes) {
    if (frozen) mesh.freezeWorldMatrix();
    else mesh.unfreezeWorldMatrix();
  }
}
