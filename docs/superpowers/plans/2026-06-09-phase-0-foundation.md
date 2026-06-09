# Phase 0 — Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working Vite + React + TS app where Babylon renders the canvas, an ArcRotate camera orbits, and a picker loads any of the three committed demo models (hero glTF, FZK-Haus glb, Schependomlaan glb) with clean dispose-on-switch.

**Architecture:** Babylon owns the canvas + render loop inside a framework-agnostic `Viewer` class; React owns the DOM and never imports Babylon beyond a one-time canvas ref; a Zustand store is the bridge (React dispatches intents, the Viewer reads them and publishes view-state back). This is the spine the later phases (measurement, workers, logical scene, editing, instancing) build on.

**Tech Stack:** Vite, React 18, TypeScript, `@babylonjs/core`, `@babylonjs/loaders`, Zustand, Vitest (+ Babylon `NullEngine` for headless tests).

**Spec:** [docs/superpowers/specs/2026-06-09-babylon-gltf-viewer-design.md](../specs/2026-06-09-babylon-gltf-viewer-design.md) §3–§5, §11.

---

## File Structure

App lives at the repo root (alongside `assets/`, `tools/`, `docs/`).

- `package.json`, `index.html`, `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json` — project config
- `src/main.tsx` — React entry
- `src/App.tsx` — layout shell (viewport + toolbar slot)
- `src/state/store.ts` — Zustand store: model status + selected model id (the React↔engine bridge)
- `src/engine/Viewer.ts` — owns Engine/Scene/Camera/lights/RAF; `loadModel`, `dispose`
- `src/engine/camera.ts` — `frameCameraToMeshes` helper (pure-ish, unit-tested)
- `src/engine/GltfLoader.ts` — `loadModelIntoScene` wrapper around `LoadAssetContainerAsync`
- `src/assets.ts` — typed map of the three committed model URLs (via `import.meta.url`)
- `src/ui/ViewportCanvas.tsx` — mounts the canvas, constructs/disposes the `Viewer`
- `src/ui/ModelPicker.tsx` — buttons that dispatch "load model" intents
- Tests: `src/state/store.test.ts`, `src/engine/camera.test.ts`, `src/engine/GltfLoader.test.ts`

---

## Task 0.1: Scaffold the project

**Files:**
- Create: `package.json`, `index.html`, `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `src/main.tsx`, `src/App.tsx`, `src/vite-env.d.ts`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "babylon-gltf-viewer",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "@babylonjs/core": "^7",
    "@babylonjs/loaders": "^7",
    "react": "^18",
    "react-dom": "^18",
    "zustand": "^4"
  },
  "devDependencies": {
    "@types/react": "^18",
    "@types/react-dom": "^18",
    "@vitejs/plugin-react": "^4",
    "typescript": "^5",
    "vite": "^5",
    "vitest": "^2"
  }
}
```

- [ ] **Step 2: Create `index.html`**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Babylon glTF Viewer</title>
    <style>html,body,#root{margin:0;height:100%;overflow:hidden;font-family:system-ui,sans-serif}</style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 3: Create `vite.config.ts`**

```ts
/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Babylon is large; keep dep optimization from choking on it.
  optimizeDeps: { exclude: ["@babylonjs/core"] },
  server: { fs: { allow: [".."] } }, // allow serving ../assets referenced via import.meta.url
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    testTimeout: 20000, // glb parse under NullEngine
  },
});
```

