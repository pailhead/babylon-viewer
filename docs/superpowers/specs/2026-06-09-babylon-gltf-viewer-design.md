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
2. **Converted IFC building** — many discrete elements. Story: **draw-call reduction**.
   We **honor the instancing the glTF already declares** (`KHR_mesh_gpu_instancing` and
   shared-mesh/node reuse — the loader builds the instances for us) and **merge everything
   else** by material into static and dynamic batches. We do *not* try to detect duplicate
   geometry and synthesise instances generically — if the file calls for instancing it
   instances; otherwise the win comes from merging.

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

This split resolves the central tension — merging wants to dissolve element identity;
selection and the properties panel need to preserve it.

- **Logical layer (`LogicalScene`)** — a flat registry, `id → Element { metadata, parent,
  children, transform, materialState, renderHandle }`, plus the hierarchy tree. The single
  source of truth for the React panels. Framework-agnostic; no Babylon types leak out.
- **Render layer** — how each element is *drawn* is an independent decision owned by the
  optimization passes. An element may be a plain `Mesh`, one `InstancedMesh` the glTF
  declared (`KHR_mesh_gpu_instancing` / mesh reuse), or one face-range folded into a merged
  batch. The `renderHandle` maps a logical id back to its concrete representation —
  `(mesh)`, `(sourceMesh, instanceIndex)`, or `(mergedMesh, subMeshRange)` — so picking and
  gizmos resolve regardless. **Merging is the case that truly loses per-element identity:**
  a merged batch is one draw call with no individual nodes, so selecting a merged element
  falls back to the logical scene (group highlight, or break-out for an edit). That is why
  merge is a toggle, not always-on.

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
| `optimize/MergePass` | Groups by material into static + dynamic batches; merges each via `MergeMeshes`; rewires render handles; reversible |
| `optimize/Culling` | Exposes frustum metrics; applies + measures occlusion queries |
| `optimize/TextureCompression` | KTX2 load path + the build-time compression step; toggle compares variants |
| `SelectionManager` | Pointer picking (mesh, glTF-declared instance, or merged sub-mesh); highlight; pick→element-id mapping |
| `editing/GizmoController` | `GizmoManager` translate/rotate/scale; writes transforms back to the logical scene |
| `editing/MaterialEditor` | Per-instance color/opacity/metallic/roughness; break-out fallback |
| `editing/Exporter` | GLB export via `GLTF2Export`, applying logical edits |
| `instrumentation/PerfMonitor` | `SceneInstrumentation` + `EngineInstrumentation` + FPS; samples metrics; throttled publish + A/B capture |

**React side:** `ViewportCanvas` (mounts canvas, hands ref to Viewer), `HierarchyPanel`
(virtualized tree), `PropertiesPanel`, `PerfHud`, `Toolbar`, `ModelPicker`.

## 6. Optimizations — approach and measurement

### 6.1 Honor glTF-declared instancing (headline)

We instance **what the file already says to instance** — we do not detect duplicate
geometry and synthesise instances generically (low payoff on assets that don't call for
it, and it fights the merge pass below).

- **Detection is the loader's job.** Babylon's glTF loader expands `KHR_mesh_gpu_instancing`
  and reuses a shared mesh referenced by multiple nodes into `InstancedMesh` copies at load.
  Our IFC converter already collapses identical local geometry to one reused glTF mesh, so
  the instancing signal travels in the file. We keep those instances as-is.
- **Why no generic duplicate-hashing.** A geometry-signature hash over an arbitrary glTF
  rarely finds instanceable duplicates the exporter didn't already dedupe, the savings are
  marginal, and the hashing cost buys little. Draw-call reduction on the un-declared
  remainder is handled by merging (§6.2), which needs no geometry hash — it groups by
  material.
- **Identity is preserved here.** glTF-declared instances stay individual `InstancedMesh`
  nodes — clickable, gizmo- and metadata-capable, per-instance frustum-culled — so this
  optimization costs no selection granularity.
- **Measure.** Draw calls, active/total meshes, FPS, CPU frame time on the IFC model.

