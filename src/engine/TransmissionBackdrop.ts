import type { Scene } from "@babylonjs/core/scene";
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import type { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";

const BACKDROP_NAME = "transmissionEnvBackdrop";

/** The shape Babylon's KHR_materials_transmission loader extension installs on the scene once a
 *  transmissive material loads. `getOpaqueTarget()` is the offscreen texture glass refracts. */
interface TransmissionScene {
  _transmissionHelper?: { getOpaqueTarget(): RenderTargetTexture | null };
}

function transmissionTarget(scene: Scene): RenderTargetTexture | null {
  return (scene as unknown as TransmissionScene)._transmissionHelper?.getOpaqueTarget?.() ?? null;
}

/** The visible skybox's PBR material (named "hdrSkyBox" by createDefaultSkybox) — the source of
 *  truth for the environment texture, blur (`microSurface`) and intensity the backdrop mirrors. */
function skyboxMaterial(scene: Scene): PBRMaterial | null {
  const sky = scene.meshes.find((m) => m.name === "hdrSkyBox");
  return (sky?.material as PBRMaterial | null) ?? null;
}

/** Opaque sort that renders the backdrop before every other opaque mesh, so the model draws over it. */
function backdropFirst(a: SubMesh, b: SubMesh): number {
  const av = a.getMesh().name === BACKDROP_NAME ? 0 : 1;
  const bv = b.getMesh().name === BACKDROP_NAME ? 0 : 1;
  return av - bv;
}

/**
 * Makes transmissive (glass) materials refract the environment instead of a flat backdrop.
 *
 * Babylon's transmission re-renders the opaque scene into an offscreen target each frame, and glass
 * refracts that target. But the real skybox never draws into it: `createDefaultSkybox` flags the
 * skybox `infiniteDistance` + `ignoreCameraMaxZ`, and those camera-relative/far-plane tricks are
 * applied only in the main render path, never in a render-target pass — so the glass refracts the
 * dark clearColor.
 *
 * The fix is a hand-rolled skybox: an ORDINARY camera-locked box (none of those flags) that the
 * target captures like any other mesh. It:
 *   - rides the camera every frame and never rotates (a world-axis-aligned surround),
 *   - never writes depth and renders first, so real geometry always draws on top of it,
 *   - mirrors the skybox material every frame (texture, blur, intensity), so the refraction matches
 *     the background — blur slider included,
 *   - is visible ONLY while the transmission target renders (the real skybox already fills the main
 *     view, so a main-pass copy would be a wasted full-screen environment draw).
 */
export class TransmissionBackdrop {
  private box: Mesh | null = null;
  private mat: PBRMaterial | null = null;
  private wiredTarget: RenderTargetTexture | null = null;
  private readonly disposers: Array<() => void> = [];

  constructor(
    private readonly scene: Scene,
    private readonly camera: ArcRotateCamera,
  ) {}

  /** Create/refresh the backdrop after a model load. A no-op until a transmissive material has
   *  produced the transmission target; idempotent across loads. */
  refresh(): void {
    const target = transmissionTarget(this.scene);
    if (!target) return;
    if (!this.box) this.createBox();
    this.box!.scaling.setAll((this.camera.radius || 10) * 2); // surround the camera at the current framing
    if (target !== this.wiredTarget) this.wireTarget(target);
  }

  /** True for the backdrop mesh, so callers exclude it from camera framing / freeze like the skybox. */
  isBackdropMesh(mesh: AbstractMesh): boolean {
    return this.box != null && mesh === this.box;
  }

  dispose(): void {
    for (const off of this.disposers) off();
    this.disposers.length = 0;
    this.box?.dispose();
    this.box = null;
    this.mat = null;
    this.wiredTarget = null;
  }

  private createBox(): void {
    const box = MeshBuilder.CreateBox(BACKDROP_NAME, { size: 1 }, this.scene);
    const mat = new PBRMaterial(`${BACKDROP_NAME}Mat`, this.scene);
    mat.disableLighting = true; // emit the reflected environment directly, like the skybox material
    mat.twoSidedLighting = true;
    mat.backFaceCulling = false; // viewed from the inside
    mat.disableDepthWrite = true; // never occlude real geometry
    box.material = mat;
    box.isPickable = false;
    box.isVisible = false; // off by default → never drawn in the main pass (toggled on for the target)
    box.infiniteDistance = false; // explicitly NOT the skybox's special flags
    box.ignoreCameraMaxZ = false;
    box.renderingGroupId = 0;
    box.metadata = { ...((box.metadata as Record<string, unknown> | null) ?? {}), cameraBackdrop: true };
    this.box = box;
    this.mat = mat;
    this.syncFromSkybox();

    const follow = this.scene.onBeforeRenderObservable.add(() => {
      box.position.copyFrom(this.camera.position);
      this.syncFromSkybox();
    });
    this.disposers.push(() => this.scene.onBeforeRenderObservable.remove(follow));
  }

  private wireTarget(target: RenderTargetTexture): void {
    target.setRenderingOrder(0, backdropFirst); // render the backdrop first within the target
    target.samples = 1; // drop the loader's default 4x MSAA — wasted on a refraction sample that gets blurred
    const on = target.onBeforeBindObservable.add(() => {
      if (this.box) this.box.isVisible = true;
    });
    const off = target.onAfterUnbindObservable.add(() => {
      if (this.box) this.box.isVisible = false;
    });
    this.disposers.push(() => target.onBeforeBindObservable.remove(on));
    this.disposers.push(() => target.onAfterUnbindObservable.remove(off));
    this.wiredTarget = target;
  }

  /** Copy the skybox's texture, blur and intensity so the refraction matches the background; cheap
   *  to run each frame (Babylon's property setters early-out when the value is unchanged). */
  private syncFromSkybox(): void {
    const sky = skyboxMaterial(this.scene);
    if (!sky || !this.mat) return;
    this.mat.reflectionTexture = sky.reflectionTexture;
    this.mat.microSurface = sky.microSurface;
    this.mat.environmentIntensity = sky.environmentIntensity;
  }
}
