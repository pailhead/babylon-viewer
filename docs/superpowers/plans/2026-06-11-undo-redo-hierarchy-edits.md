# Undo/Redo for Hierarchy Edits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add undo/redo for hierarchy transform, delete, visibility, and material edits via a generic command + history stack, with ⌘/Ctrl+Z / ⌘/Ctrl+Shift+Z and toolbar buttons.

**Architecture:** A `History` two-stack command store owned by `Viewer`. Each edit becomes a `Command` (undo/redo/optional dispose) built at the existing Viewer mutation sites. Delete is reworked from dispose-immediately to soft-delete + retain (`LogicalScene.detachSubtrees`/`restoreSubtrees`/`disposeRemoved`) so it can be reversed; real disposal happens only when a delete command is evicted from the bottom of the undo stack. Transform captures each mesh's world TRS at gizmo drag-start/end. The React store mirrors `canUndo/canRedo` for button state; undo/redo re-select affected nodes through the existing store→viewer selection path. Material edits (live changes to a shared PBR material from the hierarchy row popover) are grouped into one `MaterialCommand` per popover open→close session.

**Tech Stack:** TypeScript, Babylon.js (`@babylonjs/core` v7), React 18, Zustand v4, Vitest v2 (NullEngine for headless engine tests).

**Spec:** [docs/superpowers/specs/2026-06-11-undo-redo-hierarchy-edits-design.md](../specs/2026-06-11-undo-redo-hierarchy-edits-design.md)

**Baseline:** Refreshed against worktree commit `0f01b11` (after the material-editor merge). Verified unchanged vs. the original draft and so Tasks 1–13 apply as written: `GizmoController.ts`, `LogicalScene.deleteSubtrees`, and the `setSubtreeVisible`/`deleteSubtrees` bodies of `Viewer.ts`. Note `store.wireframe` became `wireframeMode` (a view mode — NOT undoable, ignore it), and `ElementNode` gained `hasMaterial?` (carried for free by the `{...node}` spread in `RemovedRecord`). Material editing (`materialEditing.ts`, `Viewer.getMaterialState`/`setMaterialProperty`, `MaterialEditorPopover`) is now present; **Tasks 14–16** add its undo. Texture *assignment* is not wired at this baseline, so material undo covers the five PBR value props only.

**Conventions (read before starting):**
- Run all tests: `npm test`. Run one file: `npx vitest run <path>`. Typecheck: `npx tsc -b`.
- Engine tests build scenes with `new NullEngine()` + `new Scene(engine)` and `CreateBox`/`TransformNode`, tagging nodes via `node.metadata = { gltf: { extras: { GlobalId, IfcType, Name } } }`. Dispose the engine at the end of each test.
- Commit after each task with the message shown in its final step.

---

## File Structure

**New files:**
- `src/engine/history/History.ts` — `Command` + `HistoryState` interfaces and the `History` two-stack store. No Babylon imports; pure and unit-testable.
- `src/engine/history/History.test.ts` — history stack semantics.
- `src/engine/history/commands.ts` — `VisibilityCommand`, `DeleteCommand`, `TransformCommand`, `MaterialCommand`, and the world-transform + material-snapshot helpers.
- `src/engine/history/commands.test.ts` — per-command undo/redo round-trips.
- `src/ui/historyShortcuts.ts` — `isUndoShortcut` / `isRedoShortcut` keyboard predicates.
- `src/ui/historyShortcuts.test.ts` — shortcut predicate tests.

**Modified files:**
- `src/engine/LogicalScene.ts` — add `RemovedRecord` + `detachSubtrees`/`restoreSubtrees`/`disposeRemoved`; remove `deleteSubtrees` (Task 7).
- `src/engine/LogicalScene.test.ts` — add detach/restore/dispose tests; remove the old `deleteSubtrees` test (Task 7).
- `src/engine/GizmoController.ts` — add `onEditStart` hook, pass affected meshes to `onEditStart`/`onEdit`, observe drag starts.
- `src/engine/GizmoController.test.ts` — add a drag-start/end meshes test.
- `src/engine/Viewer.ts` — own a `History`; add `undo`/`redo`, `onHistory`/`onSelectionChange`; route visibility + delete through commands; capture gizmo transforms; clear history on load.
- `src/engine/Viewer.test.ts` — assert `undo`/`redo` exist.
- `src/state/store.ts` — add `canUndo`/`canRedo`/`undoLabel`/`redoLabel`, `setHistory`, `setSelectedIds`.
- `src/state/store.test.ts` — history slice tests.
- `src/App.tsx` — wire `onHistory`/`onSelectionChange`, undo/redo keyboard + handlers, toolbar props.
- `src/ui/SceneToolbar.tsx` — `HistoryToolButtons` component + undo/redo buttons + icons.
- `src/ui/SceneToolbar.test.ts` — `HistoryToolButtons` render test.
- `src/ui/hierarchyActions.ts` — drop "This cannot be undone." from delete copy.
- `src/ui/hierarchyActions.test.ts` — update the copy assertions.
- `src/ui/MaterialEditorPopover.tsx` (Task 16) — `onEditBegin`/`onEditCommit`, fired on popover open/close.
- `src/ui/HierarchyPanel.tsx` (Task 16) — thread material edit begin/commit callbacks to the row popover.
- (`src/engine/Viewer.ts` also gains `beginMaterialEdit`/`commitMaterialEdit` in Task 15; `src/App.tsx` gains the material session handlers in Task 16.)

---

## Task 1: History stack + Command interface

**Files:**
- Create: `src/engine/history/History.ts`
- Test: `src/engine/history/History.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/engine/history/History.test.ts`:

```ts
import { describe, it, expect, vi } from "vitest";
import { History, type Command } from "./History";

function fakeCommand(label: string, log: string[]): Command {
  return {
    label,
    redo: () => log.push(`redo:${label}`),
    undo: () => log.push(`undo:${label}`),
  };
}

describe("History", () => {
  it("executes a command forward and records it as undoable", () => {
    const log: string[] = [];
    const history = new History();
    history.execute(fakeCommand("A", log));
    expect(log).toEqual(["redo:A"]);
    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(false);
  });

  it("undo reverts and redo re-applies", () => {
    const log: string[] = [];
    const history = new History();
    history.execute(fakeCommand("A", log));
    history.undo();
    expect(log).toEqual(["redo:A", "undo:A"]);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(true);
    history.redo();
    expect(log).toEqual(["redo:A", "undo:A", "redo:A"]);
    expect(history.canRedo).toBe(false);
  });

  it("push records an already-applied edit without running it", () => {
    const log: string[] = [];
    const history = new History();
    history.push(fakeCommand("A", log));
    expect(log).toEqual([]);
    expect(history.canUndo).toBe(true);
  });

  it("a new edit clears the redo branch", () => {
    const log: string[] = [];
    const history = new History();
    history.execute(fakeCommand("A", log));
    history.undo();
    expect(history.canRedo).toBe(true);
    history.execute(fakeCommand("B", log));
    expect(history.canRedo).toBe(false);
  });

  it("evicts and disposes the oldest command past the limit", () => {
    const disposeA = vi.fn();
    const history = new History(1);
    history.execute({ label: "A", redo: () => {}, undo: () => {}, dispose: disposeA });
    history.execute({ label: "B", redo: () => {}, undo: () => {} });
    expect(disposeA).toHaveBeenCalledOnce();
    expect(history.canUndo).toBe(true);
  });

  it("does NOT dispose commands cleared from the redo branch", () => {
    const disposeA = vi.fn();
    const history = new History();
    history.execute({ label: "A", redo: () => {}, undo: () => {}, dispose: disposeA });
    history.undo();
    history.execute({ label: "B", redo: () => {}, undo: () => {} });
    expect(disposeA).not.toHaveBeenCalled();
  });

  it("reports labels for the next undo/redo and notifies on change", () => {
    const onChange = vi.fn();
    const history = new History(100, onChange);
    history.execute(fakeCommand("Move", []));
    expect(history.state()).toMatchObject({ canUndo: true, canRedo: false, undoLabel: "Move", redoLabel: null });
    history.undo();
    expect(history.state()).toMatchObject({ canUndo: false, canRedo: true, undoLabel: null, redoLabel: "Move" });
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/history/History.test.ts`
Expected: FAIL — `Cannot find module './History'`.

- [ ] **Step 3: Write the implementation**

Create `src/engine/history/History.ts`:

```ts
/** One reversible edit. `redo` is also the initial forward action for `execute`. */
export interface Command {
  readonly label: string;
  /** Nodes to (re)select when this command's effect is shown, filtered to those
   *  still present, by the Viewer. Optional; the stack itself never reads it. */
  readonly affectedIds?: string[];
  undo(): void;
  redo(): void;
  /** Called ONLY when evicted from the bottom of the undo stack (too old to undo).
   *  Frees resources retained for a possible undo (e.g. soft-deleted nodes). Never
   *  called for redo-branch commands, whose retained state is live in the scene. */
  dispose?(): void;
}

export interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
}

export const DEFAULT_HISTORY_LIMIT = 100;

/** A two-stack undo/redo command store. */
export class History {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];

  constructor(
    private readonly limit: number = DEFAULT_HISTORY_LIMIT,
    private readonly onChange?: (state: HistoryState) => void,
  ) {}

  /** Run a fresh edit forward, then record it. */
  execute(command: Command): void {
    command.redo();
    this.record(command);
  }

  /** Record an edit the caller already applied (e.g. a finished gizmo drag). */
  push(command: Command): void {
    this.record(command);
  }

  private record(command: Command): void {
    this.undoStack.push(command);
    // A new edit invalidates the redo branch. Do NOT dispose those commands: a
    // soft-delete sitting in redo has its nodes live in the scene.
    this.redoStack = [];
    while (this.undoStack.length > this.limit) {
      this.undoStack.shift()?.dispose?.();
    }
    this.emit();
  }

  undo(): Command | null {
    const command = this.undoStack.pop();
    if (!command) return null;
    command.undo();
    this.redoStack.push(command);
    this.emit();
    return command;
  }

  redo(): Command | null {
    const command = this.redoStack.pop();
    if (!command) return null;
    command.redo();
    this.undoStack.push(command);
    this.emit();
    return command;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  state(): HistoryState {
    const top = this.undoStack[this.undoStack.length - 1];
    const next = this.redoStack[this.redoStack.length - 1];
    return {
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      undoLabel: top?.label ?? null,
      redoLabel: next?.label ?? null,
    };
  }

  /** Drop all history. Used on model load/teardown, where the scene (and any
   *  retained nodes) is disposed separately — so we release references only. */
  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.emit();
  }

  private emit(): void {
    this.onChange?.(this.state());
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/history/History.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add src/engine/history/History.ts src/engine/history/History.test.ts
git commit -m "feat: add History command stack for undo/redo"
```

---

## Task 2: LogicalScene soft-delete (detach / restore / dispose)

Add a reversible removal API alongside the existing `deleteSubtrees` (which Task 7 removes once the Viewer no longer calls it).

**Files:**
- Modify: `src/engine/LogicalScene.ts`
- Test: `src/engine/LogicalScene.test.ts`

- [ ] **Step 1: Write the failing test**

Add these tests inside the existing `describe("LogicalScene", ...)` block in `src/engine/LogicalScene.test.ts` (after the existing "deletes a subtree" test). They reuse the file's existing `tag` helper:

```ts
  it("detaches a subtree without disposing, then restores it at its original index", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wallA = CreateBox("wallA", { size: 1 }, scene);
    const wallB = CreateBox("wallB", { size: 1 }, scene);
    const opening = CreateBox("opening", { size: 1 }, scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
    tag(wallA, "GID-WALLA", "IfcWall", "WallA");
    tag(wallB, "GID-WALLB", "IfcWall", "WallB");
    tag(opening, "GID-OPENING", "IfcOpeningElement", "Opening");
    wallA.parent = storey;
    wallB.parent = storey;
    opening.parent = wallB;

    const logical = LogicalScene.fromRoots([storey]);

    const record = logical.detachSubtrees(["GID-WALLB"]);
    expect(record).not.toBeNull();
    // Removed from the tree...
    expect(logical.tree.nodes["GID-WALLB"]).toBeUndefined();
    expect(logical.tree.nodes["GID-OPENING"]).toBeUndefined();
    expect(logical.tree.nodes["GID-STOREY"].childIds).toEqual(["GID-WALLA"]);
    // ...but NOT disposed, and detached + hidden.
    expect(wallB.isDisposed()).toBe(false);
    expect(opening.isDisposed()).toBe(false);
    expect(wallB.isEnabled()).toBe(false);
    expect(wallB.parent).toBeNull();

    logical.restoreSubtrees(record!);
    // Back in the tree at the original child index (after WallA).
    expect(logical.tree.nodes["GID-STOREY"].childIds).toEqual(["GID-WALLA", "GID-WALLB"]);
    expect(logical.tree.nodes["GID-WALLB"]).toBeDefined();
    expect(logical.tree.nodes["GID-OPENING"].parentId).toBe("GID-WALLB");
    expect(wallB.parent).toBe(storey);
    expect(logical.meshForId("GID-WALLB")).toBe(wallB);
    expect(wallB.isEnabled()).toBe(true);

    engine.dispose();
  });

  it("disposes retained nodes only when disposeRemoved is called", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
    tag(wall, "GID-WALL", "IfcWall", "Wall");
    wall.parent = storey;

    const logical = LogicalScene.fromRoots([storey]);
    const record = logical.detachSubtrees(["GID-WALL"])!;
    expect(wall.isDisposed()).toBe(false);

    logical.disposeRemoved(record);
    expect(wall.isDisposed()).toBe(true);

    engine.dispose();
  });

  it("restores a detached root at its original root index", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const a = CreateBox("a", { size: 1 }, scene);
    const b = CreateBox("b", { size: 1 }, scene);
    const c = CreateBox("c", { size: 1 }, scene);
    tag(a, "GID-A", "IfcWall", "A");
    tag(b, "GID-B", "IfcWall", "B");
    tag(c, "GID-C", "IfcWall", "C");

    const logical = LogicalScene.fromRoots([a, b, c]);
    expect(logical.tree.rootIds).toEqual(["GID-A", "GID-B", "GID-C"]);

    const record = logical.detachSubtrees(["GID-B"])!;
    expect(logical.tree.rootIds).toEqual(["GID-A", "GID-C"]);

    logical.restoreSubtrees(record);
    expect(logical.tree.rootIds).toEqual(["GID-A", "GID-B", "GID-C"]);

    engine.dispose();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/LogicalScene.test.ts`
Expected: FAIL — `logical.detachSubtrees is not a function`.

- [ ] **Step 3: Add the `RemovedRecord` type and an `insertAt` helper**

In `src/engine/LogicalScene.ts`, add this exported interface just above `export class LogicalScene {` and the helper function at the bottom of the file (next to `realRoots`). Keep the existing imports; `ElementNode` and `Node` are already imported as types, `AbstractMesh` as a value:

```ts
export interface RemovedRecord {
  /** Deep-copied ElementNode data for every removed id (childIds cloned). */
  nodes: ElementNode[];
  /** Removed ids that were selectable meshes, for meshById restore. */
  meshIds: string[];
  /** Babylon node reference for every removed id (kept alive while detached). */
  sceneNodes: Map<string, Node>;
  /** For each top-level removed node: how to re-insert it. */
  placements: {
    id: string;
    parentId: string | null;
    index: number;
    babylonParent: Node | null;
  }[];
}
```

Add at the bottom of the file (module scope):

```ts
function insertAt(list: string[], index: number, value: string): void {
  const at = index < 0 || index > list.length ? list.length : index;
  list.splice(at, 0, value);
}
```

- [ ] **Step 4: Add the three methods**

In `src/engine/LogicalScene.ts`, add these methods to the `LogicalScene` class, immediately after the existing `deleteSubtrees` method (do not remove `deleteSubtrees` yet):