### 6.2 Draw-call batching by merge (headline)

The remainder — meshes the glTF did *not* declare as instances — is collapsed by merging.

- **Group by material.** Partition meshes by **shared material** (one merged mesh binds one
  material), then split each partition into a **static** batch and a **dynamic** batch
  (anything the user may transform or that animates stays out of the static merge). Merge
  each batch with `Mesh.MergeMeshes(..., multiMaterial?)`.
- **No geometry hashing needed.** Unlike instancing, merge does not care whether geometry
  repeats — coplanar, unique, whatever shares a material gets concatenated into one vertex
  buffer and one draw call.
- **The identity trade-off (honest).** A merged batch is a single mesh with no per-element
  nodes, so it dissolves selection/gizmo identity (see §4). The logical scene retains every
  element's metadata; selecting a merged element gives a group-level highlight, and an edit
  triggers **break-out** (split that element back into its own mesh, re-absorbable on
  revert). This is why merge is an explicit toggle.
- **Interactions.** Merging a static batch also dissolves Babylon's per-mesh frustum
  culling for those elements (§6.3) and removes them as individual occlusion occludees
  (§6.4) — a real tension to surface in the writeup, not hide.
- **Reversible.** Keep the originals disabled; dispose the merged mesh and re-enable on
  toggle off.
- **Measure.** Draw calls (the headline drop), active/total meshes, FPS, CPU frame time —
  before/after on the IFC model.

### 6.3 Texture compression — KTX2 / Basis (headline)

- **Build step.** Pre-process the hero asset with `gltf-transform` (`etc1s` / `uastc`) to
  a KTX2 variant; keep the raw variant.
- **Runtime.** Configure Babylon's KTX2 transcoder; the loader honors `KHR_texture_basisu`
  and loads either variant. **Missing transcoder → fall back to raw**, never fail.
- **Measure.** GPU texture memory (compressed BCn/ASTC stays compressed in VRAM vs.
  decoded RGBA), transcode/load time, first-frame time — compressed vs. raw.

### 6.4 Frustum culling

Babylon culls per-mesh by default — this is free, so the viewer simply relies on it; there
is no pass to build. Expose the metrics and a forced-no-cull baseline to contrast.
**Caveat:** merging (§6.2) collapses many meshes into one, so a static merge *trades away*
this per-element culling — the contrast lives in the merge A/B, not a separate toggle.
**Measure:** active vs. total meshes and FPS as the camera frames a subset.

### 6.5 Occlusion culling

Hardware occlusion queries (`mesh.occlusionType = OPTIMISTIC`, tuned algorithm and retry)
on suitable occludees — essentially a flag we turn on. **Honest expectation:** it pays off
for an interior camera with much geometry hidden behind walls, may *lose* for tiny BIM
elements where query cost exceeds savings, and does nothing once geometry is merged into a
few batches (no individual occludees left). **Measure:** FPS and draw calls, on vs. off,
interior vs. exterior — and document where it loses. The nuance is the result, not a failure.

### 6.6 Rejected — Web Workers / off-thread processing

**Not done, by decision.** The only off-thread candidate was geometry-signature hashing, and
the new instancing strategy (§6.1–6.2) removes the need for it entirely — we honor declared
instances and merge by material, neither of which hashes geometry. Even when hashing existed,
a benchmark showed it as a net loss: ~2 ms of FNV-1a compute against ~80 ms of postMessage
round-trip for a heavy model. Full OffscreenCanvas stays a non-goal (§13) because it fights
the editing/picking UX. The viewer is **main-thread only**; Babylon already runs KTX2
transcode and Draco/meshopt decode in its own worker pools, which is the only off-thread work
we benefit from and it comes for free.

### 6.7 Stretch / deprioritized

`addLODLevel` + `mesh.simplify` (quadric decimation) on the hero asset and preview-then-full
**progressive load** are both deferred (involved to author; LOD needs the lods baked into the
asset or generated at load). `Texture2DArray`/atlas + per-instance layer index to instance
across texture variation (the "texture atlas → fewer draw calls" item) remains a stretch on
top of the merge pass.

