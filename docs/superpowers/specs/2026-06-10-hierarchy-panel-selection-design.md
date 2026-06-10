# Hierarchy Panel + Selection — Design Spec

**Date:** 2026-06-10
**Status:** Approved for planning
**Parent spec:** [2026-06-09-babylon-gltf-viewer-design.md](2026-06-09-babylon-gltf-viewer-design.md) (this is the Phase 3 core)

## 1. Goal

Build the left-hand **hierarchy panel** — a collapsible/hideable list view of the
loaded model's elements — and wire **two-way selection** between the panel and the
viewport. This lands the spec's identity backbone (`LogicalScene`) that Phase 5
instancing jumped ahead of, and the selection plumbing that properties and editing
will build on next.

Scope is deliberately **tree + selection sync**. No property display, no value
editing — those are the next slices.

## 2. Context

The parent spec defines a "logical scene ≠ render scene" split: a framework-agnostic
`LogicalScene` registry is the source of truth for the React panels, while the render
scene (plain meshes, instances, thin instances) is an independent concern. Work so far
built the viewer foundation, the worker/perf harness, and the Phase 5 instancer — but
**`LogicalScene` was never built**. The hierarchy panel needs it, so this slice builds
it for real (the spec-faithful path), not a throwaway scene read.

The app currently is a full-screen Babylon canvas with absolute-positioned overlay
panels (ModelPicker, PerfHud, WorkerPanel, InstancingToggle). The hierarchy panel
follows that same **overlay** style — it floats over the canvas; the engine does not
resize when it toggles.

## 3. Architecture

Three new units, honoring the parent spec's two rules: the logical layer leaks no
Babylon types into React, and React ↔ Viewer communicate only through the store.

```
 Viewer.loadModel()
   └─ builds LogicalScene from the AssetContainer
        ├─ publishes a plain ElementNode[] tree ──▶ store.tree ──▶ HierarchyPanel renders
        └─ keeps a private id→AbstractMesh map (engine-only; the slimmed renderHandle)

 HierarchyPanel row click ──▶ store.selectElement(id) ──▶ Viewer subscribes, highlights mesh
 Viewport pointer pick ─────▶ store.selectElement(id) ──▶ panel row highlights from store
```

### 3.1 `src/engine/LogicalScene.ts` (framework-agnostic registry)

- Built from the loaded `AssetContainer`. Walks the node tree (transform nodes +
  meshes) from the container's root nodes, preserving parent/child structure.
- Per node builds an `Element { id, name, ifcType?, globalId?, parentId, childIds }`.
  IFC fields are read from `mesh.metadata.gltf.extras` — the converter writes
  `GlobalId` / `IfcType` / `Name` there (parent spec §10).
- Exposes two faces:
  - a **plain serializable `ElementNode[]` tree** for React — no Babylon types; and
  - a private **`id → AbstractMesh` map** for the engine/selection side. This is the
    `renderHandle` from the parent spec in slimmed form.
- `id` is a stable string derived from the node (GlobalId when present, else a
  uniqueId-based fallback).
- Disposable: drops its references on model reload.

### 3.2 `src/engine/SelectionManager.ts`

- Owns a Babylon `HighlightLayer`.
- `selectById(id | null)` → outlines the mesh mapped from that id (clears on null or
  unknown id). Idempotent — re-selecting the current id is a no-op.
- Registers a pointer-pick observer on the scene → resolves the picked mesh back to its
  element id via the LogicalScene map → reports the id outward (a callback the Viewer
  forwards to the store).
- Scoped to the loaded meshes with **instancing off**. Selection through instanced /
  thin-instance representations (`thinInstanceIndex`) stays out of this slice, per the
  parent spec's deferral.

### 3.3 Viewer wiring

- After load, `Viewer` constructs the `LogicalScene`, publishes its tree via a new
  `onTree?` callback (App routes to `store.setTree`), and constructs/refreshes the
  `SelectionManager`.
- `Viewer` subscribes to `store.selectedId` and calls `selectionManager.selectById`.
  The pick observer's reported id is pushed back to the store. Because the store is the
  single source of truth and `selectById` is idempotent, a write from either origin
  settles in one pass with no feedback loop.

## 4. State (store additions)

```ts
selectedId: string | null;
tree: ElementNode[] | null;            // published by LogicalScene on load
setTree: (t: ElementNode[] | null) => void;
selectElement: (id: string | null) => void;
```

- `ElementNode` is a plain type — `{ id: string; name: string; ifcType?: string; childIds: string[] }`
  (or an equivalent nested shape) — declared in the store module so React never imports
  engine types.
- `requestLoad()` and `reset()` clear both `tree` and `selectedId`.

## 5. React: `src/ui/HierarchyPanel.tsx`

- Floating **overlay**, top-left, positioned below the existing ModelPicker, with its
  own **show/hide toggle** — a `≡` button that remains visible when the panel is
  collapsed.
- Renders the tree from `store.tree`. Per-node **expand/collapse** is held in local
  component state (a `Set<string>` of expanded ids); **collapsed by default**, so only
  the top levels mount initially.
- **Rendering strategy:** flatten the tree against the expanded set and render only the
  currently-visible (expanded-path) rows. Collapsed subtrees never mount — enough to
  keep Schependomlaan's ~3,510 nodes cheap. True windowing (e.g. react-window) is a
  **deferred follow-up**, added only if measurement shows it's needed; no new dependency
  now.
- A row click calls `store.selectElement(id)`. The row whose id matches
  `store.selectedId` gets a highlight style and scrolls into view when the selection
  originated from the viewport.
- Nodes without geometry (pure transform/group nodes) appear as **non-selectable** rows.

## 6. Edge cases & lifecycle

- Model reload disposes the old `LogicalScene` map and `HighlightLayer` and clears
  `tree` / `selectedId` — folded into the existing dispose/reload path in `Viewer`.
- Pure transform/group nodes render in the tree but are not selectable.
- Selecting, then toggling instancing on: the highlight clears and selection is disabled
  while instanced — a documented limitation of this slice.

## 7. Testing

- **Unit:** `LogicalScene` build from a fixture container — parent/child structure,
  `extras` → `ifcType` / `globalId` mapping, completeness of the id→mesh map. Store
  transitions for `selectElement` / `setTree`.
- **Headless (`NullEngine`):** a pointer pick resolves to the correct element id;
  `selectById` highlights the matching mesh.
- **Manual/visual:** tree expand/collapse, click-to-highlight in both directions, panel
  show/hide.

## 8. Non-goals (this slice)

- Properties panel / metadata display, and any value editing (transform, material).
- Selection through instanced or thin-instance geometry.
- List virtualization via a windowing library.
- Multi-select.
