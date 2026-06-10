# Selection Gizmo + Multi-Select Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a translate/rotate/scale gizmo on the current selection, support multi-select via shift-click in both the viewport and the hierarchy panel, and transform multiple selected objects rigidly as a group around their common bounding-box center.

**Architecture:** Selection state moves from a single `selectedId` to a `selectedIds: string[]` array in the zustand store (a maintained `selectedId = selectedIds[0]` stays for back-compat). A new engine-side `GizmoController` owns a Babylon `GizmoManager` plus a temporary pivot `TransformNode`: on every selection change it positions the pivot at the selection's bounding-box center, reparents each selected mesh under it (Babylon preserves world transforms), and attaches the gizmo to the pivot — so one code path handles 1 or N objects. `SelectionManager` is upgraded to highlight a set of meshes and to report the shift-key state on viewport picks.

**Tech Stack:** TypeScript, React 18, zustand 4, @babylonjs/core 7, Vitest 2 (with `NullEngine` for headless engine tests).

**Spec:** [2026-06-10-selection-gizmo-multiselect-design.md](../specs/2026-06-10-selection-gizmo-multiselect-design.md)

---

## File Structure

- **Create** `src/engine/gizmo/groupTransform.ts` — pure helper: union bounding-box center of a set of meshes. One responsibility, trivially testable.
- **Create** `src/engine/gizmo/groupTransform.test.ts` — its test.
- **Create** `src/engine/GizmoController.ts` — owns `GizmoManager` + pivot, the reparent/restore lifecycle, W/E/R/Esc keyboard handling.
- **Create** `src/engine/GizmoController.test.ts` — pivot/reparent/restore test.
- **Modify** `src/state/store.ts` — add `selectedIds`, `toggleSelection`, `clearSelection`; maintain `selectedId`.
- **Modify** `src/state/store.test.ts` — add a multi-select test block.
- **Modify** `src/engine/SelectionManager.ts` — set-based highlight, shift-aware pick callback.
- **Modify** `src/engine/SelectionManager.test.ts` — update to the new set-based API.
- **Modify** `src/engine/Viewer.ts` — own/dispose the `GizmoController`; replace `selectById` with `setSelection`; widen `onSelect`; add `onClearSelection`.
- **Modify** `src/App.tsx` — drive `setSelection` from `selectedIds`; route shift-clicks and Esc to the new store actions.
- **Modify** `src/ui/HierarchyPanel.tsx` — shift-click rows; highlight every selected row.

---

## Task 1: Store — multi-select state

**Files:**
- Modify: `src/state/store.ts`
- Test: `src/state/store.test.ts`

- [ ] **Step 1: Write the failing test**

Add this block to the end of `src/state/store.test.ts`:

```ts
describe("viewer store — multi-select slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("selectElement replaces the selection", () => {
    useViewerStore.getState().selectElement("a");
    expect(useViewerStore.getState().selectedIds).toEqual(["a"]);
    expect(useViewerStore.getState().selectedId).toBe("a");

    useViewerStore.getState().selectElement("b");
    expect(useViewerStore.getState().selectedIds).toEqual(["b"]);
    expect(useViewerStore.getState().selectedId).toBe("b");

    useViewerStore.getState().selectElement(null);
    expect(useViewerStore.getState().selectedIds).toEqual([]);
    expect(useViewerStore.getState().selectedId).toBeNull();
  });

  it("toggleSelection adds then removes, and keeps selectedId in sync", () => {
    useViewerStore.getState().selectElement("a");
    useViewerStore.getState().toggleSelection("b");
    expect(useViewerStore.getState().selectedIds).toEqual(["a", "b"]);
    expect(useViewerStore.getState().selectedId).toBe("a");

    useViewerStore.getState().toggleSelection("a");
    expect(useViewerStore.getState().selectedIds).toEqual(["b"]);
    expect(useViewerStore.getState().selectedId).toBe("b");

    useViewerStore.getState().toggleSelection("b");
    expect(useViewerStore.getState().selectedIds).toEqual([]);
    expect(useViewerStore.getState().selectedId).toBeNull();
  });

  it("clearSelection empties both, and reset clears them", () => {
    useViewerStore.getState().selectElement("a");
    useViewerStore.getState().toggleSelection("b");
    useViewerStore.getState().clearSelection();
    expect(useViewerStore.getState().selectedIds).toEqual([]);
    expect(useViewerStore.getState().selectedId).toBeNull();

    useViewerStore.getState().toggleSelection("c");
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().selectedIds).toEqual([]);
    expect(useViewerStore.getState().selectedId).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/state/store.test.ts`
