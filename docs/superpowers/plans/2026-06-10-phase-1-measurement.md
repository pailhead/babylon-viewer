# Phase 1 — Measurement Spine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A live performance HUD (FPS, CPU/GPU frame time, draw calls, active-vs-total meshes) fed by a Babylon instrumentation sampler, published to the store on a ~3 Hz throttle. This is the measurement scaffold every later optimization uses to prove its impact.

**Architecture:** A framework-agnostic `PerfMonitor` wraps Babylon's `SceneInstrumentation` + `EngineInstrumentation` and returns a plain `PerfSnapshot`. The `Viewer` samples it on `onAfterRenderObservable` throttled to ~300 ms and pushes each snapshot through a settable `onPerfSample` callback. `App` wires that to `store.setPerf`; a `PerfHud` React component subscribes to `store.perf` (selector, so only it re-renders).

**Tech Stack:** Babylon `SceneInstrumentation` / `EngineInstrumentation`, Zustand, React, Vitest + NullEngine.

**Spec:** [docs/superpowers/specs/2026-06-09-babylon-gltf-viewer-design.md](../specs/2026-06-09-babylon-gltf-viewer-design.md) §6 (measurement), §8.

---

## File Structure
- Modify `src/state/store.ts` — add `PerfSnapshot` type + `perf` slice.
- Create `src/engine/perf/PerfMonitor.ts` (+ test) — instrumentation → snapshot.
- Modify `src/engine/Viewer.ts` — own a `PerfMonitor`, sample throttled, expose `onPerfSample`.
- Create `src/ui/PerfHud.tsx` — overlay reading `store.perf`.
- Modify `src/App.tsx` — wire `onPerfSample` → store; render `PerfHud`.

---

## Task 1.1: Perf snapshot type + store slice

**Files:** Modify `src/state/store.ts`; Test `src/state/store.test.ts`.

- [ ] **Step 1: Add the failing test** (append a new `describe` block to `src/state/store.test.ts`):

```ts
describe("viewer store — perf slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("starts with no perf snapshot and accepts one", () => {
    expect(useViewerStore.getState().perf).toBeNull();
    useViewerStore.getState().setPerf({
      fps: 60, cpuMs: 5, gpuMs: 3, drawCalls: 12, activeMeshes: 10, totalMeshes: 20,
    });
    expect(useViewerStore.getState().perf?.fps).toBe(60);
    expect(useViewerStore.getState().perf?.drawCalls).toBe(12);
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().perf).toBeNull();
  });
});
```

- [ ] **Step 2: Run it, expect FAIL**

Run: `npx vitest run src/state/store.test.ts`
Expected: FAIL — `setPerf` is not a function / `perf` missing.

- [ ] **Step 3: Implement.** In `src/state/store.ts` add the type (above the store) and extend the store:

```ts
export interface PerfSnapshot {
  fps: number;
  cpuMs: number;
  gpuMs: number;
  drawCalls: number;
  activeMeshes: number;
  totalMeshes: number;
}
```

Add `perf` to the `ViewerState` interface and the store body:
- interface: `perf: PerfSnapshot | null;` and `setPerf: (snapshot: PerfSnapshot) => void;`
- initial state: `perf: null,`
- action: `setPerf: (perf) => set({ perf }),`
- in `reset`: include `perf: null` in the reset object.

- [ ] **Step 4: Run it, expect PASS**

Run: `npx vitest run src/state/store.test.ts`
Expected: PASS (all store tests).

- [ ] **Step 5: Commit**

```bash
git add src/state/store.ts src/state/store.test.ts
git commit -m "feat: add perf snapshot slice to the store"
```

---

## Task 1.2: PerfMonitor

**Files:** Create `src/engine/perf/PerfMonitor.ts`; Test `src/engine/perf/PerfMonitor.test.ts`.

- [ ] **Step 1: Write the failing test** (`src/engine/perf/PerfMonitor.test.ts`):

```ts
import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { PerfMonitor } from "./PerfMonitor";

describe("PerfMonitor", () => {
  it("samples a numeric snapshot reflecting the scene mesh count", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    new ArcRotateCamera("c", 0, 1, 10, Vector3.Zero(), scene);
    CreateBox("a", { size: 1 }, scene);
    CreateBox("b", { size: 1 }, scene);
    const monitor = new PerfMonitor(scene, engine);

    scene.render(); // populate instrumentation counters
    const s = monitor.sample();

    expect(s.totalMeshes).toBe(2);
    for (const k of ["fps", "cpuMs", "gpuMs", "drawCalls", "activeMeshes", "totalMeshes"] as const) {
      expect(typeof s[k]).toBe("number");
      expect(Number.isFinite(s[k])).toBe(true);
    }
    monitor.dispose();
    engine.dispose();
  });
});
```

- [ ] **Step 2: Run it, expect FAIL** — Run: `npx vitest run src/engine/perf/PerfMonitor.test.ts` → cannot find module.

- [ ] **Step 3: Implement `src/engine/perf/PerfMonitor.ts`:**