```ts
  /** Remove subtrees from the logical tree and hide+detach their top Babylon nodes
   *  WITHOUT disposing them, returning everything needed to restore. Returns null
   *  when `ids` resolve to nothing. */
  detachSubtrees(ids: string[]): RemovedRecord | null {
    const removed = new Set<string>();
    for (const id of ids) {
      for (const descendantId of this.descendantIds(id)) removed.add(descendantId);
    }
    if (removed.size === 0) return null;

    const removedIds = [...removed];
    const topIds = removedIds.filter((id) => {
      const parentId = this.tree.nodes[id]?.parentId;
      return !parentId || !removed.has(parentId);
    });

    // Capture restore data BEFORE mutating anything.
    const nodes = removedIds.map((id) => {
      const node = this.tree.nodes[id];
      return { ...node, childIds: [...node.childIds] };
    });
    const meshIds = removedIds.filter((id) => this.meshById.has(id));
    const sceneNodes = new Map<string, Node>();
    for (const id of removedIds) {
      const node = this.nodeById.get(id);
      if (node) sceneNodes.set(id, node);
    }
    const placements = topIds.map((id) => {
      const parentId = this.tree.nodes[id].parentId;
      const index =
        parentId === null
          ? this.tree.rootIds.indexOf(id)
          : this.tree.nodes[parentId].childIds.indexOf(id);
      return { id, parentId, index, babylonParent: this.nodeById.get(id)?.parent ?? null };
    });

    // Prune logical references.
    this.tree.rootIds = this.tree.rootIds.filter((id) => !removed.has(id));
    for (const node of Object.values(this.tree.nodes)) {
      if (removed.has(node.id)) continue;
      node.childIds = node.childIds.filter((id) => !removed.has(id));
    }

    // Detach + hide top Babylon nodes; keep them alive for a possible restore.
    for (const id of topIds) {
      const node = this.nodeById.get(id);
      if (node && !node.isDisposed()) {
        node.setEnabled(false);
        node.setParent(null);
      }
    }

    for (const id of removedIds) {
      delete this.tree.nodes[id];
      this.meshById.delete(id);
      this.nodeById.delete(id);
      this.isolatedIds?.delete(id);
      this.meshVisibilityBeforeIsolation.delete(id);
    }
    if (this.isolatedIds?.size === 0) this.isolatedIds = null;

    this.applyEffectiveVisibility();
    return { nodes, meshIds, sceneNodes, placements };
  }

  /** Inverse of detachSubtrees: re-add nodes at their original positions and
   *  re-attach their top Babylon nodes. */
  restoreSubtrees(record: RemovedRecord): void {
    for (const node of record.nodes) {
      this.tree.nodes[node.id] = { ...node, childIds: [...node.childIds] };
      const sceneNode = record.sceneNodes.get(node.id);
      if (sceneNode) this.nodeById.set(node.id, sceneNode);
    }
    for (const id of record.meshIds) {
      const sceneNode = record.sceneNodes.get(id);
      if (sceneNode) this.meshById.set(id, sceneNode as AbstractMesh);
    }

    for (const placement of record.placements) {
      const sceneNode = record.sceneNodes.get(placement.id);
      if (sceneNode && !sceneNode.isDisposed()) sceneNode.setParent(placement.babylonParent);
      if (placement.parentId === null) {
        insertAt(this.tree.rootIds, placement.index, placement.id);
      } else {
        const parent = this.tree.nodes[placement.parentId];
        if (parent) insertAt(parent.childIds, placement.index, placement.id);
      }
    }

    this.applyEffectiveVisibility();
  }

  /** Permanently dispose the retained Babylon nodes from a removal record.
   *  Disposing each top node cascades to its descendants. */
  disposeRemoved(record: RemovedRecord): void {
    for (const placement of record.placements) {
      const node = record.sceneNodes.get(placement.id);
      if (node && !node.isDisposed()) node.dispose();
    }
  }
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/engine/LogicalScene.test.ts`
Expected: PASS (all existing tests plus the 3 new ones).

- [ ] **Step 6: Commit**

```bash
git add src/engine/LogicalScene.ts src/engine/LogicalScene.test.ts
git commit -m "feat: add reversible detach/restore/dispose to LogicalScene"
```

---

## Task 3: VisibilityCommand

**Files:**
- Create: `src/engine/history/commands.ts`
- Test: `src/engine/history/commands.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/engine/history/commands.test.ts` with the shared imports and the first test:

```ts
import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Node } from "@babylonjs/core/node";
import { LogicalScene } from "../LogicalScene";
import { VisibilityCommand } from "./commands";

function tag(node: Node, globalId: string): void {
  node.metadata = { gltf: { extras: { GlobalId: globalId, IfcType: "IfcWall", Name: globalId } } };
}

describe("VisibilityCommand", () => {
  it("hides on redo and shows on undo", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    tag(storey, "GID-STOREY");
    tag(wall, "GID-WALL");
    wall.parent = storey;
    const logical = LogicalScene.fromRoots([storey]);

    const command = new VisibilityCommand(logical, "GID-WALL", false, "Hide Wall");
    command.redo();
    expect(logical.tree.nodes["GID-WALL"].visible).toBe(false);
    expect(wall.isEnabled()).toBe(false);

    command.undo();
    expect(logical.tree.nodes["GID-WALL"].visible).toBe(true);
    expect(wall.isEnabled()).toBe(true);

    engine.dispose();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/history/commands.test.ts`
Expected: FAIL — `Cannot find module './commands'`.

- [ ] **Step 3: Write the implementation**

Create `src/engine/history/commands.ts`:

```ts
import type { LogicalScene } from "../LogicalScene";
import type { Command } from "./History";

/** Show/hide a hierarchy subtree. Wraps LogicalScene.setSubtreeVisible. */
export class VisibilityCommand implements Command {
  readonly label: string;
  readonly affectedIds: string[];

  constructor(
    private readonly logical: LogicalScene,
    private readonly id: string,
    private readonly visible: boolean,
    label: string,
  ) {
    this.label = label;
    this.affectedIds = [id];
  }

  redo(): void {
    this.logical.setSubtreeVisible(this.id, this.visible);
  }

  undo(): void {
    this.logical.setSubtreeVisible(this.id, !this.visible);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/history/commands.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/history/commands.ts src/engine/history/commands.test.ts
git commit -m "feat: add VisibilityCommand"
```

---

## Task 4: DeleteCommand

**Files:**
- Modify: `src/engine/history/commands.ts`
- Test: `src/engine/history/commands.test.ts`

- [ ] **Step 1: Write the failing test**

Add `DeleteCommand` to the import line in `src/engine/history/commands.test.ts`:

```ts
import { VisibilityCommand, DeleteCommand } from "./commands";
```

Add this test after the `VisibilityCommand` describe block:

```ts
describe("DeleteCommand", () => {
  it("removes a subtree on redo, restores it on undo, frees it on dispose", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    tag(storey, "GID-STOREY");
    tag(wall, "GID-WALL");
    wall.parent = storey;
    const logical = LogicalScene.fromRoots([storey]);

    const command = new DeleteCommand(logical, ["GID-WALL"], "Delete Wall");

    command.redo();
    expect(logical.tree.nodes["GID-WALL"]).toBeUndefined();
    expect(wall.isDisposed()).toBe(false); // soft delete

    command.undo();
    expect(logical.tree.nodes["GID-WALL"]).toBeDefined();
    expect(logical.meshForId("GID-WALL")).toBe(wall);

    command.redo(); // re-delete
    expect(logical.tree.nodes["GID-WALL"]).toBeUndefined();
    command.dispose();
    expect(wall.isDisposed()).toBe(true);

    expect(command.affectedIds).toEqual(["GID-WALL"]);

    engine.dispose();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/history/commands.test.ts`
Expected: FAIL — `DeleteCommand` is not exported.

- [ ] **Step 3: Write the implementation**

In `src/engine/history/commands.ts`, update the imports and add the class:

```ts
import type { LogicalScene, RemovedRecord } from "../LogicalScene";
```

```ts
/** Soft-delete a set of subtrees. redo detaches+retains; undo restores; dispose
 *  (eviction only) performs the real Babylon dispose. */
export class DeleteCommand implements Command {
  private record: RemovedRecord | null = null;

  constructor(
    private readonly logical: LogicalScene,
    private readonly ids: string[],
    readonly label: string,
  ) {}

  redo(): void {
    this.record = this.logical.detachSubtrees(this.ids);
  }

  undo(): void {
    if (this.record) this.logical.restoreSubtrees(this.record);
  }

  dispose(): void {
    if (this.record) this.logical.disposeRemoved(this.record);
  }

  /** Top-level ids the user asked to delete, for re-selection on undo. */
  get affectedIds(): string[] {
    return this.ids;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/history/commands.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/history/commands.ts src/engine/history/commands.test.ts
git commit -m "feat: add DeleteCommand with soft-delete retain"
```

---

## Task 5: TransformCommand

**Files:**
- Modify: `src/engine/history/commands.ts`
- Test: `src/engine/history/commands.test.ts`

- [ ] **Step 1: Write the failing test**

Add to the import line in `src/engine/history/commands.test.ts`:

```ts
import { VisibilityCommand, DeleteCommand, TransformCommand, readWorldTransform, isMeaningfulTransform } from "./commands";
```

Add this describe block:

```ts
describe("TransformCommand", () => {
  it("restores the before-world-transform on undo and re-applies after on redo", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const parent = new TransformNode("p", scene);
    parent.position.set(1, 0, 0);
    const mesh = CreateBox("m", { size: 1 }, scene);
    mesh.parent = parent;
    mesh.position.set(0, 0, 0);

    const before = readWorldTransform(mesh); // world y = 0
    mesh.position.set(0, 5, 0);
    const after = readWorldTransform(mesh); // world y = 5

    const command = new TransformCommand(
      [{ mesh, before, after }],
      () => {},
      () => {},
      "Move 1 object",
      ["m-id"],
    );

    command.undo();
    mesh.computeWorldMatrix(true);
    expect(mesh.getAbsolutePosition().x).toBeCloseTo(1); // parent offset preserved
    expect(mesh.getAbsolutePosition().y).toBeCloseTo(0);

    command.redo();
    mesh.computeWorldMatrix(true);
    expect(mesh.getAbsolutePosition().y).toBeCloseTo(5);

    expect(command.affectedIds).toEqual(["m-id"]);
    engine.dispose();
  });

  it("isMeaningfulTransform ignores sub-epsilon moves", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const mesh = CreateBox("m", { size: 1 }, scene);
    const before = readWorldTransform(mesh);
    const after = readWorldTransform(mesh);
    expect(isMeaningfulTransform([{ mesh, before, after }])).toBe(false);
    engine.dispose();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/history/commands.test.ts`
