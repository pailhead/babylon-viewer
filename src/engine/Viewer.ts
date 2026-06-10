import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { frameCameraToMeshes } from "./camera";
import { loadModelIntoScene } from "./GltfLoader";
import { PerfMonitor } from "./perf/PerfMonitor";
import type { PerfSnapshot, HashBenchmark } from "../state/store";
import { WorkerBridge } from "./workers/WorkerBridge";
import { benchmarkHashing } from "./workers/geometryBenchmark";

export class Viewer {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: ArcRotateCamera;
  private current: AssetContainer | null = null;
  private readonly onResize = () => this.engine.resize();
  private readonly perf: PerfMonitor;
  private readonly bridge = new WorkerBridge();
  private lastPerfMs = 0;
  /** Set by the app to receive throttled perf snapshots (~3 Hz). */
  onPerfSample?: (snapshot: PerfSnapshot) => void;
  onHashBench?: (b: HashBenchmark) => void;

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
    this.perf = new PerfMonitor(this.scene, this.engine);
    this.scene.onAfterRenderObservable.add(() => {
      const now = performance.now();
      if (now - this.lastPerfMs >= 300) {
        this.lastPerfMs = now;
        this.onPerfSample?.(this.perf.sample());
      }
    });
  }

  /** Dispose any previous model, load `url`, frame the camera. */
  async loadModel(url: string): Promise<void> {
    this.current?.dispose();
    this.current = null;
    const container = await loadModelIntoScene(this.scene, url);
    this.current = container;
    frameCameraToMeshes(this.camera, this.scene.meshes);
    benchmarkHashing(this.scene, this.bridge).then((b) => this.onHashBench?.(b)).catch((e) => console.error("[hashBench]", e));
  }

  dispose(): void {
    window.removeEventListener("resize", this.onResize);
    this.current?.dispose();
    this.perf.dispose();
    this.bridge.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}
