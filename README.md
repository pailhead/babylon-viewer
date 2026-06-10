# Babylon.js glTF Viewer

> A generic Babylon.js glTF viewer that opportunistically optimizes whatever model it loads.

<!-- TODO: hero screenshot / GIF -->

## Overview

<!-- WRITE: 2–4 sentences. What it is and the core idea — one viewer, two demo assets,
     two optimization stories (IFC building → instancing, hero asset → KTX2 compression).
     State the "detect-then-apply, nothing hardcoded to a specific model" principle up front. -->

## Quick start

> Placeholder — commands will be filled in as the app is built out.

### Prerequisites

- Node.js `>= TODO`
- `TODO` package manager (npm / pnpm / yarn)
- [Git LFS](https://git-lfs.com/) — required to pull the demo assets (`.glb` / `.ktx2`)

### Install & run

```bash
git lfs install
git clone <repo-url>
cd babylon-gltf
TODO install        # e.g. pnpm install
TODO dev            # e.g. pnpm dev  →  http://localhost:5173
```

### Build

```bash
TODO build          # e.g. pnpm build
```

> Note: `SharedArrayBuffer` (worker zero-copy path) requires COOP/COEP cross-origin-isolation
> headers. Configured in dev via Vite `server.headers`; see deployment notes for prod. <!-- TODO -->

## Usage & controls

> Placeholder — expand as features land.

- **Camera:** `TODO` (orbit / pan / zoom)
- **Load a model:** `TODO`
- **Optimization toggles:** `TODO`
- **Select / edit:** `TODO` (pick, gizmo, material edit)
- **Export:** `TODO`

## Design & approach

<!-- WRITE: the reasoning lives here and should stand alone.
     - Architecture spine: logical scene ≠ render scene; the React ↔ store ↔ Babylon boundary.
     - Why this split exists (instancing dissolves element identity; selection/properties need it). -->

### What Babylon gives out of the box vs. what we built

<!-- WRITE (your point 2): investigate and document.
     Free from Babylon: per-mesh frustum culling, KTX2/Draco/meshopt worker decode, gizmos,
       instancing primitives (InstancedMesh / thin instances), occlusion queries.
     Ours: the generic instancer, the logical/render split, the measurement spine,
       per-instance PBR via a material plugin. -->

## Optimizations: where they apply and why

<!-- WRITE (your point 3 — the centerpiece): the generic strategy.
     Asset-shape matrix — which optimization fits which kind of model, and why:
       - wide / draw-call-bound (IFC building)  → instancing, batching, culling
       - texture-heavy (game asset, 8K maps)    → KTX2 compression, atlasing
       - high-poly single mesh                  → LOD / mesh decimation
     The key point: a generic viewer must NO-OP when an optimization doesn't fit the asset.
     Then, per optimization: the approach taken and how it is measured. -->

| Optimization | Applies to | Approach | How measured |
|---|---|---|---|
| Instancing | <!-- TODO --> | <!-- TODO --> | <!-- TODO --> |
| Texture compression (KTX2) | <!-- TODO --> | <!-- TODO --> | <!-- TODO --> |
| Frustum culling | <!-- TODO --> | <!-- TODO --> | <!-- TODO --> |
| Occlusion culling | <!-- TODO --> | <!-- TODO --> | <!-- TODO --> |
| Web workers | <!-- TODO --> | <!-- TODO --> | <!-- TODO --> |

## Measured performance impact

<!-- WRITE: the A/B deltas per toggle. The assignment's required "measured impact" deliverable.
     Fill the table once numbers exist. -->

| Scenario | Metric | Off | On | Delta |
|---|---|---|---|---|
| <!-- TODO --> | <!-- TODO --> | | | |

## Considered but deprioritized

<!-- WRITE (your point 4): honest one-liner each on what was cut and why
     (e.g. LOD, progressive load, mesh-merge, full OffscreenCanvas, atlas-instancing). -->

## Demo assets

<!-- WRITE: the asset suite (hero + small/large IFC), committed via Git LFS.
     Licenses and attribution recorded in ASSETS.md. -->

## Project structure & tech stack

**Stack:** React · Vite · TypeScript · Babylon.js · Zustand

<!-- WRITE: short module map. -->

```
TODO
```

## Further reading

- [Design spec](docs/superpowers/specs/2026-06-09-babylon-gltf-viewer-design.md)
- [Design notes (scratchpad)](docs/design-notes.md)
- [Assignment brief](docs/assignment.md)
