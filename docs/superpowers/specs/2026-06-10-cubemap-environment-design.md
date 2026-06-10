# Cubemap Environment (Skybox + IBL) — Design

**Date:** 2026-06-10
**Status:** Approved (brainstorm)

## Goal

Add a cubemap environment to the viewer that serves two purposes at once:

1. **Skybox** — a visible background behind the loaded model (three.js `scene.background`).
2. **IBL** — image-based lighting so PBR glTF materials get realistic reflections and
   ambient fill (three.js `scene.environment`).

There must be a sensible **default** environment loaded on startup, plus a runtime
**picker** (mirroring the existing model picker) to switch between a small set of
environments.

## Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Purpose | Both skybox + IBL | PBR viewer; model currently lit only by one hemispheric light, reflections sample nothing. |
| Asset format | Babylon `.env` | Single ~1–2 MB prefiltered file; one `CubeTexture` drives both IBL mips and the skybox. Best quality/size in Babylon. |
| Asset source | Babylon CDN | Zero repo footprint. Accepts a runtime network dependency on `assets.babylonjs.com` / `playground.babylonjs.com`. |
| Scope | Default + swappable picker | Matches the existing `ModelPicker` UX pattern. |

## Architecture

Reuses the established data flow, identical in shape to the model picker:

```
assets.ts (ENV_URLS / ENV_LABELS)
   → store.ts (envId + setEnv)
      → ui/EnvPicker.tsx (button row, onPickEnv)
         → App.tsx (handlePickEnv: store.setEnv + viewer.setEnvironment)
            → Viewer.setEnvironment(url)
               → EnvironmentController.setEnvironment(url)
```

One new engine module keeps `Viewer` lean (same split as `PerfMonitor`).

### `src/engine/Environment.ts` — `EnvironmentController`

Owns all cubemap state for a scene. One clear purpose: turn an `.env` URL into a live
skybox + IBL, and tear it down cleanly on swap/dispose.

- `constructor(scene: Scene)`
- `async setEnvironment(url: string): Promise<void>`
  1. Dispose the previous skybox mesh + env texture (if any).
  2. `const tex = CubeTexture.CreateFromPrefilteredData(url, scene)`.
  3. `scene.environmentTexture = tex` — drives IBL on every PBR material automatically.
  4. Build the skybox from `tex` (see *Skybox vs. far plane* below).
  5. Store handles to both so the next call / `dispose()` can release them.
- `dispose(): void` — dispose skybox mesh, skybox material, env texture; clear
  `scene.environmentTexture`.

Swap-safe and idempotent: calling `setEnvironment` repeatedly never leaks textures or
stacks skyboxes.

### `src/assets.ts` additions

```ts
export type EnvId = /* small union, e.g. */ "studio" | "specular" | "<third>";

export const ENV_URLS: Record<EnvId, string> = {
  // Babylon CDN .env files — each URL verified reachable before commit.
};

export const ENV_LABELS: Record<EnvId, string> = { /* human labels */ };

export const DEFAULT_ENV_ID: EnvId = /* one of the above */;
```

Exact URLs/ids are finalized during implementation after verifying each CDN `.env`
responds. Candidate sources: `assets.babylonjs.com/environments/*.env` and
`playground.babylonjs.com/textures/environment.env`.

### `src/state/store.ts` additions

- State: `envId: EnvId` initialized to `DEFAULT_ENV_ID`.
- Setter: `setEnv(id: EnvId): void`.
- Add `envId` reset to `DEFAULT_ENV_ID` in `reset()`.

No skybox-visibility flag — picker only, kept YAGNI.

### `src/ui/EnvPicker.tsx`

Style-identical to `ModelPicker`: an absolutely-positioned button row (proposed
**bottom-left**, clear of the top-left model picker and the perf HUD), one button per
`EnvId`, bold-weighted when active, reading `envId` from the store, calling an
`onPickEnv(id)` prop. Buttons stay **enabled** during model loads — an env swap is cheap
and independent of the glTF load, so there's no need to gate it on `status`.

### `src/engine/Viewer.ts` additions

- Construct an `EnvironmentController` in the constructor.
- `async setEnvironment(url: string): Promise<void>` → delegates to the controller.
- Call `environment.dispose()` in `Viewer.dispose()`.

### `src/App.tsx` additions

- `handlePickEnv(id)`: `store.setEnv(id)` then `await viewer.setEnvironment(ENV_URLS[id])`.
- Render `<EnvPicker onPickEnv={handlePickEnv} />`.
- In `ViewportCanvas` `onReady`, load the default env so one always exists on startup:
  `v.setEnvironment(ENV_URLS[DEFAULT_ENV_ID])`.

## Skybox vs. far clip plane

`frameCameraToMeshes` sets the camera `maxZ` to `halfDiagonal * 100`, which varies per
model (tiny for the sub-metre hero, large for BIM). A naive fixed-size skybox box would be
clipped by a small far plane.

**Fix — use Babylon's built-in flags.** `scene.createDefaultSkybox(tex, /*pbr*/ true,
scale, blur)` (from the `@babylonjs/core/Helpers/sceneHelpers` side-effect import) creates a
skybox mesh and sets both:
- `infiniteDistance = true` — the box follows the camera, always centered, and
- `ignoreCameraMaxZ = true` — Babylon renders it ignoring the camera's far plane, so it is
  **never clipped regardless of `maxZ`**.

Together these make the skybox fully independent of the per-model camera tuning, with no
manual `maxZ`-tracking or resize-on-load logic needed. This is the Babylon equivalent of
three.js rendering `scene.background` in its own pass. We use `createDefaultSkybox` directly
rather than a hand-built box. The acceptance criterion is behavioral: the skybox is never
clipped for any of the four demo models (sub-metre hero through large BIM).

`createDefaultSkybox` clones the env texture into its own skybox material (set to
`SKYBOX_MODE`), separate from `scene.environmentTexture` used for IBL. Teardown therefore
disposes both the skybox mesh **with its material+textures** (`skybox.dispose(false, true)`)
and the env `CubeTexture`.

## Testing

The real `.env` load needs a GPU (WebGL prefiltering), so it cannot run under
NullEngine/Vitest — the same constraint already documented for the render path. Therefore:

**Unit (Vitest, node):**
- Store slice: default `envId === DEFAULT_ENV_ID`; `setEnv` updates it; `reset()` restores
  the default.
- `assets.ts`: every `EnvId` has a non-empty entry in both `ENV_URLS` and `ENV_LABELS`;
  `DEFAULT_ENV_ID` is a valid key.

**Browser (manual verification, consistent with prior phases):**
- Default skybox + IBL visible on startup.
- Switching environments via the picker updates both background and reflections, with no
  texture leak across many swaps.
- Skybox not clipped on any of the four demo models.

## Out of scope (YAGNI)

- Locally bundled `.env` assets (chose CDN).
- Skybox show/hide or IBL on/off toggles (chose picker only).
- User-supplied / drag-drop environments.
- Skybox blur / rotation / intensity controls.
