# Hierarchy Row Actions - Design Spec

**Date:** 2026-06-11
**Status:** Approved for planning
**Parent specs:**
- [2026-06-10-hierarchy-panel-selection-design.md](2026-06-10-hierarchy-panel-selection-design.md)
- [2026-06-10-selection-gizmo-multiselect-design.md](2026-06-10-selection-gizmo-multiselect-design.md)

## 1. Goal

Add two row-level actions to the hierarchy panel:

1. **Hide subtree.** An eye icon on each hierarchy row hides that node and every
   descendant in the Babylon scene by setting the corresponding scene object enabled
   state to false. The hierarchy row remains visible and is marked hidden/dimmed so
   users can see what changed. This pass is one-way hide only, matching the requested
   `visible=false` behavior; reloading the model restores visibility.
2. **Delete subtree.** A trash icon deletes that row's node and descendants after a
   native `confirm(...)` warning. Pressing **Backspace** deletes the current selection
   through the same confirmation and deletion path.

No undo stack or persistence is added.

## 2. Context

The hierarchy panel currently renders a flattened logical tree from Zustand state.
Selection flows through `HierarchyPanel` and `App` into `Viewer.setSelection`, which
drives `SelectionManager` and `GizmoController`. The Babylon objects and logical
id-to-mesh registry live engine-side in `LogicalScene`.

Deletion and visibility should therefore be owned by the engine layer, not by React
markup alone. React should request an action by id; the viewer should mutate Babylon
objects, update the logical tree, and notify the store with the new tree/selection.

## 3. Approach

Use the existing React-to-viewer boundary:

```
Hierarchy row button / Backspace
  -> App handler
  -> Viewer.hideSubtree(id) or Viewer.deleteSubtrees(ids)
  -> LogicalScene updates Babylon objects and logical tree
  -> Viewer emits onTree(...) and onSelect(...)/onClearSelection(...)
  -> Zustand updates rows and selection
```

This keeps Babylon references out of React, preserves the current store as the UI
snapshot, and lets selection/gizmo cleanup happen near the scene mutation.

## 4. Engine Behavior

`ElementNode` gains a `visible: boolean` field, initialized to true when the
logical scene is built. `LogicalScene` gains subtree helpers:

- `descendantIds(id)` returns the id and every descendant id from the logical tree.
- `hideSubtree(id)` disables every mapped scene object in that subtree when possible,
  and marks every corresponding `ElementNode.visible` false.
- `deleteSubtrees(ids)` removes the union of selected subtrees from the logical tree,
  disposes mapped scene objects, and prunes removed ids from parent/root child lists.

The helper should tolerate unknown ids and already-disposed nodes. LogicalScene should
keep a mapping for all Babylon nodes, not just selectable meshes, so transform rows can
be hidden or deleted directly. If a node mapping is absent, its selectable descendants
still hide/delete through their own mappings. The resulting tree should not contain
orphan references.

`Viewer` exposes small methods that delegate to `LogicalScene`, then:

- clear any removed ids from `SelectionManager` and `GizmoController` by setting the
  remaining selection;
- clear any hidden ids from the active selection after hiding a subtree;
- emit `onTree(updatedTree)` after hiding or deleting so the hierarchy panel re-renders;
- keep the model loaded even when all rows are deleted, with an empty tree.

## 5. UI Behavior

Each row gains two compact icon buttons on the right:

- Eye: calls hide for that row. It stops row-click propagation so it does not select
  the row. After hiding, the row/subtree stays in the hierarchy but uses dimmed text
  and an eye-off/disabled visual state. Hidden rows can still be deleted from the
  hierarchy, but they are not eligible for selection/gizmo attachment.
- Trash: calls delete for that row after native confirmation. It also stops row-click
  propagation.

The row name keeps ellipsis behavior and the action buttons use fixed dimensions so
hovering or long IFC labels do not resize the row.

Backspace is handled at the app/viewer keyboard boundary, ignored from text inputs and
contenteditable elements. If multiple rows are selected, Backspace confirms and
deletes every selected subtree as one operation.

## 6. Confirmation Copy

Use the native browser dialog for both the row trash button and Backspace:

```
Delete "<name>" and its descendants? This cannot be undone.
```

For multi-select:

```
Delete N selected hierarchy items and their descendants? This cannot be undone.
```

Cancel leaves the scene, tree, and selection unchanged.

## 7. Testing

Add tests before implementation for:

- `LogicalScene` subtree collection, hide, and delete behavior on nested transform
  and mesh nodes, including `ElementNode.visible` updates.
- Store selection pruning if that logic lives in Zustand; otherwise viewer/logic tests
  that deleted ids are removed from the active selection path.
- UI/backspace behavior where practical: icon clicks stop propagation, call the
  supplied handlers, and Backspace ignores editable targets.

Run the focused tests first, then the full test suite and build.

## 8. Non-goals

- No undo or soft-delete.
- No persistent hide/delete state across model reload.
- No custom modal system.
- No show-again visibility toggle in this slice.
