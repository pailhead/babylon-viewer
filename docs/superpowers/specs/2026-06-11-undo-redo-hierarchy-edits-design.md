# Undo/Redo for Hierarchy Edits - Design Spec

**Date:** 2026-06-11
**Status:** Approved for planning
**Related:** [2026-06-11-hierarchy-inline-rename-design.md](2026-06-11-hierarchy-inline-rename-design.md)

## 1. Goal

Add undo/redo to scene-hierarchy editing. After a gizmo transform, a delete, or a
visibility toggle, the user can revert the edit (and re-apply it) via ⌘/Ctrl+Z and
⌘/Ctrl+Shift+Z, or toolbar buttons. The mechanism is a generic command + history
stack so future edits (rename, material) register their own command without changing
the engine.

Collaboration (multi-user sync) is explicitly out of scope — that, and only that,
would have justified a CRDT (Yjs). For single-user local history the command pattern
is the lighter, standard fit.

## 2. Architecture

History lives in the **engine**, owned by `Viewer` — the existing source of truth
that already owns `logical`, `gizmo`, and `selection`. The React/store layer stays
thin: it calls `viewer.undo()` / `viewer.redo()` and reflects `canUndo` / `canRedo`
for button state. Commands are constructed at the existing `Viewer` mutation sites
and capture their own inverse, preserving the current "Viewer orchestrates →
LogicalScene mutates" split.

New module `src/engine/history/`:

- `History.ts` — the two-stack command stack.
- `commands.ts` — the `Command` interface and the concrete command types.

History is per-model: `Viewer.loadModel` clears it, the same way it recreates the
gizmo and selection.

## 3. Command interface and history semantics

```ts
interface Command {
  readonly label: string;   // "Move 3 objects", "Delete Wall-12", "Hide Level 2"
  undo(): void;
  redo(): void;             // re-apply forward
  dispose?(): void;         // called ONLY on eviction from the undo stack
}
```

`History` keeps an undo stack and a redo stack:

- `execute(cmd)` → `cmd.redo(); pushUndo(cmd); clearRedo()`. For edits the command
  itself performs: **delete**, **visibility**.
- `push(cmd)` → `pushUndo(cmd); clearRedo()`. For edits already applied by the time
  we record them: **gizmo transform** (the drag has already moved the meshes).
- `undo()` → pop undo, `cmd.undo()`, push redo.
- `redo()` → pop redo, `cmd.redo()`, push undo.
- Any new `execute`/`push` clears the redo stack.
- Bounded to `CAP` (≈100 commands). Overflow shifts the oldest command off the bottom
  of the undo stack and calls its `dispose?.()`.

`dispose()` runs **only** on eviction from the undo stack — i.e. for an edit so old it
can no longer be undone. It is where a command frees resources it was retaining for a
possible undo (see DeleteCommand). A command in the redo stack is never disposed; its
edit is currently undone and its retained state is live in the scene.

## 4. Commands

### VisibilityCommand

Holds `{ id, visible }`. `redo()` calls the existing
`LogicalScene.setSubtreeVisible(id, visible)`; `undo()` calls it with `!visible`.
Wraps behavior that already exists; the only change is routing
`Viewer.setSubtreeVisible` (the eye-icon entry point) through `History.execute`.

### TransformCommand

One gizmo drag = one undo step. Switching mode (W/E/R) between drags yields separate
steps, matching "when I'm done translating, undo."

Capture, per affected mesh, its **world** TRS — position, rotation quaternion, scaling
— which is parent-agnostic and therefore valid regardless of the temporary gizmo
pivot:

- **Before**: at drag start.
- **After**: at drag end.

This needs one addition to `GizmoController`: an `onEditStart` hook mirroring the
existing `onEdit` (subscribe `onDragStartObservable`, sibling of the
`onDragEndObservable` already wired at `observeDragEnds`). Both hooks report the
currently attached meshes so the Viewer can snapshot them. The existing
`onEdit → onSceneEdit` wiring is extended to also build and `push` the command.

`undo()` / `redo()` restore each mesh's world TRS via the standard
`setParent(null) → set position/rotationQuaternion/scaling → setParent(realParent)`
bake, wrapped in the existing `holdForEdit` / `releaseAfterEdit` thaw-freeze so the
write survives static-freeze mode.

### DeleteCommand

Holds a `RemovedRecord` (see §5). `redo()` detaches-and-retains the subtrees;
`undo()` restores them; `dispose()` performs the real Babylon dispose. The label is
derived from the deleted top nodes' names.

### MaterialCommand

Material edits run live: the hierarchy row's material popover writes each slider/colour
change straight to the shared Babylon material via `Viewer.setMaterialProperty` (materials
are shared, so one edit affects every mesh using them). Undo groups a whole **popover
session** into one step:

- Opening the popover calls `Viewer.beginMaterialEdit(id)` — snapshot the five editable
  PBR value props (base colour, metallic, roughness, emissive, alpha) into a pending
  record. Closing calls `Viewer.commitMaterialEdit(id)`.
- `commitMaterialEdit` reads the after-snapshot and, if it differs, pushes one
  `MaterialCommand(material, before, after)`. `undo`/`redo` re-apply the before/after
  snapshot through `applyMaterialProperty`.
- `MaterialCommand` operates on the Babylon-free `EditableMaterial` structural type, so it
  is unit-tested with plain objects (like `materialEditing.test.ts`).

Texture *assignment* is not wired yet (only the slot types exist), so material undo covers
the five PBR value props; a texture command extends the same snapshot when the texture
setter lands.

## 5. Delete strategy: soft-delete + retain

Today `LogicalScene.deleteSubtrees` calls `node.dispose()` on the top Babylon nodes —
destructive and unrecoverable. Replace this with a detach/retain/restore trio so
delete becomes reversible:

- `detachSubtrees(ids): RemovedRecord` — perform the existing logical removal
  (`tree.rootIds`, parents' `childIds`, `tree.nodes`, `meshById`, `nodeById`) **but**
  instead of disposing, `setEnabled(false)` and `setParent(null)` each top Babylon
  node and keep it alive. The returned record holds:
  - the removed `ElementNode` data for every removed id (with copied `childIds`),
  - the Babylon node reference for every removed id (children stay parented under
    their retained top, so they remain alive too),
  - for each **top** removed node, its original placement: parent id (or root) and
    index within that parent's `childIds` / `rootIds`, for exact re-insertion.
- `restoreSubtrees(record)` — inverse: re-add nodes to `tree.nodes` / `meshById` /
  `nodeById`, restore each top node's link at its recorded index, re-attach each top
  Babylon node to its original parent, and restore enabled state.
- `disposeRemoved(record)` — the real dispose of the retained top Babylon nodes,
  called from `DeleteCommand.dispose()` on eviction.

`Viewer.deleteSubtrees` constructs a `DeleteCommand`, routes it through
`History.execute`, then emits `onTree(snapshotTree())` and the new history state — as
undo/redo do (§6). The `LogicalScene` detach/restore/dispose methods stay pure
mutations; the `Viewer` owns all `onTree` emission, matching how `setSubtreeVisible`
works today.

Retained geometry is bounded by the history cap: a delete frees its meshes only when
it falls off the bottom of the undo stack. A DeleteCommand sitting in the **redo**
stack means the delete was undone — its nodes are live in the scene — so it is never
disposed there.

> **Alternative considered, not chosen:** truly dispose on delete and rebuild meshes
> from retained source data on undo. Zero retained memory, but materially more code
> and risk (rebuild Babylon nodes, materials, freezing) for little gain under a
> bounded history. Soft-delete + retain is the simpler, lower-risk path.

## 6. Undo/redo flow

`Viewer.undo()` / `Viewer.redo()`:

1. **Clear the gizmo selection first** (`setSelection([])`). This runs the gizmo's
   `detach`, returning every selected mesh from the temporary pivot to its real
   parent, so the command operates on a clean parent graph and never has to reason
   about the pivot.
2. Apply the command (`undo()` or `redo()`).
3. Emit `onTree(snapshotTree())` so the hierarchy panel reflects structural change.
4. **Re-select the affected nodes** so the change is visible — the moved/restored
   nodes (or, for visibility, the toggled subtree root) become the new selection.
5. Fire `onSceneEdit` (the model now differs from the last save) and emit the new
   history state.

Each command exposes the ids it affects so step 4 can re-select them.

## 7. UI and keyboard

- `Viewer` exposes `undo()`, `redo()`, and a new callback
  `onHistory?({ canUndo, canRedo, undoLabel, redoLabel })`, fired after every
  execute/push/undo/redo and on load (reset → both false).
- `App` wires `onHistory` to the store. The store gains `canUndo`, `canRedo`,
  `undoLabel`, `redoLabel`, and `setHistory(...)`.
- `SceneToolbar` gains Undo and Redo buttons near the save controls, disabled when
  the matching stack is empty, with the command label as tooltip.
- Global keyboard, handled at the App level: ⌘/Ctrl+Z = undo;
  ⌘/Ctrl+Shift+Z and Ctrl+Y = redo. Reuse the existing `isTextInput` guard
  (`INPUT` / `TEXTAREA` / `contentEditable`) so shortcuts never fire mid-typing —
  this matters once inline rename lands. The keys do not collide with the gizmo's
  existing W/E/R/Esc window listener.

## 8. Future commands (fit check, not built here)

- **Rename** — `Viewer.renameNode` and `LogicalScene.renameNode` already exist. A
  `RenameCommand { id, before, after }` calls `renameNode` in each direction. It
  registers the day the inline-rename UI is wired; no engine change.
Rename implements the same `Command` interface, confirming the abstraction holds.

(Material editing has since landed and is now in scope — see §4 MaterialCommand. Texture
assignment remains future: it has no setter at this baseline, and a texture command will
extend the material snapshot when it does.)

## 9. Testing

Headless Vitest (no DOM — commands and `LogicalScene` run in the node test env; the
gizmo already guards for the missing window):

- `History`: execute/push/undo/redo ordering; a new edit clears the redo stack;
  exceeding `CAP` evicts the oldest and calls its `dispose`; `canUndo`/`canRedo`
  reflect stack state.
- `VisibilityCommand`: `undo∘redo` round-trips visibility on a nested subtree.
- `TransformCommand`: `undo` restores each mesh's world TRS within epsilon; `redo`
  re-applies it.
- `DeleteCommand` / `LogicalScene` detach-restore: `detachSubtrees` removes nodes
  without disposing; `restoreSubtrees` re-inserts at the original index and re-attaches
  Babylon nodes; `disposeRemoved` disposes; a restored tree equals the pre-delete
  snapshot.
- `MaterialCommand`: `readMaterialSnapshot` + `undo∘redo` restore the five PBR props on a
  plain `EditableMaterial`; `materialSnapshotsEqual` detects a no-op session.
- `Viewer`: `undo`/`redo` clear then re-select, emit `onTree` and `onHistory`. The
  existing `Viewer.test.ts` is the integration seam.

## 10. Non-goals

- No collaboration / CRDT / cross-session sync.
- No persistence of history across model reloads (history resets on load).
- No undo of selection or camera changes.
- No rename built here — only the command interface that admits it.
- No texture-assignment undo yet (the texture setter does not exist at this baseline);
  material undo covers the five PBR value props and is designed to extend.
- No change to the delete confirmation dialog; it stays for now and may be revisited
  once delete is reversible.
