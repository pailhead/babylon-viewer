import "@babylonjs/core/Helpers/sceneHelpers"; // augments Scene with createDefaultSkybox
import type { Scene } from "@babylonjs/core/scene";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { CubeTexture } from "@babylonjs/core/Materials/Textures/cubeTexture";
import { DEFAULT_ENVIRONMENT_BLUR } from "../viewerDefaults";

/**
 * Owns the scene's cubemap environment: a prefiltered `.env` CubeTexture driving
 * image-based lighting (`scene.environmentTexture`, ~ three.js `scene.environment`)
 * plus a skybox mesh for the visible background (~ three.js `scene.background`).
 *
 * The skybox is created via `scene.createDefaultSkybox`, which sets `infiniteDistance`
 * and `ignoreCameraMaxZ` on the mesh — so it is never clipped by the per-model far
 * plane that `frameCameraToMeshes` configures.
 */
export class EnvironmentController {
  private texture: CubeTexture | null = null;
  private skybox: Mesh | null = null;
  private blur = DEFAULT_ENVIRONMENT_BLUR;

  constructor(private readonly scene: Scene) {}

  /** Dispose the previous environment, then load and apply `url` (a Babylon `.env`). */
  async setEnvironment(url: string): Promise<void> {
    this.teardown();
    const texture = CubeTexture.CreateFromPrefilteredData(url, this.scene);
    this.texture = texture;
    // pbr=true, scale=1000, setGlobalEnvTexture=true (assigns scene.environmentTexture).
    this.skybox = this.scene.createDefaultSkybox(texture, true, 1000, this.blur, true);
    // Clicks should fall through the backdrop to the model behind it.
    if (this.skybox) this.skybox.isPickable = false;
    this.setBlur(this.blur); // re-apply any blur set before this (re)load
  }

  /** Blur the visible skybox backdrop (0 = sharp, 1 = fully blurred) by sampling coarser
   *  mips of the prefiltered `.env` via the skybox material's microSurface. IBL is untouched. */
  setBlur(amount: number): void {
    this.blur = Math.min(Math.max(amount, 0), 1);
    const mat = this.skybox?.material as PBRMaterial | null | undefined;
    if (mat) mat.microSurface = 1 - this.blur;
  }

  /** Show/hide the visible skybox backdrop without touching IBL: `scene.environmentTexture`
   *  stays assigned, so PBR lighting/reflections persist even when the skybox is hidden. */
  setSkyboxVisible(visible: boolean): void {
    this.skybox?.setEnabled(visible);
  }

  /** True for the skybox mesh, so callers can exclude it from mesh-iterating routines
   *  (camera framing, world-matrix freeze) where the scale-1000 backdrop would interfere. */
  isEnvironmentMesh(mesh: AbstractMesh): boolean {
    return mesh === this.skybox;
  }

  dispose(): void {
    this.teardown();
  }

  private teardown(): void {
    // dispose(doNotRecurse=false, disposeMaterialAndTextures=true) frees the skybox's
    // cloned SKYBOX_MODE material + its texture.
    this.skybox?.dispose(false, true);
    this.skybox = null;
    if (this.scene.environmentTexture === this.texture) {
      this.scene.environmentTexture = null;
    }
    this.texture?.dispose();
    this.texture = null;
  }
}
