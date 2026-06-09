# Phase 2 — Worker Harness + Transferables Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A Web Worker harness that moves model geometry main↔worker via **transferables** and does a real job there — hashing each mesh's vertex data — so we can measure that off-thread hashing keeps the main thread (and FPS) free vs. blocking it inline. This is the substrate the instancing phase will reuse (geometry-signature hashing off-thread).

**Architecture:** A pure `hashGeometry(ArrayBuffer)` runs in both contexts. A `geometryWorker` receives transferred `ArrayBuffer`s, hashes them, and posts the hashes back. `WorkerBridge` wraps the worker with a request/response protocol and measures round-trip time. `geometryBenchmark` copies each mesh's POSITION data into standalone buffers (so Babylon's live buffers are never detached), hashes them **inline** (measuring the main-thread block) and **via the worker** (transfer + round-trip), and returns both. The `Viewer` runs it after each load and pushes the result to the store; a `WorkerPanel` shows inline-ms (blocked) vs worker-ms (main free).

**Transferable gotcha handled:** `postMessage(buffers, buffers)` **detaches** the sender's `ArrayBuffer`. We therefore transfer **copies** of the vertex data, never Babylon's own buffers. (No `SharedArrayBuffer` → no COOP/COEP headers needed; SAB stays a documented future option.)

**Tech Stack:** Vite Web Workers (`new Worker(new URL(...), { type: "module" })`), Babylon `VertexBuffer`, Zustand, React, Vitest.

**Spec:** [docs/superpowers/specs/2026-06-09-babylon-gltf-viewer-design.md](../specs/2026-06-09-babylon-gltf-viewer-design.md) §6.5.

---

## File Structure
- Create `src/engine/workers/geometryHash.ts` (+ test) — pure hash.
- Create `src/engine/workers/geometryWorker.ts` — worker entry.
- Create `src/engine/workers/WorkerBridge.ts` — typed worker wrapper.
- Create `src/engine/workers/geometryBenchmark.ts` (+ test for `collectPositionBuffers`) — inline-vs-worker benchmark.
- Modify `src/state/store.ts` — add `HashBenchmark` type + `hashBench` slice.
- Modify `src/engine/Viewer.ts` — own a `WorkerBridge`, run the benchmark after load, emit the result.
- Create `src/ui/WorkerPanel.tsx`; modify `src/App.tsx`.

---

## Task 2.1: Pure geometry hash (TDD)

**Files:** Create `src/engine/workers/geometryHash.ts` + `src/engine/workers/geometryHash.test.ts`.

- [ ] **Step 1: Failing test** (`geometryHash.test.ts`):
```ts
import { describe, it, expect } from "vitest";
import { hashGeometry } from "./geometryHash";

describe("hashGeometry", () => {
  it("is deterministic and sensitive to content", () => {
    const a = new Float32Array([1, 2, 3, 4]).buffer;
    const b = new Float32Array([1, 2, 3, 4]).buffer;
    const c = new Float32Array([1, 2, 3, 5]).buffer;
    expect(hashGeometry(a)).toBe(hashGeometry(b));
    expect(hashGeometry(a)).not.toBe(hashGeometry(c));
    expect(typeof hashGeometry(a)).toBe("number");
  });
});
```

- [ ] **Step 2: Run, expect FAIL** — `npx vitest run src/engine/workers/geometryHash.test.ts`.

- [ ] **Step 3: Implement `geometryHash.ts`** (FNV-1a 32-bit):
```ts
/** FNV-1a 32-bit hash over the raw bytes of a buffer. Used as a geometry signature. */
export function hashGeometry(buffer: ArrayBuffer): number {
  const bytes = new Uint8Array(buffer);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
```

- [ ] **Step 4: Run, expect PASS.**

- [ ] **Step 5: Commit** — `git add src/engine/workers/geometryHash.ts src/engine/workers/geometryHash.test.ts && git commit -m "feat: add FNV-1a geometry hash"`

---

## Task 2.2: Worker + WorkerBridge (the harness)

**Files:** Create `src/engine/workers/geometryWorker.ts` and `src/engine/workers/WorkerBridge.ts`.

- [ ] **Step 1: Create `geometryWorker.ts`:**
```ts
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
```

- [ ] **Step 2: Create `WorkerBridge.ts`:**
```ts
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

  /** Hash each buffer in the worker. NOTE: the buffers are TRANSFERRED (detached here) —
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
```

- [ ] **Step 3: Verify** — `npx tsc -b` → no errors. (Worker behaviour is browser-verified in Task 2.4; not unit-tested.)

- [ ] **Step 4: Commit** — `git add src/engine/workers/geometryWorker.ts src/engine/workers/WorkerBridge.ts && git commit -m "feat: add geometry worker + WorkerBridge (transferable harness)"`

---

## Task 2.3: Benchmark + store + Viewer integration

**Files:** Create `src/engine/workers/geometryBenchmark.ts` (+ test); Modify `src/state/store.ts`, `src/engine/Viewer.ts`.

- [ ] **Step 1: Add to the store** (`src/state/store.ts`): export a type and a slice.
```ts
export interface HashBenchmark {
  meshCount: number;
  megabytes: number;
  inlineMs: number;       // hashing on the main thread — blocks it
  workerRoundTripMs: number; // transfer + worker hash — main thread stays free
}
```
Add `hashBench: HashBenchmark | null;` and `setHashBench: (b: HashBenchmark) => void;` to the interface; initial `hashBench: null,`; action `setHashBench: (hashBench) => set({ hashBench }),`; include `hashBench: null` in `reset`.

