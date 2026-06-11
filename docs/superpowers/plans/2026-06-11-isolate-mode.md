# Isolate Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Shift+X isolate mode that temporarily shows the selected entities, hides other model meshes, and provides an Exit isolate mode overlay.

**Architecture:** Zustand tracks whether isolate mode is active for React rendering only. `Viewer` exposes isolate enter/exit APIs and delegates the temporary render filter to `LogicalScene`. `LogicalScene` keeps hierarchy visibility authoritative and applies isolation by changing mesh `isVisible` values, because disabling non-isolated parent nodes in Babylon would also disable selected descendants.

**Tech Stack:** React 18, Zustand, TypeScript, Babylon.js `AbstractMesh.isVisible`, Vitest, Vite.

---

## File Structure

- Modify `src/state/store.ts`: add `isolateMode` and `setIsolateMode`, reset it on load/reset.
- Modify `src/state/store.test.ts`: test the isolate-mode store slice.
- Modify `src/engine/LogicalScene.ts`: add temporary isolation state and mesh render filtering without mutating `ElementNode.visible`.
- Modify `src/engine/LogicalScene.test.ts`: test isolate visibility, descendant inclusion, hierarchy-hidden nodes, and ancestor preservation.
- Modify `src/engine/Viewer.ts`: expose `enterIsolateMode`, `exitIsolateMode`, and `isIsolateModeActive`.
- Modify `src/engine/Viewer.test.ts`: assert the viewer isolate API exists.
- Create `src/ui/IsolateOverlay.tsx`: render the viewport frame and Exit isolate mode button.
- Create `src/ui/IsolateOverlay.test.ts`: static-render tests for inactive/active overlay.
- Create `src/ui/isolateActions.ts`: pure keyboard predicate for Shift+X.
- Create `src/ui/isolateActions.test.ts`: tests for Shift+X and editable targets.
- Modify `src/App.tsx`: wire the shortcut, viewer API, store flag, and overlay.

This repo currently has local uncommitted hierarchy/rename work in several files. When committing implementation work, stage only the hunks from this feature or skip commits until the worktree is ready.

---

### Task 1: Store Isolate State

**Files:**
- Modify: `src/state/store.test.ts`
- Modify: `src/state/store.ts`

- [ ] **Step 1: Write the failing store test**

Append this block to `src/state/store.test.ts` after the first `describe("viewer store", ...)` block:

```ts
describe("viewer store - isolate mode slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("tracks isolate mode and clears it on load and reset", () => {
    expect(useViewerStore.getState().isolateMode).toBe(false);

    useViewerStore.getState().setIsolateMode(true);
    expect(useViewerStore.getState().isolateMode).toBe(true);

    useViewerStore.getState().requestLoad("fzk");
    expect(useViewerStore.getState().isolateMode).toBe(false);

    useViewerStore.getState().setIsolateMode(true);
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().isolateMode).toBe(false);
  });
});
```

- [ ] **Step 2: Run the focused test to verify it fails**

Run: `npm test -- src/state/store.test.ts`

Expected: FAIL with TypeScript/runtime errors because `isolateMode` and `setIsolateMode` do not exist yet.

- [ ] **Step 3: Add the store state and action**

In `src/state/store.ts`, add this field to `interface ViewerState` near `selectedIds`:

```ts
  /** True while the viewport is temporarily showing only the isolated selection snapshot. */
  isolateMode: boolean;
```

Add this action to `interface ViewerState` near `clearSelection`:

```ts
  setIsolateMode: (on: boolean) => void;
```

Add the default value near `selectedIds: []`:

```ts
  isolateMode: false,
```

Update both load actions so they clear isolation:

```ts
  requestLoad: (id) => set({
    status: "loading",
    modelId: id,
    error: null,
    tree: null,
    selectedId: null,
    selectedIds: [],
    isolateMode: false,
    hasUnsavedChanges: false,
    saveInProgress: false,
  }),
  requestLoadCustom: () => set({
    status: "loading",
    modelId: null,
    error: null,
    tree: null,
    selectedId: null,
    selectedIds: [],
    isolateMode: false,
    hasUnsavedChanges: false,
    saveInProgress: false,
  }),
```

