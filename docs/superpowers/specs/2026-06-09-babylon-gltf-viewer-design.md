# Babylon.js glTF Viewer — Design Spec

**Date:** 2026-06-09
**Status:** Approved for planning
**Source brief:** [docs/assignment.md](../../assignment.md) · **Running notes:** [docs/design-notes.md](../../design-notes.md)

## 1. Goal

Build a web glTF viewer in Babylon.js that loads large models and optimizes them
with measured performance impact, plus an element-editing suite. The viewer is
**generic**: it inspects whatever glTF it loads and applies optimizations based on
what it finds — nothing is hardcoded to a specific model.

The company (augrade) works in construction, so the headline large model is a BIM/IFC
building converted to glTF: thousands of discrete elements, draw-call bound, rich
per-element metadata. (See §10 for the actual delivered models and counts.)

## 2. Core principle

One viewer, two demo assets, two optimization stories:

1. **Hero asset** — high-poly with ~4K PBR textures. Story: **texture compression**
   (KTX2 / Basis). Textures load whether compressed or not; compression is a toggle.
2. **Converted IFC building** — many discrete elements. Story: **automatic instancing**
   of repeated geometry (window frames, doors, balusters), discovered generically.

Every optimization is a **toggle** wired to a performance HUD, so "measured impact" is
an A/B switch on screen and a number in the writeup.

## 3. Tech stack

- **React + Vite + TypeScript** for the app shell and DOM panels.
- **Babylon.js** for the 3D engine.
- **Zustand** for the state bridge between React and the engine.

**The one hard rule:** Babylon owns the canvas and the render loop; React owns the DOM.
Neither reaches into the other — they meet at the store. React dispatches *intents*; the
Viewer executes them and publishes *view-state* back. The perf HUD subscribes on a ~3 Hz
throttle, never re-rendering React per frame.

```
   React panels  ──intents──▶   Store   ◀──commands──  Viewer (Babylon: Engine/Scene/Camera/RAF)
   (Hierarchy,   ◀─view state─ (Zustand) ──state────▶   owns the canvas; React never imports
    Properties,                                          Babylon beyond a one-time ref handoff
    PerfHud, Toolbar)
```

## 4. Architecture spine: logical scene ≠ render scene

This split resolves the central tension — instancing wants to dissolve element identity;
selection and the properties panel need to preserve it.

- **Logical layer (`LogicalScene`)** — a flat registry, `id → Element { metadata, parent,
  children, geometrySignature, transform, materialState, renderHandle }`, plus the
  hierarchy tree. The single source of truth for the React panels. Framework-agnostic; no
  Babylon types leak out.
- **Render layer** — how each element is *drawn* is an independent decision owned by the
  optimization passes. An element may be a plain `Mesh`, one `InstancedMesh` in a group,
  or one row in a thin-instance buffer. The `renderHandle` always maps a logical id back
  to its concrete `(mesh, instanceIndex)`, so picking and gizmos resolve regardless of
  representation.

Toggling an optimization rewrites the render scene; the logical scene stays untouched.
That is also what makes clean A/B measurement possible.

## 5. Modules

Each module does one job and is testable in isolation.

**Engine side (no React, no DOM):**

