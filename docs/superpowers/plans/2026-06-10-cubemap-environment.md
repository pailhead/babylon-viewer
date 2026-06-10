# Cubemap Environment (Skybox + IBL) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a swappable cubemap environment to the viewer that provides both a visible skybox and image-based lighting (IBL) for PBR materials, with a default loaded on startup.

**Architecture:** Mirrors the existing model-picker data flow — `assets.ts` (env URLs/labels) → Zustand `store` (selected env id) → `EnvPicker` UI → `App` handler → `Viewer.setEnvironment` → a new `EnvironmentController` engine class that loads a Babylon `.env` `CubeTexture`, assigns it to `scene.environmentTexture` (IBL), and builds a skybox via `scene.createDefaultSkybox`. The skybox uses Babylon's `infiniteDistance` + `ignoreCameraMaxZ` flags so it is never clipped by the per-model far plane.

**Tech Stack:** TypeScript, Babylon.js 7 (`@babylonjs/core`), React 18, Zustand 4, Vite, Vitest.

**Reference spec:** `docs/superpowers/specs/2026-06-10-cubemap-environment-design.md`

---

## File Structure

- **Create** `src/engine/Environment.ts` — `EnvironmentController` class; owns env texture + skybox lifecycle.
- **Create** `src/engine/Environment.test.ts` — construct/dispose safety (no GPU).
- **Create** `src/ui/EnvPicker.tsx` — environment selector button row.
- **Modify** `src/assets.ts` — add `EnvId`, `ENV_URLS`, `ENV_LABELS`, `DEFAULT_ENV_ID`.
- **Modify** `src/assets.test.ts` (create if absent) — assert maps are complete.
- **Modify** `src/state/store.ts` — add `envId` + `setEnv`, include in `reset()`.
- **Modify** `src/state/store.test.ts` — env slice test.
- **Modify** `src/engine/Viewer.ts` — hold an `EnvironmentController`, add `setEnvironment`, dispose it.
- **Modify** `src/App.tsx` — `handlePickEnv`, render `EnvPicker`, load default env on ready.

**Verified facts (do not re-derive):**
- Babylon CDN `.env` URLs that return HTTP 200: `https://assets.babylonjs.com/environments/studio.env`, `https://assets.babylonjs.com/environments/environmentSpecular.env`, `https://playground.babylonjs.com/textures/environment.env`.
- `CubeTexture.CreateFromPrefilteredData(url, scene)` — import from `@babylonjs/core/Materials/Textures/cubeTexture`.
- `scene.createDefaultSkybox(tex, pbr, scale, blur, setGlobalEnvTexture)` requires the side-effect import `@babylonjs/core/Helpers/sceneHelpers`. It sets `environmentTexture` (when `setGlobalEnvTexture` true), `infiniteDistance = true`, and `ignoreCameraMaxZ = true`, and clones the texture into its own `SKYBOX_MODE` material.

---

## Task 1: Environment assets (URLs, labels, default)

**Files:**
- Modify: `src/assets.ts`
- Test: `src/assets.test.ts` (create)

- [ ] **Step 1: Write the failing test**

Create `src/assets.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { ENV_IDS, ENV_URLS, ENV_LABELS, DEFAULT_ENV_ID } from "./assets";

describe("environment assets", () => {
  it("every env id has a non-empty url and label", () => {
    for (const id of ENV_IDS) {
      expect(ENV_URLS[id], `url for ${id}`).toMatch(/^https?:\/\/.+\.env$/);
      expect(ENV_LABELS[id], `label for ${id}`).toBeTruthy();
    }
  });

  it("default env id is a valid env", () => {
    expect(ENV_IDS).toContain(DEFAULT_ENV_ID);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/assets.test.ts`
Expected: FAIL — `ENV_IDS`/`ENV_URLS`/`ENV_LABELS`/`DEFAULT_ENV_ID` not exported from `./assets`.

- [ ] **Step 3: Add the env maps to `src/assets.ts`**

Append to `src/assets.ts` (after the existing `MODEL_LABELS`):

