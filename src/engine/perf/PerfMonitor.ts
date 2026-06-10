import { SceneInstrumentation } from "@babylonjs/core/Instrumentation/sceneInstrumentation";
import type { Scene } from "@babylonjs/core/scene";
import type { Engine } from "@babylonjs/core/Engines/engine";
import type { PerfSnapshot } from "../../state/store";

/** Wraps Babylon instrumentation and returns plain perf snapshots. */
export class PerfMonitor {
  private readonly sceneInstr: SceneInstrumentation;

  constructor(private readonly scene: Scene, private readonly engine: Engine) {
    this.sceneInstr = new SceneInstrumentation(scene);
    this.sceneInstr.captureFrameTime = true;
  }

  sample(): PerfSnapshot {
    return {
      fps: Math.round(this.engine.getFps()),
      cpuMs: round2(this.sceneInstr.frameTimeCounter.lastSecAverage),
      drawCalls: this.sceneInstr.drawCallsCounter.current,
      activeMeshes: this.scene.getActiveMeshes().length,
      totalMeshes: this.scene.meshes.length,
    };
  }

  dispose(): void {
    this.sceneInstr.dispose();
  }
}

function round2(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}
