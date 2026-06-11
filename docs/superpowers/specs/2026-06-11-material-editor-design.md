# Per-Entity Material Editor - Design Spec

**Date:** 2026-06-11
**Status:** Approved for planning
**Parent specs:**
- [2026-06-11-hierarchy-row-actions-design.md](2026-06-11-hierarchy-row-actions-design.md)
- [2026-06-11-save-dirty-glb-export-design.md](2026-06-11-save-dirty-glb-export-design.md)

## 1. Goal

Add a material icon to each hierarchy row that has an editable material. Clicking it
opens a small editor — a Radix Popover anchored to the icon — for that entity's
material. The editor exposes the core PBR knobs as live controls:

- **Base color** (albedo) — color swatch
- **Metallic** — slider, 0..1
- **Roughness** — slider, 0..1
- **Emissive** — color swatch
- **Alpha** — slider, 0..1

Edits apply live to the Babylon material and mark the model dirty
(`markUnsavedChanges()`), feeding the planned GLB export. There is no per-property
reset; reloading the model discards edits.

## 2. Context

These models are glTF, so Babylon's loader produces **PBRMaterial** instances
(equivalent to three.js `MeshStandardMaterial`). "Shininess" — a Phong/`StandardMaterial`
concept — does not exist on PBR; the shiny↔matte axis is **roughness**, so the request's
"roughness, shininess, metalness" maps to roughness + metallic + base color.

A glTF material is typically **shared** by many meshes (every concrete element references
one "Concrete" material). Editing is intentionally **shared**: a change applies to every
entity using that material. This is honest to how glTF stores it and keeps the
merge-by-material batching strategy intact. The editor shows a "Shared by N elements"
caption so propagation is expected, not surprising.

Material access already exists engine-side: `LogicalScene.meshForId(id)` returns the
`AbstractMesh`, whose `.material` is the real material. Selection draws a bounding box
(`mesh.showBoundingBox`) and wireframe flips `material.wireframe` — neither swaps the
material out, so `mesh.material` is always safe to read and write.

The hierarchy already routes row actions (`onHide`, `onDelete`) from `App` through
`HierarchyPanel` into `Viewer` methods. The material editor reuses that exact boundary.

## 3. Decisions

| Decision | Choice |
| --- | --- |
| Edit scope | Edit the shared material; changes propagate to all users |
| Icon placement | Only on mesh rows that have an editable material |
| Properties | Base color, Metallic, Roughness, Emissive, Alpha |
| Positioning | Radix Popover (`@radix-ui/react-popover`), anchored to the row icon |
| Undo | Live edits + `markUnsavedChanges()`; no reset (reload to discard) |

## 4. Approach

Reuse the React-to-viewer boundary:

```
Material icon (Radix Popover trigger)
  -> reads Viewer.getMaterialState(id)        (snapshot of current values)
  -> renders controls
  -> control onChange
  -> App.handleMaterialChange(id, prop, value)
       -> Viewer.setMaterialProperty(id, prop, value)   (mutates shared material)
       -> store.markUnsavedChanges()
  -> scene repaints next frame
```

Babylon references stay out of React. The Viewer stays store-free — `App` orchestrates
the viewer call and the dirty flag together, exactly as `handleWireframe` does today.

## 5. Engine Behavior

### 5.1 Pure module: `src/engine/materialEditing.ts`

GPU- and Babylon-free logic, unit-tested like `hierarchyActions.ts`. Operates on a
structural `EditableMaterial` interface (`name`, `albedoColor {r,g,b}`,
`emissiveColor {r,g,b}`, `metallic: number | null`, `roughness: number | null`, `alpha`).

- `isEditableMaterial(mat)` — duck-types a PBR material (has `albedoColor`, `metallic`,
  `roughness`). Non-PBR materials (e.g. `StandardMaterial`) return false.
- `readMaterialState(mat, sharedCount): MaterialState` — returns
  `{ name, sharedCount, baseColor, metallic, roughness, emissive, alpha }`, where colors
  are sRGB hex strings and `metallic`/`roughness` fall back to the glTF default `1.0`
  when null.
- `applyMaterialProperty(mat, prop, value)` — writes one field. Numbers
  (`metallic`/`roughness`/`alpha`) write directly; colors (`baseColor`/`emissive`) are
  converted sRGB hex → linear and written in place onto the color's `r/g/b`.
- `linearToSrgbHex({r,g,b})` / `srgbHexToLinear(hex)` — gamma 2.2, matching Babylon's
  `ToGammaSpace`/`ToLinearSpace` constants. See §6.

```ts
interface MaterialState {
  name: string;
  sharedCount: number;
  baseColor: string;   // sRGB hex, e.g. "#8a8a8a"
  metallic: number;    // 0..1
  roughness: number;   // 0..1
  emissive: string;    // sRGB hex
  alpha: number;       // 0..1
}
type MaterialProp = "baseColor" | "metallic" | "roughness" | "emissive" | "alpha";
```

### 5.2 Viewer methods

