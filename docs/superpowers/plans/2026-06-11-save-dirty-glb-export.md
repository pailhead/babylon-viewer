# Save Dirty GLB Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a toolbar Save button that stays disabled until model edits occur, then downloads the modified scene as a GLB and clears the unsaved state after success.

**Architecture:** Zustand owns dirty/save-progress state. React wires the toolbar button to `Viewer.saveGlb()`. `Viewer` exports only model meshes with Babylon serializers and reports transform edits through a gizmo drag-end callback.

**Tech Stack:** React 18, Zustand, Babylon.js 7, `@babylonjs/serializers`, Vitest.

---

### Task 1: Serializer Dependency

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`

- [ ] **Step 1: Install matching Babylon serializer package**

Run:

```bash
npm install @babylonjs/serializers@^7
```

Expected: dependency appears in `package.json` and lockfile.

### Task 2: Store Dirty State

**Files:**
- Modify: `src/state/store.test.ts`
- Modify: `src/state/store.ts`

- [ ] **Step 1: Write failing tests**

Add tests that assert:

```ts
expect(useViewerStore.getState().hasUnsavedChanges).toBe(false);
expect(useViewerStore.getState().saveInProgress).toBe(false);
useViewerStore.getState().markUnsavedChanges();
expect(useViewerStore.getState().hasUnsavedChanges).toBe(true);
useViewerStore.getState().clearUnsavedChanges();
expect(useViewerStore.getState().hasUnsavedChanges).toBe(false);
useViewerStore.getState().setSaveInProgress(true);
expect(useViewerStore.getState().saveInProgress).toBe(true);
useViewerStore.getState().requestLoad("fzk");
expect(useViewerStore.getState().hasUnsavedChanges).toBe(false);
expect(useViewerStore.getState().saveInProgress).toBe(false);
```

- [ ] **Step 2: Run targeted store tests**

Run:

```bash
npm test -- src/state/store.test.ts
```

Expected before implementation: FAIL because dirty/save state actions do not exist.

- [ ] **Step 3: Implement store fields and actions**

Add:

```ts
hasUnsavedChanges: boolean;
saveInProgress: boolean;
markUnsavedChanges: () => void;
clearUnsavedChanges: () => void;
setSaveInProgress: (on: boolean) => void;
```

Initial and reset/load state uses `false` for both booleans.

### Task 3: Toolbar Save Button

**Files:**
- Modify: `src/ui/SceneToolbar.test.ts`
- Modify: `src/ui/SceneToolbar.tsx`
- Modify: `src/App.tsx`

- [ ] **Step 1: Write failing toolbar tests**

Add tests that render `SceneToolbar` in server markup and assert Save is disabled when clean, enabled when ready and dirty, and disabled while saving.

- [ ] **Step 2: Run targeted toolbar tests**

Run:

```bash
npm test -- src/ui/SceneToolbar.test.ts
```

Expected before implementation: FAIL because the save button is not rendered.

- [ ] **Step 3: Implement toolbar props and button**

Add an `onSave` prop and a save `ToolButton` using store values:

```ts
const saveDisabled = status !== "ready" || !hasUnsavedChanges || saveInProgress;
```

The button label is one of:

```ts
"Save modified GLB"
"Load a model before saving"
"No model edits to save"
"Saving GLB"
```

### Task 4: Viewer Export API

**Files:**
- Modify: `src/engine/Viewer.test.ts`
- Modify: `src/engine/Viewer.ts`

- [ ] **Step 1: Write failing API test**

Assert:

```ts
expect(typeof Viewer.prototype.saveGlb).toBe("function");
```

- [ ] **Step 2: Run viewer tests**

Run:

```bash
npm test -- src/engine/Viewer.test.ts
```

Expected before implementation: FAIL because `saveGlb` does not exist.

- [ ] **Step 3: Implement export**

Import `GLTF2Export`, add `saveGlb(fileName = "modified-model.glb")`, detach and restore the gizmo around export, filter environment meshes from export options, and call `downloadFiles()` on the GLB result.

### Task 5: Dirty Triggers And App Save Flow

**Files:**
- Modify: `src/engine/GizmoController.ts`
- Modify: `src/engine/Viewer.ts`
- Modify: `src/App.tsx`
- Modify: `src/ui/HierarchyPanel.tsx`

- [ ] **Step 1: Mark transforms dirty**

Add `onEdit` to `GizmoHooks`, subscribe to position/rotation/scale gizmo drag-end events, and call `onEdit` when a drag ends.

- [ ] **Step 2: Mark hierarchy mutations dirty**

After successful hide/delete operations in `HierarchyPanel`, call `markUnsavedChanges()`.

- [ ] **Step 3: Save flow**

In `App`, add `handleSave`:

```ts
store.setSaveInProgress(true);
try {
  await viewer.saveGlb();
  store.clearUnsavedChanges();
} finally {
  store.setSaveInProgress(false);
}
```

Failed saves leave `hasUnsavedChanges` true.

### Task 6: Verification

- [ ] **Step 1: Run targeted tests**

```bash
npm test -- src/state/store.test.ts src/ui/SceneToolbar.test.ts src/engine/Viewer.test.ts
```

- [ ] **Step 2: Run full test suite**

```bash
npm test
```

- [ ] **Step 3: Run production build**

```bash
npm run build
```
