# Wireframe-over-solid Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a second wireframe look — a black wireframe drawn over the solid surface — selected by cycling a single toolbar button through `off → lines → overlay → off`.

**Architecture:** A new `WireframeOverlay` controller (shaped like `InstancingPass`) clones each model mesh with shared geometry, parents the clone to its source, assigns one shared black `wireframe` material, and pushes the original fill back with a material depth offset so the lines sit cleanly on the surface. Overlay clones are marked so they stay invisible to picking, the hierarchy, the perf/instancing passes, and GLB export. The store's `wireframe: boolean` becomes a three-state `wireframeMode`.

**Tech Stack:** TypeScript, Babylon.js (`@babylonjs/core`), Zustand store, React toolbar, Vitest (+ `NullEngine` for engine tests).

---

## File Structure

- **Create** `src/engine/WireframeOverlay.ts` — the overlay controller + the `isWireframeOverlayMesh` marker helper + shared constants. One responsibility: build/tear-down the wireframe-over-solid overlay.
- **Create** `src/engine/WireframeOverlay.test.ts` — unit tests for the controller.
- **Modify** `src/state/store.ts` — add `WireframeMode` type + `cycleWireframeMode` helper; replace `wireframe`/`setWireframe` with `wireframeMode`/`setWireframeMode`.
- **Modify** `src/state/store.test.ts` — cover the mode helper + state.
- **Modify** `src/engine/Viewer.ts` — own a `WireframeOverlay`; replace `setWireframe` with `setWireframeMode`; exclude overlay clones from `modelMeshes()` and `shouldExportNode()`; re-apply the active mode after load and around instancing.
- **Modify** `src/engine/Viewer.test.ts` — assert the new API surface.
- **Modify** `src/engine/optimize/signature.ts` — exclude overlay clones from `instanceableMeshes`.
- **Modify** `src/engine/optimize/signature.test.ts` — cover that exclusion.
- **Modify** `src/ui/SceneToolbar.tsx` — cycle the Wireframe button through the three modes.
- **Modify** `src/App.tsx` — wire `handleWireframe(mode)` to store + viewer.

---

## Task 1: Store — `WireframeMode` type, cycle helper, and state

**Files:**
- Modify: `src/state/store.ts`
- Test: `src/state/store.test.ts`

- [ ] **Step 1: Write the failing tests**

Add to `src/state/store.test.ts` (top-level, after the existing imports add `cycleWireframeMode` to the import from `./store`):

```ts
import { useViewerStore, cycleWireframeMode } from "./store";
```

Then add these blocks:

```ts
describe("cycleWireframeMode", () => {
  it("cycles off -> lines -> overlay -> off", () => {
    expect(cycleWireframeMode("off")).toBe("lines");
    expect(cycleWireframeMode("lines")).toBe("overlay");
    expect(cycleWireframeMode("overlay")).toBe("off");
  });
});

describe("viewer store - wireframe mode", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("defaults to off and stores the selected mode", () => {
    expect(useViewerStore.getState().wireframeMode).toBe("off");
    useViewerStore.getState().setWireframeMode("overlay");
    expect(useViewerStore.getState().wireframeMode).toBe("overlay");
  });

  it("resets the mode back to off", () => {
    useViewerStore.getState().setWireframeMode("lines");
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().wireframeMode).toBe("off");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/state/store.test.ts`
Expected: FAIL — `cycleWireframeMode` is not exported; `wireframeMode` / `setWireframeMode` do not exist.

- [ ] **Step 3: Implement the store changes**

In `src/state/store.ts`, add the type + helper near the top (after the existing imports, alongside the other exported types):

```ts
export type WireframeMode = "off" | "lines" | "overlay";

/** Advance the wireframe toolbar button: off -> lines (replace fill) -> overlay (over solid) -> off. */
export function cycleWireframeMode(mode: WireframeMode): WireframeMode {
  switch (mode) {
    case "off":
      return "lines";
    case "lines":
      return "overlay";
    case "overlay":
      return "off";
  }
}
```

In the `ViewerState` interface, replace:

```ts
  wireframe: boolean;
```
with:
```ts
  wireframeMode: WireframeMode;
```

and replace:

