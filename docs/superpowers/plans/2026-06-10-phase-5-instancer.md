# Phase 5 — Adaptive Instancer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A toggleable optimization pass that hashes each mesh's geometry (via the Phase 2 worker), groups geometrically-identical meshes that share a material, and collapses each group into one source `Mesh` + `InstancedMesh` copies (hardware-batched into a single draw call). Toggling it on should visibly **drop the HUD's draw-call count** (and raise FPS) on a repetitive model like Schependomlaan, and be cleanly reversible.

**Architecture:** Pure helpers — `instanceableMeshes(scene)` (filters to plain, enabled, non-instanced `Mesh`es with geometry) and `groupMeshesBySignature(meshes, hashes)` (groups by `geometryHash:materialId`). An `InstancingPass` applies/reverts: for each group ≥2 it keeps `group[0]` as the source and turns the rest into `source.createInstance(...)` placed at each original's world transform, disabling the originals. The `Viewer` orchestrates: collect position buffers → hash them in the worker → `pass.apply`; the toggle reverts. A store slice + a toggle button drive it; the existing perf HUD shows the draw-call delta.

**Why InstancedMesh (not thin instances) for the core:** instances stay individually pickable (needed for the later editing phase) and the transform handling is straightforward. Thin-instance escalation for very large groups is a documented follow-up.

**Tech Stack:** Babylon `Mesh.createInstance`, `Matrix.decompose`, the Phase 2 `WorkerBridge`, Zustand, React, Vitest + NullEngine.

**Spec:** [docs/superpowers/specs/2026-06-09-babylon-gltf-viewer-design.md](../specs/2026-06-09-babylon-gltf-viewer-design.md) §6.1.

---

## File Structure
- Modify `src/state/store.ts` — `InstancingStats` type + `instancing` / `instancingStats` slice.
- Create `src/engine/optimize/signature.ts` (+ test) — `instanceableMeshes`, `groupMeshesBySignature`.
- Create `src/engine/optimize/InstancingPass.ts` (+ test) — apply/revert.
- Modify `src/engine/Viewer.ts` — `setInstancing(on)` using the worker + the pass.
- Create `src/ui/InstancingToggle.tsx`; modify `src/App.tsx`.

---

## Task 5.1: Store instancing slice (TDD)

**Files:** Modify `src/state/store.ts`, `src/state/store.test.ts`.

- [ ] **Step 1: Failing test** — append to `src/state/store.test.ts`:
```ts
describe("viewer store — instancing slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("toggles instancing and records stats; reset clears them", () => {
    expect(useViewerStore.getState().instancing).toBe(false);
    useViewerStore.getState().setInstancing(true);
    expect(useViewerStore.getState().instancing).toBe(true);
    useViewerStore.getState().setInstancingStats({ groupsInstanced: 3, instancesCreated: 120 });
    expect(useViewerStore.getState().instancingStats?.instancesCreated).toBe(120);
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().instancing).toBe(false);
    expect(useViewerStore.getState().instancingStats).toBeNull();
  });
});
```

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement.** In `src/state/store.ts` add:
```ts
export interface InstancingStats {
  groupsInstanced: number;
  instancesCreated: number;
}
```
Extend the store interface with `instancing: boolean;`, `instancingStats: InstancingStats | null;`, `setInstancing: (on: boolean) => void;`, `setInstancingStats: (s: InstancingStats | null) => void;`. Initial state `instancing: false,` and `instancingStats: null,`. Actions `setInstancing: (instancing) => set({ instancing }),` and `setInstancingStats: (instancingStats) => set({ instancingStats }),`. In `reset`, include `instancing: false, instancingStats: null`.

- [ ] **Step 4: Run, expect PASS.**

- [ ] **Step 5: Commit** — `git add src/state/store.ts src/state/store.test.ts && git commit -m "feat: add instancing slice to the store"`

---

## Task 5.2: Signature grouping (TDD)

**Files:** Create `src/engine/optimize/signature.ts` + `signature.test.ts`.