| Module | Responsibility |
|---|---|
| `Viewer` | Owns Engine/Scene/Camera/lights/RAF; orchestrates the others; exposes high-level ops |
| `GltfLoader` | Wraps `LoadAssetContainerAsync`; configures KTX2 + Draco decoders; loads compressed or raw transparently; surfaces load errors |
| `LogicalScene` | Builds the element registry + hierarchy from a loaded container; extracts metadata from glTF `extras` / IFC GUIDs |
| `GeometrySignature` | Hashes vertex data to a signature; grouping key = signature + draw-state (runs in a worker) |
| `optimize/InstancingPass` | Groups by signature; builds adaptive instance groups; rewires render handles; reversible |
| `optimize/Culling` | Exposes frustum metrics; applies + measures occlusion queries |
| `optimize/TextureCompression` | KTX2 load path + the build-time compression step; toggle compares variants |
| `SelectionManager` | Pointer picking (incl. `thinInstanceIndex`); highlight; pick→element-id mapping |
| `editing/GizmoController` | `GizmoManager` translate/rotate/scale; writes transforms back to the logical scene |
| `editing/MaterialEditor` | Per-instance color/opacity/metallic/roughness; break-out fallback |
| `editing/Exporter` | GLB export via `GLTF2Export`, applying logical edits |
| `instrumentation/PerfMonitor` | `SceneInstrumentation` + `EngineInstrumentation` + FPS; samples metrics; throttled publish + A/B capture |
| `workers/WorkerBridge` | Transferable geometry buffers main↔worker; the substrate for off-thread work |

**React side:** `ViewportCanvas` (mounts canvas, hands ref to Viewer), `HierarchyPanel`
(virtualized tree), `PropertiesPanel`, `PerfHud`, `Toolbar`, `ModelPicker`.

## 6. Optimizations — approach and measurement

### 6.1 Generic adaptive instancer (headline)

- **Detection.** Honor `KHR_mesh_gpu_instancing` and shared-mesh reuse first. Otherwise
  compute a **geometry signature** = hash(quantized positions + indices) and group by
  `signature + draw-state`. Draw-state means shader + bound textures.
- **Texture-aware grouping.** Scalar PBR (color, opacity, metallic, roughness) is
  *factored out* of the grouping key and carried per-instance, so elements that differ
  only in color collapse into one group — the typical IFC case, where the draw-call
  collapse is largest. Elements that differ in *textures* form separate groups (one draw
  binds one texture set).
- **Adaptive primitive.** A group of N: `InstancedMesh` (clickable nodes, per-instance
  frustum culling, gizmo and metadata work) up to a count threshold; escalate to thin
  instances (one matrix buffer, no per-instance nodes) past it, accepting the manual
  picking path. Thin instances lose per-instance frustum culling, so spatially spread
  modules bias toward staying `InstancedMesh`. The threshold is tuned by measurement.
- **Reversible.** Keep the original meshes disabled and swap visibility on toggle.
- **Measure.** Draw calls, active/total meshes, FPS, CPU frame time — before/after on the
  IFC model.

### 6.2 Texture compression — KTX2 / Basis (headline)

- **Build step.** Pre-process the hero asset with `gltf-transform` (`etc1s` / `uastc`) to
  a KTX2 variant; keep the raw variant.
- **Runtime.** Configure Babylon's KTX2 transcoder; the loader honors `KHR_texture_basisu`
  and loads either variant. **Missing transcoder → fall back to raw**, never fail.
- **Measure.** GPU texture memory (compressed BCn/ASTC stays compressed in VRAM vs.
  decoded RGBA), transcode/load time, first-frame time — compressed vs. raw.

### 6.3 Frustum culling

Babylon culls per-mesh by default. Expose the metrics and a forced-no-cull baseline to
contrast. **Measure:** active vs. total meshes and FPS as the camera frames a subset.

### 6.4 Occlusion culling

Hardware occlusion queries (`mesh.occlusionType = OPTIMISTIC`, tuned algorithm and retry)
on suitable occludees. **Honest expectation:** it pays off for an interior camera with
much geometry hidden behind walls, and may *lose* for tiny BIM elements where query cost
exceeds savings. **Measure:** FPS and draw calls, on vs. off, interior vs. exterior — and
document where it loses. The nuance is the result, not a failure.

### 6.5 Web Workers — harness-first

- Babylon already runs KTX2 transcode and Draco/meshopt decode in worker pools. Our worker
  is additive.
- **Phase 2:** the transferable harness — move geometry buffers main↔worker with a measured
  round-trip. **Phase 5:** run geometry-signature hashing in the worker. **Phase 8 (stretch):**
  worker-side glb parse transferring decoded geometry + `ImageBitmap` to the main thread for
  GPU upload.
