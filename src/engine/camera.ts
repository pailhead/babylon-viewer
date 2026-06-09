import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

/**
 * Point the camera at the combined world bounds of `meshes`, back off to contain
 * them, and scale the near/far clip planes to the model's size — otherwise a small
 * model (e.g. a ~0.2 m scanned statue) falls entirely inside Babylon's default
 * near plane (`minZ` ≈ 1) and renders blank, while a huge model can clip the far plane.
 */
export function frameCameraToMeshes(camera: ArcRotateCamera, meshes: AbstractMesh[]): void {
  if (meshes.length === 0) return;
  // Ensure world bounds reflect the just-loaded transforms (matrices may be stale pre-render).
  for (const m of meshes) m.computeWorldMatrix(true);
  let min = meshes[0].getBoundingInfo().boundingBox.minimumWorld.clone();
  let max = meshes[0].getBoundingInfo().boundingBox.maximumWorld.clone();
  for (const m of meshes) {
    const bb = m.getBoundingInfo().boundingBox;
    min = Vector3.Minimize(min, bb.minimumWorld);
    max = Vector3.Maximize(max, bb.maximumWorld);
  }
  const center = min.add(max).scale(0.5);
  const halfDiagonal = Math.max(max.subtract(min).length() / 2, 0.001);
  camera.setTarget(center);
  camera.radius = halfDiagonal * 2.2;
  camera.minZ = halfDiagonal * 0.01;
  camera.maxZ = halfDiagonal * 100;
}
