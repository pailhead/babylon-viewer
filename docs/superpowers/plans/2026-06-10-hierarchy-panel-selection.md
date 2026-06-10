# Hierarchy Panel + Selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a collapsible left-hand hierarchy panel that lists the loaded model's elements, with two-way selection highlighting between the panel and the 3D viewport.

**Architecture:** A framework-agnostic `LogicalScene` registry is built from the loaded glTF `AssetContainer`; it publishes a plain `LogicalTree` to the Zustand store for React and keeps a private `id → mesh` map for the engine. A `SelectionManager` owns a `HighlightLayer` and a pointer-pick observer. The store's `selectedId` is the single source of truth: both the panel and the viewport write to it and read from it, never calling each other directly, so selection settles in one pass with no feedback loop.

**Tech Stack:** React 18 + Zustand 4 (DOM/state), Babylon.js 7 (engine), Vitest 2 + Babylon `NullEngine` (tests). Tests run in a **node** environment (no jsdom) — React components are verified manually, engine/state logic is unit-tested, matching the existing repo convention (`Viewer.ts`, `ui/*.tsx` have no unit tests; `engine/*` and `state/*` do).

**Spec:** [docs/superpowers/specs/2026-06-10-hierarchy-panel-selection-design.md](../specs/2026-06-10-hierarchy-panel-selection-design.md)

---

## File Structure

| File | Responsibility | Action |
|---|---|---|
| `src/state/store.ts` | Add `ElementNode` / `LogicalTree` types and the `tree` + `selectedId` slice with `setTree` / `selectElement`; clear them on load/reset | Modify |
| `src/state/store.test.ts` | Cover the new hierarchy slice | Modify |
| `src/engine/LogicalScene.ts` | Build the element registry + plain tree from a container's nodes; map id↔mesh | Create |
| `src/engine/LogicalScene.test.ts` | Unit + real-glb tests for the builder and id/mesh resolution | Create |
| `src/engine/SelectionManager.ts` | `HighlightLayer` + pointer-pick→id; `selectById` highlight | Create |
| `src/engine/SelectionManager.test.ts` | Headless tests (NullEngine) for resolution + highlight bookkeeping | Create |
| `src/engine/Viewer.ts` | Build `LogicalScene` + `SelectionManager` on load; expose `onTree`/`onSelect`/`selectById`; dispose on reload | Modify |
| `src/ui/HierarchyPanel.tsx` | The collapsible overlay tree view | Create |
| `src/App.tsx` | Mount the panel; wire `onTree`/`onSelect` and a `selectedId`→`selectById` effect | Modify |

---

## Task 1: Store hierarchy slice

**Files:**
- Modify: `src/state/store.ts`
- Test: `src/state/store.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `src/state/store.test.ts`:

```ts
describe("viewer store — hierarchy slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("holds a tree and a selection, and clears them on load/reset", () => {
    expect(useViewerStore.getState().tree).toBeNull();
    expect(useViewerStore.getState().selectedId).toBeNull();

    const tree = {
      rootIds: ["a"],
      nodes: {
        a: { id: "a", name: "A", parentId: null, childIds: ["b"], selectable: false },
        b: { id: "b", name: "B", parentId: "a", childIds: [], selectable: true },
      },
    };
    useViewerStore.getState().setTree(tree);
    useViewerStore.getState().selectElement("b");
    expect(useViewerStore.getState().tree).toBe(tree);
    expect(useViewerStore.getState().selectedId).toBe("b");

    useViewerStore.getState().requestLoad("fzk");
    expect(useViewerStore.getState().tree).toBeNull();
    expect(useViewerStore.getState().selectedId).toBeNull();

    useViewerStore.getState().setTree(tree);
    useViewerStore.getState().selectElement("b");
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().tree).toBeNull();
    expect(useViewerStore.getState().selectedId).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/state/store.test.ts`
Expected: FAIL — `setTree`/`selectElement` are not functions, `tree`/`selectedId` undefined.

- [ ] **Step 3: Add the types and slice**

In `src/state/store.ts`, add these exported types near the top (after the existing `InstancingStats` interface):

```ts
export interface ElementNode {
  id: string;
  name: string;
  ifcType?: string;
  parentId: string | null;
  childIds: string[];
  /** False for pure transform/group nodes (no geometry) — not pickable. */
  selectable: boolean;
}

