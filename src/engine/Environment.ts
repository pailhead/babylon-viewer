import "@babylonjs/core/Helpers/sceneHelpers"; // augments Scene with createDefaultSkybox
import type { Scene } from "@babylonjs/core/scene";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CubeTexture } from "@babylonjs/core/Materials/Textures/cubeTexture";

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

  constructor(private readonly scene: Scene) {}

  /** Dispose the previous environment, then load and apply `url` (a Babylon `.env`). */
  async setEnvironment(url: string): Promise<void> {
    this.teardown();
    const texture = CubeTexture.CreateFromPrefilteredData(url, this.scene);
    this.texture = texture;
    // pbr=true, scale=1000, blur=0, setGlobalEnvTexture=true (assigns scene.environmentTexture).
    this.skybox = this.scene.createDefaultSkybox(texture, true, 1000, 0, true);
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
