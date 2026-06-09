export interface HashResult { hashes: number[]; workerMs: number; roundTripMs: number; }

/** Wraps the geometry worker. Transfers buffers (zero-copy) and measures round-trip. */
export class WorkerBridge {
  private readonly worker: Worker;
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (r: HashResult) => void; t0: number }>();

  constructor() {
    this.worker = new Worker(new URL("./geometryWorker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<{ id: number; hashes: number[]; workerMs: number }>) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      this.pending.delete(e.data.id);
      p.resolve({ hashes: e.data.hashes, workerMs: e.data.workerMs, roundTripMs: performance.now() - p.t0 });
    };
  }

  /** Hash each buffer in the worker. NOTE: buffers are TRANSFERRED (detached here) —
   *  pass throwaway copies, never Babylon's live vertex buffers. */
  hashBuffers(buffers: ArrayBuffer[]): Promise<HashResult> {
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.pending.set(id, { resolve, t0: performance.now() });
      this.worker.postMessage({ id, buffers }, buffers);
    });
  }

  dispose(): void {
    this.worker.terminate();
  }
}