- **Transferable gotcha to investigate.** `postMessage(buf, [buf])` *detaches* the sender's
  ArrayBuffer. Read-only hashing uses copy-then-transfer or transfer-and-return; or
  `SharedArrayBuffer`, which needs COOP/COEP cross-origin-isolation headers (Vite
  `server.headers` in dev). Default: transfer-and-return; SAB opt-in.
- **Measure:** longest main-thread block during the optimize pass, worker vs. inline.

### 6.6 Stretch optimizations

`addLODLevel` + `mesh.simplify` (quadric decimation) on the hero asset; preview-then-full
**progressive load**; `Texture2DArray`/atlas + per-instance layer index to instance across
texture variation (this is the "texture atlas → fewer draw calls" item); `MergeMeshes` for
static *non-selectable* geometry (off by default — merging destroys identity).

## 7. Editing suite

- **Selection + highlight.** Pointer pick → element id (incl. `thinInstanceIndex`).
  `HighlightLayer` outline for meshes; per-instance color for instances. Two-way sync
  between viewport and hierarchy row.
- **Hierarchy panel.** Renders the `LogicalScene` tree; expand/collapse; click selects.
  Virtualized for thousands of IFC nodes.
- **Properties panel.** IFC property sets (from `extras`), bounding-box dimensions,
  editable transform, editable material.
- **Transform gizmo.** `GizmoManager` (translate/rotate/scale); a drag writes the transform
  back to the logical scene + store. An instance-backed element edits its matrix row.
- **Material edit.** Edits the element's *logical* material state; the renderer reflects it.
  Per-instance attributes keep edits inside the batch wherever possible:
  - **color + opacity** → built-in per-instance buffer.
  - **metallic + roughness** → per-instance attribute fed into the PBR shader via a
    `MaterialPluginBase`, applied as glTF-style factors (factor × texture).
  - **break-out (fallback)** → edits that can't be a per-instance scalar (different texture,
    different shading model) split the element into its own mesh+material. **Re-absorbable**:
    revert to an instanceable state and it folds back into the group.
  - Caveat: per-instance opacity renders, but transparent instances aren't depth-sorted
    against each other within a batch.
- **Export GLB.** Apply logical edits → `GLTF2Export.GLBAsync`. Transforms and material
  factors round-trip; document instancing/serialization limits honestly.

## 8. Measurement spine

`PerfMonitor` samples and the `PerfHud` displays: FPS, CPU frame time, GPU frame time
(timer query), draw calls, active vs. total meshes, triangles, estimated texture memory.
For each toggle, the A/B capture records a stabilized sample (averaged over ~2 s) with the
optimization off, then on, and shows the delta. Results are snapshotted into the README.

## 9. Build order (value-first)

| Phase | Lands | Note |
|---|---|---|
| 0 | Foundation: Vite/React/TS, canvas, ArcRotate, glb load (both assets), store, clean dispose/reload | Nothing works without it |
| 1 | Measurement spine: PerfMonitor + HUD + toggle / A-B capture | Build early so all later work is measurable |
| 2 | Worker harness + transferables (measured round-trip) | The transferables investigation, early |
| 3 | LogicalScene + Hierarchy + Properties (read) + Selection + highlight | Identity backbone + visible payoff |
| 4 | Editing: gizmo transform + material edit (logical state; per-mesh for now) | Bonus core |
| 5 | Adaptive instancer (hashing in the worker) + per-instance material attrs | Headline #1 |
| 6 | Texture compression (gltf-transform + KTX2 + A/B) | Headline #2 |
| 7 | Culling: frustum metrics + occlusion (measured, honest) | Upside |
| 8 | Worker-side parse (stretch) | Fullest "models between threads" |
| 9 | Tail: export GLB, LOD, progressive load, atlas instancing, merge | Riskiest/most time-hungry last |

