# Design Notes (running scratchpad)

> Living notes captured during brainstorming. Folded into the formal spec later.

## Core product principle

**A generic glTF viewer that opportunistically optimizes whatever asset it loads.**
Nothing is hardcoded to a specific model. The viewer inspects the loaded glTF and
applies optimizations based on what it actually finds.

## Two demo assets, two optimization stories

1. **Hero asset** — high-poly, 4k textures.
   - Story: **texture compression** (KTX2 / Basis Universal), GPU-compressed.
   - Textures must load whether compressed or not; compression is an optional
     pre-process / toggle, not a hard requirement of the loader.

2. **Converted IFC building** — many discrete elements (draw-call bound).
   - Story: **draw-call reduction** — honor the instancing the glTF already
     declares, and **merge everything else**.
   - **Honor declared instancing:** `KHR_mesh_gpu_instancing` and shared-mesh/node
     reuse are expanded by Babylon's loader at load; our IFC converter already
     dedupes identical local geometry to one reused glTF mesh, so the signal is in
     the file. We keep those instances.
   - **Merge the rest:** everything not declared as an instance is collapsed by
     **material** into a static batch and a dynamic batch (`MergeMeshes`). No
     geometry-duplicate detection, no hashing — group by material and merge.
   - Also the natural home for **frustum + occlusion culling** and the
     **selection / properties** bonuses (IFC carries rich per-element metadata).

## Key idea to remember (user-emphasized)

> **Honor instancing expressed in the glTF; merge everything else.** Don't try to
> detect duplicate geometry and synthesise instances generically — if the file
> calls for instancing it instances, otherwise the win is merging by material.

## Known tension to resolve in design

Per-element **selection + metadata panel** want every element to keep its own
identity; **merging** dissolves identity for performance (a merged batch is one
mesh, no per-element nodes). Declared instances keep identity for free
(`InstancedMesh` nodes stay clickable). The merge case is the one that costs it:
keep a **logical node graph** as the source of truth, map a face-pick in a merged
batch back to its element via sub-mesh ranges, and **break out** an element to its
own mesh on edit (re-absorbable on revert). Merge is therefore a toggle, not
always-on.

## Decisions locked

- **Stack:** React + Vite + TS. Babylon owns the canvas + RAF loop; React owns the
  DOM panels. They communicate through a thin store; the perf HUD subscribes on a
  throttle (~3 Hz), never re-rendering React per frame.
- **Architecture spine:** decouple a **logical scene** (flat element registry:
  `id → { metadata, parent, material, transform, render handle }` + hierarchy tree;
  the single source of truth for the React panels) from the **render scene** (how each
  element is actually drawn). An optimization pass groups elements by **material** and
  chooses a representation (kept-as-declared-instance, or merged batch); the logical id
  always maps back to a concrete handle — `(mesh)`, `(sourceMesh, instanceIndex)`, or
  `(mergedMesh, subMeshRange)` — so picking + gizmos work.
- **Instancing = honor what the glTF declares only.** Keep the `InstancedMesh`
  copies Babylon's loader builds from `KHR_mesh_gpu_instancing` / shared-mesh reuse
  (clickable scene nodes; gizmo, metadata, per-instance frustum culling all work;
  one hardware-instanced draw call per group). **No generic duplicate-hashing** —
  it rarely finds instanceable duplicates the exporter didn't already dedupe, and
  the merge pass covers the remainder more simply. (≈ three.js: we don't build an
  `InstancedMesh` the source file didn't ask for.)
- **Merge pass for everything else.** Partition the un-declared meshes by
  **material**, split each into a **static** and a **dynamic** batch, and merge with
  `Mesh.MergeMeshes`. Grouping key is the material (+ static/dynamic), *not* a
  geometry signature — merge concatenates whatever shares a material into one vertex
  buffer / one draw call. Reversible: keep originals disabled, dispose the merged
  mesh on toggle off.

## Material editing × batching (resolved)

For a **declared instance**, edits stay in the batch wherever possible — no permanent
break-out:
- **color + opacity** → built-in per-instance buffer (`registerInstancedBuffer("color",4)`).
  No shader work.
- **metallic + roughness** → per-instance attribute → PBR shader via a **material plugin**
  (`MaterialPluginBase`), applied as glTF-style *factors* (factor × texture), so it
  composes with any metallic/roughness map.
- **break-out (fallback)** → edits that can't be a per-instance scalar (different texture,
  different shading model), **or any edit to a merged element**: split that element into its
  own mesh+material (one extra draw call). **Re-absorbable**: revert → fold back into the
  instance group or merged batch, dispose the standalone.

