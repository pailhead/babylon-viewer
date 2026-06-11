# Wireframe-over-solid — Design

**Date:** 2026-06-11
**Status:** Approved (pending spec review)

## Goal

Add a second wireframe look to the viewer: a black wireframe drawn **on top of** the
solid surface (every triangle edge), alongside the existing wireframe that replaces the
fill. The two looks are mutually exclusive, selected by cycling a single toolbar button.

## State model

The store's `wireframe: boolean` is replaced by:

```ts
type WireframeMode = "off" | "lines" | "overlay";
```

- `"off"` — solid, as today.
- `"lines"` — current behavior: `material.wireframe = true` on the model's own
  materials, so the fill is replaced by lines.
- `"overlay"` — solid fill kept; a black wireframe is drawn over it.

The toolbar Wireframe button cycles `off → lines → overlay → off` on left-click and stays
highlighted for both on-states. The boolean `setWireframe(on)` API is replaced by
`setWireframeMode(mode)` across the store, `App`, `SceneToolbar`, and `Viewer`, with their
tests updated.

## Mechanism

Chosen approach: **shared-geometry overlay meshes + polygon offset on the fill.**

We do **not** use Babylon's `enableEdgesRendering()` — it draws only feature/silhouette
edges, not every triangle, so it does not match the desired look. It is used nowhere.

### Geometry sharing (no duplication)

For each model mesh, `mesh.clone(name, mesh)` creates a lightweight node parented to the
source. Babylon clones **share** the source `Geometry` (GPU vertex/index buffers); only a
new transform node + material slot are allocated. Parenting to the source means the clone
inherits transforms, enabled-state (hierarchy hide / isolate mode), and gizmo edits for
free, because Babylon's `isEnabled()` walks ancestors.

Every clone is assigned **one shared** black, unlit material with `wireframe = true`
(Babylon's GL wireframe is 1px, constant, not width-controllable — accepted).

### Polygon offset (z-fighting fix)

The wireframe shares the source depth exactly, so it would z-fight without offset. We push
the **fill back**, not the lines forward: for each unique base material, set
`material.zOffset` (saving the prior value) so the lines sit cleanly on the surface.
Restored on revert. `zOffset` is a Babylon render-state, not a glTF concept, so it never
serializes into exported GLB.

## New unit: `WireframeOverlay`

`src/engine/WireframeOverlay.ts`, in the same shape as `InstancingPass`
(`apply` / `revert` / `applied` flag). It owns all overlay state so the rest of `Viewer`
stays clean.

- **`apply(meshes)`** — clone each mesh (parented, shared geometry), assign the shared
  black wireframe material, mark each clone so it is invisible to the rest of the system
  (`isPickable = false`, a `metadata` flag, and a name prefix), and set `zOffset` on each
  unique base material (saving the prior value).
- **`revert()`** — dispose clones + shared material; restore each base material's `zOffset`
  and clear `wireframe`.
- **`applied`** — boolean flag, mirrors `InstancingPass`.

## Integration points

The overlay clones must be invisible to every other system:

- **`modelMeshes()`** — exclude overlay clones, so freeze, occlusion queries,
  camera-framing, and instancing ignore them.
- **`shouldExportNode()`** — return `false` for the overlay marker, so dirty GLB save never
  writes doubled geometry.
- **`instanceableMeshes()`** — skip overlay clones. Because the instancing pass rebuilds the
  mesh set, the Viewer reverts the overlay before an instancing toggle and re-applies it
  after (the same re-application pattern used for freeze).
- **`loadModel`** — re-apply the active wireframe mode after each load, as the current
  wireframe already is.

## Testing

- `WireframeOverlay.test.ts`:
  - geometry is shared, not duplicated (clone shares the source `geometry` ref; source
    vertex count unchanged);
  - clones are parented to their source mesh;
  - each unique base material's `zOffset` is set on `apply` and restored on `revert`;
  - `revert` disposes clones and the shared material.
- Viewer / store / `SceneToolbar` tests updated for the 3-state cycle.
- A test asserting overlay clones are excluded from both `shouldExportNode` and
  `modelMeshes`.

## Known trade-off

On a large IFC model, overlay mode roughly doubles draw calls (geometry is shared, but each
clone is still a draw + wireframe rasterization). It is an opt-in inspection view, so this
is acceptable; not optimized prematurely.
