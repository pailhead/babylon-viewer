import "@babylonjs/core/Helpers/sceneHelpers"; // augments Scene with createDefaultSkybox
import type { Scene } from "@babylonjs/core/scene";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { CubeTexture } from "@babylonjs/core/Materials/Textures/cubeTexture";
import {
  DEFAULT_ENVIRONMENT_BLUR,
  DEFAULT_ENVIRONMENT_INTENSITY,
  MAX_EFFECTIVE_ENVIRONMENT_BLUR,
} from "../viewerDefaults";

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
  private pendingTexture: CubeTexture | null = null;
  private skybox: Mesh | null = null;
  private skyboxReflectionTexture: BaseTexture | null = null;
  private skyboxVisible = true;
  private blur = DEFAULT_ENVIRONMENT_BLUR;
  private intensity = DEFAULT_ENVIRONMENT_INTENSITY;
  /** Bumped on every (re)load and on teardown. A load whose token no longer matches
   *  the current one has been superseded or canceled and must not be wired in. */
  private loadToken = 0;
  /** Resolver for the in-flight load's wait, so teardown() can unblock a pending
   *  setEnvironment after disposing its texture instead of leaving it hung forever. */
  private cancelLoad: (() => void) | null = null;

  constructor(private readonly scene: Scene) {}

  /**
   * Load and apply `url` (a Babylon `.env`), keeping the previous environment
   * active until the replacement has fully loaded.
   *
   * The load is cancelable: if the controller is disposed, or a newer `setEnvironment`
   * supersedes this one, while the `.env` is still loading, this load is dropped.
   * That keeps a late load from uploading into a torn-down engine (the React
   * StrictMode mount→dispose→mount race that produced "texParameter: no texture bound
   * to target") or stomping a newer env.
   */
  async setEnvironment(url: string): Promise<void> {
    this.cancelPendingLoad();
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
        this.pendingTexture = texture;
      });
    } catch (e) {
      if (token === this.loadToken) {
        this.cancelLoad = null;
        this.pendingTexture?.dispose();
        this.pendingTexture = null;
      }
      throw e;
    }

    // Superseded or disposed while loading: cancelPendingLoad() already disposed it.
    if (token !== this.loadToken) return;

    this.cancelLoad = null;
    this.pendingTexture = null;

    const previousTexture = this.texture;

    if (this.updateExistingSkybox(texture)) {
      this.texture = texture;
      this.skybox?.setEnabled(this.skyboxVisible);
      this.setBlur(this.blur); // re-apply any blur set before this (re)load
      this.setIntensity(this.intensity); // re-apply any intensity set before this (re)load
      this.disposeTexture(previousTexture);
      return;
    }

    const previousSkybox = this.skybox;
    const nextSkybox = this.createSkybox(texture);
    this.texture = texture;
    this.skybox = nextSkybox;
    // Clicks should fall through the backdrop to the model behind it.
    if (this.skybox) this.skybox.isPickable = false;
    this.skybox?.setEnabled(this.skyboxVisible);
    this.setBlur(this.blur); // re-apply any blur set before this (re)load
    this.setIntensity(this.intensity); // re-apply any intensity set before this (re)load
    this.disposeEnvironment(previousTexture, previousSkybox);
  }

  /** Blur the visible skybox backdrop (0 = sharp, 1 = fully blurred) by sampling coarser
   *  mips of the prefiltered `.env` via the skybox material's microSurface. IBL is untouched. */
  setBlur(amount: number): void {
    this.blur = Math.min(Math.max(amount, 0), 1);
    const mat = this.skybox?.material as PBRMaterial | null | undefined;
    if (mat) mat.microSurface = 1 - this.effectiveBlur();
  }

  /** Scale the visible skybox plus scene IBL/reflections (0 = off, 1 = default, 2 = double). */
  setIntensity(amount: number): void {
    this.intensity = Math.min(Math.max(amount, 0), 2);
    this.scene.environmentIntensity = this.intensity;
    this.scene.iblIntensity = this.intensity;
    const mat = this.skybox?.material as PBRMaterial | null | undefined;
    if (mat) mat.environmentIntensity = this.intensity;
  }

  /** Show/hide the visible skybox backdrop without touching IBL: `scene.environmentTexture`
   *  stays assigned, so PBR lighting/reflections persist even when the skybox is hidden. */
  setSkyboxVisible(visible: boolean): void {
    this.skyboxVisible = visible;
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
    this.cancelPendingLoad();
    this.disposeEnvironment(this.texture, this.skybox);
    this.texture = null;
    this.skybox = null;
    this.skyboxReflectionTexture = null;
  }

  private cancelPendingLoad(): void {
    this.cancelLoad?.();
    this.cancelLoad = null;
    this.pendingTexture?.dispose();
    this.pendingTexture = null;
  }

  private disposeEnvironment(texture: CubeTexture | null, skybox: Mesh | null): void {
    // dispose(doNotRecurse=false, disposeMaterialAndTextures=true) frees the skybox's
    // cloned SKYBOX_MODE material + its texture.
    skybox?.dispose(false, true);
    if (skybox === this.skybox) {
      this.skyboxReflectionTexture = null;
    }
    this.disposeTexture(texture);
  }

  private disposeTexture(texture: CubeTexture | null): void {
    if (this.scene.environmentTexture === texture) {
      this.scene.environmentTexture = null;
    }
    texture?.dispose();
  }

  private createSkybox(texture: CubeTexture): Mesh | null {
    // pbr=true, scale=1000, setGlobalEnvTexture=true (assigns scene.environmentTexture).
    const skybox = this.scene.createDefaultSkybox(texture, true, 1000, this.effectiveBlur(), true);
    this.skyboxReflectionTexture = this.getSkyboxReflectionTexture(skybox);
    return skybox;
  }

  private updateExistingSkybox(texture: CubeTexture): boolean {
    const mat = this.skybox?.material as PBRMaterial | null | undefined;
    if (!mat) return false;

    const nextReflectionTexture = texture.clone();
    if (!nextReflectionTexture) return false;

    const previousReflectionTexture = this.skyboxReflectionTexture ?? mat.reflectionTexture;
    nextReflectionTexture.coordinatesMode = Texture.SKYBOX_MODE;
    mat.reflectionTexture = nextReflectionTexture;
    this.skyboxReflectionTexture = nextReflectionTexture;
    this.scene.environmentTexture = texture;
    if (previousReflectionTexture !== nextReflectionTexture) {
      previousReflectionTexture?.dispose();
    }
    return true;
  }

  private getSkyboxReflectionTexture(skybox: Mesh | null): BaseTexture | null {
    const mat = skybox?.material as PBRMaterial | null | undefined;
    return mat?.reflectionTexture ?? null;
  }

  private effectiveBlur(): number {
    return this.blur * MAX_EFFECTIVE_ENVIRONMENT_BLUR;
  }
}
