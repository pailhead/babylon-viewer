# Hierarchy Row Actions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add hierarchy row hide and delete actions, plus Backspace deletion, while keeping Babylon scene mutations inside the viewer/logic layer.

**Architecture:** `LogicalScene` owns subtree traversal, node visibility, and node disposal. `Viewer` exposes small action methods that clear affected selection before scene mutation and emits an updated logical tree. React renders row action buttons and routes confirmed UI/keyboard commands into those viewer methods.

**Tech Stack:** React 18, Zustand, Babylon.js 7, Vitest in node mode, Vite/TypeScript.

---

## File Structure

- Modify: `src/state/store.ts` and `src/state/store.test.ts` for `ElementNode.visible` and `pruneSelection(ids)`.
- Modify: `src/engine/LogicalScene.ts` and `src/engine/LogicalScene.test.ts` for node mappings, subtree hide/delete, and fresh tree snapshots.
- Modify: `src/engine/Viewer.ts` and `src/engine/Viewer.test.ts` for viewer action methods and selection cleanup.
- Create: `src/ui/hierarchyActions.ts` and `src/ui/hierarchyActions.test.ts` for confirmation-copy and editable-target helpers.
- Modify: `src/ui/HierarchyPanel.tsx`; create `src/ui/HierarchyPanel.test.ts` for row action rendering.
- Modify: `src/App.tsx` to wire hide/delete handlers and Backspace.

## Task 1: Store Selection Pruning

**Files:**
- Modify: `src/state/store.ts`
- Modify: `src/state/store.test.ts`

- [ ] **Step 1: Write the failing store test**

Add this test to `src/state/store.test.ts` inside `viewer store - multi-select slice`:

```ts
it("pruneSelection removes hidden or deleted ids and keeps selectedId in sync", () => {
  useViewerStore.getState().selectElement("a");
  useViewerStore.getState().toggleSelection("b");
  useViewerStore.getState().toggleSelection("c");

  useViewerStore.getState().pruneSelection(["a", "c"]);

  expect(useViewerStore.getState().selectedIds).toEqual(["b"]);
  expect(useViewerStore.getState().selectedId).toBe("b");
});
```

- [ ] **Step 2: Run the store test to verify RED**

Run: `npm test -- src/state/store.test.ts`
Expected: FAIL because `pruneSelection` does not exist.

- [ ] **Step 3: Implement minimal store support**

In `src/state/store.ts`, add `visible: boolean` to `ElementNode`; add `pruneSelection(ids: string[])` to `ViewerState`; implement it by filtering `selectedIds` and assigning `selectedId` to the first remaining id or null.

- [ ] **Step 4: Update existing store test fixtures**

Add `visible: true` to every `ElementNode` test literal in `src/state/store.test.ts`.

- [ ] **Step 5: Run store tests to verify GREEN**

Run: `npm test -- src/state/store.test.ts`
Expected: PASS.

## Task 2: LogicalScene Subtree Hide/Delete

**Files:**
- Modify: `src/engine/LogicalScene.ts`
- Modify: `src/engine/LogicalScene.test.ts`

- [ ] **Step 1: Write failing LogicalScene tests**

Add tests that build `storey -> wall -> opening`, assert `visible` defaults true, assert `descendantIds("GID-STOREY")` returns all ids, assert `hideSubtree("GID-STOREY")` marks all false and disables Babylon nodes, and assert `deleteSubtrees(["GID-WALL"])` removes wall/opening while keeping storey.

- [ ] **Step 2: Run LogicalScene tests to verify RED**

Run: `npm test -- src/engine/LogicalScene.test.ts`
Expected: FAIL because subtree methods and `visible` do not exist.

- [ ] **Step 3: Implement minimal LogicalScene helpers**

Add `nodeById: Map<string, Node>`, set `visible: true` in each tree node, and implement:

```ts
descendantIds(id: string): string[] { /* depth-first from tree.nodes */ }
hideSubtree(id: string): string[] { /* mark visible=false and node.setEnabled(false) */ }
deleteSubtrees(ids: string[]): string[] { /* collect union, detach selection-safe top nodes, dispose, prune tree/maps */ }
snapshotTree(): LogicalTree { /* clone rootIds and nodes with copied childIds */ }
```

- [ ] **Step 4: Run LogicalScene tests to verify GREEN**

Run: `npm test -- src/engine/LogicalScene.test.ts`
Expected: PASS.

