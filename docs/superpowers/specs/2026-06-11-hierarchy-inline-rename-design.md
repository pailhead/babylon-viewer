# Hierarchy Inline Rename - Design Spec

**Date:** 2026-06-11
**Status:** Approved for planning
**Parent spec:** [2026-06-11-hierarchy-row-actions-design.md](2026-06-11-hierarchy-row-actions-design.md)

## 1. Goal

Add an inline rename interaction to hierarchy rows. Right-clicking a row name turns
the name into a focused text input with the current text selected. The edit is local
to the loaded scene and does not persist across model reloads.

## 2. Interaction

- Right-click on the row name starts editing immediately and prevents the native
  context menu.
- The input receives focus and selects the current name.
- `Enter` saves.
- `Esc` cancels and restores the original name.
- Blur saves.
- Empty or whitespace-only values cancel.
- Clicking row action buttons or the expand/collapse chevron should not start editing.
- Row selection should not fire while editing.

## 3. Data Flow

Rename follows the existing React-to-viewer boundary:

```
HierarchyRow input commit
  -> HierarchyPanel onRename(id, name)
  -> App handler
  -> Viewer.renameNode(id, name)
  -> LogicalScene.renameNode(id, name)
  -> Viewer emits onTree(snapshotTree())
  -> Zustand setTree(...)
```

`LogicalScene.renameNode` updates the logical `ElementNode.name` and the Babylon
node name when the node is present in the node map. It returns `true` when a known
id is renamed and `false` for unknown ids.

## 4. UI Details

The inline input uses the row's compact height and monospace panel font, with a dark
background and accent border so it reads as an editing state without changing row
height. The IFC type label and row action buttons remain visible while editing.

Hidden rows can still be renamed because the hierarchy row remains the user's only
handle for that object.

## 5. Testing

- `LogicalScene` can rename a nested node, update the logical tree, and update the
  Babylon node name.
- `Viewer` exposes `renameNode` for UI wiring.
- `HierarchyRow` renders an inline input for an editing row and includes the current
  name value in server-rendered markup.
- Row-level save/cancel behavior is covered through focused helper or component tests
  where practical in the existing node-based test setup.

## 6. Non-goals

- No persistence across reloads.
- No undo/redo.
- No global context menu.
- No validation beyond trimming and rejecting empty names.
