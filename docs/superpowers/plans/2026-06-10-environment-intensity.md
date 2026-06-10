# Environment Intensity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `0..2` environment intensity slider, defaulting to `1`, that affects both skybox brightness and model IBL/reflections.

**Architecture:** Extend the existing environment flow without new abstractions. Store state in Zustand, expose a `Viewer.setEnvironmentIntensity()` API, and let `EnvironmentController` apply/clamp intensity centrally to Babylon scene and skybox material state.

**Tech Stack:** React 18, Zustand 4, Babylon.js 7, Vitest 2.

---

### Task 1: Add State And Engine Behavior

**Files:**
- Modify: `src/state/store.ts`
- Modify: `src/state/store.test.ts`
- Modify: `src/engine/Environment.ts`
- Modify: `src/engine/Environment.test.ts`
- Modify: `src/engine/Viewer.ts`
- Modify: `src/engine/Viewer.test.ts`

- [ ] **Step 1: Write failing tests**

Add store expectations for `environmentIntensity`, engine expectations for default/clamped intensity, and a viewer API expectation for `setEnvironmentIntensity`.

- [ ] **Step 2: Run focused tests to verify RED**

Run: `npm test -- src/state/store.test.ts src/engine/Environment.test.ts src/engine/Viewer.test.ts`

Expected: FAIL because `environmentIntensity`, `setEnvironmentIntensity`, and engine intensity behavior do not exist yet.

- [ ] **Step 3: Implement state and engine API**

Add store state/action/reset value, add `Viewer.setEnvironmentIntensity(amount: number)`, and add `EnvironmentController.setIntensity(amount: number)` that clamps `0..2`, updates `scene.environmentIntensity`, `scene.iblIntensity`, and skybox PBR material environment intensity.

- [ ] **Step 4: Run focused tests to verify GREEN**

Run: `npm test -- src/state/store.test.ts src/engine/Environment.test.ts src/engine/Viewer.test.ts`

Expected: PASS.

### Task 2: Add Toolbar Slider Wiring

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/ui/SceneToolbar.tsx`
- Modify: `src/ui/SceneToolbar.test.ts`

- [ ] **Step 1: Write failing UI test**

Render `SceneToolbar` static markup with the environment panel open and assert the markup contains the Intensity slider with `min="0"`, `max="2"`, and default value `1`.

- [ ] **Step 2: Run focused test to verify RED**

Run: `npm test -- src/ui/SceneToolbar.test.ts`

Expected: FAIL because the Intensity slider is not rendered yet.

- [ ] **Step 3: Implement UI wiring**

Add `onEnvironmentIntensity` to `SceneToolbar`, pass it into `EnvironmentPanel`, read `environmentIntensity` from the store, render `<Slider label="Intensity" value={intensity} max={2} onChange={onIntensity} />`, and wire `App.handleEnvironmentIntensity()` to store and viewer.

- [ ] **Step 4: Run focused test to verify GREEN**

Run: `npm test -- src/ui/SceneToolbar.test.ts`

Expected: PASS.

### Task 3: Verify

**Files:**
- No code changes.

- [ ] **Step 1: Run full test suite**

Run: `npm test`

Expected: PASS.

- [ ] **Step 2: Run production build**

Run: `npm run build`

Expected: PASS.