export interface LogicalTree {
  rootIds: string[];
  nodes: Record<string, ElementNode>;
}
```

Add to the `ViewerState` interface:

```ts
  tree: LogicalTree | null;
  selectedId: string | null;
  setTree: (tree: LogicalTree | null) => void;
  selectElement: (id: string | null) => void;
```

In the `create<ViewerState>` initial state, add:

```ts
  tree: null,
  selectedId: null,
```

Add the actions (next to `setInstancing`):

```ts
  setTree: (tree) => set({ tree }),
  selectElement: (selectedId) => set({ selectedId }),
```

Update `requestLoad` to clear them:

```ts
  requestLoad: (id) => set({ status: "loading", modelId: id, error: null, tree: null, selectedId: null }),
```

Update `reset` to clear them (add `tree: null, selectedId: null` to its `set({...})`):

```ts
  reset: () => set({ status: "idle", modelId: null, error: null, perf: null, hashBench: null, instancing: false, instancingStats: null, tree: null, selectedId: null }),
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/state/store.test.ts`
Expected: PASS (all describe blocks, including the new hierarchy slice).

- [ ] **Step 5: Commit**

```bash
git add src/state/store.ts src/state/store.test.ts
git commit -m "feat: add hierarchy + selection slice to the store"
```

---

## Task 2: LogicalScene registry

**Files:**
- Create: `src/engine/LogicalScene.ts`
- Test: `src/engine/LogicalScene.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/engine/LogicalScene.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Node } from "@babylonjs/core/node";
import { loadModelIntoScene } from "./GltfLoader";
import { LogicalScene } from "./LogicalScene";

function tag(node: Node, globalId: string, ifcType: string, name: string): void {
  node.metadata = { gltf: { extras: { GlobalId: globalId, IfcType: ifcType, Name: name } } };
}

