import "@babylonjs/loaders/glTF"; // registers the glTF/glb loader plugin (side-effect import)
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { Scene } from "@babylonjs/core/scene";
import type { AssetContainer } from "@babylonjs/core/assetContainer";

export interface LoadOptions {
  /** Force the loader plugin when the URL has no recognizable extension (e.g. data URIs). */
  pluginExtension?: string;
}

/** Load a glTF/glb at `url` into `scene` and add its contents. Throws on parse/IO failure. */
export async function loadModelIntoScene(
  scene: Scene,
  url: string,
  options: LoadOptions = {}
): Promise<AssetContainer> {
  const container = await LoadAssetContainerAsync(url, scene, options);
  container.addAllToScene();
  return container;
}