```ts
  setWireframe: (on: boolean) => void;
```
with:
```ts
  setWireframeMode: (mode: WireframeMode) => void;
```

In the `create<ViewerState>` initial object, replace `wireframe: false,` with `wireframeMode: "off",`.

Replace the action `setWireframe: (wireframe) => set({ wireframe }),` with:
```ts
  setWireframeMode: (wireframeMode) => set({ wireframeMode }),
```

In `reset:`, replace `wireframe: false` with `wireframeMode: "off"`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/state/store.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/state/store.ts src/state/store.test.ts
git commit -m "feat: add three-state wireframeMode to viewer store"
```

---

## Task 2: `WireframeOverlay` controller

**Files:**
- Create: `src/engine/WireframeOverlay.ts`
- Test: `src/engine/WireframeOverlay.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/engine/WireframeOverlay.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import {
  WireframeOverlay,
  isWireframeOverlayMesh,
  WIREFRAME_OVERLAY_SUFFIX,
  WIREFRAME_FILL_ZOFFSET,
} from "./WireframeOverlay";

function overlayClone(scene: Scene, sourceName: string): Mesh {
  const clone = scene.meshes.find((m) => m.name === `${sourceName}${WIREFRAME_OVERLAY_SUFFIX}`);
  expect(clone).toBeDefined();
  return clone as Mesh;
}

