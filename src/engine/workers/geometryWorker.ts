/// <reference lib="webworker" />
import { hashGeometry } from "./geometryHash";

interface HashRequest { id: number; buffers: ArrayBuffer[]; }
interface HashResponse { id: number; hashes: number[]; workerMs: number; }

self.onmessage = (e: MessageEvent<HashRequest>) => {
  const t0 = performance.now();
  const hashes = e.data.buffers.map(hashGeometry);
  const res: HashResponse = { id: e.data.id, hashes, workerMs: performance.now() - t0 };
  (self as DedicatedWorkerGlobalScope).postMessage(res);
};