A complete, impressive submission exists by **Phase 6**; 7–9 are pure upside, with the
time-sinks last. Editing precedes the instancer deliberately: editing mutates the logical
material state, and the instancer is just one renderer of that state.

## 10. Demo asset suite (Git LFS deliverable) — DELIVERED

Sourced, converted, verified, and committed via **Git LFS** (`.gitattributes` tracks
`*.glb *.bin *.ktx2 *.meta.json` + `assets/**` textures). Provenance + licenses in
[`ASSETS.md`](../../../ASSETS.md).

| Asset | Role | Size | Provenance / License |
|---|---|---|---|
| `assets/hero/horse_statue_01/` (4K glTF) | Texture-compression demo | ~6 MB | Poly Haven — **CC0** |
| `assets/bim/fzk-haus.glb` (+ `.meta.json`) | Editing / metadata demo | 0.44 MB | AC20-FZK-Haus, KIT — unrestricted use |
| `assets/bim/schependomlaan.glb` (+ `.meta.json`) | Instancing / culling demo | 5.65 MB | Schependomlaan — **CC BY 4.0** |

Measured conversion results (via `tools/ifc2gltf/convert.py`, ifcopenshell):
- **FZK-Haus:** 127 IFC products → 113 nodes / 45 unique meshes (2.38× geometry reuse).
- **Schependomlaan:** 3,508 products → **3,510 nodes / 2,264 unique meshes** (1.55× reuse;
  the most common module repeats 126×). *Correction from earlier drafts: this is ~3,500
  elements, not "tens of thousands."*

The converter preserves what the viewer needs: identical local geometry collapses to one
reused glTF mesh (the instancing signal), per-element `extras` carry GlobalId + IfcType +
Name, and a `<name>.meta.json` side-car holds full IFC property sets keyed by GlobalId.
**Load the side-car lazily on selection** — Schependomlaan's is ~24 MB. Normals are
auto-computed by Babylon (the tessellator omits them).

**Perf-scale note.** 3,510 nodes is moderate — a modern GPU may hold framerate even
unoptimized, muting the measured win. To force a heavy, controllable scene, the viewer
will offer an **"array N×N copies" stress mode** (replicate the loaded model into a grid →
tens of thousands of fully-instanceable nodes), making the instancing/culling impact
dramatic and measurable without sourcing a heavier model. A synthetic procedural generator
remains an alternative if a non-derivative stress asset is wanted.

Source IFCs and conversion staging are git-ignored (regenerable); see
[`tools/ifc2gltf/README.md`](../../../tools/ifc2gltf/README.md).

## 11. Error handling and lifecycle

- Loader wrapped in try/catch → UI-visible errors (bad file, unsupported feature).
- KTX2 transcoder missing → load uncompressed rather than fail.
- Full dispose of the previous model and its instance buffers on reload — no leaks across
  model switches.
- Heavy work (geometry hashing) runs in the worker so the UI never freezes; loading and
  progress are shown.

## 12. Testing strategy

- **Unit (TDD where it fits):** geometry signature/hashing, the adaptive instancing-group
  decision, `LogicalScene` build from a fixture container, store transitions, metadata
  extraction.
- **Headless scene:** Babylon `NullEngine` for structural assertions — the instancing pass
  reduces draw-submitted meshes; a pick index maps to the right element.
- **Manual/visual:** rendering, gizmos, highlights (pixels aren't worth automating here).
- **Optional:** a Playwright smoke test — the app loads a model and the HUD reports > 0
  meshes.

## 13. Non-goals

- Full OffscreenCanvas (Babylon entirely in a worker) — it fights the editing/picking UX.
- Editing animations, skins, or rigs.
- Multi-user, persistence, or a server backend.
- A general-purpose IFC authoring tool — IFC is a source for the demo, not the product.

## 14. Open items (resolve during implementation)

- Exact `MaterialPluginBase` injection-point names for per-instance metallic/roughness.
- The `InstancedMesh`→thin escalation threshold (set by measurement).
- Export-to-GLB depth for instanced/atlased scenes (document limits).