Expected: FAIL — `toggleSelection`/`clearSelection`/`selectedIds` are not functions/undefined.

- [ ] **Step 3: Implement the store changes**

In `src/state/store.ts`, add `selectedIds` to the `ViewerState` interface (right after the existing `selectedId` line):

```ts
  selectedId: string | null;
  /** Full multi-selection. `selectedId` is kept = `selectedIds[0] ?? null` for back-compat. */
  selectedIds: string[];
```

Add the two new actions to the interface (right after the `selectElement` line):

```ts
  selectElement: (id: string | null) => void;
  /** Add `id` if absent, remove it if present (shift-click path). */
  toggleSelection: (id: string) => void;
  clearSelection: () => void;
```

In the `create(...)` body, add the initial value next to `selectedId: null,`:

```ts
  selectedId: null,
  selectedIds: [],
```

Replace the existing `selectElement` line with these three actions:

```ts
  selectElement: (id) => set({ selectedIds: id ? [id] : [], selectedId: id }),
  toggleSelection: (id) =>
    set((s) => {
      const selectedIds = s.selectedIds.includes(id)
        ? s.selectedIds.filter((x) => x !== id)
        : [...s.selectedIds, id];
      return { selectedIds, selectedId: selectedIds[0] ?? null };
    }),
  clearSelection: () => set({ selectedIds: [], selectedId: null }),
```

Add `selectedIds: []` to the object literals in `requestLoad`, `requestLoadCustom`, and `reset` (each already sets `selectedId: null` — add `selectedIds: []` alongside it). For example `requestLoad` becomes:

```ts
  requestLoad: (id) => set({ status: "loading", modelId: id, error: null, tree: null, selectedId: null, selectedIds: [] }),
```

Do the same for `requestLoadCustom` and `reset`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/state/store.test.ts`
Expected: PASS (including the pre-existing hierarchy-slice test that asserts `selectedId` clears on `requestLoad`/`reset`).

- [ ] **Step 5: Commit**

```bash
git add src/state/store.ts src/state/store.test.ts
git commit -m "feat: multi-select state (selectedIds, toggleSelection, clearSelection)"
```

---

## Task 2: Group bounding-box center helper

**Files:**
- Create: `src/engine/gizmo/groupTransform.ts`
- Test: `src/engine/gizmo/groupTransform.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/engine/gizmo/groupTransform.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { groupBoundingCenter } from "./groupTransform";

