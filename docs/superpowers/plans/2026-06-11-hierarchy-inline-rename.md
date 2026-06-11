# Hierarchy Inline Rename Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add right-click inline rename for hierarchy row names.

**Architecture:** `HierarchyRow` owns the transient edit input state and commits a trimmed name through `HierarchyPanel.onRename`. `App` routes that command to `Viewer.renameNode`, which delegates to `LogicalScene.renameNode`, emits a tree snapshot, and marks the scene dirty using the existing save/export slice. Tests cover engine rename behavior, viewer API exposure, helper normalization, and row editing markup.

**Tech Stack:** React 18, Zustand, Babylon.js 7, Vitest in node mode, Vite/TypeScript.

---

## File Structure

- Modify: `src/engine/LogicalScene.ts` and `src/engine/LogicalScene.test.ts` for logical/Babylon node renaming.
- Modify: `src/engine/Viewer.ts` and `src/engine/Viewer.test.ts` for `renameNode`.
- Modify: `src/ui/hierarchyActions.ts` and `src/ui/hierarchyActions.test.ts` for trimmed rename commit helper.
- Modify: `src/ui/HierarchyPanel.tsx` and `src/ui/HierarchyPanel.test.ts` for right-click inline editing.
- Modify: `src/App.tsx` to wire rename and mark unsaved changes.

## Task 1: LogicalScene Rename

**Files:**
- Modify: `src/engine/LogicalScene.test.ts`
- Modify: `src/engine/LogicalScene.ts`

- [ ] **Step 1: Write failing test**

Add a test that creates a tagged wall under a storey, calls `logical.renameNode("GID-WALL", "Renamed Wall")`, and expects the method to return `true`, `logical.tree.nodes["GID-WALL"].name` to equal `"Renamed Wall"`, and the Babylon mesh `wall.name` to equal `"Renamed Wall"`.

- [ ] **Step 2: Run RED**

Run: `npm test -- src/engine/LogicalScene.test.ts`
Expected: FAIL because `renameNode` does not exist.

- [ ] **Step 3: Implement minimal code**

Add `renameNode(id: string, name: string): boolean` to `LogicalScene`. Return false for unknown ids; otherwise update `tree.nodes[id].name` and `nodeById.get(id)?.name`.

- [ ] **Step 4: Run GREEN**

Run: `npm test -- src/engine/LogicalScene.test.ts`
Expected: PASS.

## Task 2: Viewer Rename API

**Files:**
- Modify: `src/engine/Viewer.test.ts`
- Modify: `src/engine/Viewer.ts`

- [ ] **Step 1: Write failing test**

Extend the Viewer API test to assert `typeof Viewer.prototype.renameNode === "function"`.

- [ ] **Step 2: Run RED**

Run: `npm test -- src/engine/Viewer.test.ts`
Expected: FAIL because `renameNode` does not exist.

- [ ] **Step 3: Implement minimal code**

Add `renameNode(id: string, name: string): boolean` to `Viewer`. If no logical scene exists, return false. Otherwise call `this.logical.renameNode(id, name)`, emit `onTree(this.logical.snapshotTree())` when true, call `this.onSceneEdit?.()` when true, and return the boolean.

- [ ] **Step 4: Run GREEN**

Run: `npm test -- src/engine/Viewer.test.ts`
Expected: PASS.

## Task 3: Rename Commit Helper

**Files:**
- Modify: `src/ui/hierarchyActions.test.ts`
- Modify: `src/ui/hierarchyActions.ts`

- [ ] **Step 1: Write failing helper tests**

Add tests for `commitHierarchyRename(rename, markDirty, id, originalName, draftName)`: trimmed changed names call `rename(id, trimmed)` and `markDirty`; unchanged or whitespace-only names return false and call neither function.

- [ ] **Step 2: Run RED**

Run: `npm test -- src/ui/hierarchyActions.test.ts`
Expected: FAIL because `commitHierarchyRename` does not exist.

- [ ] **Step 3: Implement minimal helper**

Export `commitHierarchyRename` with the behavior from Step 1.

- [ ] **Step 4: Run GREEN**

Run: `npm test -- src/ui/hierarchyActions.test.ts`
Expected: PASS.

## Task 4: Hierarchy Row Inline Editor

**Files:**
- Modify: `src/ui/HierarchyPanel.test.ts`
- Modify: `src/ui/HierarchyPanel.tsx`

- [ ] **Step 1: Write failing render test**

Add a server-render test that renders `HierarchyRow` with `editing={true}` and expects an input with `value="Wall"` and `aria-label="Rename Wall"`.

- [ ] **Step 2: Run RED**

Run: `npm test -- src/ui/HierarchyPanel.test.ts`
Expected: FAIL because editing props/input do not exist.

- [ ] **Step 3: Implement inline editing**

Add `onRename?: (id: string, name: string) => void` to panel and row props. `HierarchyRow` tracks local `editing` and `draftName`, starts editing on right-click of the name span, focuses/selects the input in an effect, commits on `Enter`/blur, cancels on `Esc`, and stops propagation while editing.

- [ ] **Step 4: Run GREEN**

Run: `npm test -- src/ui/HierarchyPanel.test.ts`
Expected: PASS.

## Task 5: App Wiring and Verification

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Wire App rename**

Import `commitHierarchyRename`, add `handleHierarchyRename(id, originalName, draftName)` or equivalent wiring from row commit to `viewer.renameNode`, and pass `onRename` into `HierarchyPanel`.

- [ ] **Step 2: Run focused tests**

Run: `npm test -- src/engine/LogicalScene.test.ts src/engine/Viewer.test.ts src/ui/hierarchyActions.test.ts src/ui/HierarchyPanel.test.ts`
Expected: PASS.

- [ ] **Step 3: Run full verification**

Run: `npm test`
Expected: PASS.

Run: `npm run build`
Expected: PASS.
