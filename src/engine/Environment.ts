import "@babylonjs/core/Helpers/sceneHelpers"; // augments Scene with createDefaultSkybox
import type { Scene } from "@babylonjs/core/scene";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { CubeTexture } from "@babylonjs/core/Materials/Textures/cubeTexture";
import { DEFAULT_ENVIRONMENT_BLUR, MAX_EFFECTIVE_ENVIRONMENT_BLUR } from "../viewerDefaults";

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
  /** Bumped on every (re)load and on teardown. A load whose token no longer matches
   *  the current one has been superseded or canceled and must not be wired in. */
  private loadToken = 0;
  /** Resolver for the in-flight load's wait, so teardown() can unblock a pending
   *  setEnvironment after disposing its texture instead of leaving it hung forever. */
  private cancelLoad: (() => void) | null = null;

  constructor(private readonly scene: Scene) {}

  /**
   * Dispose the previous environment, then load and apply `url` (a Babylon `.env`).
   *
   * The load is cancelable: if the controller is disposed, or a newer `setEnvironment`
   * supersedes this one, while the `.env` is still loading, this load is dropped — its
   * half-loaded texture is disposed and never attached. That keeps a late load from
   * uploading into a torn-down engine (the React StrictMode mount→dispose→mount race
   * that produced "texParameter: no texture bound to target") or stomping a newer env.
   */
  async setEnvironment(url: string): Promise<void> {
    this.teardown();
    const token = ++this.loadToken;

    let texture!: CubeTexture;
    try {
      await new Promise<void>((resolve, reject) => {
        this.cancelLoad = resolve; // teardown() calls this to unblock us, then disposes the texture
        // Same args as CubeTexture.CreateFromPrefilteredData (prefiltered=true,
        // createPolynomials=true — keeps the IBL diffuse spherical harmonics), but
        // with onLoad/onError so we can await the fetch + GL upload and cancel it.
        texture = new CubeTexture(
          url, this.scene, null, false, null,
          () => resolve(),
          (message, exception) => reject(exception ?? new Error(message ?? "environment load failed")),
          undefined, true, null, true,
        );
        this.texture = texture;
      });
    } catch (e) {
      if (token === this.loadToken) this.teardown(); // failed load is still the current one
      throw e;
    }

    // Superseded or disposed while loading: teardown() already disposed the texture.
    if (token !== this.loadToken) return;

    // pbr=true, scale=1000, setGlobalEnvTexture=true (assigns scene.environmentTexture).
    this.skybox = this.scene.createDefaultSkybox(texture, true, 1000, this.effectiveBlur(), true);
    // Clicks should fall through the backdrop to the model behind it.
    if (this.skybox) this.skybox.isPickable = false;
    this.setBlur(this.blur); // re-apply any blur set before this (re)load
  }

  /** Blur the visible skybox backdrop (0 = sharp, 1 = fully blurred) by sampling coarser
   *  mips of the prefiltered `.env` via the skybox material's microSurface. IBL is untouched. */
  setBlur(amount: number): void {
    this.blur = Math.min(Math.max(amount, 0), 1);
    const mat = this.skybox?.material as PBRMaterial | null | undefined;
    if (mat) mat.microSurface = 1 - this.effectiveBlur();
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
    // Invalidate any in-flight load (so it won't be wired in) and unblock its wait
    // before we dispose the texture out from under it.
    this.loadToken++;
    this.cancelLoad?.();
    this.cancelLoad = null;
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

  private effectiveBlur(): number {
    return this.blur * MAX_EFFECTIVE_ENVIRONMENT_BLUR;
  }
}
