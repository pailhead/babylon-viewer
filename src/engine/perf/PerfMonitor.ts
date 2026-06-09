import { SceneInstrumentation } from "@babylonjs/core/Instrumentation/sceneInstrumentation";
import { EngineInstrumentation } from "@babylonjs/core/Instrumentation/engineInstrumentation";
import type { Scene } from "@babylonjs/core/scene";
import type { Engine } from "@babylonjs/core/Engines/engine";
import type { PerfSnapshot } from "../../state/store";

/** Wraps Babylon instrumentation and returns plain perf snapshots. */
export class PerfMonitor {
  private readonly sceneInstr: SceneInstrumentation;
  private readonly engineInstr: EngineInstrumentation;

  constructor(private readonly scene: Scene, private readonly engine: Engine) {
    this.sceneInstr = new SceneInstrumentation(scene);
    this.sceneInstr.captureFrameTime = true;
    this.engineInstr = new EngineInstrumentation(engine);
    // captureGPUFrameTime requires GPU timer query support (not available in NullEngine or all browsers)
    try { this.engineInstr.captureGPUFrameTime = true; } catch { /* unsupported — gpuMs will be 0 */ }
  }

  sample(): PerfSnapshot {
    // gpuFrameTimeCounter may throw on engines without GPU timer query support (e.g. NullEngine).
    // When available, the counter is in nanoseconds.
    let gpuNs = 0;
    try {
      const gpuCounter = this.engineInstr.gpuFrameTimeCounter;
      if (gpuCounter != null) gpuNs = gpuCounter.lastSecAverage;
    } catch { /* unsupported engine — gpuMs stays 0 */ }
    return {
      fps: Math.round(this.engine.getFps()),
      cpuMs: round2(this.sceneInstr.frameTimeCounter.lastSecAverage),
      gpuMs: round2(gpuNs / 1e6),
      drawCalls: this.sceneInstr.drawCallsCounter.current,
      activeMeshes: this.scene.getActiveMeshes().length,
      totalMeshes: this.scene.meshes.length,
    };
  }

  dispose(): void {
    this.sceneInstr.dispose();
    this.engineInstr.dispose();
  }
}

function round2(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}