- [ ] **Step 4: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "Bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true
  },
  "include": ["src"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
```

- [ ] **Step 5: Create `tsconfig.node.json`**

```json
{
  "compilerOptions": {
    "composite": true,
    "skipLibCheck": true,
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "allowSyntheticDefaultImports": true,
    "strict": true
  },
  "include": ["vite.config.ts"]
}
```

- [ ] **Step 6: Create `src/vite-env.d.ts`**

```ts
/// <reference types="vite/client" />
```

- [ ] **Step 7: Create `src/main.tsx`**

```tsx
import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

- [ ] **Step 8: Create `src/App.tsx` (temporary placeholder; replaced in 0.4/0.6)**

```tsx
export function App() {
  return <div style={{ height: "100%", display: "grid", placeItems: "center" }}>scaffold ok</div>;
}
```

- [ ] **Step 9: Install dependencies**

Run: `npm install`
Expected: completes; `node_modules/` present (already git-ignored).

- [ ] **Step 10: Verify dev server boots**

Run: `npm run dev` (then stop it with Ctrl-C after confirming)
Expected: Vite prints a `http://localhost:5173` URL and the page shows "scaffold ok".

- [ ] **Step 11: Commit**

```bash
git add package.json package-lock.json index.html vite.config.ts tsconfig.json tsconfig.node.json src/
git commit -m "chore: scaffold Vite + React + TS app"
```

---

## Task 0.2: Zustand store (the React↔engine bridge)

**Files:**
- Create: `src/state/store.ts`
- Test: `src/state/store.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { useViewerStore } from "./store";

describe("viewer store", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("starts idle with no model", () => {
    const s = useViewerStore.getState();
    expect(s.status).toBe("idle");
    expect(s.modelId).toBeNull();
  });

  it("tracks a load lifecycle", () => {
    useViewerStore.getState().requestLoad("fzk");
    expect(useViewerStore.getState().status).toBe("loading");
    expect(useViewerStore.getState().modelId).toBe("fzk");

    useViewerStore.getState().loadSucceeded();
    expect(useViewerStore.getState().status).toBe("ready");

    useViewerStore.getState().loadFailed("boom");
    expect(useViewerStore.getState().status).toBe("error");
    expect(useViewerStore.getState().error).toBe("boom");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/state/store.test.ts`
Expected: FAIL — cannot find module `./store`.

- [ ] **Step 3: Write minimal implementation**

```ts
import { create } from "zustand";

export type ModelId = "hero" | "fzk" | "schependomlaan";
export type LoadStatus = "idle" | "loading" | "ready" | "error";

interface ViewerState {
  status: LoadStatus;
  modelId: ModelId | null;
  error: string | null;
  requestLoad: (id: ModelId) => void;
  loadSucceeded: () => void;
  loadFailed: (error: string) => void;
  reset: () => void;
}

export const useViewerStore = create<ViewerState>((set) => ({
  status: "idle",
  modelId: null,
  error: null,
  requestLoad: (id) => set({ status: "loading", modelId: id, error: null }),
  loadSucceeded: () => set({ status: "ready" }),
  loadFailed: (error) => set({ status: "error", error }),
  reset: () => set({ status: "idle", modelId: null, error: null }),
}));
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/state/store.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/state/store.ts src/state/store.test.ts
git commit -m "feat: add Zustand viewer store with load lifecycle"
```

---

## Task 0.3: Camera framing helper + Viewer class

**Files:**
- Create: `src/engine/camera.ts`, `src/engine/Viewer.ts`
- Test: `src/engine/camera.test.ts`

- [ ] **Step 1: Write the failing test for the framing helper**

```ts
import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { frameCameraToMeshes } from "./camera";

describe("frameCameraToMeshes", () => {
  it("centers the camera target on the meshes' combined bounds and sets a radius that contains them", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const camera = new ArcRotateCamera("c", 0, 1, 1, Vector3.Zero(), scene);
    const a = CreateBox("a", { size: 2 }, scene); a.position.set(-5, 0, 0);
    const b = CreateBox("b", { size: 2 }, scene); b.position.set(5, 0, 0);
    scene.render();

    frameCameraToMeshes(camera, [a, b]);

    expect(camera.target.x).toBeCloseTo(0, 4);
    expect(camera.radius).toBeGreaterThan(5); // must back off enough to see both boxes
    engine.dispose();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/camera.test.ts`
Expected: FAIL — cannot find module `./camera`.

- [ ] **Step 3: Implement `src/engine/camera.ts`**

```ts
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

/** Point the camera at the combined world bounds of `meshes` and back off to contain them. */
export function frameCameraToMeshes(camera: ArcRotateCamera, meshes: AbstractMesh[]): void {
  if (meshes.length === 0) return;
  let min = meshes[0].getBoundingInfo().boundingBox.minimumWorld.clone();
  let max = meshes[0].getBoundingInfo().boundingBox.maximumWorld.clone();
  for (const m of meshes) {
    const bb = m.getBoundingInfo().boundingBox;
    min = Vector3.Minimize(min, bb.minimumWorld);
    max = Vector3.Maximize(max, bb.maximumWorld);
  }
  const center = min.add(max).scale(0.5);
  const radius = Math.max(max.subtract(min).length() / 2, 0.001);
  camera.setTarget(center);
  camera.radius = radius * 2.2;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/camera.test.ts`
Expected: PASS.

- [ ] **Step 5: Implement `src/engine/Viewer.ts` (browser-verified in Task 0.4)**

```ts
import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { frameCameraToMeshes } from "./camera";
import { loadModelIntoScene } from "./GltfLoader";

export class Viewer {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: ArcRotateCamera;
  private current: AssetContainer | null = null;
  private readonly onResize = () => this.engine.resize();

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.1, 0.1, 0.12, 1);
    this.camera = new ArcRotateCamera("camera", Math.PI / 3, Math.PI / 3, 10, Vector3.Zero(), this.scene);
    this.camera.attachControl(canvas, true);
    this.camera.wheelDeltaPercentage = 0.01;
    new HemisphericLight("light", new Vector3(0.3, 1, 0.2), this.scene);
    this.engine.runRenderLoop(() => this.scene.render());
    window.addEventListener("resize", this.onResize);
  }

  /** Dispose any previous model, load `url`, frame the camera. Returns when ready. */
  async loadModel(url: string): Promise<void> {
    this.current?.dispose();
    this.current = null;
    const container = await loadModelIntoScene(this.scene, url);
    this.current = container;
    frameCameraToMeshes(this.camera, this.scene.meshes);
  }

  dispose(): void {
    window.removeEventListener("resize", this.onResize);
    this.current?.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}
```

- [ ] **Step 6: Commit**

```bash
git add src/engine/camera.ts src/engine/camera.test.ts src/engine/Viewer.ts
git commit -m "feat: add Viewer class and camera framing helper"
```

> Note: `Viewer.ts` imports `loadModelIntoScene` from `./GltfLoader`, created next. If you implement strictly in order, `npm run build` will fail until Task 0.5 — that is expected; the unit test in this task does not import `Viewer`.

---

## Task 0.4: ViewportCanvas component (mount the Viewer)

**Files:**
- Create: `src/ui/ViewportCanvas.tsx`
- Modify: `src/App.tsx`

- [ ] **Step 1: Implement `src/ui/ViewportCanvas.tsx`**

```tsx
import { useEffect, useRef } from "react";
import { Viewer } from "../engine/Viewer";

export function ViewportCanvas({ onReady }: { onReady?: (v: Viewer) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvasRef.current) return;
    const viewer = new Viewer(canvasRef.current);
    onReady?.(viewer);
    return () => viewer.dispose();
    // onReady is intentionally not a dep: we construct exactly one Viewer per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", outline: "none" }} />;
}
```

- [ ] **Step 2: Replace `src/App.tsx` to show the viewport**

```tsx
import { ViewportCanvas } from "./ui/ViewportCanvas";

export function App() {
  return (
    <div style={{ height: "100%", width: "100%" }}>
      <ViewportCanvas />
    </div>
  );
}
```

- [ ] **Step 3: Verify in the browser**

Run: `npm run dev`, open the printed URL.
Expected: a dark canvas fills the window; left-drag orbits, scroll zooms (an empty scene is fine — no model yet). No console errors. Stop the server.

- [ ] **Step 4: Commit**

```bash
git add src/ui/ViewportCanvas.tsx src/App.tsx
git commit -m "feat: mount Babylon Viewer in a React ViewportCanvas"
```

---

## Task 0.5: GltfLoader (load a glb into a scene)

**Files:**
- Create: `src/engine/GltfLoader.ts`
- Test: `src/engine/GltfLoader.test.ts`

- [ ] **Step 1: Write the failing test (loads the committed FZK-Haus glb under NullEngine)**

```ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { loadModelIntoScene } from "./GltfLoader";

describe("loadModelIntoScene", () => {
  it("parses a real glb and adds meshes to the scene", async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const glb = readFileSync("assets/bim/fzk-haus.glb");
    const dataUrl = "data:model/gltf-binary;base64," + glb.toString("base64");

    const container = await loadModelIntoScene(scene, dataUrl, { pluginExtension: ".glb" });

    expect(container.meshes.length).toBeGreaterThan(0);
    expect(scene.meshes.length).toBeGreaterThan(0);
    engine.dispose();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/engine/GltfLoader.test.ts`
Expected: FAIL — cannot find module `./GltfLoader`.

- [ ] **Step 3: Implement `src/engine/GltfLoader.ts`**

```ts
import "@babylonjs/loaders/glTF"; // registers the glTF/glb loader plugin (side-effect import)
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { Scene } from "@babylonjs/core/scene";
import type { AssetContainer } from "@babylonjs/core/assetContainer";

export interface LoadOptions {
  /** Force the loader plugin when the URL has no recognizable extension (e.g. data URIs). */
  pluginExtension?: string;
}

/** Load a glTF/glb at `url` into `scene` and add its contents. Throws on parse/IO failure. */
export async function loadModelIntoScene(
  scene: Scene,
  url: string,
  options: LoadOptions = {}
): Promise<AssetContainer> {
  const container = await LoadAssetContainerAsync(url, scene, options);
  container.addAllToScene();
  return container;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/engine/GltfLoader.test.ts`
Expected: PASS. (If Babylon's Node path rejects the data URI, fall back to `LoadAssetContainerAsync(new URL("file://"+resolve("assets/bim/fzk-haus.glb")).href, ...)`; keep the assertion on `container.meshes.length`.)

- [ ] **Step 5: Verify the whole suite + build**

Run: `npm test && npm run build`
Expected: all tests PASS; `tsc -b && vite build` completes (now that `GltfLoader` exists, `Viewer` type-checks).

- [ ] **Step 6: Commit**

```bash
git add src/engine/GltfLoader.ts src/engine/GltfLoader.test.ts
git commit -m "feat: add glTF/glb loader wrapper with NullEngine test"
```

---

## Task 0.6: Asset map + ModelPicker + wire loading through the store

**Files:**
- Create: `src/assets.ts`, `src/ui/ModelPicker.tsx`
- Modify: `src/App.tsx`

- [ ] **Step 1: Create `src/assets.ts`**

```ts
import type { ModelId } from "./state/store";

// Vite resolves these relative paths (outside src) to served/built URLs.
export const MODEL_URLS: Record<ModelId, string> = {
  hero: new URL("../assets/hero/horse_statue_01/horse_statue_01_4k.gltf", import.meta.url).href,
  fzk: new URL("../assets/bim/fzk-haus.glb", import.meta.url).href,
  schependomlaan: new URL("../assets/bim/schependomlaan.glb", import.meta.url).href,
};

export const MODEL_LABELS: Record<ModelId, string> = {
  hero: "Hero (4K textures)",
  fzk: "FZK-Haus (small BIM)",
  schependomlaan: "Schependomlaan (large BIM)",
};
```

- [ ] **Step 2: Implement `src/ui/ModelPicker.tsx`**

```tsx
import { useViewerStore, type ModelId } from "../state/store";
import { MODEL_LABELS } from "../assets";

const IDS: ModelId[] = ["hero", "fzk", "schependomlaan"];

export function ModelPicker({ onPick }: { onPick: (id: ModelId) => void }) {
  const { status, modelId, error } = useViewerStore();
  return (
    <div style={{ position: "absolute", top: 12, left: 12, display: "flex", gap: 8, zIndex: 10 }}>
      {IDS.map((id) => (
        <button
          key={id}
          disabled={status === "loading"}
          onClick={() => onPick(id)}
          style={{ padding: "6px 10px", fontWeight: modelId === id ? 700 : 400 }}
        >
          {MODEL_LABELS[id]}
        </button>
      ))}
      <span style={{ alignSelf: "center", color: "#bbb", fontSize: 12 }}>
        {status}{error ? `: ${error}` : ""}
      </span>
    </div>
  );
}
```

- [ ] **Step 3: Wire it together in `src/App.tsx`**

```tsx
import { useRef } from "react";
import { ViewportCanvas } from "./ui/ViewportCanvas";
import { ModelPicker } from "./ui/ModelPicker";
import { useViewerStore, type ModelId } from "./state/store";
import { MODEL_URLS } from "./assets";
import type { Viewer } from "./engine/Viewer";

export function App() {
  const viewerRef = useRef<Viewer | null>(null);
  const store = useViewerStore();

  async function handlePick(id: ModelId) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    store.requestLoad(id);
    try {
      await viewer.loadModel(MODEL_URLS[id]);
      store.loadSucceeded();
    } catch (e) {
      store.loadFailed(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div style={{ height: "100%", width: "100%", position: "relative" }}>
      <ModelPicker onPick={handlePick} />
      <ViewportCanvas onReady={(v) => (viewerRef.current = v)} />
    </div>
  );
}
```

- [ ] **Step 4: Verify in the browser**

Run: `npm run dev`, open the URL.
Expected:
- Click **FZK-Haus** → the house loads and the camera frames it; status shows "ready".
- Click **Hero** → previous model disappears (disposed), the statue loads and frames.
- Click **Schependomlaan** → larger building loads (a beat slower); orbits smoothly.
- Switching never stacks models (no leak): briefly note `viewerRef.current!.scene.meshes.length` in the console resets per model.
- No console errors. Stop the server.

- [ ] **Step 5: Run full suite + build**

Run: `npm test && npm run build`
Expected: all tests PASS; build completes.

- [ ] **Step 6: Commit**

```bash
git add src/assets.ts src/ui/ModelPicker.tsx src/App.tsx
git commit -m "feat: model picker loads the three demo models with dispose-on-switch"
```

---

## Phase 0 Done — Definition of Done

- `npm run dev` serves an app that loads all three committed models with orbit/zoom controls and clean dispose-on-switch.
- `npm test` passes (store lifecycle, camera framing, real-glb load under NullEngine).
- `npm run build` type-checks and builds.

> **Known limitation (resolved in Phase 6):** the hero is a multi-file glTF (`.gltf` + `.bin` + textures). It loads in `npm run dev` (Vite serves siblings via `server.fs.allow`), but a production `vite build` copies only the `.gltf`, breaking its sibling references. Phase 6 (texture compression) emits a self-contained `.glb` and updates `MODEL_URLS.hero`. The FZK-Haus and Schependomlaan `.glb`s are already self-contained, so they build fine.

**Next plan:** Phase 1 — Measurement spine (`PerfMonitor` + HUD + toggle/A-B capture). Written just-in-time once Phase 0 is green.