Expected: FAIL — `TransformCommand` / `readWorldTransform` not exported.

- [ ] **Step 3: Write the implementation**

In `src/engine/history/commands.ts`, add these imports at the top:

```ts
import { Vector3, Quaternion } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
```

Add the types, helpers, and class:

```ts
export interface TransformState {
  position: Vector3;
  rotationQuaternion: Quaternion;
  scaling: Vector3;
}

export interface TransformEntry {
  mesh: AbstractMesh;
  before: TransformState;
  after: TransformState;
}

type FreezeHook = (mesh: AbstractMesh) => void;

/** Decompose a mesh's current WORLD matrix into position/quaternion/scaling. */
export function readWorldTransform(mesh: AbstractMesh): TransformState {
  mesh.computeWorldMatrix(true);
  const position = new Vector3();
  const rotationQuaternion = new Quaternion();
  const scaling = new Vector3();
  mesh.getWorldMatrix().decompose(scaling, rotationQuaternion, position);
  return { position, rotationQuaternion, scaling };
}

/** Set a mesh's WORLD transform, re-baking under its current parent. Thaws and
 *  re-freezes around the write so static-frozen meshes accept it. */
function applyWorldTransform(mesh: AbstractMesh, state: TransformState, hold: FreezeHook, release: FreezeHook): void {
  hold(mesh);
  const parent = mesh.parent;
  mesh.setParent(null);
  mesh.position.copyFrom(state.position);
  mesh.rotationQuaternion = state.rotationQuaternion.clone();
  mesh.scaling.copyFrom(state.scaling);
  mesh.setParent(parent);
  release(mesh);
}

/** True when any entry's before/after differ beyond epsilon. */
export function isMeaningfulTransform(entries: TransformEntry[], epsilon = 1e-5): boolean {
  return entries.some(
    (e) =>
      !e.before.position.equalsWithEpsilon(e.after.position, epsilon) ||
      !e.before.rotationQuaternion.equalsWithEpsilon(e.after.rotationQuaternion, epsilon) ||
      !e.before.scaling.equalsWithEpsilon(e.after.scaling, epsilon),
  );
}

/** Restore/re-apply a finished gizmo drag across one or more meshes. */
export class TransformCommand implements Command {
  constructor(
    private readonly entries: TransformEntry[],
    private readonly hold: FreezeHook,
    private readonly release: FreezeHook,
    readonly label: string,
    readonly affectedIds: string[],
  ) {}

  redo(): void {
    for (const entry of this.entries) applyWorldTransform(entry.mesh, entry.after, this.hold, this.release);
  }

  undo(): void {
    for (const entry of this.entries) applyWorldTransform(entry.mesh, entry.before, this.hold, this.release);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/history/commands.test.ts`
Expected: PASS (all command tests).

- [ ] **Step 5: Commit**

```bash
git add src/engine/history/commands.ts src/engine/history/commands.test.ts
git commit -m "feat: add TransformCommand with world-transform capture"
```

---

## Task 6: GizmoController drag-start/end hooks

Report the affected meshes on drag start and drag end so the Viewer can snapshot world transforms.

**Files:**
- Modify: `src/engine/GizmoController.ts`
- Test: `src/engine/GizmoController.test.ts`

- [ ] **Step 1: Write the failing test**

Add this test inside the existing `describe("GizmoController", ...)` block in `src/engine/GizmoController.test.ts`:

```ts
  it("reports the attached meshes on drag start and drag end", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const a = CreateBox("a", { size: 1 }, scene);
    tag(a, "GID-A");
    const logical = LogicalScene.fromRoots([a]);

    const starts: AbstractMesh[][] = [];
    const ends: AbstractMesh[][] = [];
    const gc = new GizmoController(scene, logical, {
      holdForEdit: () => {},
      releaseAfterEdit: () => {},
      onClear: () => {},
      onEditStart: (meshes) => starts.push(meshes),
      onEdit: (meshes) => ends.push(meshes),
    } as any);

    gc.setSelection(["GID-A"]);
    (gc as any).manager.gizmos.positionGizmo.onDragStartObservable.notifyObservers({});
    (gc as any).manager.gizmos.positionGizmo.onDragEndObservable.notifyObservers({});

    expect(starts[0]).toContain(a);
    expect(ends[0]).toContain(a);

    gc.dispose();
    engine.dispose();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/GizmoController.test.ts`
Expected: FAIL — `starts[0]` is undefined (onEditStart never fires).

- [ ] **Step 3: Update `GizmoHooks` and the drag observers**

In `src/engine/GizmoController.ts`:

Replace the `onEdit` line in the `GizmoHooks` interface:

```ts
  /** Fired when a gizmo drag finishes; receives the meshes that may have moved. */
  onEdit?: (meshes: AbstractMesh[]) => void;
  /** Fired when a gizmo drag begins; receives the meshes about to move. */
  onEditStart?: (meshes: AbstractMesh[]) => void;
```

Rename the field `observedDragEndGizmos` to `observedDragGizmos`:

```ts
  private readonly observedDragGizmos = new WeakSet<object>();
```

Replace the `observeDragEnds` method with `observeDrags`, and add `attachedMeshes`:

```ts
  private observeDrags(): void {
    for (const gizmo of [
      this.manager.gizmos.positionGizmo,
      this.manager.gizmos.rotationGizmo,
      this.manager.gizmos.scaleGizmo,
    ]) {
      if (!gizmo || this.observedDragGizmos.has(gizmo)) continue;
      gizmo.onDragStartObservable.add(() => this.hooks.onEditStart?.(this.attachedMeshes()));
      gizmo.onDragEndObservable.add(() => this.hooks.onEdit?.(this.attachedMeshes()));
      this.observedDragGizmos.add(gizmo);
    }
  }

  /** Live, non-disposed meshes currently reparented under the pivot. */
  private attachedMeshes(): AbstractMesh[] {
    return this.attached.map((a) => a.mesh).filter((m) => !m.isDisposed());
  }
```