```ts
export type EnvId = "studio" | "specular" | "default";

export const ENV_IDS: EnvId[] = ["default", "studio", "specular"];

// Babylon CDN .env files — each verified to return HTTP 200 (2026-06-10).
export const ENV_URLS: Record<EnvId, string> = {
  default: "https://playground.babylonjs.com/textures/environment.env",
  studio: "https://assets.babylonjs.com/environments/studio.env",
  specular: "https://assets.babylonjs.com/environments/environmentSpecular.env",
};

export const ENV_LABELS: Record<EnvId, string> = {
  default: "Default",
  studio: "Studio",
  specular: "Specular",
};

export const DEFAULT_ENV_ID: EnvId = "default";
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/assets.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/assets.ts src/assets.test.ts
git commit -m "feat: add cubemap environment asset urls and labels"
```

---

## Task 2: Store env slice

**Files:**
- Modify: `src/state/store.ts`
- Test: `src/state/store.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `src/state/store.test.ts`:

```ts
describe("viewer store — environment slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("starts at the default env and swaps; reset restores default", () => {
    expect(useViewerStore.getState().envId).toBe("default");
    useViewerStore.getState().setEnv("studio");
    expect(useViewerStore.getState().envId).toBe("studio");
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().envId).toBe("default");
  });
});
```

(The file already imports `useViewerStore`, `describe`, `it`, `expect`, `beforeEach`.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/state/store.test.ts`
Expected: FAIL — `envId` is `undefined`, `setEnv` is not a function.

- [ ] **Step 3: Add the env slice to `src/state/store.ts`**

Add the import at the top of `src/state/store.ts`:

```ts
import { DEFAULT_ENV_ID, type EnvId } from "../assets";
```

Add to the `ViewerState` interface (alongside the other fields/setters):

```ts
  envId: EnvId;
  setEnv: (id: EnvId) => void;
```

Add to the `create<ViewerState>((set) => ({ ... }))` initial object:

```ts
  envId: DEFAULT_ENV_ID,
  setEnv: (envId) => set({ envId }),
```

Add `envId: DEFAULT_ENV_ID` to the object passed to `set({ ... })` inside `reset:`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/state/store.test.ts`
Expected: PASS (all existing tests + the new env slice test).

> Note: `src/assets.ts` must not import from `src/state/store.ts` for a value — it only uses `import type { ModelId }`. The new `store.ts` → `assets.ts` value import is one-directional, so there is no circular-import hazard. Leave `assets.ts`'s `import type { ModelId }` as-is.

- [ ] **Step 5: Commit**

```bash
git add src/state/store.ts src/state/store.test.ts
git commit -m "feat: add env slice to viewer store"
```

---

## Task 3: EnvironmentController engine class

**Files:**
- Create: `src/engine/Environment.ts`
- Test: `src/engine/Environment.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/engine/Environment.test.ts`. This verifies lifecycle safety without a GPU — `setEnvironment` is NOT called (it needs WebGL); only construct + dispose are exercised:

```ts
import { describe, it, expect, afterEach } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { EnvironmentController } from "./Environment";

let engine: NullEngine | null = null;

afterEach(() => {
  engine?.dispose();
  engine = null;
});

