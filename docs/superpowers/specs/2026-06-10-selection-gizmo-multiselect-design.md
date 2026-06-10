# Selection Gizmo + Multi-Select — Design Spec

**Date:** 2026-06-10
**Status:** Approved for planning
**Parent spec:** [2026-06-10-hierarchy-panel-selection-design.md](2026-06-10-hierarchy-panel-selection-design.md) (builds directly on its selection plumbing)

## 1. Goal

Two related upgrades to selection:

1. **Transform gizmo on selection.** When one or more objects are selected, a
   transform gizmo appears. It supports **translate / rotate / scale**, switched with
   the **W / E / R** keys. Edits are applied live in the Babylon scene; there is no
   undo history and no persistence across model reload.
2. **Multi-select.** **Shift-click** (in both the 3D viewport and the hierarchy panel)
   adds or removes an object from the selection. With multiple objects selected, the
   gizmo sits at the selection's **common bounding-box center**, and dragging it
   transforms every selected object **rigidly as a group** around that center.

Plain click selects a single object (replacing any prior selection). Clicking empty
space, or pressing **Esc**, clears the selection and hides the gizmo.

## 2. Context

The hierarchy-panel slice established the selection backbone: a `LogicalScene`
id↔mesh registry, a zustand store holding `selectedId`, a `SelectionManager` that
highlights the picked mesh and reports viewport picks, and a `HierarchyPanel` whose
rows call `selectElement(id)`. Everything is **single-select** today.

The engine is already primed for gizmos. `Viewer` exposes `holdForEdit(mesh)` /
`releaseAfterEdit(mesh)` whose comments explicitly say "Call on gizmo attach /
drag-start — frozen meshes ignore the in-place edits gizmos make." The static-freeze
optimization thaws on edit and re-freezes after. No gizmo code exists yet; this slice
adds it.

The app uses overlay panels over a full-screen Babylon canvas, React ↔ Viewer
communicate **only** through the store, and the logical layer leaks no Babylon types
into React. This slice honors all three.

## 3. Architecture

```
 Pointer pick / hierarchy row click
   ├─ plain click  ──▶ store.selectElement(id)     (replace → [id])
   ├─ shift-click   ──▶ store.toggleSelection(id)   (add / remove)
   └─ empty / Esc   ──▶ store.clearSelection()

 store.selectedIds  ─┬─▶ SelectionManager.setSelection(ids)  → highlight each mesh
                     └─▶ GizmoController.setSelection(ids)   → pivot + gizmo

 Gizmo drag  ──▶ holdForEdit(each mesh) … live transform via pivot … releaseAfterEdit
```

Two managers driven from one piece of store state. `SelectionManager` owns the
highlight; the new `GizmoController` owns the gizmo and the group-transform pivot.
`App.tsx` subscribes to `selectedIds` and drives both.

## 4. State model (store)

Replace `selectedId: string | null` with **`selectedIds: string[]`** and three actions:

- `selectElement(id: string | null)` — replace the selection with `[id]`, or `[]`
  when `null`. **Same name and single-click meaning as today**, so existing callers
  keep working unchanged.
- `toggleSelection(id: string)` — add `id` if absent, remove it if present. The
  shift-click path.
- `clearSelection()` — set to `[]`.

A derived convenience getter **`selectedId` (= `selectedIds[0] ?? null`)** remains
available so any downstream reader of a single id keeps working during the transition.

Order is insertion order; it does not affect the gizmo (the pivot is the geometric
bbox center regardless of order).

## 5. Group-transform mechanism — pivot node + reparenting (approach A)

Babylon's `GizmoManager` attaches to exactly **one** node. To move N objects as a
rigid group we use a temporary pivot and let Babylon's own matrix math do the work —
**one uniform code path for 1 or N objects**:

1. On every selection change, compute the union bounding box of the selected meshes
   (each mesh's `getBoundingInfo().boundingBox` in world space) and position an empty
   `TransformNode` (the **pivot**) at its center.
2. For each selected mesh, **stash its current parent**, then `setParent(pivot)` —
   Babylon preserves each mesh's world transform across the reparent.
3. Attach the gizmo to the pivot. Translate / rotate / scale of the pivot now
   propagates to all children, rotating and scaling about the pivot center for free.
4. On the next selection change (or clear), `setParent` each mesh **back to its stashed
   original parent** (again world-transform-preserving), dispose/repark the pivot, and
   rebuild for the new selection.

Trade-off accepted: this touches the scene graph and must faithfully stash/restore
each mesh's original parent. The rejected alternative (an invisible anchor plus
manual per-frame delta application to each mesh) avoids reparenting but forces us to
reimplement rotate/scale-about-arbitrary-pivot composition by hand — more math and
more bug surface. Approach A reuses Babylon's transform engine and is less code.

Interaction with static-freeze: on **drag-start** call `viewer.holdForEdit(mesh)` for
each selected mesh (thaw); on **drag-end** call `viewer.releaseAfterEdit(mesh)`
(re-freeze if the scene was frozen). Reparenting itself happens on selection change,
not on drag, so frozen world matrices are refreshed via `holdForEdit` before any edit
lands.

## 6. New component: `GizmoController`

`src/engine/GizmoController.ts`, owned by `Viewer` alongside `SelectionManager`:
constructed in `loadModel`, disposed on reload and in `Viewer.dispose`.

Responsibilities:

- Own a `GizmoManager` (or the individual position/rotation/scale gizmos) and the
  pivot `TransformNode`.
- `setSelection(ids: string[])`: restore previous pivot's children to their original
  parents, then (if `ids` non-empty) build a fresh pivot at the bbox center, reparent,
  and attach the gizmo. Empty `ids` → detach and hide the gizmo.
- W / E / R key handling to switch gizmo mode (translate / rotate / scale). Esc routes
  to `clearSelection` (see §7).
- Drag-start / drag-end observers → `holdForEdit` / `releaseAfterEdit` per mesh.
- `dispose()`: restore parents, dispose pivot and gizmos.

`GizmoController` resolves ids to meshes through `LogicalScene.meshForId`, mirroring
`SelectionManager`. It leaks no Babylon types into React; it is engine-side only.

## 7. UI / input changes

- **Viewport pick** (`SelectionManager` pointer observer): read `info.event.shiftKey`.
  Shift + hit → `toggleSelection(id)`; plain hit → `selectElement(id)`; miss →
  `clearSelection()`. The pick callback signature widens to carry the shift flag (e.g.
  `onPick(id, { additive })`), or the manager calls the store actions directly — chosen
  during planning to stay consistent with the existing `onSelect` wiring in `App.tsx`.
- **Hierarchy row** (`HierarchyPanel`): the row's `onSelect` handler receives the
  `React.MouseEvent` so it can branch on `e.shiftKey`: shift → `toggleSelection(id)`,
  plain → `selectElement(id)`. All rows whose id is in `selectedIds` render highlighted
  (today only one row can be active).
- **Highlight** (`SelectionManager`): `setSelection(ids: string[])` diffs against the
  currently highlighted set and adds/removes meshes from the `HighlightLayer`
  accordingly. The existing wireframe-swap special case applies per mesh. The single-id
  `selectById` path is replaced by this set-based one.
- **Keyboard**: W / E / R (gizmo mode) and Esc (clear) handled by `GizmoController`,
  active only while a model is loaded. Keys are ignored when focus is in a text input.

## 8. Non-goals

- No undo/redo, no persistence of edits across reload.
- No numeric transform input / properties panel (a later slice).
- No snapping, no axis constraints beyond what the stock Babylon gizmos provide.
- No box-/lasso-select; selection is click and shift-click only.
- No transform of pure (geometry-less) transform nodes — only selectable meshes, same
  as today's `selectable` rule.

## 9. Testing

- **Store**: `selectElement` replaces, `toggleSelection` adds then removes, repeated
  toggle returns to empty, `clearSelection` empties, derived `selectedId` tracks
  `selectedIds[0]`.
- **Group transform (logic-level)**: given two meshes with known world positions, the
  pivot lands at their midpoint; after a known pivot translation each child's world
  position shifts by the same delta; after restore, each mesh's parent is its original.
- **Manual / smoke**: gizmo appears on select and hides on clear; W/E/R switch modes;
  shift-click in both the viewport and the panel grows/shrinks the highlighted set and
  re-centers the gizmo; dragging with two selected moves both rigidly.