- `getMaterialState(id): MaterialState | null` — resolves `meshForId(id).material`;
  returns null when there is no editable material. `sharedCount` is the number of
  `modelMeshes()` whose `.material` is the same instance.
- `setMaterialProperty(id, prop, value): void` — resolves the material and delegates to
  `applyMaterialProperty`; no-ops when the material is missing.

Both tolerate unknown ids and disposed meshes.

### 5.3 `hasMaterial` flag

`ElementNode` gains `hasMaterial: boolean`, set in `LogicalScene.fromRoots` when the
mesh has an editable material (`selectable && isEditableMaterial(mesh.material)`). The
row renders the icon only when `hasMaterial` is true, so there are no dead icons on
groups or material-less meshes. `snapshotTree` already spreads node fields, so it
carries through unchanged.

## 6. Color Handling

PBR `albedoColor`/`emissiveColor` are **linear**; the native `<input type="color">` is
**sRGB**. Without conversion the swatch would not match the rendered color. Convert with
gamma 2.2 (Babylon's own constant), so:

- Display: `linear -> sRGB hex` for the swatch.
- Edit: `sRGB hex -> linear` before writing.

When a material has an albedo/emissive **texture**, the color factor multiplies the
texture (standard PBR), so color edits still read as a tint — acceptable and expected.

**Alpha:** a PBR material only blends when its transparency mode allows it.
`setMaterialProperty` sets the material to alpha-blend when `alpha < 1` and back to
opaque at `1`, so the slider has a visible effect. (Exact constant handling is left to
the plan.)

## 7. UI Behavior

### 7.1 Row icon

A compact material icon joins the existing row actions (eye, trash) in `HierarchyRow`,
rendered only when `node.hasMaterial` and the material props are supplied. It uses the
same fixed-size action-button styling and stops row-click propagation. `HierarchyPanel`
threads two new optional props down to the row, mirroring `onDelete`:

- `getMaterialState?: (id) => MaterialState | null`
- `onMaterialChange?: (id, prop, value) => void`

### 7.2 Editor popover — `src/ui/MaterialEditorPopover.tsx`

A Radix Popover whose trigger is the row icon. On open it reads `getMaterialState(id)`
into local controlled state and renders:

```
┌─ Material ──────────────────┐
│ Concrete                    │
│ Shared by 142 elements      │
│                             │
│ Base color      [■] #8a8a8a │
│ Metallic   ───●──────  0.00 │
│ Roughness  ──────────● 0.90 │
│ Emissive        [■] #000000 │
│ Alpha      ──────────● 1.00 │
└─────────────────────────────┘
```

Each control's `onChange` updates local state and calls `onMaterialChange(id, prop,
value)`. Radix provides portaling (escaping the panel's `overflow: hidden` scroll
clip), edge collision handling, and Esc / outside-click / focus management. Only one
popover is open at a time (Radix default).

If `getMaterialState(id)` returns null (material deleted while open), the panel shows a
muted "Material unavailable" and hides the controls.

### 7.3 Shared controls

- `src/ui/Slider.tsx` — extracted from the private `Slider` in `SceneToolbar.tsx`; both
  the environment panel and the material editor import it.
- `src/ui/ColorField.tsx` — label row + `<input type="color">` swatch + readonly hex
  text, themed.

## 8. Edge Cases

- Unknown / disposed mesh, or material-less mesh: `getMaterialState` returns null, the
  icon does not render (`hasMaterial` false), and the setter no-ops.
- Null `metallic`/`roughness`: displayed and treated as the glTF default `1.0`.
- Entity deleted while its popover is open: the row unmounts and Radix unmounts the
  popover.
- Wireframe active: editing still works; wireframe is an independent flag on the same
  material.
- Shared edit surprise: mitigated by the "Shared by N elements" caption.

## 9. Testing

Add tests before implementation for:

- `materialEditing.test.ts` (no GPU): `readMaterialState` field mapping and
  `sharedCount`; gamma round-trip (`linear -> sRGB hex -> linear`); null
  `metallic`/`roughness` → `1.0`; `applyMaterialProperty` writes the right field
  including color conversion; `isEditableMaterial` duck-typing (PBR true,
  Standard-shaped false).
- `LogicalScene.test.ts` (extend): `hasMaterial` true for a mesh with an editable
  material, false for a group / material-less mesh.
- `HierarchyPanel.test.ts` (extend): the material icon renders only when `hasMaterial`
  and props are supplied, and not otherwise.
- `Viewer.test.ts` (extend): `getMaterialState`/`setMaterialProperty` exist and
  round-trip a value through a small scene, following the existing Viewer test harness.

Run focused tests first, then the full suite and build.

## 10. Non-goals

- No per-property reset, undo stack, or soft revert.
- No per-entity material cloning (editing is shared by design).
- No advanced PBR channels (emissive intensity, IOR, clearcoat, sheen, textures).
- No support for non-PBR (`StandardMaterial`) editing in this slice.
- No new modal system — Radix Popover only.