describe("groupBoundingCenter", () => {
  it("returns the midpoint of two unit boxes' world bounds", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const a = CreateBox("a", { size: 1 }, scene);
    const b = CreateBox("b", { size: 1 }, scene);
    a.position.set(0, 0, 0);
    b.position.set(4, 0, 0);
    a.computeWorldMatrix(true);
    b.computeWorldMatrix(true);

    const center = groupBoundingCenter([a, b]);

    expect(center.x).toBeCloseTo(2);
    expect(center.y).toBeCloseTo(0);
    expect(center.z).toBeCloseTo(0);
    engine.dispose();
  });

  it("returns a single mesh's own center", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const a = CreateBox("a", { size: 2 }, scene);
    a.position.set(1, 2, 3);
    a.computeWorldMatrix(true);

    const center = groupBoundingCenter([a]);

    expect(center.x).toBeCloseTo(1);
    expect(center.y).toBeCloseTo(2);
    expect(center.z).toBeCloseTo(3);
    engine.dispose();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/gizmo/groupTransform.test.ts`
Expected: FAIL — cannot find module `./groupTransform`.

- [ ] **Step 3: Implement the helper**

Create `src/engine/gizmo/groupTransform.ts`:

```ts
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";

/** World-space center of the union bounding box of `meshes`.
 *  Callers must ensure each mesh's world matrix is current (computeWorldMatrix). */
export function groupBoundingCenter(meshes: AbstractMesh[]): Vector3 {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const mesh of meshes) {
    const box = mesh.getBoundingInfo().boundingBox;
    min.minimizeInPlace(box.minimumWorld);
    max.maximizeInPlace(box.maximumWorld);
  }
  return Vector3.Center(min, max);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/gizmo/groupTransform.test.ts`
Expected: PASS (both cases).

- [ ] **Step 5: Commit**

```bash
git add src/engine/gizmo/groupTransform.ts src/engine/gizmo/groupTransform.test.ts
git commit -m "feat: groupBoundingCenter helper for gizmo pivot"
```

---

## Task 3: GizmoController — pivot, reparent, modes

**Files:**
- Create: `src/engine/GizmoController.ts`
- Test: `src/engine/GizmoController.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/engine/GizmoController.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Node } from "@babylonjs/core/node";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { LogicalScene } from "./LogicalScene";
import { GizmoController } from "./GizmoController";

function tag(node: Node, globalId: string): void {
  node.metadata = { gltf: { extras: { GlobalId: globalId, IfcType: "IfcWall", Name: globalId } } };
}

describe("GizmoController", () => {
  it("parents selected meshes under a pivot at their center, and restores on clear", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const a = CreateBox("a", { size: 1 }, scene);
    const b = CreateBox("b", { size: 1 }, scene);
    a.position.set(0, 0, 0);
    b.position.set(4, 0, 0);
    tag(a, "GID-A");
    tag(b, "GID-B");
    a.parent = storey;
    b.parent = storey;
    a.computeWorldMatrix(true);
    b.computeWorldMatrix(true);
    const logical = LogicalScene.fromRoots([storey]);

    const held: AbstractMesh[] = [];
    const released: AbstractMesh[] = [];
    const gc = new GizmoController(scene, logical, {
      holdForEdit: (m) => held.push(m),
      releaseAfterEdit: (m) => released.push(m),
      onClear: () => {},
    });

    gc.setSelection(["GID-A", "GID-B"]);
    // Both meshes now share one pivot parent, positioned at their midpoint.
    expect(a.parent).not.toBe(storey);
    expect(a.parent).toBe(b.parent);
    const pivot = a.parent as TransformNode;
    expect(pivot.position.x).toBeCloseTo(2);
    expect(held).toHaveLength(2);

    gc.setSelection([]);
    // Parents restored to the original storey; meshes released.
    expect(a.parent).toBe(storey);
    expect(b.parent).toBe(storey);
    expect(released).toHaveLength(2);

    gc.dispose();
    engine.dispose();
  });

  it("ignores an unknown id and detaches when nothing resolves", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const a = CreateBox("a", { size: 1 }, scene);
    tag(a, "GID-A");
    const logical = LogicalScene.fromRoots([a]);
    const gc = new GizmoController(scene, logical, {
      holdForEdit: () => {},
      releaseAfterEdit: () => {},
      onClear: () => {},
    });

    gc.setSelection(["does-not-exist"]);
    expect(a.parent).toBeNull(); // untouched

    gc.dispose();
    engine.dispose();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/GizmoController.test.ts`
Expected: FAIL — cannot find module `./GizmoController`.

- [ ] **Step 3: Implement GizmoController**

Create `src/engine/GizmoController.ts`:

```ts
import { GizmoManager } from "@babylonjs/core/Gizmos/gizmoManager";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Node } from "@babylonjs/core/node";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { LogicalScene } from "./LogicalScene";
import { groupBoundingCenter } from "./gizmo/groupTransform";

type Mode = "translate" | "rotate" | "scale";

export interface GizmoHooks {
  /** Thaw a frozen mesh so gizmo edits track (Viewer.holdForEdit). */
  holdForEdit: (mesh: AbstractMesh) => void;
  /** Re-freeze a mesh after editing (Viewer.releaseAfterEdit). */
  releaseAfterEdit: (mesh: AbstractMesh) => void;
  /** Esc pressed — owner should clear the selection. */
  onClear: () => void;
}

/** Owns a Babylon GizmoManager plus a temporary pivot TransformNode. On each
 *  selection change it reparents the selected meshes under a pivot at their
 *  bounding-box center and attaches the gizmo there, so 1 or N objects transform
 *  through one code path. W/E/R switch translate/rotate/scale; Esc clears. */
export class GizmoController {
  private readonly manager: GizmoManager;
  private pivot: TransformNode | null = null;
  /** Meshes currently reparented under the pivot, with the parent to restore. */
  private attached: { mesh: AbstractMesh; parent: Node | null }[] = [];
  private mode: Mode = "translate";
  private readonly onKey: (e: KeyboardEvent) => void;

  constructor(
    private readonly scene: Scene,
    private readonly logical: LogicalScene,
    private readonly hooks: GizmoHooks,
  ) {
    this.manager = new GizmoManager(scene);
    // We attach/detach explicitly per selection — don't let clicks auto-attach.
    this.manager.usePointerToAttachGizmos = false;
    this.applyMode();
    this.onKey = (e) => this.handleKey(e);
    window.addEventListener("keydown", this.onKey);
  }

  /** Show the gizmo on the meshes for `ids` (empty → hide). */
  setSelection(ids: string[]): void {
    this.detach();
    const meshes = ids
      .map((id) => this.logical.meshForId(id))
      .filter((m): m is AbstractMesh => !!m);
    if (meshes.length === 0) {
      this.manager.attachToNode(null);
      return;
    }
    for (const mesh of meshes) {
      this.hooks.holdForEdit(mesh); // thaw before we read/refresh its world transform
      mesh.computeWorldMatrix(true);
    }
    const pivot = new TransformNode("gizmo-pivot", this.scene);
    pivot.position = groupBoundingCenter(meshes);
    for (const mesh of meshes) {
      this.attached.push({ mesh, parent: mesh.parent });
      mesh.setParent(pivot); // preserves each mesh's world transform
    }
    this.pivot = pivot;
    this.manager.attachToNode(pivot);
  }

  /** Restore reparented meshes and tear down the current pivot. */
  private detach(): void {
    for (const { mesh, parent } of this.attached) {
      mesh.setParent(parent);
      this.hooks.releaseAfterEdit(mesh);
    }
    this.attached = [];
    this.manager.attachToNode(null);
    this.pivot?.dispose();
    this.pivot = null;
  }

  private applyMode(): void {
    this.manager.positionGizmoEnabled = this.mode === "translate";
    this.manager.rotationGizmoEnabled = this.mode === "rotate";
    this.manager.scaleGizmoEnabled = this.mode === "scale";
    // Re-assert attachment so the freshly enabled gizmo binds to the pivot.
    if (this.pivot) this.manager.attachToNode(this.pivot);
  }

  private handleKey(e: KeyboardEvent): void {
    if (isTextInput(e.target)) return;
    switch (e.key.toLowerCase()) {
      case "w":
        this.mode = "translate";
        this.applyMode();
        break;
      case "e":
        this.mode = "rotate";
        this.applyMode();
        break;
      case "r":
        this.mode = "scale";
        this.applyMode();
        break;
      case "escape":
        this.hooks.onClear();
        break;
      default:
    }
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKey);
    this.detach();
    this.manager.dispose();
  }
}

function isTextInput(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/GizmoController.test.ts`
Expected: PASS (both cases).

> If `GizmoManager` construction throws under `NullEngine`, that is an environment issue, not a logic one — capture the error and report it before continuing; the reparent logic is independently covered by Task 2.

- [ ] **Step 5: Commit**

```bash
git add src/engine/GizmoController.ts src/engine/GizmoController.test.ts
git commit -m "feat: GizmoController with group pivot and W/E/R modes"
```

---

## Task 4: SelectionManager — set-based highlight + shift-aware pick

**Files:**
- Modify: `src/engine/SelectionManager.ts`
- Test: `src/engine/SelectionManager.test.ts`

- [ ] **Step 1: Update the test to the new API**

Replace the body of the single `it(...)` in `src/engine/SelectionManager.test.ts` with this (keep the imports and the `tag` helper at the top of the file unchanged):

```ts
  it("tracks a set of selected ids, resolves picks to ids, and clears on dispose", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const a = CreateBox("a", { size: 1 }, scene);
    const b = CreateBox("b", { size: 1 }, scene);
    tag(a, "GID-A");
    tag(b, "GID-B");
    a.parent = storey;
    b.parent = storey;
    const logical = LogicalScene.fromRoots([storey]);

    const sel = new SelectionManager(scene, logical);
    expect(sel.selectedIds).toEqual([]);

    sel.setSelection(["GID-A"]);
    expect(sel.selectedIds).toEqual(["GID-A"]);

    sel.setSelection(["GID-A", "GID-B"]);
    expect(sel.selectedIds).toEqual(["GID-A", "GID-B"]);

    sel.setSelection(["GID-B"]);
    expect(sel.selectedIds).toEqual(["GID-B"]);

    sel.setSelection([]);
    expect(sel.selectedIds).toEqual([]);

    // setSelection is forgiving of unknown ids (tracked, nothing highlighted).
    sel.setSelection(["does-not-exist"]);
    expect(sel.selectedIds).toEqual(["does-not-exist"]);

    // The pick→id resolution that the pointer observer relies on:
    expect(logical.idForMesh(a)).toBe("GID-A");

    sel.dispose();
    expect(sel.selectedIds).toEqual([]);
    engine.dispose();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/SelectionManager.test.ts`
Expected: FAIL — `setSelection` / `selectedIds` do not exist (the manager still has `selectById` / `selectedId`).

- [ ] **Step 3: Rewrite SelectionManager for set-based selection**

In `src/engine/SelectionManager.ts`:

Replace the `currentId` / `swappedMesh` / `swappedOriginal` fields (lines ~19–23) with:

```ts
  /** Ids currently selected, in insertion order. */
  private selected: string[] = [];
  /** Wireframe meshes whose material we swapped to the yellow paint, with the
   *  original material to restore. Solid meshes use the HighlightLayer instead. */
  private readonly swaps = new Map<Mesh, Material | null>();
```

Replace the `onPick` field declaration with the shift-aware signature:

```ts
  /** Set by the owner (Viewer); fired on a viewport tap. `additive` = shift held. */
  onPick?: (id: string | null, additive: boolean) => void;
```

In the constructor's pointer observer, replace the `this.onPick?.(...)` call with:

```ts
    this.pickObserver = scene.onPointerObservable.add((info) => {
      if (info.type !== PointerEventTypes.POINTERTAP) return;
      const pick = info.pickInfo;
      const mesh = pick?.hit ? pick.pickedMesh : null;
      const additive = !!(info.event as { shiftKey?: boolean }).shiftKey;
      this.onPick?.(mesh ? this.logical.idForMesh(mesh) : null, additive);
    });
```

Replace the `get selectedId()` getter and the `selectById` method with:

```ts
  get selectedIds(): string[] {
    return this.selected;
  }

  /** Highlight exactly the meshes for `ids`, diffing against the current set. */
  setSelection(ids: string[]): void {
    for (const id of this.selected) {
      if (!ids.includes(id)) {
        const mesh = this.logical.meshForId(id);
        if (mesh) this.clearVisual(mesh as Mesh);
      }
    }
    for (const id of ids) {
      if (!this.selected.includes(id)) {
        const mesh = this.logical.meshForId(id);
        if (mesh) this.applyVisual(mesh as Mesh);
      }
    }
    this.selected = [...ids];
  }
```

Replace the `refresh()` method body so it re-applies every selected mesh:

```ts
  /** Re-apply the current selection's visuals — call after a wireframe toggle, which
   *  switches selected meshes between the edge outline and the yellow wireframe paint. */
  refresh(): void {
    const ids = [...this.selected];
    for (const id of ids) {
      const mesh = this.logical.meshForId(id);
      if (mesh) this.clearVisual(mesh as Mesh);
    }
    for (const id of ids) {
      const mesh = this.logical.meshForId(id);
      if (mesh) this.applyVisual(mesh as Mesh);
    }
  }
```

Replace `applyVisual` and `clearVisual` to use the `swaps` map:

```ts
  private applyVisual(mesh: Mesh): void {
    if (mesh.material?.wireframe) {
      this.swaps.set(mesh, mesh.material);
      mesh.material = this.wireframeMaterial();
    } else {
      this.highlight.addMesh(mesh, HIGHLIGHT);
    }
  }

  private clearVisual(mesh: Mesh): void {
    this.highlight.removeMesh(mesh);
    if (this.swaps.has(mesh)) {
      mesh.material = this.swaps.get(mesh) ?? null;
      this.swaps.delete(mesh);
    }
  }
```

Replace the `dispose()` body's selection-restore lines so every swapped mesh is restored:

```ts
  dispose(): void {
    this.scene.onPointerObservable.remove(this.pickObserver);
    for (const [mesh, material] of this.swaps) mesh.material = material;
    this.swaps.clear();
    this.wireMaterial?.dispose();
    this.highlight.dispose();
    this.selected = [];
  }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/SelectionManager.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/SelectionManager.ts src/engine/SelectionManager.test.ts
git commit -m "feat: SelectionManager highlights a set, reports shift on pick"
```

---

## Task 5: Viewer — own the gizmo, route selection set + clear

**Files:**
- Modify: `src/engine/Viewer.ts`

This is engine wiring; it is verified by `npm run build` (typecheck) and the existing engine test suite, plus the manual smoke in Task 8.

- [ ] **Step 1: Add the import**

In `src/engine/Viewer.ts`, after the `import { SelectionManager } ...` line add:

```ts
import { GizmoController } from "./GizmoController";
```

- [ ] **Step 2: Add the field and widen the callbacks**

Replace the `private selection: SelectionManager | null = null;` line with:

```ts
  private selection: SelectionManager | null = null;
  private gizmo: GizmoController | null = null;
```

Replace the `onSelect?: (id: string | null) => void;` declaration with:

```ts
  /** Set by the app to receive a viewport pick: `id` (null to clear), `additive` = shift held. */
  onSelect?: (id: string | null, additive: boolean) => void;
  /** Set by the app; fired when the user presses Esc with the gizmo active. */
  onClearSelection?: () => void;
```

- [ ] **Step 3: Construct the gizmo on load and update the early clear**

In `loadModel`, replace the early `this.onSelect?.(null);` line with:

```ts
    this.onSelect?.(null, false);
```

Replace the selection-wiring block at the end of `loadModel`:

```ts
    this.selection = new SelectionManager(this.scene, this.logical);
    this.selection.onPick = (id) => this.onSelect?.(id);
    this.onTree?.(this.logical.tree);
```

with:

```ts
    this.selection = new SelectionManager(this.scene, this.logical);
    this.selection.onPick = (id, additive) => this.onSelect?.(id, additive);
    this.gizmo = new GizmoController(this.scene, this.logical, {
      holdForEdit: (m) => this.holdForEdit(m),
      releaseAfterEdit: (m) => this.releaseAfterEdit(m),
      onClear: () => this.onClearSelection?.(),
    });
    this.onTree?.(this.logical.tree);
```

- [ ] **Step 4: Replace `selectById` with `setSelection`**

Replace the `selectById` method:

```ts
  /** Highlight an element by logical id, or clear when null. */
  selectById(id: string | null): void {
    this.selection?.selectById(id);
  }
```

with:

```ts
  /** Drive the highlight + gizmo from the full selection set (empty → clear). */
  setSelection(ids: string[]): void {
    this.selection?.setSelection(ids);
    this.gizmo?.setSelection(ids);
  }
```

- [ ] **Step 5: Dispose the gizmo with the selection**

Replace the `disposeSelection` body:

```ts
  private disposeSelection(): void {
    this.selection?.dispose();
    this.selection = null;
    this.logical?.dispose();
    this.logical = null;
  }
```

with (dispose the gizmo first — it depends on `scene` + `logical`):

```ts
  private disposeSelection(): void {
    this.gizmo?.dispose();
    this.gizmo = null;
    this.selection?.dispose();
    this.selection = null;
    this.logical?.dispose();
    this.logical = null;
  }
```

- [ ] **Step 6: Verify the engine compiles and existing tests pass**

Run: `npm run build`
Expected: PASS — no type errors. (`selectById` is now gone; Task 6 updates its only caller in `App.tsx`. If `npm run build` is run before Task 6, expect the App.tsx error there; run `npx vitest run src/engine` to confirm the engine tests pass in isolation.)

Run: `npx vitest run src/engine`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/engine/Viewer.ts
git commit -m "feat: Viewer owns GizmoController, drives selection set + Esc clear"
```

---

## Task 6: App — drive selection set, route shift + Esc

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Subscribe to `selectedIds` and drive `setSelection`**

In `src/App.tsx`, replace:

```ts
  const selectedId = useViewerStore((s) => s.selectedId);
  useEffect(() => {
    viewerRef.current?.selectById(selectedId);
  }, [selectedId]);
```

with:

```ts
  const selectedIds = useViewerStore((s) => s.selectedIds);
  useEffect(() => {
    viewerRef.current?.setSelection(selectedIds);
  }, [selectedIds]);
```

- [ ] **Step 2: Route viewport picks (shift) and Esc to the store**

In the `ViewportCanvas` `onReady` callback, replace:

```ts
          v.onSelect = (id) => useViewerStore.getState().selectElement(id);
```

with:

```ts
          v.onSelect = (id, additive) => {
            const store = useViewerStore.getState();
            if (additive) {
              if (id) store.toggleSelection(id);
            } else {
              store.selectElement(id);
            }
          };
          v.onClearSelection = () => useViewerStore.getState().clearSelection();
```

- [ ] **Step 3: Verify the app compiles**

Run: `npm run build`
Expected: PASS — no type errors.

- [ ] **Step 4: Commit**

```bash
git add src/App.tsx
git commit -m "feat: App drives multi-select set, routes shift-pick and Esc"
```

---

## Task 7: HierarchyPanel — shift-click rows, highlight the whole set

**Files:**
- Modify: `src/ui/HierarchyPanel.tsx`

- [ ] **Step 1: Read `selectedIds` and `toggleSelection` from the store**

In `src/ui/HierarchyPanel.tsx`, after the existing `selectElement` line in `HierarchyPanel`, add:

```ts
  const selectedIds = useViewerStore((s) => s.selectedIds);
  const toggleSelection = useViewerStore((s) => s.toggleSelection);
```

(Leave the existing `const selectedId = useViewerStore((s) => s.selectedId);` line — the expand-ancestors and scroll-into-view effects keep using `selectedId`, i.e. the primary/first selection.)

- [ ] **Step 2: Highlight every selected row and branch on shift-click**

In the `rows.map(...)` JSX, replace the `selected` and `onSelect` props:

```tsx
              selected={id === selectedId}
              ...
              onSelect={() => tree.nodes[id].selectable && selectElement(id)}
```

with:

```tsx
              selected={selectedIds.includes(id)}
              ...
              onSelect={(e) => {
                if (!tree.nodes[id].selectable) return;
                if (e.shiftKey) toggleSelection(id);
                else selectElement(id);
              }}
```

(Keep the other props — `key`, `node`, `depth`, `expanded`, `onToggle`, `registerRef` — unchanged.)

- [ ] **Step 3: Pass the click event through the Row callback**

At the top of the file, add the `MouseEvent` type to the React import — change:

```ts
import { useEffect, useRef, useState, type CSSProperties } from "react";
```

to:

```ts
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
```

Then in the `Row` component's prop types, change:

```ts
  onSelect: () => void;
```

to:

```ts
  onSelect: (e: MouseEvent) => void;
```

The row's outer `<div>` already forwards the event via `onClick={onSelect}` — no change needed there. The chevron `<span>` already calls `e.stopPropagation()`, so toggling expansion never triggers selection.

- [ ] **Step 4: Stop shift-click from selecting page text**

In the row `<div>`'s inline `style` object, add `userSelect: "none"` (so shift-clicking rows toggles selection instead of highlighting text):

```ts
        whiteSpace: "nowrap",
        userSelect: "none",
```

- [ ] **Step 5: Verify it compiles**

Run: `npm run build`
Expected: PASS — no type errors.

- [ ] **Step 6: Commit**

```bash
git add src/ui/HierarchyPanel.tsx
git commit -m "feat: hierarchy rows support shift-click multi-select"
```

---

## Task 8: Full verification

**Files:** none (verification only)

- [ ] **Step 1: Run the whole test suite**

Run: `npm test`
Expected: PASS — all suites green (store, SelectionManager, GizmoController, groupTransform, and the untouched suites).

- [ ] **Step 2: Typecheck + production build**

Run: `npm run build`
Expected: PASS — no type errors, build completes.

- [ ] **Step 3: Manual smoke test**

Run: `npm run dev`, open the app, load a model, and confirm:

- Click an object in the viewport → it highlights and a **translate** gizmo appears at it.
- Press **E** then **R** then **W** → gizmo switches to rotate, scale, translate.
- Drag the gizmo → the object moves/rotates/scales and stays put.
- **Shift-click** a second object (viewport) → both highlight; the gizmo re-centers between them. Dragging moves **both** rigidly.
- **Shift-click** one of the two again → it drops out of the selection; the gizmo re-centers on the remaining one.
- **Shift-click** rows in the **Hierarchy** panel → same add/remove behavior; selected rows all show the accent highlight.
- Click empty space, or press **Esc** → selection clears and the gizmo disappears.
- Load a different model → no stale gizmo or highlight; selection is empty.

- [ ] **Step 4: Final commit (if any manual-fix tweaks were needed)**

```bash
git add -A
git commit -m "chore: selection gizmo + multi-select verification fixes"
```

(Skip if nothing changed in Step 3.)

---

## Notes for the implementer

- **Why thaw on attach, not on drag-start:** the spec mentions `holdForEdit` on drag-start, but `GizmoController` thaws each selected mesh when it attaches the pivot and re-freezes on detach. This is simpler than wiring per-gizmo drag observers and is functionally equivalent — a selected mesh stays editable for as long as it is selected, and frozen meshes are restored the moment selection changes. Static-freeze is off by default, so for most sessions these hooks are no-ops anyway.
- **`setParent` vs `parent =`:** always use `mesh.setParent(node)` (and `setParent(parent)` to restore) — it preserves the mesh's world transform. Assigning `mesh.parent` directly does not, and would make objects jump when selected.
- **Pivot is rebuilt every selection change:** `setSelection` always `detach()`es first, so there is never more than one pivot. Order matters — restore old parents before building the new pivot.
- **`selectedId` is retained** purely so existing single-id readers (the hierarchy expand/scroll effects) keep working; it always equals `selectedIds[0] ?? null`.