- [ ] **Step 1: Failing test** (`src/engine/optimize/signature.test.ts`):
```ts
import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { instanceableMeshes, groupMeshesBySignature } from "./signature";

describe("signature grouping", () => {
  it("lists instanceable meshes and groups by hash+material", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const a = CreateBox("a", { size: 1 }, scene);
    const b = CreateBox("b", { size: 1 }, scene);
    const c = CreateBox("c", { size: 1 }, scene);
    const meshes = instanceableMeshes(scene);
    expect(meshes.length).toBe(3);

    // a,b share a hash (same geometry); c is different
    const groups = groupMeshesBySignature(meshes, [10, 10, 20]);
    const sizes = groups.map((g) => g.length).sort();
    expect(sizes).toEqual([1, 2]);
    void a; void b; void c;
    engine.dispose();
  });
});
```

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement `src/engine/optimize/signature.ts`:**
```ts
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";

/** Plain, enabled, non-instanced meshes that carry geometry — candidates for instancing. */
export function instanceableMeshes(scene: Scene): Mesh[] {
  return scene.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh && m.isEnabled() && m.getTotalVertices() > 0 && m.thinInstanceCount === 0
  );
}

/** Group meshes by `${geometryHash}:${materialId}`. `hashes[i]` corresponds to `meshes[i]`. */
export function groupMeshesBySignature(meshes: Mesh[], hashes: number[]): Mesh[][] {
  const groups = new Map<string, Mesh[]>();
  meshes.forEach((m, i) => {
    const sig = `${hashes[i]}:${m.material?.uniqueId ?? -1}`;
    let g = groups.get(sig);
    if (!g) { g = []; groups.set(sig, g); }
    g.push(m);
  });
  return [...groups.values()];
}
```

- [ ] **Step 4: Run, expect PASS.**

- [ ] **Step 5: Commit** — `git add src/engine/optimize/signature.ts src/engine/optimize/signature.test.ts && git commit -m "feat: geometry-signature grouping of meshes"`

---

## Task 5.3: InstancingPass (TDD)

**Files:** Create `src/engine/optimize/InstancingPass.ts` + `InstancingPass.test.ts`.

- [ ] **Step 1: Failing test** (`src/engine/optimize/InstancingPass.test.ts`):
```ts
import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { instanceableMeshes } from "./signature";
import { InstancingPass } from "./InstancingPass";

describe("InstancingPass", () => {
  it("collapses identical meshes into instances and reverts", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    CreateBox("a", { size: 1 }, scene);
    CreateBox("b", { size: 1 }, scene);
    CreateBox("c", { size: 1 }, scene);
    CreateBox("d", { size: 1 }, scene);
    const meshes = instanceableMeshes(scene);

    const pass = new InstancingPass();
    const stats = pass.apply(meshes, [1, 1, 1, 2]); // a,b,c identical; d different
    expect(stats.groupsInstanced).toBe(1);
    expect(stats.instancesCreated).toBe(2);
    expect(meshes[1].isEnabled()).toBe(false);
    expect(meshes[2].isEnabled()).toBe(false);
    expect(meshes[0].isEnabled()).toBe(true);
    expect(meshes[3].isEnabled()).toBe(true);

    pass.revert();
    expect(meshes[1].isEnabled()).toBe(true);
    expect(meshes[2].isEnabled()).toBe(true);
    expect(pass.applied).toBe(false);
    engine.dispose();
  });
});
```

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement `src/engine/optimize/InstancingPass.ts`:**
```ts
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import { groupMeshesBySignature } from "./signature";
import type { InstancingStats } from "../../state/store";

/** Collapses geometrically-identical, same-material meshes into InstancedMesh groups. Reversible. */
export class InstancingPass {
  applied = false;
  private records: { instance: InstancedMesh; original: Mesh }[] = [];

  apply(meshes: Mesh[], hashes: number[]): InstancingStats {
    if (this.applied) return { groupsInstanced: 0, instancesCreated: this.records.length };
    let groupsInstanced = 0;
    let instancesCreated = 0;
    for (const group of groupMeshesBySignature(meshes, hashes)) {
      if (group.length < 2) continue;
      groupsInstanced++;
      const source = group[0];
      for (let i = 1; i < group.length; i++) {
        const original = group[i];
        const instance = source.createInstance(`${original.name}__inst`);
        instance.rotationQuaternion = instance.rotationQuaternion ?? new Quaternion();
        original.computeWorldMatrix(true).decompose(instance.scaling, instance.rotationQuaternion, instance.position);
        original.setEnabled(false);
        this.records.push({ instance, original });
        instancesCreated++;
      }
    }
    this.applied = true;
    return { groupsInstanced, instancesCreated };
  }

  revert(): void {
    for (const { instance, original } of this.records) {
      instance.dispose();
      original.setEnabled(true);
    }
    this.records = [];
    this.applied = false;
  }
}
```

