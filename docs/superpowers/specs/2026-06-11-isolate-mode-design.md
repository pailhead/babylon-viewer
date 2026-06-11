# Isolate Mode - Design Spec

**Date:** 2026-06-11
**Status:** Approved for planning
**Parent specs:**
- [2026-06-10-hierarchy-panel-selection-design.md](2026-06-10-hierarchy-panel-selection-design.md)
- [2026-06-10-selection-gizmo-multiselect-design.md](2026-06-10-selection-gizmo-multiselect-design.md)
- [2026-06-11-hierarchy-row-actions-design.md](2026-06-11-hierarchy-row-actions-design.md)

## 1. Goal

Add isolate mode for focused inspection of selected scene elements:

- Pressing **Shift+X** enters isolate mode using the currently selected ids.
- While isolated, selected entities remain visible and all other model entities are hidden.
- The isolated id set is a snapshot from entry time. Later selection changes do not change what is isolated.
- A visible viewport frame indicates isolate mode is active.
- An **Exit isolate mode** button appears while active and restores normal visibility when clicked.

No undo stack, persistence, or hierarchy tree mutation is added.

## 2. Context

The app already has three visibility-related concepts:

- `LogicalScene` maps logical ids to Babylon nodes and can set hierarchy subtree visibility.
- The hierarchy panel stores `ElementNode.visible` for user hide/show row state.
- `Viewer.setSelection(ids)` drives selection boxes and gizmos from the Zustand store.

Isolate mode should use the same logical id and node mapping as hierarchy visibility, but it must not update `ElementNode.visible` or mark the model dirty. It is a viewport-only temporary filter.

## 3. Selected Approach

Use a dedicated engine-side isolation overlay:

```
Shift+X
  -> App reads store.selectedIds
  -> Viewer.enterIsolateMode(selectedIds)
  -> LogicalScene applies temporary node enablement
  -> store.isolateMode = true
  -> App renders frame + Exit isolate mode button

Exit button / model unload
  -> Viewer.exitIsolateMode()
  -> LogicalScene restores hierarchy-driven visibility
  -> store.isolateMode = false
```

The important property is that isolate visibility is computed as:

```
actual node enabled = hierarchy visible AND (not isolated OR id is in isolated subtree)
```

This means existing hidden rows stay hidden inside isolate mode, and exiting isolate mode restores the hierarchy visibility the user had before entering.

## 4. Isolation Scope

Entering isolate mode snapshots the current selected ids. If there is no selection, `Shift+X` does nothing.

For each selected id, isolation includes the id and all descendants. This matches hierarchy subtree semantics and makes isolating a transform/group row useful if group rows become selectable later. Current selectable rows are meshes, so the common case isolates exactly the selected meshes.

Selection remains independent while isolated. The user can select different visible isolated entities, but that does not expand or shrink the isolated set. To isolate a different set, exit isolate mode, select the desired entities, and enter again.

## 5. Engine Behavior

`LogicalScene` gains temporary isolation helpers that operate on Babylon node enablement without changing `ElementNode.visible`:

- `setIsolatedSubtrees(ids: string[])`: stores the isolated id set and reapplies effective visibility.
- `clearIsolation()`: clears the isolated id set and reapplies effective visibility.
- Existing `setSubtreeVisible(id, visible)` updates hierarchy visibility, then reapplies effective visibility so hierarchy hide/show continues to work during isolation.

`Viewer` owns the public API:

- `enterIsolateMode(ids: string[]): boolean` returns false when no logical scene exists or no ids are supplied.
- `exitIsolateMode(): void`
- `isIsolateModeActive(): boolean`

`Viewer.loadModel`, `disposeSelection`, and `dispose` always clear isolation so a new model starts in normal visibility.

## 6. UI And Keyboard

`store.isolateMode` tracks only whether the viewport is currently isolated. It resets on load and reset.

`App.tsx` handles **Shift+X** at the same level as Backspace:

- Ignore editable targets.
- Require `e.shiftKey` and `e.key.toLowerCase() === "x"`.
- If inactive, call `viewer.enterIsolateMode(store.selectedIds)`.
- If active, call `viewer.exitIsolateMode()`.
- Prevent default when the shortcut is consumed.

While `isolateMode` is true, `App` renders:

- A viewport frame as an absolute overlay with `pointerEvents: "none"`.
- An **Exit isolate mode** button as an absolute overlay with normal pointer events.

The button calls the same exit path as the shortcut.

## 7. Testing

Add tests before implementation for:

- Store isolate state: starts false, toggles true/false, resets on load/reset.
- `LogicalScene` effective visibility: isolation hides non-isolated nodes, includes descendants, respects pre-existing hidden hierarchy nodes, and restores hierarchy visibility on clear.
- `Viewer` API exposure for isolate methods.
- UI static render of the active isolate overlay/button where practical.

Run focused tests first, then the full test suite and build.

## 8. Non-Goals

- No live-updating isolate target set after entry.
- No hierarchy `visible` row mutation from isolate mode.
- No dirty/export state changes.
- No persisted isolation across model reload.
- No custom isolate panel or isolated-object list.