Update the call site in `applyMode` from `this.observeDragEnds();` to `this.observeDrags();`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/GizmoController.test.ts`
Expected: PASS (existing tests including "reports an edit when the active gizmo drag ends" still pass; the new test passes).

- [ ] **Step 5: Commit**

```bash
git add src/engine/GizmoController.ts src/engine/GizmoController.test.ts
git commit -m "feat: report affected meshes on gizmo drag start/end"
```

---

## Task 7: Viewer history core (undo/redo, route delete + visibility)

**Files:**
- Modify: `src/engine/Viewer.ts`
- Modify: `src/engine/LogicalScene.ts` (remove now-unused `deleteSubtrees`)
- Modify: `src/engine/LogicalScene.test.ts` (remove the old `deleteSubtrees` test)
- Test: `src/engine/Viewer.test.ts`

- [ ] **Step 1: Write the failing test**

In `src/engine/Viewer.test.ts`, add to the `describe("Viewer environment API", ...)` block:

```ts
  it("exposes undo and redo for the history toolbar", () => {
    expect(typeof Viewer.prototype.undo).toBe("function");
    expect(typeof Viewer.prototype.redo).toBe("function");
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/Viewer.test.ts`
Expected: FAIL — `undo`/`redo` are not functions.

- [ ] **Step 3: Add imports, history field, and callbacks**

In `src/engine/Viewer.ts`, add imports after the existing engine imports:

```ts
import { History, DEFAULT_HISTORY_LIMIT, type Command, type HistoryState } from "./history/History";
import { VisibilityCommand, DeleteCommand } from "./history/commands";
```

Add the history field next to the other private fields (e.g. after `private isolateMode = false;`):

```ts
  private readonly history = new History(DEFAULT_HISTORY_LIMIT, (state) => this.onHistory?.(state));
```

Add two callbacks next to the existing `onSceneEdit?` declaration:

```ts
  /** Set by the app to receive history button state after every edit/undo/redo. */
  onHistory?: (state: HistoryState) => void;
  /** Set by the app; fired on undo/redo with the ids to (re)select. */
  onSelectionChange?: (ids: string[]) => void;
```

- [ ] **Step 4: Add `undo`/`redo` and the re-selection helper**

In `src/engine/Viewer.ts`, add these methods (e.g. just after `setSelection`):

```ts
  /** Revert the most recent edit, re-selecting the nodes it affected. */
  undo(): void {
    this.setSelection([]); // detach the gizmo pivot before mutating transforms
    const command = this.history.undo();
    if (!command) return;
    this.afterHistoryApply(command);
  }

  /** Re-apply the most recently undone edit. */
  redo(): void {
    this.setSelection([]);
    const command = this.history.redo();
    if (!command) return;
    this.afterHistoryApply(command);
  }

  private afterHistoryApply(command: Command): void {
    if (this.logical) this.onTree?.(this.logical.snapshotTree());
    const present = (command.affectedIds ?? []).filter((id) => this.logical?.tree.nodes[id]);
    this.onSelectionChange?.(present);
    this.onSceneEdit?.();
  }

  private nodeLabel(id: string): string {
    return this.logical?.tree.nodes[id]?.name ?? id;
  }
```

- [ ] **Step 5: Route `setSubtreeVisible` through a VisibilityCommand**

Replace the body of `setSubtreeVisible` in `src/engine/Viewer.ts` with:

```ts
  setSubtreeVisible(id: string, visible: boolean): string[] {
    if (!this.logical) return [];
    const affected = this.logical.descendantIds(id);
    if (affected.length === 0) return [];
    if (!visible) {
      const hidden = new Set(affected);
      this.setSelection(this.selectedIds.filter((selectedId) => !hidden.has(selectedId)));
    }
    const label = `${visible ? "Show" : "Hide"} ${this.nodeLabel(id)}`;
    this.history.execute(new VisibilityCommand(this.logical, id, visible, label));
    this.onTree?.(this.logical.snapshotTree());
    return affected;
  }
```

- [ ] **Step 6: Route `deleteSubtrees` through a DeleteCommand**

Replace the body of `deleteSubtrees` in `src/engine/Viewer.ts` with:

```ts
  deleteSubtrees(ids: string[]): string[] {
    if (!this.logical) return [];
    const affected = new Set<string>();
    for (const id of ids) {
      for (const descendantId of this.logical.descendantIds(id)) affected.add(descendantId);
    }
    if (affected.size === 0) return [];
    this.setSelection(this.selectedIds.filter((selectedId) => !affected.has(selectedId)));
    const label = ids.length === 1 ? `Delete ${this.nodeLabel(ids[0])}` : `Delete ${ids.length} items`;
    this.history.execute(new DeleteCommand(this.logical, ids, label));
    this.onTree?.(this.logical.snapshotTree());
    return [...affected];
  }
```

- [ ] **Step 7: Clear history on load and dispose**

In `loadModel`, add `this.history.clear();` immediately before the final `this.onTree?.(this.logical.snapshotTree());` line.

In `dispose`, add `this.history.clear();` as the first statement.

- [ ] **Step 8: Remove the now-unused `LogicalScene.deleteSubtrees`**

In `src/engine/LogicalScene.ts`, delete the entire `deleteSubtrees(ids: string[]): string[] { ... }` method (the Viewer no longer calls it; deletes flow through `detachSubtrees`).

In `src/engine/LogicalScene.test.ts`, delete the test `it("deletes a subtree and prunes parent/root references", ...)` (its behavior is now covered by the detach/restore/dispose tests from Task 2).

- [ ] **Step 9: Run tests + typecheck to verify everything passes**

Run: `npx vitest run src/engine/Viewer.test.ts src/engine/LogicalScene.test.ts`
Expected: PASS.

Run: `npx tsc -b`
Expected: no errors (confirms no remaining `deleteSubtrees` callers).

- [ ] **Step 10: Commit**

```bash
git add src/engine/Viewer.ts src/engine/LogicalScene.ts src/engine/LogicalScene.test.ts src/engine/Viewer.test.ts
git commit -m "feat: route delete and visibility through the history stack"
```

---

## Task 8: Viewer transform capture (gizmo → TransformCommand)

**Files:**
- Modify: `src/engine/Viewer.ts`

- [ ] **Step 1: Add imports and the pending-transform field**

In `src/engine/Viewer.ts`, extend the commands import:

```ts
import {
  VisibilityCommand,
  DeleteCommand,
  TransformCommand,
  readWorldTransform,
  isMeaningfulTransform,
  type TransformState,
  type TransformEntry,
} from "./history/commands";
```

Add a field next to the other private fields:

```ts
  private transformBefore: { mesh: AbstractMesh; before: TransformState }[] | null = null;
```

- [ ] **Step 2: Add begin/commit transform handlers**

In `src/engine/Viewer.ts`, add these methods (e.g. after `afterHistoryApply`):

```ts
  /** Snapshot world transforms when a gizmo drag starts. */
  private beginTransform(meshes: AbstractMesh[]): void {
    this.transformBefore = meshes.map((mesh) => ({ mesh, before: readWorldTransform(mesh) }));
  }

  /** On drag end, record a TransformCommand if anything actually moved. */
  private commitTransform(): void {
    const before = this.transformBefore;
    this.transformBefore = null;
    if (!before || !this.logical) return;
    const entries: TransformEntry[] = before
      .filter((b) => !b.mesh.isDisposed())
      .map((b) => ({ mesh: b.mesh, before: b.before, after: readWorldTransform(b.mesh) }));
    if (entries.length === 0 || !isMeaningfulTransform(entries)) return;

    const affectedIds = entries
      .map((entry) => this.logical!.idForMesh(entry.mesh))
      .filter((id): id is string => id !== null);
    const label = `Move ${entries.length} object${entries.length === 1 ? "" : "s"}`;
    this.history.push(
      new TransformCommand(
        entries,
        (mesh) => this.holdForEdit(mesh),
        (mesh) => this.releaseAfterEdit(mesh),
        label,
        affectedIds,
      ),
    );
    this.onSceneEdit?.();
  }
```

- [ ] **Step 3: Wire the gizmo hooks in `loadModel`**

In `loadModel`, replace the `GizmoController` construction's hook object so `onEditStart` and `onEdit` route to the new handlers:

```ts
    this.gizmo = new GizmoController(this.scene, this.logical, {
      holdForEdit: (m) => this.holdForEdit(m),
      releaseAfterEdit: (m) => this.releaseAfterEdit(m),
      onClear: () => this.onClearSelection?.(),
      onEditStart: (meshes) => this.beginTransform(meshes),
      onEdit: () => this.commitTransform(),
    });
```

Also add `this.transformBefore = null;` inside `disposeSelection` (after `this.selectedIds = [];`) so a stale snapshot never survives a model swap.

- [ ] **Step 4: Verify typecheck and the existing Viewer tests**

Run: `npx tsc -b`
Expected: no errors.

Run: `npx vitest run src/engine/Viewer.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/Viewer.ts
git commit -m "feat: capture gizmo transforms into the history stack"
```

---

## Task 9: Store history slice

**Files:**
- Modify: `src/state/store.ts`
- Test: `src/state/store.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/state/store.test.ts`:

```ts
describe("viewer store — history slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("starts empty and records can-undo/redo and labels", () => {
    expect(useViewerStore.getState().canUndo).toBe(false);
    expect(useViewerStore.getState().canRedo).toBe(false);

    useViewerStore.getState().setHistory({ canUndo: true, canRedo: false, undoLabel: "Move 1 object", redoLabel: null });
    expect(useViewerStore.getState().canUndo).toBe(true);
    expect(useViewerStore.getState().undoLabel).toBe("Move 1 object");
  });

  it("clears history flags on load and reset", () => {
    useViewerStore.getState().setHistory({ canUndo: true, canRedo: true, undoLabel: "x", redoLabel: "y" });
    useViewerStore.getState().requestLoad("fzk");
    expect(useViewerStore.getState().canUndo).toBe(false);
    expect(useViewerStore.getState().canRedo).toBe(false);
    expect(useViewerStore.getState().undoLabel).toBeNull();

    useViewerStore.getState().setHistory({ canUndo: true, canRedo: true, undoLabel: "x", redoLabel: "y" });
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().canUndo).toBe(false);
  });

  it("setSelectedIds replaces the full selection and syncs selectedId", () => {
    useViewerStore.getState().setSelectedIds(["a", "b"]);
    expect(useViewerStore.getState().selectedIds).toEqual(["a", "b"]);
    expect(useViewerStore.getState().selectedId).toBe("a");

    useViewerStore.getState().setSelectedIds([]);
    expect(useViewerStore.getState().selectedId).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/state/store.test.ts`
Expected: FAIL — `setHistory` is not a function.

- [ ] **Step 3: Add the fields and actions**

In `src/state/store.ts`, add to the `ViewerState` interface (after `saveInProgress: boolean;`):

```ts
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
```

Add to the interface's action list (after `setSaveInProgress`):

```ts
  setHistory: (state: { canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }) => void;
  /** Replace the full multi-selection (used by undo/redo re-selection). */
  setSelectedIds: (ids: string[]) => void;
```

In the `create<ViewerState>` initial object, add after `saveInProgress: false,`:

```ts
  canUndo: false,
  canRedo: false,
  undoLabel: null,
  redoLabel: null,
```

Add the action implementations (after `setSaveInProgress`):

```ts
  setHistory: (h) => set({ canUndo: h.canUndo, canRedo: h.canRedo, undoLabel: h.undoLabel, redoLabel: h.redoLabel }),
  setSelectedIds: (ids) => set({ selectedIds: ids, selectedId: ids[0] ?? null }),
```

In `requestLoad`, `requestLoadCustom`, and `reset`, add these four resets to each `set({ ... })` call:

```ts
canUndo: false, canRedo: false, undoLabel: null, redoLabel: null,
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/state/store.test.ts`
Expected: PASS (history slice + all existing slices).

- [ ] **Step 5: Commit**

```bash
git add src/state/store.ts src/state/store.test.ts
git commit -m "feat: add history slice to viewer store"
```

---

## Task 10: Undo/redo keyboard shortcuts

**Files:**
- Create: `src/ui/historyShortcuts.ts`
- Test: `src/ui/historyShortcuts.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/ui/historyShortcuts.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { isUndoShortcut, isRedoShortcut } from "./historyShortcuts";

function ev(init: Partial<KeyboardEvent>): KeyboardEvent {
  return {
    key: "z",
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    target: null,
    ...init,
  } as KeyboardEvent;
}

describe("history shortcuts", () => {
  it("detects undo on cmd/ctrl+z (without shift)", () => {
    expect(isUndoShortcut(ev({ metaKey: true }))).toBe(true);
    expect(isUndoShortcut(ev({ ctrlKey: true }))).toBe(true);
    expect(isUndoShortcut(ev({ metaKey: true, shiftKey: true }))).toBe(false);
    expect(isUndoShortcut(ev({}))).toBe(false);
  });

  it("detects redo on cmd/ctrl+shift+z or ctrl+y", () => {
    expect(isRedoShortcut(ev({ metaKey: true, shiftKey: true }))).toBe(true);
    expect(isRedoShortcut(ev({ ctrlKey: true, key: "y" }))).toBe(true);
    expect(isRedoShortcut(ev({ metaKey: true }))).toBe(false);
  });

  it("ignores shortcuts while typing in an input", () => {
    const target = { tagName: "INPUT" } as unknown as EventTarget;
    expect(isUndoShortcut(ev({ metaKey: true, target }))).toBe(false);
    expect(isRedoShortcut(ev({ metaKey: true, shiftKey: true, target }))).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/ui/historyShortcuts.test.ts`
Expected: FAIL — `Cannot find module './historyShortcuts'`.

- [ ] **Step 3: Write the implementation**

Create `src/ui/historyShortcuts.ts`:

```ts
import { isEditableTarget } from "./hierarchyActions";

function hasPlainModifier(e: KeyboardEvent): boolean {
  return (e.metaKey || e.ctrlKey) && !e.altKey;
}

export function isUndoShortcut(e: KeyboardEvent): boolean {
  if (isEditableTarget(e.target) || !hasPlainModifier(e)) return false;
  return e.key.toLowerCase() === "z" && !e.shiftKey;
}

export function isRedoShortcut(e: KeyboardEvent): boolean {
  if (isEditableTarget(e.target) || !hasPlainModifier(e)) return false;
  const key = e.key.toLowerCase();
  return (key === "z" && e.shiftKey) || key === "y";
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/ui/historyShortcuts.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/historyShortcuts.ts src/ui/historyShortcuts.test.ts
git commit -m "feat: add undo/redo keyboard shortcut predicates"
```

---

## Task 11: App wiring (viewer callbacks + keyboard shortcuts)

This task wires everything that does NOT depend on the toolbar prop changes, so it
commits green. The toolbar buttons and their App handlers land together in Task 12.

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Add the shortcut import**

In `src/App.tsx`, add after the `isIsolateShortcut` import:

```ts
import { isUndoShortcut, isRedoShortcut } from "./ui/historyShortcuts";
```

- [ ] **Step 2: Handle the shortcuts in the keydown effect**

In the `onKey` handler inside the keyboard `useEffect`, add this block immediately after the `isIsolateShortcut` block and before the `Backspace` check:

```ts
      if (isUndoShortcut(e)) {
        e.preventDefault();
        viewerRef.current?.undo();
        return;
      }
      if (isRedoShortcut(e)) {
        e.preventDefault();
        viewerRef.current?.redo();
        return;
      }
```

- [ ] **Step 3: Wire the new Viewer callbacks in `onReady`**

In the `ViewportCanvas` `onReady` callback, add after `v.onSceneEdit = ...`:

```ts
          v.onHistory = (s) => useViewerStore.getState().setHistory(s);
          v.onSelectionChange = (ids) => useViewerStore.getState().setSelectedIds(ids);
```

- [ ] **Step 4: Verify typecheck**

Run: `npx tsc -b`
Expected: no errors. (`isUndoShortcut`/`isRedoShortcut` are used by the keydown block; `setHistory`/`setSelectedIds` exist from Task 9.)

- [ ] **Step 5: Commit**

```bash
git add src/App.tsx
git commit -m "feat: wire undo/redo viewer callbacks and keyboard shortcuts"
```

---

## Task 12: SceneToolbar undo/redo buttons + App handlers

**Files:**
- Modify: `src/ui/SceneToolbar.tsx`
- Modify: `src/App.tsx`
- Test: `src/ui/SceneToolbar.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/ui/SceneToolbar.test.ts` — extend the import and add a describe block:

```ts
import { EnvironmentPanel, ModelPresetRows, SaveToolButton, HistoryToolButtons } from "./SceneToolbar";
```

```ts
describe("SceneToolbar history buttons", () => {
  function buttonWithLabel(html: string, label: string) {
    const button = html.match(/<button[^>]*>/g)?.find((tag) => tag.includes(`aria-label="${label}"`));
    expect(button).toBeDefined();
    return button ?? "";
  }

  function render(props: { canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }) {
    return renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(HistoryToolButtons, { ...props, onUndo: vi.fn(), onRedo: vi.fn() }),
      ),
    );
  }

  it("disables undo and redo when both stacks are empty", () => {
    const html = render({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null });
    expect(buttonWithLabel(html, "Nothing to undo")).toContain("disabled");
    expect(buttonWithLabel(html, "Nothing to redo")).toContain("disabled");
  });

  it("enables undo with its label when something is undoable", () => {
    const html = render({ canUndo: true, canRedo: false, undoLabel: "Move 1 object", redoLabel: null });
    expect(buttonWithLabel(html, "Undo Move 1 object")).not.toContain("disabled");
    expect(buttonWithLabel(html, "Nothing to redo")).toContain("disabled");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/ui/SceneToolbar.test.ts`
Expected: FAIL — `HistoryToolButtons` is not exported.

- [ ] **Step 3: Add the `HistoryToolButtons` component**

In `src/ui/SceneToolbar.tsx`, add this exported component (e.g. after `SaveToolButton`):

```tsx
export function HistoryToolButtons({
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
}: {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  onUndo: () => void;
  onRedo: () => void;
}) {
  return (
    <>
      <ToolButton
        label={canUndo ? `Undo ${undoLabel ?? ""}`.trim() : "Nothing to undo"}
        disabled={!canUndo}
        onClick={onUndo}
      >
        {icons.undo}
      </ToolButton>
      <ToolButton
        label={canRedo ? `Redo ${redoLabel ?? ""}`.trim() : "Nothing to redo"}
        disabled={!canRedo}
        onClick={onRedo}
      >
        {icons.redo}
      </ToolButton>
    </>
  );
}
```

- [ ] **Step 4: Add the undo/redo icons**

In the `icons` object in `src/ui/SceneToolbar.tsx`, add these two entries (after `save`):

```tsx
  undo: svg(
    <>
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h11a5 5 0 0 1 0 10h-3" />
    </>
  ),
  redo: svg(
    <>
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H9a5 5 0 0 0 0 10h3" />
    </>
  ),
```

- [ ] **Step 5: Add optional `onUndo`/`onRedo` props and render the buttons**

In `SceneToolbar`'s prop destructure, add the two props with no-op defaults (so the
component is green even before App passes them):

```ts
  onUndo = () => {},
  onRedo = () => {},
```

In `SceneToolbar`'s prop type, add them as optional:

```ts
  onUndo?: () => void;
  onRedo?: () => void;
```

Read the history slice near the other `useViewerStore` selectors at the top of `SceneToolbar`:

```ts
  const canUndo = useViewerStore((s) => s.canUndo);
  const canRedo = useViewerStore((s) => s.canRedo);
  const undoLabel = useViewerStore((s) => s.undoLabel);
  const redoLabel = useViewerStore((s) => s.redoLabel);
```

Render the buttons in the toolbar JSX immediately after the `<SaveToolButton ... />` element:

```tsx
      <HistoryToolButtons
        canUndo={canUndo}
        canRedo={canRedo}
        undoLabel={undoLabel}
        redoLabel={redoLabel}
        onUndo={onUndo}
        onRedo={onRedo}
      />
```

- [ ] **Step 6: Add the App handlers and pass them to the toolbar**

In `src/App.tsx`, add these handlers next to the other handlers (e.g. after `handleExitIsolateMode`):

```ts
  function handleUndo() {
    viewerRef.current?.undo();
  }

  function handleRedo() {
    viewerRef.current?.redo();
  }
```

In the `<SceneToolbar ... />` element, add the two props:

```tsx
        onUndo={handleUndo}
        onRedo={handleRedo}
```

- [ ] **Step 7: Run test + typecheck to verify everything passes**

Run: `npx vitest run src/ui/SceneToolbar.test.ts`
Expected: PASS.

Run: `npx tsc -b`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add src/ui/SceneToolbar.tsx src/ui/SceneToolbar.test.ts src/App.tsx
git commit -m "feat: add undo/redo toolbar buttons and wire App handlers"
```

---

## Task 13: Update delete confirmation copy

Delete is now reversible, so drop the "This cannot be undone." sentence.

**Files:**
- Modify: `src/ui/hierarchyActions.ts`
- Test: `src/ui/hierarchyActions.test.ts`

- [ ] **Step 1: Update the test expectations**

In `src/ui/hierarchyActions.test.ts`, change the three assertions that include "This cannot be undone.":

```ts
    expect(deleteConfirmationMessage(tree, ["wall"])).toBe(
      'Delete "Wall" and its descendants?',
    );
    expect(deleteConfirmationMessage(tree, ["wall", "slab"])).toBe(
      "Delete 2 selected hierarchy items and their descendants?",
    );
```

And in the "confirms only when there are ids to delete" test:

```ts
    expect(confirm).toHaveBeenCalledWith('Delete "Wall" and its descendants?');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/ui/hierarchyActions.test.ts`
Expected: FAIL — messages still contain "This cannot be undone.".

- [ ] **Step 3: Update the copy**

In `src/ui/hierarchyActions.ts`, update `deleteConfirmationMessage`:

```ts
export function deleteConfirmationMessage(tree: LogicalTree | null, ids: string[]): string {
  if (ids.length === 1) {
    const name = tree?.nodes[ids[0]]?.name ?? ids[0];
    return `Delete "${name}" and its descendants?`;
  }
  return `Delete ${ids.length} selected hierarchy items and their descendants?`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/ui/hierarchyActions.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/hierarchyActions.ts src/ui/hierarchyActions.test.ts
git commit -m "feat: drop 'cannot be undone' from delete confirmation copy"
```

---

## Task 14: MaterialCommand

**Files:**
- Modify: `src/engine/history/commands.ts`
- Test: `src/engine/history/commands.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/engine/history/commands.test.ts` — extend the imports and add a describe block:

```ts
import { applyMaterialProperty, type EditableMaterial } from "../materialEditing";
import { MaterialCommand, readMaterialSnapshot, materialSnapshotsEqual } from "./commands";
```

```ts
function fakeMaterial(overrides: Partial<EditableMaterial> = {}): EditableMaterial {
  return {
    name: "Concrete",
    albedoColor: { r: 1, g: 1, b: 1 },
    emissiveColor: { r: 0, g: 0, b: 0 },
    metallic: 0,
    roughness: 0.9,
    alpha: 1,
    ...overrides,
  };
}

describe("MaterialCommand", () => {
  it("round-trips a material edit via before/after snapshots", () => {
    const mat = fakeMaterial();
    const before = readMaterialSnapshot(mat);
    applyMaterialProperty(mat, "metallic", 0.8);
    applyMaterialProperty(mat, "baseColor", "#000000");
    const after = readMaterialSnapshot(mat);

    const command = new MaterialCommand(mat, before, after, ["GID-WALL"], "Edit material of Wall");
    command.undo();
    expect(mat.metallic).toBe(0);
    expect(mat.albedoColor).toEqual({ r: 1, g: 1, b: 1 });

    command.redo();
    expect(mat.metallic).toBeCloseTo(0.8);
    expect(mat.albedoColor.r).toBeCloseTo(0);
    expect(command.affectedIds).toEqual(["GID-WALL"]);
  });

  it("materialSnapshotsEqual detects whether anything changed", () => {
    const mat = fakeMaterial();
    const a = readMaterialSnapshot(mat);
    expect(materialSnapshotsEqual(a, readMaterialSnapshot(mat))).toBe(true);
    applyMaterialProperty(mat, "roughness", 0.1);
    expect(materialSnapshotsEqual(a, readMaterialSnapshot(mat))).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/history/commands.test.ts`
Expected: FAIL — `MaterialCommand` / `readMaterialSnapshot` not exported.

- [ ] **Step 3: Write the implementation**

In `src/engine/history/commands.ts`, add imports:

```ts
import { applyMaterialProperty, readMaterialState } from "../materialEditing";
import type { EditableMaterial, MaterialState } from "../materialEditing";
```

Add the snapshot helpers and command:

```ts
export type MaterialSnapshot = Pick<MaterialState, "baseColor" | "metallic" | "roughness" | "emissive" | "alpha">;

/** Read the five editable PBR value props into a plain snapshot. */
export function readMaterialSnapshot(material: EditableMaterial): MaterialSnapshot {
  const s = readMaterialState(material, 0);
  return { baseColor: s.baseColor, metallic: s.metallic, roughness: s.roughness, emissive: s.emissive, alpha: s.alpha };
}

function applyMaterialSnapshot(material: EditableMaterial, snap: MaterialSnapshot): void {
  applyMaterialProperty(material, "baseColor", snap.baseColor);
  applyMaterialProperty(material, "emissive", snap.emissive);
  applyMaterialProperty(material, "metallic", snap.metallic);
  applyMaterialProperty(material, "roughness", snap.roughness);
  applyMaterialProperty(material, "alpha", snap.alpha);
}

export function materialSnapshotsEqual(a: MaterialSnapshot, b: MaterialSnapshot): boolean {
  return (
    a.baseColor === b.baseColor &&
    a.metallic === b.metallic &&
    a.roughness === b.roughness &&
    a.emissive === b.emissive &&
    a.alpha === b.alpha
  );
}

/** Restore/re-apply one popover-session's worth of edits to a shared PBR material.
 *  Operates on the Babylon-free EditableMaterial type, so it is unit-testable. */
export class MaterialCommand implements Command {
  constructor(
    private readonly material: EditableMaterial,
    private readonly before: MaterialSnapshot,
    private readonly after: MaterialSnapshot,
    readonly affectedIds: string[],
    readonly label: string,
  ) {}

  redo(): void {
    applyMaterialSnapshot(this.material, this.after);
  }

  undo(): void {
    applyMaterialSnapshot(this.material, this.before);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/history/commands.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/history/commands.ts src/engine/history/commands.test.ts
git commit -m "feat: add MaterialCommand for material-property undo"
```

---

## Task 15: Viewer material edit capture (begin/commit → MaterialCommand)

**Files:**
- Modify: `src/engine/Viewer.ts`
- Test: `src/engine/Viewer.test.ts`

**Context:** Material edits are live — the popover writes every slider/colour change
straight to the shared material via `setMaterialProperty`. We group a whole popover
session into one undo step: snapshot on open (`beginMaterialEdit`), push one command on
close (`commitMaterialEdit`). Depends on Task 7 (`this.history`, `this.nodeLabel`,
`afterHistoryApply` re-selection) and Task 14 (`MaterialCommand`).

- [ ] **Step 1: Write the failing test**

In `src/engine/Viewer.test.ts`, add to the `describe("Viewer environment API", ...)` block:

```ts
  it("exposes material edit session methods for undoable material edits", () => {
    expect(typeof Viewer.prototype.beginMaterialEdit).toBe("function");
    expect(typeof Viewer.prototype.commitMaterialEdit).toBe("function");
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/Viewer.test.ts`
Expected: FAIL — `beginMaterialEdit` / `commitMaterialEdit` are not functions.

- [ ] **Step 3: Add imports and the pending-material field**

In `src/engine/Viewer.ts`, extend the commands import (from Task 7/8) to add the material symbols:

```ts
import { readMaterialSnapshot, materialSnapshotsEqual, MaterialCommand, type MaterialSnapshot } from "./history/commands";
```

Add `EditableMaterial` to the existing `materialEditing` type import:

```ts
import type { MaterialState, MaterialProp, EditableMaterial } from "./materialEditing";
```

Add a field next to the other private fields:

```ts
  private pendingMaterial: { id: string; material: EditableMaterial; before: MaterialSnapshot } | null = null;
```

- [ ] **Step 4: Add begin/commit methods**

In `src/engine/Viewer.ts`, add these methods right after `setMaterialProperty`:

```ts
  /** Start a material edit session: snapshot the material so the popover's live
   *  edits can be grouped into one undo step on commit. */
  beginMaterialEdit(id: string): void {
    const material = this.logical?.meshForId(id)?.material;
    if (!material || !isEditableMaterial(material)) {
      this.pendingMaterial = null;
      return;
    }
    this.pendingMaterial = { id, material, before: readMaterialSnapshot(material) };
  }

  /** End a material edit session: if anything changed, push one MaterialCommand. */
  commitMaterialEdit(id: string): void {
    const pending = this.pendingMaterial;
    this.pendingMaterial = null;
    if (!pending || pending.id !== id) return;
    const after = readMaterialSnapshot(pending.material);
    if (materialSnapshotsEqual(pending.before, after)) return;
    const label = `Edit material of ${this.nodeLabel(pending.id)}`;
    this.history.push(new MaterialCommand(pending.material, pending.before, after, [pending.id], label));
  }
```

Also clear the pending session in `disposeSelection` (add right after `this.selectedIds = [];`):

```ts
    this.pendingMaterial = null;
```

- [ ] **Step 5: Run test + typecheck**

Run: `npx vitest run src/engine/Viewer.test.ts`
Expected: PASS.

Run: `npx tsc -b`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/engine/Viewer.ts src/engine/Viewer.test.ts
git commit -m "feat: capture material edits into the history stack"
```

---

## Task 16: Wire material edit sessions (popover → App → Viewer)

**Files:**
- Modify: `src/ui/MaterialEditorPopover.tsx`
- Modify: `src/ui/HierarchyPanel.tsx`
- Modify: `src/App.tsx`

This task is UI glue: the Radix popover's open/close drives `beginMaterialEdit` /
`commitMaterialEdit`. The popover open state isn't observable in the project's
static-markup test harness, so this task is verified by keeping the existing component
tests green + `tsc -b` + the manual smoke in Task 17. The undo logic itself is unit-tested
in Task 14.

- [ ] **Step 1: Add begin/commit callbacks to MaterialEditorPopover**

In `src/ui/MaterialEditorPopover.tsx`, extend the props (add `onEditBegin`/`onEditCommit`):

```tsx
export function MaterialEditorPopover({
  nodeId,
  nodeName,
  getState,
  onChange,
  onEditBegin,
  onEditCommit,
}: {
  nodeId: string;
  nodeName: string;
  getState: (id: string) => MaterialState | null;
  onChange: (id: string, prop: MaterialProp, value: number | string) => void;
  onEditBegin?: (id: string) => void;
  onEditCommit?: (id: string) => void;
}) {
```

Replace `handleOpenChange` so it brackets the session:

```tsx
  function handleOpenChange(open: boolean) {
    if (open) {
      onEditBegin?.(nodeId);
      setState(getState(nodeId));
    } else {
      onEditCommit?.(nodeId);
      setState(null);
    }
  }
```

- [ ] **Step 2: Thread the callbacks through HierarchyPanel and HierarchyRow**

In `src/ui/HierarchyPanel.tsx`, add to the `HierarchyPanelProps` interface:

```ts
  onMaterialEditBegin?: (id: string) => void;
  onMaterialEditCommit?: (id: string) => void;
```

Destructure `onMaterialEditBegin, onMaterialEditCommit` in the `HierarchyPanel({ ... })` signature, and pass them to each `<HierarchyRow>`:

```tsx
              onMaterialEditBegin={onMaterialEditBegin}
              onMaterialEditCommit={onMaterialEditCommit}
```

In `HierarchyRow`'s props type, add:

```ts
  onMaterialEditBegin?: (id: string) => void;
  onMaterialEditCommit?: (id: string) => void;
```

Destructure `onMaterialEditBegin, onMaterialEditCommit` in `HierarchyRow`, and forward them to `<MaterialEditorPopover>`:

```tsx
            <MaterialEditorPopover
              nodeId={node.id}
              nodeName={node.name}
              getState={getMaterialState}
              onChange={onMaterialChange}
              onEditBegin={onMaterialEditBegin}
              onEditCommit={onMaterialEditCommit}
            />
```

- [ ] **Step 3: Wire the App handlers**

In `src/App.tsx`, add handlers right after `handleMaterialChange`:

```ts
  function handleMaterialEditBegin(id: string) {
    viewerRef.current?.beginMaterialEdit(id);
  }

  function handleMaterialEditCommit(id: string) {
    viewerRef.current?.commitMaterialEdit(id);
  }
```

Pass them to the `<HierarchyPanel ... />` element:

```tsx
        onMaterialEditBegin={handleMaterialEditBegin}
        onMaterialEditCommit={handleMaterialEditCommit}
```

- [ ] **Step 4: Verify tests + typecheck**

Run: `npx vitest run src/ui/MaterialEditorPopover.test.ts src/ui/HierarchyPanel.test.ts`
Expected: PASS (existing component tests still green).

Run: `npx tsc -b`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/ui/MaterialEditorPopover.tsx src/ui/HierarchyPanel.tsx src/App.tsx
git commit -m "feat: group live material edits into undoable sessions"
```

---

## Task 17: Full verification

**Files:** none (verification only)

- [ ] **Step 1: Typecheck the whole project**

Run: `npx tsc -b`
Expected: no errors.

- [ ] **Step 2: Run the full test suite**

Run: `npm test`
Expected: all suites PASS, including `History`, `commands` (Visibility/Delete/Transform/**Material**), `LogicalScene`, `GizmoController`, `Viewer`, `store`, `historyShortcuts`, `SceneToolbar`, `hierarchyActions`, and the unchanged `materialEditing` / `MaterialEditorPopover` / `HierarchyPanel` suites.

- [ ] **Step 3: Manual smoke test**

Run: `npm run dev`, open the app, load a model, then verify each of the following:

1. Select an object, move it with the gizmo (W), release. Press ⌘/Ctrl+Z → it returns to the original position and stays selected. Press ⌘/Ctrl+Shift+Z → it moves back.
2. Delete an object (row trash button or Backspace, confirm). The confirm copy no longer says "cannot be undone". Press ⌘/Ctrl+Z → it reappears and is selected. Redo → it's deleted again.
3. Toggle a row's visibility (eye icon). Undo → visibility flips back. Redo → flips again.
4. The toolbar Undo button is disabled with nothing to undo, enabled after an edit; its tooltip shows the edit label (e.g. "Undo Move 1 object"). Same for Redo after an undo.
5. Make several edits, then make a new edit after undoing one — the redo button disables (redo branch cleared).
6. Load a different model → Undo/Redo both disabled (history cleared).
7. Start an inline rename (if available) and confirm ⌘/Ctrl+Z while the text field is focused does NOT trigger a scene undo.
8. Open a row's material popover (material icon), change base colour + metallic, then close it. Press ⌘/Ctrl+Z → the material reverts and every mesh sharing it updates; redo re-applies. Re-open and close it without changing anything → no new undo step is added (the Undo label/state is unchanged).

- [ ] **Step 4: Confirm clean git status**

Run: `git status`
Expected: working tree clean (all task commits made).

---

## Notes for the implementer

- **Linear-history invariant:** undo/redo only re-applies a command when no edit happened since (a new edit clears the redo branch). This guarantees a command's captured ids/mesh refs are still valid when it re-runs. Soft-delete keeps deleted meshes alive, so a TransformCommand below a (later) DeleteCommand never references a disposed mesh.
- **Why `dispose()` runs only on undo-stack eviction:** a soft-deleted subtree's nodes are detached+hidden but alive while the delete is undoable. When the command falls off the bottom of the undo stack it can never be undone, so its nodes are freed. A delete sitting in the redo branch has been undone — its nodes are live in the scene — so it is dropped without disposing.
- **Isolate-mode interaction (known minor limitation):** deleting then undoing while isolate mode is active relies on `applyEffectiveVisibility` recomputing visibility; the per-mesh base-visibility snapshot for nodes removed during isolation is re-derived rather than preserved. Exiting isolate mode fully resets visibility. This is acceptable per the spec's non-goals.
- **Dirty flag:** initial delete/visibility edits mark dirty through the existing App `markUnsavedChanges` path; undo/redo mark dirty through `Viewer.onSceneEdit`. Undoing back to a pristine model does not clear the dirty flag (deferred, per spec).
```