Add the setter near `clearSelection`:

```ts
  setIsolateMode: (isolateMode) => set({ isolateMode }),
```

Update `reset` so it also contains:

```ts
    isolateMode: false,
```

- [ ] **Step 4: Run the focused store test**

Run: `npm test -- src/state/store.test.ts`

Expected: PASS for `viewer store - isolate mode slice`.

---

### Task 2: LogicalScene Temporary Isolation

**Files:**
- Modify: `src/engine/LogicalScene.test.ts`
- Modify: `src/engine/LogicalScene.ts`

- [ ] **Step 1: Write failing LogicalScene tests**

Append these tests inside `describe("LogicalScene", () => { ... })` in `src/engine/LogicalScene.test.ts`, before the real GLB test:

```ts
  it("isolates selected descendants without changing hierarchy visibility", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    const opening = CreateBox("opening", { size: 1 }, scene);
    const slab = CreateBox("slab", { size: 1 }, scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
    tag(wall, "GID-WALL", "IfcWall", "Wall");
    tag(opening, "GID-OPENING", "IfcOpeningElement", "Opening");
    tag(slab, "GID-SLAB", "IfcSlab", "Slab");
    wall.parent = storey;
    opening.parent = wall;
    slab.parent = storey;

    const logical = LogicalScene.fromRoots([storey]);

    expect(logical.setIsolatedSubtrees(["GID-WALL"])).toEqual(["GID-WALL", "GID-OPENING"]);

    expect(logical.tree.nodes["GID-WALL"].visible).toBe(true);
    expect(logical.tree.nodes["GID-OPENING"].visible).toBe(true);
    expect(logical.tree.nodes["GID-SLAB"].visible).toBe(true);
    expect(wall.isVisible).toBe(true);
    expect(opening.isVisible).toBe(true);
    expect(slab.isVisible).toBe(false);

    logical.clearIsolation();

    expect(wall.isVisible).toBe(true);
    expect(opening.isVisible).toBe(true);
    expect(slab.isVisible).toBe(true);

    engine.dispose();
  });

  it("keeps hierarchy-hidden nodes hidden during and after isolation", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    const slab = CreateBox("slab", { size: 1 }, scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
    tag(wall, "GID-WALL", "IfcWall", "Wall");
    tag(slab, "GID-SLAB", "IfcSlab", "Slab");
    wall.parent = storey;
    slab.parent = storey;

    const logical = LogicalScene.fromRoots([storey]);
    logical.setSubtreeVisible("GID-SLAB", false);

    logical.setIsolatedSubtrees(["GID-STOREY"]);

    expect(wall.isEnabled()).toBe(true);
    expect(wall.isVisible).toBe(true);
    expect(slab.isEnabled()).toBe(false);
    expect(slab.isVisible).toBe(false);

    logical.clearIsolation();

    expect(wall.isEnabled()).toBe(true);
    expect(wall.isVisible).toBe(true);
    expect(slab.isEnabled()).toBe(false);
    expect(logical.tree.nodes["GID-SLAB"].visible).toBe(false);

    engine.dispose();
  });

  it("keeps selected children visible even when their parent mesh is not isolated", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const assembly = CreateBox("assembly", { size: 2 }, scene);
    const bolt = CreateBox("bolt", { size: 1 }, scene);
    tag(assembly, "GID-ASSEMBLY", "IfcElementAssembly", "Assembly");
    tag(bolt, "GID-BOLT", "IfcFastener", "Bolt");
    bolt.parent = assembly;

    const logical = LogicalScene.fromRoots([assembly]);

    logical.setIsolatedSubtrees(["GID-BOLT"]);

    expect(assembly.isEnabled()).toBe(true);
    expect(assembly.isVisible).toBe(false);
    expect(bolt.isEnabled()).toBe(true);
    expect(bolt.isVisible).toBe(true);

    logical.clearIsolation();

    expect(assembly.isVisible).toBe(true);
    expect(bolt.isVisible).toBe(true);

    engine.dispose();
  });
```

- [ ] **Step 2: Run the LogicalScene test to verify it fails**

Run: `npm test -- src/engine/LogicalScene.test.ts`