- [ ] **Step 4: Run, expect PASS.**

- [ ] **Step 5: Commit** — `git add src/engine/optimize/InstancingPass.ts src/engine/optimize/InstancingPass.test.ts && git commit -m "feat: reversible InstancingPass collapsing identical meshes"`

---

## Task 5.4: Viewer integration + toggle UI

**Files:** Modify `src/engine/Viewer.ts`, `src/App.tsx`; Create `src/ui/InstancingToggle.tsx`.

- [ ] **Step 1: Viewer.** In `src/engine/Viewer.ts` add imports:
```ts
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { instanceableMeshes } from "./optimize/signature";
import { InstancingPass } from "./optimize/InstancingPass";
import type { InstancingStats } from "../state/store";
```
Add fields:
```ts
  private readonly instancingPass = new InstancingPass();
  onInstancingStats?: (s: InstancingStats | null) => void;
```
Add a method (after `loadModel`):
```ts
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
```
In `loadModel`, **revert any prior instancing at the very START of the method**, before disposing the previous container — the pass's `InstancedMesh`es are separate scene objects NOT owned by the container, so they must be disposed via `revert()` first or they leak across model switches:
```ts
  async loadModel(url: string): Promise<void> {
    this.instancingPass.revert();   // dispose old instances + re-enable originals before teardown
    this.current?.dispose();
    this.current = null;
    // ... existing body unchanged (load, set this.current, frameCameraToMeshes, benchmark) ...
  }
```
(The toggle's UI state is reset by the app in `handlePick`, below.)

- [ ] **Step 2: Type-check** — `npx tsc -b` clean.

- [ ] **Step 3: Create `src/ui/InstancingToggle.tsx`:**
```tsx
import { useViewerStore } from "../state/store";

export function InstancingToggle({ onToggle }: { onToggle: (on: boolean) => void }) {
  const on = useViewerStore((s) => s.instancing);
  const stats = useViewerStore((s) => s.instancingStats);
  return (
    <div style={{ position: "absolute", top: 52, left: 12, zIndex: 10, font: "12px/1.5 ui-monospace, monospace" }}>
      <button
        onClick={() => onToggle(!on)}
        style={{ padding: "6px 10px", fontWeight: on ? 700 : 400, background: on ? "#2b6" : undefined }}
      >
        Instancing: {on ? "ON" : "OFF"}
      </button>
      {on && stats && (
        <span style={{ marginLeft: 8, color: "#bcd6ff" }}>
          {stats.groupsInstanced} groups · {stats.instancesCreated} instances batched
        </span>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Wire into `src/App.tsx`.** Add `import { InstancingToggle } from "./ui/InstancingToggle";`. Add a handler in the component:
```tsx
  async function handleInstancing(on: boolean) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    useViewerStore.getState().setInstancing(on);
    await viewer.setInstancing(on);
  }
```
Wire `v.onInstancingStats = (s) => useViewerStore.getState().setInstancingStats(s);` inside the existing `onReady` callback. Render `<InstancingToggle onToggle={handleInstancing} />` as a sibling (after `<ModelPicker/>`). Also: when a new model is picked, reset the instancing toggle — in `handlePick`, before loading, call `useViewerStore.getState().setInstancing(false)` and `setInstancingStats(null)` (the Viewer's `loadModel` already reverts the pass).

- [ ] **Step 5: Verify** — `npx tsc -b` clean; `npx vitest run` all pass. Dev smoke: start `npm run dev` background, `curl -sI http://localhost:5173` → 200, then STOP it.

- [ ] **Step 6: Commit** — `git add src/engine/Viewer.ts src/ui/InstancingToggle.tsx src/App.tsx && git commit -m "feat: instancing toggle wired to the viewer + worker"`

---

## Phase 5 — Definition of Done
- An "Instancing: ON/OFF" toggle. Load **Schependomlaan**, toggle ON → the HUD's **draw-call count drops** (identical meshes batched), FPS holds or rises; toggle OFF restores it. The toggle shows groups/instances batched.
- Geometry hashing runs in the Phase 2 worker (main thread stays responsive).
- `npm test` green; `npm run build` green.

**Next plan:** Phase 6 — texture compression (KTX2), or Phase 3/4 — element selection + editing.