## 7. Editing suite

- **Selection + highlight.** Pointer pick → element id. A pick resolves to a plain mesh, a
  glTF-declared `InstancedMesh` (via `instanceIndex`), or a face in a merged batch (map the
  hit `faceId` back through the merge's sub-mesh ranges to the logical element).
  `HighlightLayer` outline for meshes/instances; a merged element highlights its sub-mesh
  range. Two-way sync between viewport and hierarchy row.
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
    different shading model), or any edit to a *merged* element, split the element into its
    own mesh+material. **Re-absorbable**: revert and it folds back into its instance group or
    merged batch.
  - Caveat: per-instance opacity renders, but transparent instances aren't depth-sorted
    against each other within a batch.
- **Export GLB.** Apply logical edits → `GLTF2Export.GLBAsync`. Transforms and material
  factors round-trip; document instancing/serialization limits honestly.

## 8. Measurement spine

`PerfMonitor` samples and the `PerfHud` displays: FPS, CPU frame time (with breakdown),
draw calls, active vs. total meshes, triangles, estimated texture memory. (GPU frame time
via timer query is *not* shown — browser GPU timer queries are disabled, so the read is
always 0; the metric was removed rather than display a misleading zero.) For each toggle,
the A/B capture records a stabilized sample (averaged over ~2 s) with the optimization off,
then on, and shows the delta. Results are snapshotted into the README.

## 9. Build order (value-first)

| Phase | Lands | Note |
|---|---|---|
| 0 | Foundation: Vite/React/TS, canvas, ArcRotate, glb load (both assets), store, clean dispose/reload | Nothing works without it |
| 1 | Measurement spine: PerfMonitor + HUD + toggle / A-B capture | Build early so all later work is measurable |
| 2 | LogicalScene + Hierarchy + Properties (read) + Selection + highlight | Identity backbone + visible payoff |
| 3 | Editing: gizmo transform + material edit (logical state; per-mesh for now) | Bonus core |
| 4 | Draw-call reduction: honor glTF-declared instancing + merge-by-material pass (static/dynamic batches) + A/B | Headline #1 |
| 5 | Texture compression (gltf-transform + KTX2 + A/B) | Headline #2 |
| 6 | Culling: frustum metrics + occlusion (measured, honest) | Upside |
| 7 | Tail: export GLB, LOD, progressive load, atlas instancing | Riskiest/most time-hungry last |

A complete, impressive submission exists by **Phase 5**; 6–7 are pure upside, with the
time-sinks last. **Main-thread only — no worker phases** (see §6.6). Editing precedes the
merge pass deliberately: editing mutates the logical material state, and the merge pass is
just one renderer of that state (an edit to a merged element breaks it out).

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
**Load the side-car lazily on selection** — Schependomlaan's is ~24 MB. The tessellator
omits normals and **Babylon's glTF loader does *not* auto-compute them** for normal-less
primitives (an earlier draft claimed it did — wrong); the converter normalizes each solid's
winding to outward so flat-lit faces still render solid.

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
- Full dispose of the previous model on reload — including any merged batches and declared
  instances, which are separate scene objects not owned by the loaded container, so the
  merge pass must be reverted before teardown. No leaks across model switches.
- Optimization passes run on the main thread (no workers). They operate on an already-loaded
  scene and are fast; loading and progress are shown, and a heavy merge is a one-shot toggle.

## 12. Testing strategy

- **Unit (TDD where it fits):** the merge-by-material grouping (static/dynamic partition +
  material key), `LogicalScene` build from a fixture container, store transitions, metadata
  extraction, IFC winding normalization (regression guard).
- **Headless scene:** Babylon `NullEngine` for structural assertions — the merge pass reduces
  draw-submitted meshes and a face pick maps back to the right logical element.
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
- Whether the static/dynamic split is inferred (animation targets, gizmo-touched elements)
  or user-driven, and the face-pick → logical-element resolution for merged batches.
- Export-to-GLB depth for merged/instanced scenes (does merge round-trip, or export from the
  logical scene pre-merge? — document limits).
