import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Scene } from "@babylonjs/core/scene";
import { hashGeometry } from "./geometryHash";
import type { WorkerBridge } from "./WorkerBridge";
import type { HashBenchmark } from "../../state/store";

/** Copy each mesh's POSITION data into standalone ArrayBuffers (safe to transfer/detach). */
export function collectPositionBuffers(scene: Scene): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  for (const m of scene.meshes) {
    const pos = m.getVerticesData(VertexBuffer.PositionKind);
    if (pos && pos.length) out.push(new Float32Array(pos).buffer); // copy, not a view
  }
  return out;
}

/** Hash all mesh geometry inline (blocks main) vs in the worker (main free), and compare. */
export async function benchmarkHashing(scene: Scene, bridge: WorkerBridge): Promise<HashBenchmark> {
  const buffers = collectPositionBuffers(scene);
  const bytes = buffers.reduce((s, b) => s + b.byteLength, 0);

  const t0 = performance.now();
  for (const b of buffers) hashGeometry(b);
  const inlineMs = performance.now() - t0;

  const workerBuffers = buffers.map((b) => b.slice(0)); // fresh copies; transfer detaches them
  const res = await bridge.hashBuffers(workerBuffers);

  return {
    meshCount: buffers.length,
    megabytes: Math.round((bytes / 1_048_576) * 100) / 100,
    inlineMs: Math.round(inlineMs * 100) / 100,
    workerRoundTripMs: Math.round(res.roundTripMs * 100) / 100,
  };
}
