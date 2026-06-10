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
    this.sceneInstr.captureActiveMeshesEvaluationTime = true; // frustum cull + world-matrix sync
    this.sceneInstr.captureRenderTime = true; // draw-call submission
  }

  sample(): PerfSnapshot {
    return {
      fps: Math.round(this.engine.getFps()),
      cpuMs: round2(this.sceneInstr.frameTimeCounter.lastSecAverage),
      evalMs: round2(this.sceneInstr.activeMeshesEvaluationTimeCounter.lastSecAverage),
      renderMs: round2(this.sceneInstr.renderTimeCounter.lastSecAverage),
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
