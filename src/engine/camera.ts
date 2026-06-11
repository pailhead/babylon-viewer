import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

/**
 * Couples panning speed to camera distance. Pan moves `offset / panningSensibility`
 * absolute world units per pixel, so setting `panningSensibility = FACTOR / radius`
 * makes pan-per-pixel proportional to the current zoom: a ~1000 px drag pans roughly
 * half the framed model's visible span, and zooming in proportionally finer.
 */
const PANNING_SENSIBILITY_FACTOR = 2200;
const FIT_MARGIN = 1.05;
const MIN_RADIUS = 0.001;
export const VIEWER_WHEEL_DELTA_PERCENTAGE = 0.03;
const ALT_RIGHT_DRAG_ZOOM_SCALE_PER_PIXEL = 0.004;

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
  camera.setTarget(center, false, true, true);
  camera.radius = fitRadiusToBounds(camera, min, max, center);
  camera.minZ = halfDiagonal * 0.01;
  camera.maxZ = halfDiagonal * 100;
  // Set the initial pan speed for this model's distance. `keepPanningScaledToZoom` keeps
  // it in step as the user zooms; this seeds it for the case where that updater isn't running.
  camera.panningSensibility = PANNING_SENSIBILITY_FACTOR / camera.radius;
}

function fitRadiusToBounds(camera: ArcRotateCamera, min: Vector3, max: Vector3, center: Vector3): number {
  const view = camera.getViewMatrix(true);
  const centerView = Vector3.TransformCoordinates(center, view);
  const scene = camera.getScene();
  const aspect = scene.getEngine().getAspectRatio(camera);
  const halfFovTangent = Math.tan(camera.fov / 2);
  const tanX = camera.fovMode === Camera.FOVMODE_HORIZONTAL_FIXED ? halfFovTangent : halfFovTangent * aspect;
  const tanY = camera.fovMode === Camera.FOVMODE_HORIZONTAL_FIXED ? halfFovTangent / aspect : halfFovTangent;

  let radius = MIN_RADIUS;
  for (const corner of boundsCorners(min, max)) {
    const viewCorner = Vector3.TransformCoordinates(corner, view);
    const x = Math.abs(viewCorner.x - centerView.x);
    const y = Math.abs(viewCorner.y - centerView.y);
    const zFromTarget = viewCorner.z - centerView.z;
    radius = Math.max(radius, x / tanX - zFromTarget, y / tanY - zFromTarget, -zFromTarget + MIN_RADIUS);
  }
  return radius * FIT_MARGIN;
}

function boundsCorners(min: Vector3, max: Vector3): Vector3[] {
  return [
    new Vector3(min.x, min.y, min.z),
    new Vector3(min.x, min.y, max.z),
    new Vector3(min.x, max.y, min.z),
    new Vector3(min.x, max.y, max.z),
    new Vector3(max.x, min.y, min.z),
    new Vector3(max.x, min.y, max.z),
    new Vector3(max.x, max.y, min.z),
    new Vector3(max.x, max.y, max.z),
  ];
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

export function configureViewerCameraControls(camera: ArcRotateCamera): () => void {
  camera.wheelDeltaPercentage = VIEWER_WHEEL_DELTA_PERCENTAGE;
  return addAltRightDragZoom(camera);
}

export function zoomCameraWithVerticalDrag(camera: ArcRotateCamera, deltaY: number): void {
  const nextRadius = camera.radius * Math.exp(deltaY * ALT_RIGHT_DRAG_ZOOM_SCALE_PER_PIXEL);
  camera.radius = clampCameraRadius(camera, nextRadius);
  camera.inertialRadiusOffset = 0;
}

function addAltRightDragZoom(camera: ArcRotateCamera): () => void {
  const scene = camera.getScene();
  let activePointerId: number | null = null;
  let lastY = 0;

  const observer = scene.onPrePointerObservable.add((info) => {
    const evt = info.event as PointerEvent;

    if (info.type === PointerEventTypes.POINTERDOWN) {
      if (evt.button !== 2 || !evt.altKey) return;
      activePointerId = evt.pointerId;
      lastY = evt.clientY;
      consumeAltRightDrag(info);
      return;
    }

    if (activePointerId == null || evt.pointerId !== activePointerId) return;

    if (info.type === PointerEventTypes.POINTERMOVE) {
      consumeAltRightDrag(info);
      if ((evt.buttons & 2) === 0) {
        activePointerId = null;
        return;
      }
      zoomCameraWithVerticalDrag(camera, evt.clientY - lastY);
      lastY = evt.clientY;
      return;
    }

    if (info.type === PointerEventTypes.POINTERUP) {
      consumeAltRightDrag(info);
      activePointerId = null;
    }
  }, PointerEventTypes.POINTERDOWN | PointerEventTypes.POINTERMOVE | PointerEventTypes.POINTERUP);

  return () => scene.onPrePointerObservable.remove(observer);
}

function consumeAltRightDrag(info: { skipOnPointerObservable: boolean; event: { preventDefault?: () => void } }): void {
  info.skipOnPointerObservable = true;
  info.event.preventDefault?.();
}

function clampCameraRadius(camera: ArcRotateCamera, radius: number): number {
  let next = Math.max(radius, MIN_RADIUS);
  if (camera.lowerRadiusLimit != null) next = Math.max(next, camera.lowerRadiusLimit);
  if (camera.upperRadiusLimit != null) next = Math.min(next, camera.upperRadiusLimit);
  return next;
}