Expected: FAIL because `setIsolatedSubtrees` and `clearIsolation` do not exist.

- [ ] **Step 3: Implement temporary isolation in LogicalScene**

In `src/engine/LogicalScene.ts`, add these private fields to the class:

```ts
  private isolatedIds: Set<string> | null = null;
  private readonly meshVisibilityBeforeIsolation = new Map<string, boolean>();
```

Replace the body of `setSubtreeVisible` with:

```ts
  setSubtreeVisible(id: string, visible: boolean): string[] {
    const ids = this.descendantIds(id);
    for (const nodeId of ids) {
      const node = this.tree.nodes[nodeId];
      if (node) node.visible = visible;
    }
    this.applyEffectiveVisibility();
    return ids;
  }
```

Add these public methods after `setSubtreeVisible`:

```ts
  setIsolatedSubtrees(ids: string[]): string[] {
    const isolated = new Set<string>();
    for (const id of ids) {
      for (const descendantId of this.descendantIds(id)) isolated.add(descendantId);
    }
    this.isolatedIds = isolated.size > 0 ? isolated : null;
    this.applyEffectiveVisibility();
    return [...isolated];
  }

  clearIsolation(): void {
    this.isolatedIds = null;
    this.applyEffectiveVisibility();
  }
```

Add these private helpers before `snapshotTree()`:

```ts
  private applyEffectiveVisibility(): void {
    for (const [id, treeNode] of Object.entries(this.tree.nodes)) {
      const node = this.nodeById.get(id);
      if (node && !node.isDisposed()) node.setEnabled(treeNode.visible);
    }

    if (!this.isolatedIds) {
      this.restoreMeshVisibility();
      return;
    }

    for (const [id, mesh] of this.meshById) {
      if (mesh.isDisposed()) continue;
      if (!this.meshVisibilityBeforeIsolation.has(id)) {
        this.meshVisibilityBeforeIsolation.set(id, mesh.isVisible);
      }
      const baseVisible = this.meshVisibilityBeforeIsolation.get(id) ?? true;
      const hierarchyVisible = this.tree.nodes[id]?.visible !== false;
      mesh.isVisible = baseVisible && hierarchyVisible && this.isolatedIds.has(id);
    }
  }

  private restoreMeshVisibility(): void {
    for (const [id, wasVisible] of this.meshVisibilityBeforeIsolation) {
      const mesh = this.meshById.get(id);
      if (mesh && !mesh.isDisposed()) mesh.isVisible = wasVisible;
    }
    this.meshVisibilityBeforeIsolation.clear();
  }
```

In `deleteSubtrees`, inside the final loop that removes each id, add:

```ts
      this.isolatedIds?.delete(id);
      this.meshVisibilityBeforeIsolation.delete(id);
```

At the end of `deleteSubtrees`, before `return removedIds;`, add:

```ts
    if (this.isolatedIds?.size === 0) this.isolatedIds = null;
    this.applyEffectiveVisibility();
```

In `dispose()`, add:

```ts
    this.isolatedIds = null;
    this.meshVisibilityBeforeIsolation.clear();
```

- [ ] **Step 4: Run the focused LogicalScene test**

Run: `npm test -- src/engine/LogicalScene.test.ts`

Expected: PASS for all LogicalScene tests.

---

### Task 3: Viewer Isolate API

**Files:**
- Modify: `src/engine/Viewer.test.ts`
- Modify: `src/engine/Viewer.ts`

- [ ] **Step 1: Write the failing Viewer API test**

In `src/engine/Viewer.test.ts`, add this assertion to the `describe("Viewer environment API", ...)` block:

```ts
  it("exposes isolate mode methods for the app shortcut and overlay", () => {
    expect(typeof Viewer.prototype.enterIsolateMode).toBe("function");
    expect(typeof Viewer.prototype.exitIsolateMode).toBe("function");
    expect(typeof Viewer.prototype.isIsolateModeActive).toBe("function");
  });
```

- [ ] **Step 2: Run the Viewer test to verify it fails**

Run: `npm test -- src/engine/Viewer.test.ts`

Expected: FAIL because the isolate methods do not exist.

- [ ] **Step 3: Implement the Viewer API**