Floor = color/opacity (built-in); target = metallic/roughness plugin; break-out covers the
rest. Caveat: per-instance opacity renders, but transparent instances aren't depth-sorted
against each other within a batch.

## Merge & material grouping (resolved)

The merge pass groups by **material**, not geometry:
- Partition un-declared meshes by shared material; one merged mesh binds one material (or use
  a multi-material merge). Split each partition into **static** and **dynamic** batches —
  anything the user may transform or that animates stays out of the static merge.
- No geometry signature, no hashing: whatever shares a material is concatenated into one
  vertex buffer / one draw call. Typical IFC is flat color-by-material, so the collapse is
  large.
- **Trade-off:** a static merge dissolves per-element frustum culling and removes those
  elements as individual occlusion occludees — surface this in the writeup.
- Hero asset (one big textured mesh, no declared instances) → merge has little to do;
  compression carries it.
- **Stretch:** pack differing textures into a `Texture2DArray`/atlas to merge across texture
  variation = the assignment's "texture atlas → fewer draw calls" item.

## Build order (value-first, revised — main-thread only)

| Phase | Lands |
|---|---|
| 0 | Foundation: Vite/React/TS, canvas, ArcRotate, glb load (both assets), Zustand store, clean dispose/reload |
| 1 | Measurement spine: PerfMonitor + HUD + toggle / A-B capture |
| 2 | LogicalScene + Hierarchy + Properties (read) + Selection + highlight |
| 3 | **Editing:** gizmo transform + material edit — writes *logical* material state; per-mesh for now |
| 4 | Draw-call reduction: honor glTF-declared instancing + **merge-by-material** pass (static/dynamic) + per-instance material attrs |
| 5 | Texture compression (gltf-transform + KTX2 + A/B) |
| 6 | Culling: frustum metrics + occlusion (measured, honest) |
| 7 | Tail: export GLB, LOD, progressive load, texture-array/atlas instancing |

Editing precedes the merge pass deliberately: editing mutates the **logical** material
state; the merge pass is one renderer of that state (scalar factors → per-instance attrs on
declared instances; any edit to a merged element → break-out).

## Web Workers — rejected (main-thread only)

- **Not done, by decision.** The only off-thread candidate was geometry-signature hashing,
  and the merge-by-material strategy removes the need for it entirely (group by material,
  no geometry hash). A benchmark had shown hashing as a net loss anyway: ~2 ms FNV-1a compute
  vs ~80 ms postMessage round-trip on a heavy model.
- **Free already:** Babylon runs KTX2 transcode + Draco/meshopt decode in its own worker
  pools — that is the only off-thread work we benefit from, and it's automatic.
- Full **OffscreenCanvas** (Babylon entirely in a worker) stays a non-goal — it fights the
  editing/picking UX. No COOP/COEP headers, no `SharedArrayBuffer`, no `WorkerBridge`.

## Demo asset suite (deliverable — Git LFS)

- Committed via **Git LFS** (`.gitattributes`: `*.glb *.gltf *.bin *.ktx2 *.ifc`). Suite =
  1 hero (high-poly + ~4K PBR) + 1 small + 1 large IFC-derived BIM model; metadata
  preserved or side-car JSON keyed by IFC GUID. Licenses recorded in `ASSETS.md`.
- Local tooling probe: **git-lfs ✓**, brew/pip ✓, node ✓; **no IfcConvert / ifcopenshell /
  blender** → IFC→glTF needs `pip install ifcopenshell` (or use a pre-converted glTF).
  gltf-transform via `npx @gltf-transform/cli`.

## Still open

- Static/dynamic split for the merge pass: inferred (animation targets, gizmo-touched) or
  user-driven? And face-pick → logical-element resolution across a merged batch.
- Export-to-GLB depth (transforms + material factors round-trip; export pre-merge from the
  logical scene vs. round-tripping a merged mesh; atlas limits documented)
- Exact PBR plugin injection-point names — verify at implementation