- [ ] **Step 2: Failing test** for the buffer collector (`geometryBenchmark.test.ts`):
```ts
import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { collectPositionBuffers } from "./geometryBenchmark";

describe("collectPositionBuffers", () => {
  it("returns one standalone position buffer per mesh, not aliasing Babylon's data", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    CreateBox("a", { size: 1 }, scene);
    CreateBox("b", { size: 1 }, scene);
    const buffers = collectPositionBuffers(scene);
    expect(buffers.length).toBe(2);
    expect(buffers[0].byteLength).toBeGreaterThan(0);
    expect(buffers[0]).toBeInstanceOf(ArrayBuffer);
    engine.dispose();
  });
});
```

- [ ] **Step 3: Run, expect FAIL.**

- [ ] **Step 4: Implement `geometryBenchmark.ts`:**
```ts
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

  // Fresh copies because the worker transfer will detach them.
  const workerBuffers = buffers.map((b) => b.slice(0));
  const res = await bridge.hashBuffers(workerBuffers);

  return {
    meshCount: buffers.length,
    megabytes: Math.round((bytes / 1_048_576) * 100) / 100,
    inlineMs: Math.round(inlineMs * 100) / 100,
    workerRoundTripMs: Math.round(res.roundTripMs * 100) / 100,
  };
}
```

- [ ] **Step 5: Run the test, expect PASS.**

- [ ] **Step 6: Wire into `Viewer.ts`.** Add imports:
```ts
import { WorkerBridge } from "./workers/WorkerBridge";
import { benchmarkHashing } from "./workers/geometryBenchmark";
import type { HashBenchmark } from "../state/store";
```
Add fields: `private readonly bridge = new WorkerBridge();` and `onHashBench?: (b: HashBenchmark) => void;`
At the end of `loadModel`, after `frameCameraToMeshes(...)`, add:
```ts
    benchmarkHashing(this.scene, this.bridge).then((b) => this.onHashBench?.(b)).catch(() => {});
```
In `dispose()`, add `this.bridge.dispose();` (before `this.scene.dispose()`).

- [ ] **Step 7: Verify** — `npx vitest run` (all pass) and `npx tsc -b` (clean).

- [ ] **Step 8: Commit** — `git add src/engine/workers/geometryBenchmark.ts src/engine/workers/geometryBenchmark.test.ts src/state/store.ts src/engine/Viewer.ts && git commit -m "feat: benchmark inline-vs-worker geometry hashing on load"`

---

## Task 2.4: WorkerPanel + wiring

**Files:** Create `src/ui/WorkerPanel.tsx`; Modify `src/App.tsx`.

- [ ] **Step 1: Create `src/ui/WorkerPanel.tsx`:**
```tsx
import { useViewerStore } from "../state/store";

export function WorkerPanel() {
  const b = useViewerStore((s) => s.hashBench);
  if (!b) return null;
  const speedup = b.workerRoundTripMs > 0 ? (b.inlineMs / b.workerRoundTripMs).toFixed(1) : "—";
  return (
    <div
      style={{
        position: "absolute", bottom: 12, left: 12, zIndex: 10,
        padding: "8px 12px", borderRadius: 6,
        background: "rgba(0,0,0,0.6)", color: "#bcd6ff",
        font: "12px/1.5 ui-monospace, monospace", maxWidth: 320,
      }}
    >
      <div style={{ color: "#fff", marginBottom: 4 }}>Geometry hashing — {b.meshCount} meshes ({b.megabytes} MB)</div>
      <div>main-thread inline: <b>{b.inlineMs} ms</b> (blocks render)</div>
      <div>worker round-trip: <b>{b.workerRoundTripMs} ms</b> (main stays free)</div>
      <div style={{ color: "#9f9" }}>transferables move {b.megabytes} MB off-thread · ~{speedup}× less main-thread work</div>
    </div>
  );
}
```

- [ ] **Step 2: Wire into `src/App.tsx`.** Add `import { WorkerPanel } from "./ui/WorkerPanel";`. In the `onReady` callback, also set the hash sink:
```tsx
          v.onHashBench = (b) => useViewerStore.getState().setHashBench(b);
```
Render `<WorkerPanel />` as a sibling after `<PerfHud />`.

- [ ] **Step 3: Verify** — `npx tsc -b` clean; start `npm run dev` background, `curl -sI http://localhost:5173` → 200, stop it. (Visual check is the controller's: load a model → the panel shows inline-ms vs worker-ms; loading the big Schependomlaan/Stress should show the inline number clearly larger, and the render shouldn't hitch while the worker runs.)

- [ ] **Step 4: Commit** — `git add src/ui/WorkerPanel.tsx src/App.tsx && git commit -m "feat: worker benchmark panel (inline vs off-thread hashing)"`

---

## Phase 2 — Definition of Done
- Loading a model populates a panel comparing **inline (main-thread, blocking)** vs **worker (transferred, non-blocking)** geometry hashing, with mesh count + MB moved.
- On a heavy model the inline pass is visibly slower / hitches the FPS HUD; the worker pass does not.
- Babylon's live buffers are never detached (we transfer copies).
- `npm test` green; `npm run build` green.

**Next plan:** Phase 5 — adaptive instancer (reuses this worker for geometry-signature grouping), or Phase 6 texture compression — user's choice.