In `src/engine/Viewer.ts`, add this private field near `selectedIds`:

```ts
  private isolateMode = false;
```

Add these public methods after `setSelection`:

```ts
  /** Temporarily show only the selected subtree snapshot. Returns true when isolation starts. */
  enterIsolateMode(ids: string[]): boolean {
    if (!this.logical || ids.length === 0) return false;
    const isolatedIds = this.logical.setIsolatedSubtrees(ids);
    this.isolateMode = isolatedIds.length > 0;
    if (!this.isolateMode) this.logical.clearIsolation();
    return this.isolateMode;
  }

  /** Restore normal hierarchy-driven visibility after temporary isolation. */
  exitIsolateMode(): void {
    this.isolateMode = false;
    this.logical?.clearIsolation();
  }

  isIsolateModeActive(): boolean {
    return this.isolateMode;
  }
```

At the start of `loadModel`, before `this.instancingPass.revert();`, add:

```ts
    this.exitIsolateMode();
```

At the start of `disposeSelection()`, add:

```ts
    this.exitIsolateMode();
```

- [ ] **Step 4: Run the focused Viewer test**

Run: `npm test -- src/engine/Viewer.test.ts`

Expected: PASS for the new Viewer API test.

---

### Task 4: UI Overlay And Shortcut Predicate

**Files:**
- Create: `src/ui/IsolateOverlay.test.ts`
- Create: `src/ui/IsolateOverlay.tsx`
- Create: `src/ui/isolateActions.test.ts`
- Create: `src/ui/isolateActions.ts`

- [ ] **Step 1: Write failing UI tests**

Create `src/ui/IsolateOverlay.test.ts`:

```ts
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { IsolateOverlay } from "./IsolateOverlay";

describe("IsolateOverlay", () => {
  it("renders nothing when isolate mode is inactive", () => {
    const html = renderToStaticMarkup(createElement(IsolateOverlay, { active: false, onExit: vi.fn() }));

    expect(html).toBe("");
  });

  it("renders an exit button and viewport frame when isolate mode is active", () => {
    const html = renderToStaticMarkup(createElement(IsolateOverlay, { active: true, onExit: vi.fn() }));

    expect(html).toContain("Exit isolate mode");
    expect(html).toContain('aria-label="Isolate mode active"');
  });
});
```

Create `src/ui/isolateActions.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { isIsolateShortcut } from "./isolateActions";

describe("isIsolateShortcut", () => {
  it("matches Shift+X case-insensitively", () => {
    expect(isIsolateShortcut({ key: "X", shiftKey: true, target: null })).toBe(true);
    expect(isIsolateShortcut({ key: "x", shiftKey: true, target: null })).toBe(true);
  });

  it("ignores plain X and editable targets", () => {
    expect(isIsolateShortcut({ key: "x", shiftKey: false, target: null })).toBe(false);
    expect(isIsolateShortcut({ key: "x", shiftKey: true, target: { tagName: "INPUT" } as HTMLElement })).toBe(false);
    expect(isIsolateShortcut({ key: "x", shiftKey: true, target: { tagName: "TEXTAREA" } as HTMLElement })).toBe(false);
    expect(isIsolateShortcut({ key: "x", shiftKey: true, target: { tagName: "DIV", isContentEditable: true } as HTMLElement })).toBe(false);
  });
});
```

- [ ] **Step 2: Run the UI tests to verify they fail**

Run: `npm test -- src/ui/IsolateOverlay.test.ts src/ui/isolateActions.test.ts`

Expected: FAIL because the new modules do not exist.

- [ ] **Step 3: Implement the shortcut predicate**

Create `src/ui/isolateActions.ts`:

```ts
import { isEditableTarget } from "./hierarchyActions";

type KeyboardLike = Pick<KeyboardEvent, "key" | "shiftKey" | "target">;

export function isIsolateShortcut(event: KeyboardLike): boolean {
  return event.shiftKey && event.key.toLowerCase() === "x" && !isEditableTarget(event.target);
}
```

- [ ] **Step 4: Implement the overlay component**

Create `src/ui/IsolateOverlay.tsx`:

```tsx
import type { CSSProperties } from "react";
import { theme, surface } from "./theme";

export function IsolateOverlay({ active, onExit }: { active: boolean; onExit: () => void }) {
  if (!active) return null;

  return (
    <>
      <div aria-label="Isolate mode active" style={frameStyle} />
      <button type="button" onClick={onExit} style={exitButtonStyle}>
        Exit isolate mode
      </button>
    </>
  );
}

const frameStyle: CSSProperties = {
  position: "absolute",
  inset: 6,
  border: `2px solid ${theme.accent}`,
  borderRadius: theme.radius,
  boxShadow: `inset 0 0 0 1px ${theme.accentBorder}`,
  pointerEvents: "none",
  zIndex: 9,
};

const exitButtonStyle: CSSProperties = {
  ...surface,
  position: "absolute",
  top: 14,
  left: "50%",
  transform: "translateX(-50%)",
  zIndex: 12,
  height: 34,
  padding: "0 14px",
  borderRadius: theme.radius,
  border: `1px solid ${theme.accentBorder}`,
  background: theme.accentSoft,
  color: theme.accent,
  font: theme.font,
  fontWeight: 700,
  cursor: "pointer",
};
```

- [ ] **Step 5: Run the UI tests**

Run: `npm test -- src/ui/IsolateOverlay.test.ts src/ui/isolateActions.test.ts`

Expected: PASS for both new test files.

---

### Task 5: App Wiring

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Wire the imports and store selector**

At the top of `src/App.tsx`, add:

```ts
import { IsolateOverlay } from "./ui/IsolateOverlay";
import { isIsolateShortcut } from "./ui/isolateActions";
```

Inside `App`, after the existing `selectedIds` selector, add:

```ts
  const isolateMode = useViewerStore((s) => s.isolateMode);
```

- [ ] **Step 2: Add the exit helper**

Add this function near the other handlers:

```ts
  function handleExitIsolateMode() {
    viewerRef.current?.exitIsolateMode();
    useViewerStore.getState().setIsolateMode(false);
  }
```

- [ ] **Step 3: Extend the keyboard handler**

In the existing `useEffect` that handles Backspace, replace the `onKey` body with:

```ts
    const onKey = (e: KeyboardEvent) => {
      if (isIsolateShortcut(e)) {
        const viewer = viewerRef.current;
        const store = useViewerStore.getState();
        if (!viewer) return;
        e.preventDefault();
        if (store.isolateMode) {
          viewer.exitIsolateMode();
          store.setIsolateMode(false);
          return;
        }
        if (viewer.enterIsolateMode(store.selectedIds)) store.setIsolateMode(true);
        return;
      }

      if (e.key !== "Backspace" || isEditableTarget(e.target)) return;
      const ids = useViewerStore.getState().selectedIds;
      if (ids.length === 0) return;
      e.preventDefault();
      handleHierarchyDelete(ids);
    };
```

- [ ] **Step 4: Render the overlay**

In the returned JSX, render the overlay after `ViewportCanvas` and before `PerfHud`:

```tsx
      <IsolateOverlay active={isolateMode} onExit={handleExitIsolateMode} />
```

- [ ] **Step 5: Run the app-adjacent focused tests**

Run: `npm test -- src/ui/isolateActions.test.ts src/ui/IsolateOverlay.test.ts src/state/store.test.ts src/engine/LogicalScene.test.ts src/engine/Viewer.test.ts`

Expected: PASS.

---

### Task 6: Full Verification

**Files:**
- No code changes.

- [ ] **Step 1: Run the full test suite**

Run: `npm test`

Expected: all tests PASS.

- [ ] **Step 2: Run the production build**

Run: `npm run build`

Expected: TypeScript build and Vite production build complete with exit code 0.

- [ ] **Step 3: Manual smoke check**

Run: `npm run dev -- --host 127.0.0.1`

Expected: Vite prints a local URL. Open the app, load a model, select one or more entities, press Shift+X, verify only those entities remain visible, verify the frame and `Exit isolate mode` button appear, select another visible entity and verify the isolated set does not change, click the exit button, and verify normal visibility returns.

Do not claim completion until Task 6 commands have been run and their output has been read.
