import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { frameCameraToMeshes } from "./camera";
import { loadModelIntoScene } from "./GltfLoader";
import { PerfMonitor } from "./perf/PerfMonitor";
import type { PerfSnapshot, HashBenchmark } from "../state/store";
import { WorkerBridge } from "./workers/WorkerBridge";
import { benchmarkHashing } from "./workers/geometryBenchmark";
import { instanceableMeshes } from "./optimize/signature";
import { InstancingPass } from "./optimize/InstancingPass";
import type { InstancingStats } from "../state/store";

export class Viewer {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: ArcRotateCamera;
  private current: AssetContainer | null = null;
  private readonly onResize = () => this.engine.resize();
  private readonly perf: PerfMonitor;
  private readonly bridge = new WorkerBridge();
  private readonly instancingPass = new InstancingPass();
  private lastPerfMs = 0;
  /** Set by the app to receive throttled perf snapshots (~3 Hz). */
  onPerfSample?: (snapshot: PerfSnapshot) => void;
  onHashBench?: (b: HashBenchmark) => void;
  onInstancingStats?: (s: InstancingStats | null) => void;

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
    this.instancingPass.revert();
    this.current?.dispose();
    this.current = null;
    const container = await loadModelIntoScene(this.scene, url);
    this.current = container;
    frameCameraToMeshes(this.camera, this.scene.meshes);
    benchmarkHashing(this.scene, this.bridge).then((b) => this.onHashBench?.(b)).catch((e) => console.error("[hashBench]", e));
  }

  /** Toggle geometry instancing. Hashes mesh geometry in the worker, then collapses groups. */
  async setInstancing(on: boolean): Promise<void> {
    if (on && !this.instancingPass.applied) {
      const meshes = instanceableMeshes(this.scene);
      const buffers = meshes.map((m) => new Float32Array(m.getVerticesData(VertexBuffer.PositionKind)!).buffer);
      const { hashes } = await this.bridge.hashBuffers(buffers);
      const stats = this.instancingPass.apply(meshes, hashes);
      this.onInstancingStats?.(stats);
    } else if (!on && this.instancingPass.applied) {
      this.instancingPass.revert();
      this.onInstancingStats?.(null);
    }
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