```ts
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
    this.engineInstr.captureGPUFrameTime = true; // no-op without GPU timer queries
  }

  sample(): PerfSnapshot {
    // frameTimeCounter is in milliseconds; gpuFrameTimeCounter is in nanoseconds.
    const gpuNs = this.engineInstr.gpuFrameTimeCounter.lastSecAverage;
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
```

- [ ] **Step 4: Run it, expect PASS** — Run: `npx vitest run src/engine/perf/PerfMonitor.test.ts`.
  (If `frameTimeCounter`/`gpuFrameTimeCounter` property names differ in the installed Babylon 7.x, confirm the exact `PerfCounter` field via the type defs and adjust — keep the snapshot shape identical. Under NullEngine the values may be 0; the test only checks they are finite numbers.)

- [ ] **Step 5: Commit**

```bash
git add src/engine/perf/PerfMonitor.ts src/engine/perf/PerfMonitor.test.ts
git commit -m "feat: add PerfMonitor wrapping Babylon instrumentation"
```

---

## Task 1.3: Viewer integration (throttled sampling)

**Files:** Modify `src/engine/Viewer.ts`.

- [ ] **Step 1: Add the sampler to `Viewer`.** Add imports at the top:

```ts
import { PerfMonitor } from "./perf/PerfMonitor";
import type { PerfSnapshot } from "../state/store";
```

Inside the class, add fields:

```ts
  private readonly perf: PerfMonitor;
  private lastPerfMs = 0;
  /** Set by the app to receive throttled perf snapshots (~3 Hz). */
  onPerfSample?: (snapshot: PerfSnapshot) => void;
```

At the END of the constructor (after the render loop is set up), add:

```ts
    this.perf = new PerfMonitor(this.scene, this.engine);
    this.scene.onAfterRenderObservable.add(() => {
      const now = performance.now();
      if (now - this.lastPerfMs >= 300) {
        this.lastPerfMs = now;
        this.onPerfSample?.(this.perf.sample());
      }
    });
```

In `dispose()`, before `this.scene.dispose()`, add: `this.perf.dispose();`

- [ ] **Step 2: Type-check** — Run: `npx tsc -b`. Expected: no errors. (No new unit test — this is render-loop integration verified in the browser in Task 1.4.)

- [ ] **Step 3: Commit**

```bash
git add src/engine/Viewer.ts
git commit -m "feat: sample PerfMonitor on a 300ms throttle and emit snapshots"
```

---

## Task 1.4: PerfHud component + wiring

**Files:** Create `src/ui/PerfHud.tsx`; Modify `src/App.tsx`.

- [ ] **Step 1: Create `src/ui/PerfHud.tsx`:**

```tsx
import { useViewerStore } from "../state/store";

const row: React.CSSProperties = { display: "flex", justifyContent: "space-between", gap: 16 };

export function PerfHud() {
  const perf = useViewerStore((s) => s.perf); // selector: only re-renders on perf change
  if (!perf) return null;
  return (
    <div
      style={{
        position: "absolute", top: 12, right: 12, zIndex: 10,
        padding: "8px 12px", borderRadius: 6,
        background: "rgba(0,0,0,0.6)", color: "#8fef8f",
        font: "12px/1.6 ui-monospace, monospace", minWidth: 150,
      }}
    >
      <div style={row}><span>FPS</span><b>{perf.fps}</b></div>
      <div style={row}><span>CPU</span><b>{perf.cpuMs} ms</b></div>
      <div style={row}><span>GPU</span><b>{perf.gpuMs} ms</b></div>
      <div style={row}><span>Draw calls</span><b>{perf.drawCalls}</b></div>
      <div style={row}><span>Meshes</span><b>{perf.activeMeshes}/{perf.totalMeshes}</b></div>
    </div>
  );
}
```

- [ ] **Step 2: Wire into `src/App.tsx`.** Add the import `import { PerfHud } from "./ui/PerfHud";` and import the store: `import { useViewerStore } from "./state/store";` (already imported — reuse). In the `onReady` callback set the perf sink, and render `<PerfHud />`:

Change the `ViewportCanvas` usage to:
```tsx
      <ViewportCanvas
        onReady={(v) => {
          viewerRef.current = v;
          v.onPerfSample = (s) => useViewerStore.getState().setPerf(s);
        }}
      />
      <PerfHud />
```
(Place `<PerfHud />` as a sibling after `<ViewportCanvas/>`, inside the root `<div>`.)

- [ ] **Step 3: Type-check + dev smoke** — Run `npx tsc -b` (no errors). Start `npm run dev` in the background, `curl -sI http://localhost:5173` → 200, then stop it. Full visual check is the controller's (HUD shows live FPS/draw-calls that change when switching models and orbiting).

- [ ] **Step 4: Commit**

```bash
git add src/ui/PerfHud.tsx src/App.tsx
git commit -m "feat: add live performance HUD"
```

---

## Phase 1 — Definition of Done
- HUD overlay shows live FPS, CPU/GPU ms, draw calls, active/total meshes, updating ~3×/sec.
- Switching to the Stress grid visibly spikes draw calls / drops FPS vs. FZK — i.e. the HUD measures the very thing instancing will later improve.
- `npm test` green; `npm run build` green.

**Next plan:** Phase 2 — worker harness + transferables (the elevated Web Worker investigation).