## Task 3: Viewer Action API

**Files:**
- Modify: `src/engine/Viewer.ts`
- Modify: `src/engine/Viewer.test.ts`

- [ ] **Step 1: Write failing Viewer API tests**

Add tests asserting `Viewer.prototype.hideSubtree` and `Viewer.prototype.deleteSubtrees` are functions.

- [ ] **Step 2: Run Viewer tests to verify RED**

Run: `npm test -- src/engine/Viewer.test.ts`
Expected: FAIL because the methods do not exist.

- [ ] **Step 3: Implement Viewer methods**

Track `private selectedIds: string[] = []` in `Viewer.setSelection`. Add `hideSubtree(id)` and `deleteSubtrees(ids)` that compute affected descendants, call `setSelection(remaining)` before mutation, delegate to `LogicalScene`, emit `onTree(this.logical.snapshotTree())`, and return affected ids.

- [ ] **Step 4: Run Viewer tests to verify GREEN**

Run: `npm test -- src/engine/Viewer.test.ts`
Expected: PASS.

## Task 4: UI Helpers

**Files:**
- Create: `src/ui/hierarchyActions.ts`
- Create: `src/ui/hierarchyActions.test.ts`

- [ ] **Step 1: Write failing helper tests**

Test:

```ts
expect(deleteConfirmationMessage(tree, ["wall"])).toBe('Delete "Wall" and its descendants? This cannot be undone.');
expect(deleteConfirmationMessage(tree, ["wall", "slab"])).toBe("Delete 2 selected hierarchy items and their descendants? This cannot be undone.");
expect(isEditableTarget({ tagName: "INPUT" } as HTMLElement)).toBe(true);
```

- [ ] **Step 2: Run helper tests to verify RED**

Run: `npm test -- src/ui/hierarchyActions.test.ts`
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement helpers**

Export `deleteConfirmationMessage(tree, ids)`, `confirmHierarchyDelete(confirmFn, tree, ids)`, and `isEditableTarget(target)` with no React dependency.

- [ ] **Step 4: Run helper tests to verify GREEN**

Run: `npm test -- src/ui/hierarchyActions.test.ts`
Expected: PASS.

## Task 5: Hierarchy Panel Row Buttons

**Files:**
- Modify: `src/ui/HierarchyPanel.tsx`
- Create: `src/ui/HierarchyPanel.test.ts`

- [ ] **Step 1: Write failing render test**

Use `renderToStaticMarkup` with a small store tree and assert the markup contains `aria-label="Hide Wall"` and `aria-label="Delete Wall"`.

- [ ] **Step 2: Run HierarchyPanel test to verify RED**

Run: `npm test -- src/ui/HierarchyPanel.test.ts`
Expected: FAIL because the buttons do not render.

- [ ] **Step 3: Implement row action buttons**

Add optional `onHide` and `onDelete` props to `HierarchyPanel`, pass them into `Row`, render fixed-size SVG icon buttons on the right, stop propagation on click, dim rows with `node.visible === false`, and prevent selection for hidden rows.

- [ ] **Step 4: Run HierarchyPanel test to verify GREEN**

Run: `npm test -- src/ui/HierarchyPanel.test.ts`
Expected: PASS.

## Task 6: App Wiring and Backspace

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Wire hide/delete callbacks**

In `App`, add handlers that call `viewer.hideSubtree(id)` or `viewer.deleteSubtrees(ids)`, then `store.pruneSelection(affectedIds)`. Delete handlers first call `confirmHierarchyDelete(window.confirm, store.tree, ids)`.

- [ ] **Step 2: Wire Backspace**

Add a `useEffect` keydown listener that ignores editable targets, reads current `selectedIds`, confirms, and deletes all selected ids through the same delete handler.

- [ ] **Step 3: Run focused tests**

Run: `npm test -- src/state/store.test.ts src/engine/LogicalScene.test.ts src/engine/Viewer.test.ts src/ui/hierarchyActions.test.ts src/ui/HierarchyPanel.test.ts`
Expected: PASS.

## Task 7: Final Verification

**Files:**
- All changed files

- [ ] **Step 1: Run full test suite**

Run: `npm test`
Expected: PASS.

- [ ] **Step 2: Run build**

Run: `npm run build`
Expected: PASS.

- [ ] **Step 3: Inspect git diff**

Run: `git diff --stat`
Expected: only hierarchy row action implementation files and plan doc changed.
