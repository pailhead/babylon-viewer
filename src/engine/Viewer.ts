import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { frameCameraToMeshes } from "./camera";
import { loadModelIntoScene } from "./GltfLoader";

export class Viewer {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: ArcRotateCamera;
  private current: AssetContainer | null = null;
  private readonly onResize = () => this.engine.resize();

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.1, 0.1, 0.12, 1);
    this.camera = new ArcRotateCamera("camera", Math.PI / 3, Math.PI / 3, 10, Vector3.Zero(), this.scene);
    this.camera.attachControl(canvas, true);
    this.camera.wheelDeltaPercentage = 0.01;
    new HemisphericLight("light", new Vector3(0.3, 1, 0.2), this.scene);
    this.engine.runRenderLoop(() => this.scene.render());
    window.addEventListener("resize", this.onResize);
  }

  /** Dispose any previous model, load `url`, frame the camera. */
  async loadModel(url: string): Promise<void> {
    this.current?.dispose();
    this.current = null;
    const container = await loadModelIntoScene(this.scene, url);
    this.current = container;
    frameCameraToMeshes(this.camera, this.scene.meshes);
  }

  dispose(): void {
    window.removeEventListener("resize", this.onResize);
    this.current?.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}