describe("EnvironmentController", () => {
  it("constructs and disposes safely before any environment is set", () => {
    engine = new NullEngine();
    const scene = new Scene(engine);
    const env = new EnvironmentController(scene);
    expect(() => env.dispose()).not.toThrow();
    // dispose is idempotent
    expect(() => env.dispose()).not.toThrow();
    scene.dispose();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/Environment.test.ts`
Expected: FAIL — cannot resolve `./Environment` / `EnvironmentController` not exported.

- [ ] **Step 3: Implement `src/engine/Environment.ts`**

```ts
import "@babylonjs/core/Helpers/sceneHelpers"; // augments Scene with createDefaultSkybox
import type { Scene } from "@babylonjs/core/scene";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CubeTexture } from "@babylonjs/core/Materials/Textures/cubeTexture";

/**
 * Owns the scene's cubemap environment: a prefiltered `.env` CubeTexture driving
 * image-based lighting (`scene.environmentTexture`, ~ three.js `scene.environment`)
 * plus a skybox mesh for the visible background (~ three.js `scene.background`).
 *
 * The skybox is created via `scene.createDefaultSkybox`, which sets `infiniteDistance`
 * and `ignoreCameraMaxZ` on the mesh — so it is never clipped by the per-model far
 * plane that `frameCameraToMeshes` configures.
 */
export class EnvironmentController {
  private texture: CubeTexture | null = null;
  private skybox: Mesh | null = null;

  constructor(private readonly scene: Scene) {}

  /** Dispose the previous environment, then load and apply `url` (a Babylon `.env`). */
  async setEnvironment(url: string): Promise<void> {
    this.teardown();
    const texture = CubeTexture.CreateFromPrefilteredData(url, this.scene);
    this.texture = texture;
    // pbr=true, scale=1000, blur=0, setGlobalEnvTexture=true (assigns scene.environmentTexture).
    this.skybox = this.scene.createDefaultSkybox(texture, true, 1000, 0, true);
  }

  dispose(): void {
    this.teardown();
  }

  private teardown(): void {
    // dispose(doNotRecurse=false, disposeMaterialAndTextures=true) frees the skybox's
    // cloned SKYBOX_MODE material + its texture.
    this.skybox?.dispose(false, true);
    this.skybox = null;
    if (this.scene.environmentTexture === this.texture) {
      this.scene.environmentTexture = null;
    }
    this.texture?.dispose();
    this.texture = null;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/Environment.test.ts`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add src/engine/Environment.ts src/engine/Environment.test.ts
git commit -m "feat: add EnvironmentController for skybox + IBL"
```

---

## Task 4: Wire EnvironmentController into Viewer

**Files:**
- Modify: `src/engine/Viewer.ts`

No new unit test — the load path needs WebGL and is browser-verified (Task 7), consistent with the repo's existing render-path verification approach.

- [ ] **Step 1: Add the import**

In `src/engine/Viewer.ts`, add alongside the other engine imports:

```ts
import { EnvironmentController } from "./Environment";
```

- [ ] **Step 2: Add the field and construct it**

Add the field next to `private readonly perf: PerfMonitor;`:

```ts
  private readonly environment: EnvironmentController;
```

In the constructor, after `this.perf = new PerfMonitor(this.scene, this.engine);`:

```ts
    this.environment = new EnvironmentController(this.scene);
```

- [ ] **Step 3: Add the `setEnvironment` method**

Add this method to the `Viewer` class (e.g. after `loadModel`):

```ts
  /** Load and apply a cubemap environment (`.env` URL): skybox + IBL. */
  async setEnvironment(url: string): Promise<void> {
    await this.environment.setEnvironment(url);
  }
```

- [ ] **Step 4: Dispose it**

In `Viewer.dispose()`, add before `this.scene.dispose();`:

```ts
    this.environment.dispose();
```

- [ ] **Step 5: Verify the project type-checks**

Run: `npx tsc -b`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/engine/Viewer.ts
git commit -m "feat: expose setEnvironment on Viewer"
```

---

## Task 5: EnvPicker UI

**Files:**
- Create: `src/ui/EnvPicker.tsx`

Style mirrors `src/ui/ModelPicker.tsx`. Positioned bottom-left (clear of the top-left model picker and the perf HUD). Buttons stay enabled during model loads (env swap is independent of the glTF load).

- [ ] **Step 1: Implement `src/ui/EnvPicker.tsx`**

```tsx
import { useViewerStore } from "../state/store";
import { ENV_IDS, ENV_LABELS, type EnvId } from "../assets";

export function EnvPicker({ onPickEnv }: { onPickEnv: (id: EnvId) => void }) {
  const envId = useViewerStore((s) => s.envId);
  return (
    <div style={{ position: "absolute", bottom: 12, left: 12, display: "flex", gap: 8, zIndex: 10 }}>
      {ENV_IDS.map((id) => (
        <button
          key={id}
          onClick={() => onPickEnv(id)}
          style={{ padding: "6px 10px", fontWeight: envId === id ? 700 : 400 }}
        >
          {ENV_LABELS[id]}
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Verify it type-checks**

Run: `npx tsc -b`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/ui/EnvPicker.tsx
git commit -m "feat: add EnvPicker UI"
```

---

## Task 6: Wire EnvPicker + default env into App

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Add imports**

In `src/App.tsx`, add:

```ts
import { EnvPicker } from "./ui/EnvPicker";
```

Extend the existing assets import to include env data and the default id:

```ts
import { MODEL_URLS, ENV_URLS, DEFAULT_ENV_ID } from "./assets";
import { useViewerStore, type ModelId, type EnvId } from "./state/store";
```

> Note: `EnvId` is defined in `assets.ts` but `store.ts` re-exports it via `import { ... type EnvId }`? It does NOT re-export by default. Import `EnvId` from `./assets` instead to be safe:
>
> ```ts
> import { MODEL_URLS, ENV_URLS, DEFAULT_ENV_ID, type EnvId } from "./assets";
> import { useViewerStore, type ModelId } from "./state/store";
> ```
>
> Use this second form.

- [ ] **Step 2: Add the env pick handler**

Add this function inside `App`, next to `handleInstancing`/`handleFreeze`:

```ts
  async function handlePickEnv(id: EnvId) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    useViewerStore.getState().setEnv(id);
    await viewer.setEnvironment(ENV_URLS[id]);
  }
```

- [ ] **Step 3: Render the picker and load the default env on ready**

Add `<EnvPicker onPickEnv={handlePickEnv} />` next to the other UI controls in the returned JSX:

```tsx
      <EnvPicker onPickEnv={handlePickEnv} />
```

In the `ViewportCanvas` `onReady` callback, after the existing `v.onPerfSample` / `v.onInstancingStats` assignments, load the default environment so one is always present on startup:

```tsx
          void v.setEnvironment(ENV_URLS[DEFAULT_ENV_ID]);
```

- [ ] **Step 4: Verify the project type-checks and full suite passes**

Run: `npx tsc -b && npx vitest run`
Expected: tsc clean; all tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/App.tsx
git commit -m "feat: wire env picker and default environment into app"
```

---

## Task 7: Browser verification

**Files:** none (manual verification — the WebGL render cannot be asserted in Vitest).

- [ ] **Step 1: Build and run the dev server**

Run: `npm run dev`
Open the served URL in a browser.

- [ ] **Step 2: Verify the default environment**

Expected on startup (no clicks): a visible skybox background (not the flat dark `clearColor`), and the loaded model showing environment reflections/ambient (most obvious on the Hero statue's PBR surfaces).

- [ ] **Step 3: Verify swapping**

Click each button in the bottom-left EnvPicker (Default / Studio / Specular). Expected: both the background and the model's reflections change. The active button is bold.

- [ ] **Step 4: Verify no clipping across models**

Switch through all four models (Hero, FZK-Haus, Schependomlaan, Stress) with an environment active. Expected: the skybox fills the background and is never clipped, for the sub-metre Hero through the large BIM models.

- [ ] **Step 5: Verify no texture leak on repeated swaps**

In the browser devtools console, swap environments ~20 times across different models. Expected: no growing WebGL-texture warnings and stable memory (the `teardown` disposes the prior texture + skybox each swap).

- [ ] **Step 6: Final type-check + test gate before merge**

Run: `npx tsc -b && npx vitest run`
Expected: tsc clean; all tests pass.

---

## Self-Review Notes

- **Spec coverage:** Both skybox + IBL (Task 3); `.env` from CDN (Task 1, verified URLs); default on startup (Task 6 Step 3); swappable picker (Tasks 5–6); far-plane non-clipping via `ignoreCameraMaxZ` (Task 3 + verified Task 7 Step 4); store + assets unit tests (Tasks 1–2); browser verification (Task 7). All covered.
- **Type consistency:** `EnvId`, `ENV_IDS`, `ENV_URLS`, `ENV_LABELS`, `DEFAULT_ENV_ID` defined in Task 1 and used consistently in Tasks 2, 5, 6. `EnvironmentController` / `setEnvironment` / `dispose` consistent across Tasks 3–4. `Viewer.setEnvironment` (Task 4) matches the call in Task 6.
- **Import direction:** `store.ts` and `App.tsx` import `EnvId` from `assets.ts` (its definition site), avoiding any assumption that `store.ts` re-exports it.
