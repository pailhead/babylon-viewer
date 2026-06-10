# Draw-Call Reduction — Honor glTF Instancing + Merge-by-Material (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.
> **Build-order note:** this is the headline draw-call phase (Phase 4 in the revised, main-thread-only build order; the file keeps its original `phase-5` name).

**Goal:** A toggleable optimization that reduces draw calls two ways — (1) **honor the instancing the glTF already declares** (`KHR_mesh_gpu_instancing` and shared-mesh/node reuse, which Babylon's loader expands into `InstancedMesh` at load — we keep those, they cost nothing and stay individually pickable), and (2) **merge everything else by material** into a static and a dynamic batch. Toggling it ON should visibly **drop the HUD's draw-call count** (and hold or raise FPS) on a model like Schependomlaan, and be cleanly reversible.

**Why merge, not generic instancing:** detecting duplicate geometry and synthesising instances on an arbitrary glTF rarely finds anything the exporter didn't already dedupe (and our IFC converter dedupes), so the payoff is marginal and it fights the merge. Merging needs **no geometry hashing** — it groups by *material* and concatenates whatever shares one into a single vertex buffer / single draw call. (This is also why the old worker / geometry-signature machinery is gone — see the Phase 2 plan.)

**Architecture:** Pure helpers — `mergeableMeshes(scene)` (plain, enabled, geometry-carrying `Mesh`es that are **not** instance sources and **not** thin-instanced — declared instances are left untouched) and `groupMeshesByMaterial(meshes)` (groups by `${materialId}:${static|dynamic}`). A `MergePass` applies/reverts: for each group ≥2 it calls `Mesh.MergeMeshes` **without disposing the sources**, disables the originals, and records `(merged, originals)`; revert disposes the merged mesh and re-enables the originals. The `Viewer` orchestrates the toggle; the merged batch is a scene object **not** owned by the loaded container, so `loadModel` must revert the pass before teardown. A store slice + toggle button drive it; the existing perf HUD shows the draw-call delta.

**The identity trade-off (must be honest in the UI/writeup):** a merged batch is one mesh with no per-element nodes — it dissolves selection/gizmo identity and per-mesh frustum culling. The `LogicalScene` keeps every element's metadata; a face-pick in a merged batch maps back to its element via sub-mesh ranges (highlight at group level), and an **edit breaks the element out** into its own mesh (re-absorbable on revert). That is why merge is a toggle, not always-on.

**Tech Stack:** Babylon `Mesh.MergeMeshes`, `Mesh.instances`, Zustand, React, Vitest + NullEngine.

**Spec:** [docs/superpowers/specs/2026-06-09-babylon-gltf-viewer-design.md](../specs/2026-06-09-babylon-gltf-viewer-design.md) §6.1–6.2.

---

## File Structure
- Modify `src/state/store.ts` — `MergeStats` type + `merge` / `mergeStats` slice.
- Create `src/engine/optimize/merge.ts` (+ test) — `mergeableMeshes`, `groupMeshesByMaterial`.
- Create `src/engine/optimize/MergePass.ts` (+ test) — apply/revert.
- Modify `src/engine/Viewer.ts` — `setMerge(on)` using the pass; revert in `loadModel`.
- Create `src/ui/MergeToggle.tsx`; modify `src/App.tsx`.

---

## Task 1: Store merge slice (TDD)

**Files:** Modify `src/state/store.ts`, `src/state/store.test.ts`.

- [ ] **Step 1: Failing test** — append to `src/state/store.test.ts`:
```ts
describe("viewer store — merge slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("toggles merge and records stats; reset clears them", () => {
    expect(useViewerStore.getState().merge).toBe(false);
    useViewerStore.getState().setMerge(true);
    expect(useViewerStore.getState().merge).toBe(true);
    useViewerStore.getState().setMergeStats({ groupsMerged: 4, meshesMerged: 900 });
    expect(useViewerStore.getState().mergeStats?.meshesMerged).toBe(900);
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().merge).toBe(false);
    expect(useViewerStore.getState().mergeStats).toBeNull();
  });
});
```

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement.** In `src/state/store.ts` add:
```ts
export interface MergeStats {
  groupsMerged: number;   // material/static-dynamic groups collapsed
  meshesMerged: number;   // original meshes folded into batches
}
```
Extend the store interface with `merge: boolean;`, `mergeStats: MergeStats | null;`, `setMerge: (on: boolean) => void;`, `setMergeStats: (s: MergeStats | null) => void;`. Initial state `merge: false,` / `mergeStats: null,`. Actions `setMerge: (merge) => set({ merge }),` and `setMergeStats: (mergeStats) => set({ mergeStats }),`. In `reset`, include `merge: false, mergeStats: null`.

- [ ] **Step 4: Run, expect PASS.**

- [ ] **Step 5: Commit** — `git add src/state/store.ts src/state/store.test.ts && git commit -m "feat: add merge slice to the store"`

---

## Task 2: Material grouping (TDD)

**Files:** Create `src/engine/optimize/merge.ts` + `merge.test.ts`.

- [ ] **Step 1: Failing test** (`src/engine/optimize/merge.test.ts`):
```ts
import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { mergeableMeshes, groupMeshesByMaterial } from "./merge";

describe("merge grouping", () => {
  it("lists mergeable meshes and groups by material + static/dynamic", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const red = new StandardMaterial("red", scene);
    const blue = new StandardMaterial("blue", scene);
    const a = CreateBox("a", { size: 1 }, scene); a.material = red;
    const b = CreateBox("b", { size: 1 }, scene); b.material = red;
    const c = CreateBox("c", { size: 1 }, scene); c.material = blue;
    const d = CreateBox("d", { size: 1 }, scene); d.material = red; d.metadata = { dynamic: true };

    const meshes = mergeableMeshes(scene);
    expect(meshes.length).toBe(4);

    // a,b → red+static (group of 2); c → blue+static (1); d → red+dynamic (1)
    const groups = groupMeshesByMaterial(meshes);
    const sizes = groups.map((g) => g.length).sort();
    expect(sizes).toEqual([1, 1, 2]);
    void a; void b; void c; void d;
    engine.dispose();
  });

  it("excludes meshes that are instance sources (declared instancing is left as-is)", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const src = CreateBox("src", { size: 1 }, scene);
    src.createInstance("src__i0"); // src now has a declared instance → not mergeable
    expect(mergeableMeshes(scene).some((m) => m.name === "src")).toBe(false);
    engine.dispose();
  });
});
```

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement `src/engine/optimize/merge.ts`:**
```ts
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";

/** Plain, enabled, geometry-carrying meshes eligible for merging.
 *  Excludes instance SOURCES (declared instancing is honored, never merged) and
 *  thin-instanced meshes. InstancedMesh objects aren't `Mesh`, so they're excluded too. */
export function mergeableMeshes(scene: Scene): Mesh[] {
  return scene.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh &&
      m.isEnabled() &&
      m.getTotalVertices() > 0 &&
      m.instances.length === 0 &&
      m.thinInstanceCount === 0
  );
}

const isDynamic = (m: Mesh): boolean =>
  Boolean((m.metadata as { dynamic?: boolean } | undefined)?.dynamic) ||
  m.animations.length > 0;

/** Group meshes by `${materialId}:${static|dynamic}` — the merge key. */
export function groupMeshesByMaterial(meshes: Mesh[]): Mesh[][] {
  const groups = new Map<string, Mesh[]>();
  for (const m of meshes) {
    const key = `${m.material?.uniqueId ?? -1}:${isDynamic(m) ? "dyn" : "static"}`;
    let g = groups.get(key);
    if (!g) { g = []; groups.set(key, g); }
    g.push(m);
  }
  return [...groups.values()];
}
```

- [ ] **Step 4: Run, expect PASS.**

- [ ] **Step 5: Commit** — `git add src/engine/optimize/merge.ts src/engine/optimize/merge.test.ts && git commit -m "feat: group meshes by material into static/dynamic merge batches"`

---

## Task 3: MergePass (TDD)

**Files:** Create `src/engine/optimize/MergePass.ts` + `MergePass.test.ts`.

- [ ] **Step 1: Failing test** (`src/engine/optimize/MergePass.test.ts`):
```ts
import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { mergeableMeshes } from "./merge";
import { MergePass } from "./MergePass";

describe("MergePass", () => {
  it("merges same-material meshes into one batch and reverts", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const red = new StandardMaterial("red", scene);
    for (const n of ["a", "b", "c"]) { const m = CreateBox(n, { size: 1 }, scene); m.material = red; }
    const lone = CreateBox("d", { size: 1 }, scene); lone.material = new StandardMaterial("blue", scene);

    const before = scene.meshes.length;
    const pass = new MergePass();
    const stats = pass.apply(mergeableMeshes(scene));
    expect(stats.groupsMerged).toBe(1);   // a,b,c
    expect(stats.meshesMerged).toBe(3);
    // originals disabled, a new merged mesh exists
    expect(scene.getMeshByName("a")!.isEnabled()).toBe(false);
    expect(scene.meshes.some((m) => m.name.startsWith("merged_"))).toBe(true);
    void before; void lone;

    pass.revert();
    expect(scene.getMeshByName("a")!.isEnabled()).toBe(true);
    expect(scene.meshes.some((m) => m.name.startsWith("merged_"))).toBe(false);
    expect(pass.applied).toBe(false);
    engine.dispose();
  });
});
```

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement `src/engine/optimize/MergePass.ts`:**
```ts
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { groupMeshesByMaterial } from "./merge";
import type { MergeStats } from "../../state/store";

/** Collapses same-material (static or dynamic) meshes into merged batches. Reversible. */
export class MergePass {
  applied = false;
  private records: { merged: Mesh; originals: Mesh[] }[] = [];

  apply(meshes: Mesh[]): MergeStats {
    if (this.applied) return { groupsMerged: this.records.length, meshesMerged: 0 };
    let groupsMerged = 0;
    let meshesMerged = 0;
    let i = 0;
    for (const group of groupMeshesByMaterial(meshes)) {
      if (group.length < 2) continue;
      // disposeSource=false → originals survive (disabled) so the pass is reversible.
      const merged = Mesh.MergeMeshes(group, false, true, undefined, false, false);
      if (!merged) continue;
      merged.name = `merged_${i++}`;
      for (const o of group) o.setEnabled(false);
      this.records.push({ merged, originals: group });
      groupsMerged++;
      meshesMerged += group.length;
    }
    this.applied = true;
    return { groupsMerged, meshesMerged };
  }

  revert(): void {
    for (const { merged, originals } of this.records) {
      merged.dispose();
      for (const o of originals) o.setEnabled(true);
    }
    this.records = [];
    this.applied = false;
  }
}
```
> Note: `MergeMeshes(..., multiMultiMaterials=false)` assumes one material per group, which our material grouping guarantees. A multi-material merge (last arg `true`) is the stretch path for grouping across materials with a `MultiMaterial`.

- [ ] **Step 4: Run, expect PASS.**

- [ ] **Step 5: Commit** — `git add src/engine/optimize/MergePass.ts src/engine/optimize/MergePass.test.ts && git commit -m "feat: reversible MergePass collapsing same-material meshes"`

---

## Task 4: Viewer integration + toggle UI

**Files:** Modify `src/engine/Viewer.ts`, `src/App.tsx`; Create `src/ui/MergeToggle.tsx`.

- [ ] **Step 1: Viewer.** In `src/engine/Viewer.ts` add imports:
```ts
import { mergeableMeshes } from "./optimize/merge";
import { MergePass } from "./optimize/MergePass";
import type { MergeStats } from "../state/store";
```
Add fields:
```ts
  private readonly mergePass = new MergePass();
  onMergeStats?: (s: MergeStats | null) => void;
```
Add a method (after `loadModel`):
```ts
  /** Toggle draw-call merging. Honors glTF-declared instances (untouched) and merges the rest by material. */
  setMerge(on: boolean): void {
    if (on && !this.mergePass.applied) {
      const stats = this.mergePass.apply(mergeableMeshes(this.scene));
      this.onMergeStats?.(stats);
    } else if (!on && this.mergePass.applied) {
      this.mergePass.revert();
      this.onMergeStats?.(null);
    }
  }
```
In `loadModel`, **revert any prior merge at the very START**, before disposing the previous container — the merged batch is a separate scene object NOT owned by the container, so it must be disposed via `revert()` first or it leaks across model switches:
```ts
  async loadModel(url: string): Promise<void> {
    this.mergePass.revert();   // dispose old merged batch + re-enable originals before teardown
    this.current?.dispose();
    this.current = null;
    // ... existing body unchanged ...
  }
```

- [ ] **Step 2: Type-check** — `npx tsc -b` clean.

- [ ] **Step 3: Create `src/ui/MergeToggle.tsx`:**
```tsx
import { useViewerStore } from "../state/store";

export function MergeToggle({ onToggle }: { onToggle: (on: boolean) => void }) {
  const on = useViewerStore((s) => s.merge);
  const stats = useViewerStore((s) => s.mergeStats);
  return (
    <div style={{ position: "absolute", top: 52, left: 12, zIndex: 10, font: "12px/1.5 ui-monospace, monospace" }}>
      <button
        onClick={() => onToggle(!on)}
        style={{ padding: "6px 10px", fontWeight: on ? 700 : 400, background: on ? "#2b6" : undefined }}
      >
        Merge: {on ? "ON" : "OFF"}
      </button>
      {on && stats && (
        <span style={{ marginLeft: 8, color: "#bcd6ff" }}>
          {stats.groupsMerged} batches · {stats.meshesMerged} meshes merged
        </span>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Wire into `src/App.tsx`.** Add `import { MergeToggle } from "./ui/MergeToggle";`. Add a handler:
```tsx
  function handleMerge(on: boolean) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    useViewerStore.getState().setMerge(on);
    viewer.setMerge(on);
  }
