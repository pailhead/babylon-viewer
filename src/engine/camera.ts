import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

/**
 * Couples panning speed to camera distance. Pan moves `offset / panningSensibility`
 * absolute world units per pixel, so setting `panningSensibility = FACTOR / radius`
 * makes pan-per-pixel proportional to the current zoom: a ~1000 px drag pans roughly
 * half the framed model's extent, and zooming in proportionally finer. The value 2200
 * matches the default framing below (`radius = halfDiagonal * 2.2`).
 */
const PANNING_SENSIBILITY_FACTOR = 2200;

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
  // Set the initial pan speed for this model's distance. `keepPanningScaledToZoom` keeps
  // it in step as the user zooms; this seeds it for the case where that updater isn't running.
  camera.panningSensibility = PANNING_SENSIBILITY_FACTOR / camera.radius;
}

/**
 * Keep panning speed proportional to the current zoom (camera distance) every frame, so a
 * drag pans the same fraction of the view whether zoomed far out or right up against the
 * model — see {@link PANNING_SENSIBILITY_FACTOR}. Returns a disposer to stop the updates.
 */
export function keepPanningScaledToZoom(camera: ArcRotateCamera): () => void {
  const scene = camera.getScene();
  const observer = scene.onBeforeRenderObservable.add(() => {
    if (camera.radius > 0) camera.panningSensibility = PANNING_SENSIBILITY_FACTOR / camera.radius;
  });
  return () => scene.onBeforeRenderObservable.remove(observer);
}