describe("LogicalScene", () => {
  it("builds a tree with parent/child structure and IFC fields from extras", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Erdgeschoss");
    const wall = CreateBox("wall", { size: 1 }, scene);
    tag(wall, "GID-WALL", "IfcWall", "Wand-1");
    wall.parent = storey;

    const logical = LogicalScene.fromRoots([storey]);
    const { tree } = logical;

    expect(tree.rootIds).toEqual(["GID-STOREY"]);
    const root = tree.nodes["GID-STOREY"];
    expect(root.name).toBe("Erdgeschoss");
    expect(root.ifcType).toBe("IfcBuildingStorey");
    expect(root.parentId).toBeNull();
    expect(root.childIds).toEqual(["GID-WALL"]);
    expect(root.selectable).toBe(false); // transform node — no geometry

    const child = tree.nodes["GID-WALL"];
    expect(child.parentId).toBe("GID-STOREY");
    expect(child.selectable).toBe(true); // mesh with geometry

    expect(logical.meshForId("GID-WALL")).toBe(wall);
    expect(logical.idForMesh(wall)).toBe("GID-WALL");
    expect(logical.meshForId("GID-STOREY")).toBeUndefined(); // not a selectable mesh

    engine.dispose();
  });

  it("falls back to node-<uniqueId> and node.name when extras are absent", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const box = CreateBox("plain", { size: 1 }, scene);

    const logical = LogicalScene.fromRoots([box]);
    const id = `node-${box.uniqueId}`;
    expect(logical.tree.rootIds).toEqual([id]);
    expect(logical.tree.nodes[id].name).toBe("plain");
    expect(logical.tree.nodes[id].ifcType).toBeUndefined();
    expect(logical.idForMesh(box)).toBe(id);

    engine.dispose();
  });

  it("builds from a real IFC glb, skipping the synthetic __root__ wrapper", async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const glb = readFileSync("assets/bim/fzk-haus.glb");
    const url = "data:model/gltf-binary;base64," + glb.toString("base64");
    const container = await loadModelIntoScene(scene, url, { pluginExtension: ".glb" });

    const logical = LogicalScene.fromContainer(container);
    // The real top-level node is IfcProject, not "__root__".
    expect(logical.tree.rootIds.length).toBe(1);
    const rootId = logical.tree.rootIds[0];
    expect(logical.tree.nodes[rootId].ifcType).toBe("IfcProject");

    const wall = scene.meshes.find((m) => m.name.startsWith("IfcWallStandardCase"))!;
    const id = logical.idForMesh(wall);
    expect(id).not.toBeNull();
    expect(logical.meshForId(id!)).toBe(wall);

    engine.dispose();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/LogicalScene.test.ts`
Expected: FAIL — cannot find module `./LogicalScene`.

- [ ] **Step 3: Implement `LogicalScene`**

Create `src/engine/LogicalScene.ts`:

```ts
import { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Node } from "@babylonjs/core/node";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { ElementNode, LogicalTree } from "../state/store";

interface IfcExtras {
  GlobalId?: string;
  IfcType?: string;
  Name?: string;
}

/** glTF `extras` are placed by Babylon at `node.metadata.gltf.extras`. */
function extrasOf(node: Node): IfcExtras {
  const meta = node.metadata as { gltf?: { extras?: IfcExtras } } | null | undefined;
  return meta?.gltf?.extras ?? {};
}

/** Stable id: IFC GlobalId when present, else a uniqueId-based fallback. */
function idOf(node: Node): string {
  return extrasOf(node).GlobalId ?? `node-${node.uniqueId}`;
}

/** Babylon's glTF loader wraps content in a synthetic "__root__" node; descend past it. */
function realRoots(roots: Node[]): Node[] {
  return roots.flatMap((n) => (n.name === "__root__" ? n.getChildren() : [n]));
}

export class LogicalScene {
  readonly tree: LogicalTree;
  private readonly meshById: Map<string, AbstractMesh>;

  private constructor(tree: LogicalTree, meshById: Map<string, AbstractMesh>) {
    this.tree = tree;
    this.meshById = meshById;
  }

  static fromContainer(container: AssetContainer): LogicalScene {
    return LogicalScene.fromRoots(container.rootNodes);
  }

  static fromRoots(roots: Node[]): LogicalScene {
    const nodes: Record<string, ElementNode> = {};
    const meshById = new Map<string, AbstractMesh>();

    const visit = (node: Node, parentId: string | null): string => {
      const id = idOf(node);
      const ex = extrasOf(node);
      const childIds = node.getChildren().map((c) => visit(c, id));
      const selectable = node instanceof AbstractMesh && node.getTotalVertices() > 0;
      nodes[id] = {
        id,
        name: ex.Name ?? node.name,
        ifcType: ex.IfcType,
        parentId,
        childIds,
        selectable,
      };
      if (selectable) meshById.set(id, node as AbstractMesh);
      return id;
    };

    const rootIds = realRoots(roots).map((n) => visit(n, null));
    return new LogicalScene({ rootIds, nodes }, meshById);
  }

  meshForId(id: string): AbstractMesh | undefined {
    return this.meshById.get(id);
  }

  idForMesh(mesh: AbstractMesh): string | null {
    const id = idOf(mesh);
    return this.meshById.has(id) ? id : null;
  }

  dispose(): void {
    this.meshById.clear();
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/LogicalScene.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/engine/LogicalScene.ts src/engine/LogicalScene.test.ts
git commit -m "feat: LogicalScene registry built from glTF extras hierarchy"
```

---

## Task 3: SelectionManager

**Files:**
- Create: `src/engine/SelectionManager.ts`
- Test: `src/engine/SelectionManager.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/engine/SelectionManager.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Node } from "@babylonjs/core/node";
import { LogicalScene } from "./LogicalScene";
import { SelectionManager } from "./SelectionManager";

function tag(node: Node, globalId: string): void {
  node.metadata = { gltf: { extras: { GlobalId: globalId, IfcType: "IfcWall", Name: globalId } } };
}

describe("SelectionManager", () => {
  it("tracks the selected id, resolves picks to ids, and clears on dispose", () => {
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
    expect(sel.selectedId).toBeNull();

    sel.selectById("GID-A");
    expect(sel.selectedId).toBe("GID-A");

    sel.selectById("GID-B");
    expect(sel.selectedId).toBe("GID-B");

    sel.selectById(null);
    expect(sel.selectedId).toBeNull();

    // selectById is forgiving of unknown ids (clears to that id, no mesh highlighted)
    sel.selectById("does-not-exist");
    expect(sel.selectedId).toBe("does-not-exist");

    // The pick→id resolution that the pointer observer relies on:
    expect(logical.idForMesh(a)).toBe("GID-A");

    sel.dispose();
    expect(sel.selectedId).toBeNull();
    engine.dispose();
  });
});
```

> Note: a real pointer pick can't be simulated in `NullEngine` (no render/ray pipeline), so the pointer wiring is verified manually (Task 6). The unit test covers `selectById` bookkeeping and the `idForMesh` resolution the observer depends on.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/SelectionManager.test.ts`
Expected: FAIL — cannot find module `./SelectionManager`.

- [ ] **Step 3: Implement `SelectionManager`**

Create `src/engine/SelectionManager.ts`:

```ts
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import type { PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
// Side-effect: registers the scene component HighlightLayer depends on.
import "@babylonjs/core/Layers/effectLayerSceneComponent";
import { HighlightLayer } from "@babylonjs/core/Layers/highlightLayer";
import type { LogicalScene } from "./LogicalScene";

const HIGHLIGHT = Color3.FromHexString("#ffb000");

export class SelectionManager {
  private readonly highlight: HighlightLayer;
  private readonly pickObserver: Observer<PointerInfo>;
  private currentId: string | null = null;
  /** Set by the owner (Viewer); fired when the user taps in the viewport. */
  onPick?: (id: string | null) => void;

  constructor(
    private readonly scene: Scene,
    private readonly logical: LogicalScene,
  ) {
    this.highlight = new HighlightLayer("selection", scene);
    this.pickObserver = scene.onPointerObservable.add((info) => {
      if (info.type !== PointerEventTypes.POINTERTAP) return;
      const pick = info.pickInfo;
      const mesh = pick?.hit ? pick.pickedMesh : null;
      this.onPick?.(mesh ? this.logical.idForMesh(mesh) : null);
    });
  }

  get selectedId(): string | null {
    return this.currentId;
  }

  /** Highlight the mesh for `id` (or clear when null / unresolved). Idempotent. */
  selectById(id: string | null): void {
    if (id === this.currentId) return;
    const prev = this.currentId ? this.logical.meshForId(this.currentId) : undefined;
    if (prev) this.highlight.removeMesh(prev as Mesh);
    this.currentId = id;
    const next = id ? this.logical.meshForId(id) : undefined;
    if (next) this.highlight.addMesh(next as Mesh, HIGHLIGHT);
  }

  dispose(): void {
    this.scene.onPointerObservable.remove(this.pickObserver);
    this.highlight.dispose();
    this.currentId = null;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/SelectionManager.test.ts`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add src/engine/SelectionManager.ts src/engine/SelectionManager.test.ts
git commit -m "feat: SelectionManager with HighlightLayer + pick-to-id"
```

---

## Task 4: Wire LogicalScene + SelectionManager into the Viewer

**Files:**
- Modify: `src/engine/Viewer.ts`

No unit test: `Viewer` constructs a real WebGL `Engine` against a DOM canvas, which the node test environment can't provide (the existing `Viewer.ts` has no test for the same reason). Verified manually in Task 6.

- [ ] **Step 1: Add imports**

In `src/engine/Viewer.ts`, add to the import block:

```ts
import { LogicalScene } from "./LogicalScene";
import { SelectionManager } from "./SelectionManager";
import type { LogicalTree } from "../state/store";
```

- [ ] **Step 2: Add fields and callbacks**

After the existing `onInstancingStats?: ...` field declaration, add:

```ts
  private logical: LogicalScene | null = null;
  private selection: SelectionManager | null = null;
  /** Set by the app to receive the logical tree after each load (or null on reset). */
  onTree?: (tree: LogicalTree | null) => void;
  /** Set by the app to receive the id of a viewport pick (or null to clear). */
  onSelect?: (id: string | null) => void;
```

- [ ] **Step 3: Build the registry + selection on load, tear down on reload**

Replace the body of `loadModel` with:

```ts
  async loadModel(url: string): Promise<void> {
    this.instancingPass.revert();
    this.disposeSelection();
    this.onTree?.(null);
    this.onSelect?.(null);
    this.current?.dispose();
    this.current = null;
    const container = await loadModelIntoScene(this.scene, url);
    this.current = container;
    frameCameraToMeshes(this.camera, this.scene.meshes);
    this.logical = LogicalScene.fromContainer(container);
    this.selection = new SelectionManager(this.scene, this.logical);
    this.selection.onPick = (id) => this.onSelect?.(id);
    this.onTree?.(this.logical.tree);
    benchmarkHashing(this.scene, this.bridge).then((b) => this.onHashBench?.(b)).catch((e) => console.error("[hashBench]", e));
  }
```

- [ ] **Step 4: Add `selectById` and `disposeSelection`; call from `dispose`**

Add these methods to the class (e.g. after `setInstancing`):

```ts
  /** Highlight an element by logical id, or clear when null. */
  selectById(id: string | null): void {
    this.selection?.selectById(id);
  }

  private disposeSelection(): void {
    this.selection?.dispose();
    this.selection = null;
    this.logical?.dispose();
    this.logical = null;
  }
```

In the existing `dispose()` method, add `this.disposeSelection();` as the first line of the body (before `window.removeEventListener`).

- [ ] **Step 5: Typecheck and commit**

Run: `npx tsc -b`
Expected: no errors.

```bash
git add src/engine/Viewer.ts
git commit -m "feat: build LogicalScene + SelectionManager on model load"
```

---

## Task 5: HierarchyPanel component + App wiring

**Files:**
- Create: `src/ui/HierarchyPanel.tsx`
- Modify: `src/App.tsx`

No unit test (node test env has no DOM renderer, matching `PerfHud.tsx` / `ModelPicker.tsx`). Verified manually in Task 6.

- [ ] **Step 1: Create the panel**

Create `src/ui/HierarchyPanel.tsx`:

```tsx
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useViewerStore, type LogicalTree } from "../state/store";

interface FlatRow {
  id: string;
  depth: number;
}

/** Flatten the tree to only the rows whose ancestors are all expanded. */
function flatten(tree: LogicalTree, expanded: Set<string>): FlatRow[] {
  const rows: FlatRow[] = [];
  const walk = (id: string, depth: number) => {
    const node = tree.nodes[id];
    if (!node) return;
    rows.push({ id, depth });
    if (expanded.has(id)) for (const c of node.childIds) walk(c, depth + 1);
  };
  for (const r of tree.rootIds) walk(r, 0);
  return rows;
}

const panel: CSSProperties = {
  position: "absolute",
  top: 92,
  left: 12,
  zIndex: 10,
  width: 280,
  maxHeight: "70vh",
  overflowY: "auto",
  background: "rgba(0,0,0,0.6)",
  color: "#ddd",
  borderRadius: 6,
  font: "12px/1.5 ui-monospace, monospace",
  padding: 8,
};

export function HierarchyPanel() {
  const tree = useViewerStore((s) => s.tree);
  const selectedId = useViewerStore((s) => s.selectedId);
  const selectElement = useViewerStore((s) => s.selectElement);
  const [open, setOpen] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // When selection arrives (e.g. from a viewport pick), expand its ancestors so it's visible.
  useEffect(() => {
    if (!tree || !selectedId) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      let pid = tree.nodes[selectedId]?.parentId ?? null;
      while (pid) {
        next.add(pid);
        pid = tree.nodes[pid]?.parentId ?? null;
      }
      return next;
    });
  }, [selectedId, tree]);

  // Scroll the selected row into view once it's rendered.
  useEffect(() => {
    if (selectedId) rowRefs.current.get(selectedId)?.scrollIntoView({ block: "nearest" });
  }, [selectedId, expanded]);

  if (!tree) return null;

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const rows = open ? flatten(tree, expanded) : [];

  return (
    <div style={panel}>
      <button onClick={() => setOpen((o) => !o)} style={{ marginBottom: open ? 8 : 0 }}>
        {open ? "≡ Hierarchy ▾" : "≡ Hierarchy ▸"}
      </button>
      {rows.map(({ id, depth }) => {
        const node = tree.nodes[id];
        const hasChildren = node.childIds.length > 0;
        const isSel = id === selectedId;
        return (
          <div
            key={id}
            ref={(el) => {
              if (el) rowRefs.current.set(id, el);
              else rowRefs.current.delete(id);
            }}
            onClick={() => node.selectable && selectElement(id)}
            style={{
              paddingLeft: 4 + depth * 14,
              cursor: node.selectable ? "pointer" : "default",
              background: isSel ? "#ffb00033" : undefined,
              color: node.selectable ? "#ddd" : "#9aa",
              whiteSpace: "nowrap",
            }}
          >
            <span
              onClick={(e) => {
                if (hasChildren) {
                  e.stopPropagation();
                  toggle(id);
                }
              }}
              style={{ display: "inline-block", width: 12, cursor: hasChildren ? "pointer" : "default" }}
            >
              {hasChildren ? (expanded.has(id) ? "▾" : "▸") : ""}
            </span>
            {node.name}
            {node.ifcType && (
              <span style={{ color: "#6cf", marginLeft: 6 }}>{node.ifcType.replace(/^Ifc/, "")}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 2: Wire the panel and selection into `App.tsx`**

In `src/App.tsx`, update the imports: add `useEffect` to the React import and import the panel:

```ts
import { useEffect, useRef } from "react";
import { HierarchyPanel } from "./ui/HierarchyPanel";
```

Inside `App`, after the `viewerRef` line, add the selection effect:

```ts
  const selectedId = useViewerStore((s) => s.selectedId);
  useEffect(() => {
    viewerRef.current?.selectById(selectedId);
  }, [selectedId]);
```

In the `onReady` callback (where `v.onPerfSample` etc. are set), add:

```ts
          v.onTree = (t) => useViewerStore.getState().setTree(t);
          v.onSelect = (id) => useViewerStore.getState().selectElement(id);
```

Add the panel to the returned JSX (e.g. after `<InstancingToggle ... />`):

```tsx
      <HierarchyPanel />
```

Finally, since selection is scoped to the un-instanced meshes (spec §6), clear it when instancing toggles on so a stale highlight/row doesn't linger. In `handleInstancing`, after `useViewerStore.getState().setInstancing(on);`, add:

```ts
    useViewerStore.getState().selectElement(null);
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc -b`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/ui/HierarchyPanel.tsx src/App.tsx
git commit -m "feat: collapsible hierarchy panel with two-way selection sync"
```

---

## Task 6: Full verification

**Files:** none (verification only).

- [ ] **Step 1: Run the whole unit suite**

Run: `npm test`
Expected: PASS — all files, including the new `store`, `LogicalScene`, and `SelectionManager` tests.

- [ ] **Step 2: Typecheck the whole project**

Run: `npx tsc -b`
Expected: no errors.

- [ ] **Step 3: Manual verification in the browser**

Run: `npm run dev`, open the served URL, then:

- Load **FZK-Haus**. Expected: the hierarchy panel appears top-left showing `IfcProject` at the root; expanding descends Project → Building → Storey → elements. Transform/group rows are dimmed; mesh rows are bright.
- Click a mesh row (e.g. a wall). Expected: that mesh gets an orange outline in the viewport.
- Click a different mesh in the **viewport**. Expected: the panel auto-expands to reveal that element's row, the row highlights, and it scrolls into view.
- Click empty space in the viewport. Expected: selection clears (outline gone, no row highlighted).
- Click the `≡ Hierarchy` button. Expected: the tree collapses to just the button and re-opens on a second click.
- Load **Schependomlaan** (~3,510 nodes). Expected: the panel opens quickly (only top levels rendered); expanding/collapsing stays responsive.
- Switch models. Expected: the panel repopulates from the new model and any prior selection/outline is cleared.
- Toggle **Instancing ON** while an element is selected. Expected: the outline clears and row clicks no longer highlight (documented limitation for this slice); toggling instancing OFF restores selection behavior.

- [ ] **Step 4: Final commit (if any manual fixups were needed)**

```bash
git add -A
git commit -m "chore: hierarchy panel verification fixups"
```

(Skip if there were no fixups.)

---

## Done

When all tasks pass, the feature is complete: a collapsible left-hand element list with two-way viewport↔panel selection, backed by the spec-faithful `LogicalScene`. Use the **finishing-a-development-branch** skill to decide on merge/PR. Deferred follow-ups (out of scope here, per the spec): properties display, value editing, selection through instanced geometry, and list virtualization via a windowing library.