```
Wire `v.onMergeStats = (s) => useViewerStore.getState().setMergeStats(s);` inside the existing `onReady` callback. Render `<MergeToggle onToggle={handleMerge} />` after `<ModelPicker/>`. When a new model is picked, reset the toggle in `handlePick` (before loading): `useViewerStore.getState().setMerge(false)` and `setMergeStats(null)` (the Viewer's `loadModel` already reverts the pass).

- [ ] **Step 5: Verify** — `npx tsc -b` clean; `npx vitest run` all pass. Dev smoke: start `npm run dev` background, `curl -sI http://localhost:5173` → 200, then STOP it.

- [ ] **Step 6: Commit** — `git add src/engine/Viewer.ts src/ui/MergeToggle.tsx src/App.tsx && git commit -m "feat: merge toggle wired to the viewer"`

---

## Definition of Done
- A "Merge: ON/OFF" toggle. Load **Schependomlaan**, toggle ON → the HUD's **draw-call count drops** (same-material meshes batched), FPS holds or rises; toggle OFF restores it. The toggle shows batches / meshes merged.
- glTF-declared instances (`KHR_mesh_gpu_instancing` / mesh reuse) are **left untouched** and stay individually pickable.
- Everything runs on the **main thread** — no worker, no geometry hashing.
- Clean reload: switching models disposes the merged batch (no leak).
- `npm test` green; `npm run build` green.

**Follow-ups (documented, not in this phase):** face-pick → logical-element resolution and group highlight for merged batches; break-out on edit; multi-material merge + `Texture2DArray`/atlas to merge across texture variation.

**Next plan:** texture compression (KTX2), or culling (frustum metrics + occlusion).