describe("WireframeOverlay", () => {
  it("clones each mesh with shared geometry, parented and marked", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const box = CreateBox("box", { size: 1 }, scene);
    box.material = new StandardMaterial("mat", scene);

    const overlay = new WireframeOverlay();
    overlay.apply([box], scene);

    const clone = overlayClone(scene, "box");
    expect(clone.geometry).toBe(box.geometry); // shared, not duplicated
    expect(clone.parent).toBe(box);
    expect(clone.isPickable).toBe(false);
    expect(isWireframeOverlayMesh(clone)).toBe(true);
    expect(clone.material?.wireframe).toBe(true);
    expect(overlay.applied).toBe(true);

    engine.dispose();
  });

  it("pushes the base material fill back and restores it on revert", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const box = CreateBox("box", { size: 1 }, scene);
    const mat = new StandardMaterial("mat", scene);
    box.material = mat;
    expect(mat.zOffset).toBe(0);

    const overlay = new WireframeOverlay();
    overlay.apply([box], scene);
    expect(mat.zOffset).toBe(WIREFRAME_FILL_ZOFFSET);

    overlay.revert();
    expect(mat.zOffset).toBe(0);
    expect(overlay.applied).toBe(false);
    expect(scene.meshes.find((m) => m.name === `box${WIREFRAME_OVERLAY_SUFFIX}`)).toBeUndefined();

    engine.dispose();
  });

  it("is a no-op when applied twice", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const box = CreateBox("box", { size: 1 }, scene);
    box.material = new StandardMaterial("mat", scene);

    const overlay = new WireframeOverlay();
    overlay.apply([box], scene);
    overlay.apply([box], scene);

    const clones = scene.meshes.filter((m) => m.name.endsWith(WIREFRAME_OVERLAY_SUFFIX));
    expect(clones).toHaveLength(1);

    engine.dispose();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/engine/WireframeOverlay.test.ts`
Expected: FAIL — `./WireframeOverlay` module does not exist.

- [ ] **Step 3: Implement `WireframeOverlay`**

Create `src/engine/WireframeOverlay.ts`:

```ts
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import type { Node } from "@babylonjs/core/node";
import type { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";

/** Name suffix on overlay clones; also the marker used to exclude them everywhere else. */
export const WIREFRAME_OVERLAY_SUFFIX = "__wireframe";
/** Depth offset applied to the solid fill so the wireframe lines sit on the surface. */
export const WIREFRAME_FILL_ZOFFSET = 1;

/** True for clones created by WireframeOverlay — used to keep them out of picking,
 *  the hierarchy tree, the perf/instancing passes, and GLB export. */
export function isWireframeOverlayMesh(node: Node): boolean {
  const meta = node.metadata as { wireframeOverlay?: boolean } | null | undefined;
  return meta?.wireframeOverlay === true;
}

/**
 * Draws a black wireframe over the solid fill. For each model mesh it creates a clone that
 * SHARES the source geometry (no vertex duplication), parents it to the source so it follows
 * transforms / visibility / isolation, and assigns one shared black `wireframe` material. The
 * source fill is pushed back with `Material.zOffset` so the lines do not z-fight. Reversible.
 */
export class WireframeOverlay {
  applied = false;
  private clones: Mesh[] = [];
  private material: StandardMaterial | null = null;
  private offsets: { material: Material; previous: number }[] = [];

  apply(meshes: Mesh[], scene: Scene): void {
    if (this.applied) return;

    const lineMaterial = new StandardMaterial("wireframe-overlay", scene);
    lineMaterial.wireframe = true;
    lineMaterial.disableLighting = true;
    lineMaterial.diffuseColor = Color3.Black();
    lineMaterial.emissiveColor = Color3.Black();
    this.material = lineMaterial;

    const offsetSeen = new Set<number>();
    for (const mesh of meshes) {
      // doNotCloneChildren=true: we already iterate every mesh, so cloning subtrees would double them.
      const clone = mesh.clone(`${mesh.name}${WIREFRAME_OVERLAY_SUFFIX}`, mesh, true);
      // The clone copied the source's LOCAL transform; under the source as parent that would apply
      // it twice. Zero the local transform so the clone exactly overlaps the source.
      clone.position.copyFromFloats(0, 0, 0);
      clone.scaling.copyFromFloats(1, 1, 1);
      clone.rotationQuaternion = null;
      clone.rotation.copyFromFloats(0, 0, 0);
      clone.material = lineMaterial;
      clone.isPickable = false;
      clone.metadata = { wireframeOverlay: true };
      this.clones.push(clone);

      const base = mesh.material;
      if (base && !offsetSeen.has(base.uniqueId)) {
        offsetSeen.add(base.uniqueId);
        this.offsets.push({ material: base, previous: base.zOffset });
        base.zOffset = WIREFRAME_FILL_ZOFFSET;
      }
    }
    this.applied = true;
  }

  revert(): void {
    for (const clone of this.clones) clone.dispose();
    this.clones = [];
    for (const { material, previous } of this.offsets) material.zOffset = previous;
    this.offsets = [];
    this.material?.dispose();
    this.material = null;
    this.applied = false;
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/engine/WireframeOverlay.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/engine/WireframeOverlay.ts src/engine/WireframeOverlay.test.ts
git commit -m "feat: add WireframeOverlay controller"
```

---

## Task 3: Exclude overlay clones from `instanceableMeshes`

**Files:**
- Modify: `src/engine/optimize/signature.ts`
- Test: `src/engine/optimize/signature.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `src/engine/optimize/signature.test.ts`:

```ts
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { instanceableMeshes } from "./signature";

describe("instanceableMeshes wireframe-overlay exclusion", () => {
  it("ignores meshes marked as wireframe overlays", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const normal = CreateBox("normal", { size: 1 }, scene);
    const overlay = CreateBox("normal__wireframe", { size: 1 }, scene);
    overlay.metadata = { wireframeOverlay: true };

    const result = instanceableMeshes(scene);
    expect(result).toContain(normal);
    expect(result).not.toContain(overlay);

    engine.dispose();
  });
});
```

(If `signature.test.ts` already imports `describe`/`it`/`expect` at the top, do not duplicate those imports — keep only the new Babylon/`instanceableMeshes` imports, deduped against whatever is already there.)

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/engine/optimize/signature.test.ts`
Expected: FAIL — the overlay box is still returned by `instanceableMeshes`.

- [ ] **Step 3: Implement the exclusion**

In `src/engine/optimize/signature.ts`, add the import:

```ts
import { isWireframeOverlayMesh } from "../WireframeOverlay";
```

Update `instanceableMeshes` to add the marker check to the filter:

```ts
export function instanceableMeshes(scene: Scene): Mesh[] {
  return scene.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh &&
      m.isEnabled() &&
      m.getTotalVertices() > 0 &&
      !(m.thinInstanceCount > 0) &&
      !isWireframeOverlayMesh(m)
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/engine/optimize/signature.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/engine/optimize/signature.ts src/engine/optimize/signature.test.ts
git commit -m "feat: exclude wireframe overlay clones from instancing candidates"
```

---

## Task 4: Wire the overlay into `Viewer`

**Files:**
- Modify: `src/engine/Viewer.ts`
- Test: `src/engine/Viewer.test.ts`

- [ ] **Step 1: Write the failing test**

In `src/engine/Viewer.test.ts`, inside the existing `describe("Viewer environment API", ...)` block (which already asserts methods exist via `Viewer.prototype`), add:

```ts
  it("exposes a three-state wireframe mode setter", () => {
    expect(typeof Viewer.prototype.setWireframeMode).toBe("function");
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/engine/Viewer.test.ts`
Expected: FAIL — `Viewer.prototype.setWireframeMode` is `undefined`.

- [ ] **Step 3: Implement the Viewer changes**

In `src/engine/Viewer.ts`:

Add imports (next to the other engine imports):

```ts
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { WireframeOverlay, isWireframeOverlayMesh } from "./WireframeOverlay";
import type { WireframeMode } from "../state/store";
```

Replace the field declaration `private wireframe = false;` with:

```ts
  private wireframeMode: WireframeMode = "off";
  private readonly wireframeOverlay = new WireframeOverlay();
```

In `loadModel`, replace the line `if (this.wireframe) this.setWireframe(true);` with:

```ts
    this.applyWireframeMode();
```

In `setInstancing`, revert the overlay before the instancing pass rebuilds the mesh set, and re-apply the active mode afterward. Change the method body so it begins by clearing the overlay and ends by re-applying:

```ts
  setInstancing(on: boolean): void {
    // Clear the overlay first so its clones are never swept into the instancing pass,
    // then rebuild it over the resulting mesh set.
    this.wireframeOverlay.revert();
    if (on && !this.instancingPass.applied) {
      const meshes = instanceableMeshes(this.scene);
      const hashes = meshes.map((m) => hashGeometry(new Float32Array(m.getVerticesData(VertexBuffer.PositionKind)!).buffer));
      const stats = this.instancingPass.apply(meshes, hashes);
      this.onInstancingStats?.(stats);
    } else if (!on && this.instancingPass.applied) {
      this.instancingPass.revert();
      this.onInstancingStats?.(null);
    }
    // Instancing replaced the mesh set; re-apply the freeze so the new meshes are static too.
    if (this.staticFrozen) setMeshesFrozen(this.modelMeshes(), true);
    setMeshesOcclusionQueries(this.modelMeshes(), this.occlusionQueries);
    this.applyWireframeMode();
  }
```

Update `modelMeshes()` to also exclude overlay clones:

```ts
  private modelMeshes(): AbstractMesh[] {
    return this.scene.meshes.filter(
      (m) => !this.environment.isEnvironmentMesh(m) && !isWireframeOverlayMesh(m)
    );
  }
```

Replace the `setWireframe` method:

```ts
  /** Toggle wireframe rendering. Re-applied after each load (which brings its own meshes).
   *  `"lines"` flips the model materials to wireframe; `"overlay"` keeps the solid fill and
   *  draws a black wireframe over it via cloned, shared-geometry meshes. */
  setWireframeMode(mode: WireframeMode): void {
    this.wireframeMode = mode;
    this.applyWireframeMode();
  }

  /** Apply whatever mode is currently active to the current model (idempotent). */
  private applyWireframeMode(): void {
    this.wireframeOverlay.revert();
    setContainerWireframe(this.current, this.wireframeMode === "lines");
    if (this.wireframeMode === "overlay") {
      this.wireframeOverlay.apply(this.overlayCandidates(), this.scene);
    }
  }

  /** Enabled, geometry-bearing model meshes that should receive a wireframe overlay clone. */
  private overlayCandidates(): Mesh[] {
    return this.modelMeshes().filter(
      (m): m is Mesh => m instanceof Mesh && m.isEnabled() && m.getTotalVertices() > 0
    );
  }
```

In `shouldExportNode`, exclude overlay clones (so dirty-save never writes doubled geometry). Add the check after the `gizmo-pivot` line:

```ts
  private shouldExportNode(node: Node): boolean {
    if (node === this.camera) return false;
    if (node.name === "gizmo-pivot") return false;
    if (isWireframeOverlayMesh(node)) return false;
    return !isAbstractMesh(node) || !this.environment.isEnvironmentMesh(node);
  }
```

- [ ] **Step 4: Run the test + typecheck to verify**

Run: `npx vitest run src/engine/Viewer.test.ts`
Expected: PASS (including the existing `setContainerWireframe` test, which is unchanged).

Run: `npx tsc -b`
Expected: no errors. (This is the only place that catches the now-stale `this.wireframe` / `setWireframe` references — fix any the compiler flags.)

- [ ] **Step 5: Commit**

```bash
git add src/engine/Viewer.ts src/engine/Viewer.test.ts
git commit -m "feat: drive wireframe overlay from Viewer.setWireframeMode"
```

---

## Task 5: Cycle the toolbar button and wire `App`

**Files:**
- Modify: `src/ui/SceneToolbar.tsx`
- Modify: `src/App.tsx`

- [ ] **Step 1: Update `SceneToolbar`**

In `src/ui/SceneToolbar.tsx`:

Update the store import to also pull the type + helper:

```ts
import { useViewerStore, cycleWireframeMode, type ModelId, type WireframeMode } from "../state/store";
```

Change the `onWireframe` prop type in the `SceneToolbar` props from `onWireframe: (on: boolean) => void;` to:

```ts
  onWireframe: (mode: WireframeMode) => void;
```

Replace the store read `const wireframe = useViewerStore((s) => s.wireframe);` with:

```ts
  const wireframeMode = useViewerStore((s) => s.wireframeMode);
```

Replace the Wireframe `ToolButton`:

```tsx
      <ToolButton
        label={wireframeMode === "overlay" ? "Wireframe over solid" : "Wireframe"}
        active={wireframeMode !== "off"}
        onClick={() => onWireframe(cycleWireframeMode(wireframeMode))}
      >
        {icons.wireframe}
      </ToolButton>
```

- [ ] **Step 2: Update `App`**

In `src/App.tsx`:

Add `type WireframeMode` to the existing store import. Find the line importing from `"./state/store"` (the one that brings in `useViewerStore`) and add `type WireframeMode` to it. For example, if it reads `import { useViewerStore } from "./state/store";`, change it to:

```ts
import { useViewerStore, type WireframeMode } from "./state/store";
```

Replace `handleWireframe`:

```ts
  function handleWireframe(mode: WireframeMode) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    useViewerStore.getState().setWireframeMode(mode);
    viewer.setWireframeMode(mode);
  }
```

The existing `onWireframe={handleWireframe}` prop on `<SceneToolbar>` needs no change.

- [ ] **Step 3: Typecheck + full test run**

Run: `npx tsc -b`
Expected: no errors.

Run: `npx vitest run`
Expected: all tests PASS.

- [ ] **Step 4: Manual smoke check**

Run: `npm run dev`, load a model, and left-click the Wireframe toolbar button three times:
1. First click → solid fill replaced by lines (existing behavior).
2. Second click → solid fill returns with a black wireframe drawn over it, no z-fighting shimmer.
3. Third click → back to plain solid.

Then with overlay active, click Save (if dirty) and confirm the downloaded GLB is not visibly doubled (overlay clones are excluded from export).

- [ ] **Step 5: Commit**

```bash
git add src/ui/SceneToolbar.tsx src/App.tsx
git commit -m "feat: cycle wireframe toolbar button through off/lines/overlay"
```

---

## Self-Review Notes

- **Spec coverage:** state model (Task 1), shared-geometry clone + parenting (Task 2), polygon offset on fill (Task 2), `WireframeOverlay` unit (Task 2), `modelMeshes` / `shouldExportNode` / `instanceableMeshes` / load + instancing re-apply exclusions (Tasks 3–4), 3-state toolbar cycle (Tasks 1, 5). All spec sections map to a task.
- **Type consistency:** `WireframeMode`, `cycleWireframeMode`, `setWireframeMode`, `WireframeOverlay.apply/revert/applied`, `isWireframeOverlayMesh`, `WIREFRAME_OVERLAY_SUFFIX`, `WIREFRAME_FILL_ZOFFSET` are used with identical names across all tasks.
- **Known limitation (from spec):** combining `overlay` with instancing re-applies the overlay only to enabled source `Mesh` objects; `InstancedMesh` copies render without the wireframe. Acceptable for an opt-in inspection view; not optimized here.
