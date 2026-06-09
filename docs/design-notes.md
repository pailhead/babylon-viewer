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
   - Story: **automatic instancing** of repeated geometry.
   - The instancer must be **generic**: it analyzes an arbitrary glTF, detects
     repeated geometry ("common modules" — e.g. window frames, door leaves,
     balusters, fixtures), and collapses duplicates into instances.
   - Also the natural home for **frustum + occlusion culling** and the
     **selection / properties** bonuses (IFC carries rich per-element metadata).

## Key idea to remember (user-emphasized)

> Find **common modules** in a building model (e.g. window frames) and instance
> them. The instancer attempts to optimize **regardless of the source** — it's a
> generic pass over any glTF, not tuned to one file.

## Known tension to resolve in design

Per-element **selection + metadata panel** want every element to keep its own
identity; **instancing / batching** want to dissolve identity for performance.
Resolving this cleanly (e.g. thin instances with per-instance picking, keeping a
logical node graph while batching draw submission) is the central engineering
story. (TBD in design.)

## Decisions locked

- **Stack:** React + Vite + TS. Babylon owns the canvas + RAF loop; React owns the
  DOM panels. They communicate through a thin store; the perf HUD subscribes on a
  throttle (~3 Hz), never re-rendering React per frame.
- **Architecture spine:** decouple a **logical scene** (flat element registry:
  `id → { metadata, parent, geometry signature, transform, render handle }` +
  hierarchy tree; the single source of truth for the React panels) from the
  **render scene** (how each element is actually drawn). An optimization pass groups
  elements by geometry signature and chooses a representation; the logical id always
  maps back to a concrete (mesh, instanceIndex) handle so picking + gizmos work.
- **Instancing primitive:** **Adaptive** — default to Babylon `InstancedMesh`
  (clickable scene nodes; gizmo, metadata, per-instance frustum culling all work;
  still one hardware-instanced draw call per group). Escalate a group to **thin
  instances** (≈ three.js `InstancedMesh`: one matrix buffer, no per-instance nodes)
  past a count threshold where per-object overhead bites, accepting the manual
  picking path there.
- **Instancing detection:** honor `KHR_mesh_gpu_instancing` / glTF mesh-reuse when
  the exporter already deduped; otherwise hash geometry (vertex data + material) to
  discover duplicate modules. Works on any glTF.

## Material editing × instancing (resolved)

Edits stay in the instanced batch wherever possible — no permanent break-out:
- **color + opacity** → built-in per-instance buffer (`registerInstancedBuffer("color",4)`
  for InstancedMesh; `thinInstanceSetBuffer("color",…)` for thin). No shader work.
- **metallic + roughness** → per-instance attribute → PBR shader via a **material plugin**
  (`MaterialPluginBase`), applied as glTF-style *factors* (factor × texture), so it
  composes with any metallic/roughness map.
- **break-out (fallback only)** → for edits that can't be a per-instance scalar (different
  texture, different shading model): split that element into its own mesh+material (one
  extra draw call). **Re-absorbable**: revert to an instanceable state → fold back into
  the group, dispose the standalone.

Floor = color/opacity (built-in); target = metallic/roughness plugin; break-out covers the
rest. Caveat: per-instance opacity renders, but transparent instances aren't depth-sorted
against each other within a batch.

## Texture-aware instancing (resolved)

Instanceability = **geometry signature + draw-state (shader + bound textures)**:
- Scalar PBR (color/opacity/metallic/roughness) is **factored out** and varied
  per-instance → color-only variants merge into ONE group (typical IFC = flat
  color-by-material) → maximal draw-call collapse.
- Same geometry, different textures → separate groups by default (one draw binds one
  texture set).
- **Stretch:** pack differing textures into a `Texture2DArray`/atlas + per-instance
  layer-index attribute to instance across texture variation = the assignment's "texture
  atlas → fewer draw calls" item.
- Hero asset with no repeats → instancer correctly no-ops; compression carries it.

## Build order (value-first, revised)

| Phase | Lands |
|---|---|
| 0 | Foundation: Vite/React/TS, canvas, ArcRotate, glb load (both assets), Zustand store, clean dispose/reload |
| 1 | Measurement spine: PerfMonitor + HUD + toggle / A-B capture |
| 2 | **Worker harness + transferables** (elevated): geometry buffers main↔worker zero-copy, measured round-trip |
| 3 | LogicalScene + Hierarchy + Properties (read) + Selection + highlight |
| 4 | **Editing** (moved up): gizmo transform + material edit — writes *logical* material state; per-mesh for now |
| 5 | Adaptive instancer (geometry-signature **hashing in the worker**) + per-instance material attrs |
| 6 | Texture compression (gltf-transform + KTX2 + A/B) |
| 7 | Culling: frustum metrics + occlusion (measured, honest) |
| 8 | Worker-side parse (stretch): parse glb in worker, transfer decoded geometry + `ImageBitmap` → main-thread GPU upload |
| 9 | Tail: export GLB, LOD, progressive load, texture-array/atlas instancing, merge |

Editing precedes the instancer deliberately: editing mutates the **logical** material
state; the instancer is one renderer of that state (scalar factors → per-instance attrs;
texture changes → separate group / break-out).

## Web Workers & transferables (strategy)

- **Free already:** Babylon runs KTX2 transcode + Draco/meshopt decode in worker pools.
  Ours is additive.
- **Our uses:** (1) harness — transferable geometry buffers main↔worker; (2) job #1 —
  geometry-signature hashing + grouping off-thread; (3) stretch — worker-side glb parse
  (loaders.gl / gltf-transform) transferring decoded geometry + `ImageBitmap` to main for
  GPU upload. Babylon GPU objects need the GL context → main thread (no full
  OffscreenCanvas; it fights the editing/picking UX).
- **Transferable gotchas:** `postMessage(buf,[buf])` **detaches** the sender's ArrayBuffer.
  Read-only hashing → copy-then-transfer, transfer-and-return, or `SharedArrayBuffer`.
  SAB = zero-copy but needs **COOP/COEP** isolation headers (Vite `server.headers` in dev;
  note for prod). `ImageBitmap` is transferable → image decode can offload too.
- **Default:** transfer-and-return / copy; SAB opt-in.

## Demo asset suite (deliverable — Git LFS)

- Committed via **Git LFS** (`.gitattributes`: `*.glb *.gltf *.bin *.ktx2 *.ifc`). Suite =
  1 hero (high-poly + ~4K PBR) + 1 small + 1 large IFC-derived BIM model; metadata
  preserved or side-car JSON keyed by IFC GUID. Licenses recorded in `ASSETS.md`.
- Local tooling probe: **git-lfs ✓**, brew/pip ✓, node ✓; **no IfcConvert / ifcopenshell /
  blender** → IFC→glTF needs `pip install ifcopenshell` (or use a pre-converted glTF).
  gltf-transform via `npx @gltf-transform/cli`.

## Still open

- How far to pull worker-side parse forward (harness-first vs. parse-early) — see question
- Asset sourcing path (web tools denied for subagent) + whether to `pip install ifcopenshell`
- Export-to-GLB depth (transforms + material factors round-trip; atlas/instanced limits documented)
- Exact PBR plugin injection-point names — verify at implementation
