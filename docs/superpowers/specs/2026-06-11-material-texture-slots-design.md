# Material Texture Slots - Design Spec

**Date:** 2026-06-11
**Status:** Approved for planning
**Parent specs:**
- [2026-06-11-material-editor-design.md](2026-06-11-material-editor-design.md)

## 1. Goal

Extend the per-entity material editor with texture-slot swapping. Each material exposes
its standard glTF 2.0 texture slots; each slot is a dropdown listing **None** plus every
texture loaded with the model, so a slot can be cleared or repointed at any other texture.

Slots (Babylon PBRMaterial property in parentheses):

- **Base color** (`albedoTexture`)
- **Normal** (`bumpTexture`)
- **Metallic-roughness** (`metallicTexture`)
- **Emissive** (`emissiveTexture`)
- **Occlusion** (`ambientTexture`)

Edits apply live to the shared material and mark the model dirty (`onSceneEdit` →
`markUnsavedChanges`), feeding the GLB export — exactly like the existing scalar/color edits.

## 2. Context

The loaded model's textures are available on `AssetContainer.textures` (`BaseTexture[]`),
held by the Viewer as `this.current`. Each PBRMaterial slot is `Nullable<BaseTexture>`, so
"None" is simply `null` and repointing is an assignment.

This builds directly on the material editor: the `MaterialEditorPopover`, the
shared-material model (a change hits every mesh using that material — the "Shared by N"
caption already sets that expectation), and the dirty/export path. Textures are Babylon
objects, so unlike the scalar/color logic they cannot live in the pure `materialEditing.ts`
module — the Viewer owns texture resolution and assignment.

Assignment is **free**: any texture may go in any slot, and the model's full texture list
populates every slot's dropdown. There is no per-slot type validation (see §7).

## 3. Decisions

| Decision | Choice |
| --- | --- |
| Picker UI | A name dropdown (`<select>`) per slot — None + texture names |
| Slots | The full glTF set: base color, normal, metallic-roughness, emissive, occlusion |
| Assignment | Free — any texture into any slot, no type validation |
| Scope | Edits the shared material (consistent with the scalar editor); no texture cloning |
| Labels | `texture.name`, falling back to `"Texture N"` |

## 4. Approach

```
Slot <select> change
  -> onTextureChange(nodeId, slot, textureId | null)
  -> Viewer.setMaterialTexture(nodeId, slot, textureId | null)
       -> resolve BaseTexture from current.textures (or null)
       -> assign to material[slotProperty]
       -> onSceneEdit()
  -> scene repaints; model marked dirty
```

The available-texture list is fetched once when the popover opens (`Viewer.listTextures()`),
alongside the existing `getMaterialState` read.

## 5. Engine Behavior

### 5.1 Pure module additions (`src/engine/materialEditing.ts`)

Slot identity and labels are plain strings, so they stay in the pure module:

```ts
export type MaterialTextureSlot =
  | "baseColor" | "normal" | "metallicRoughness" | "emissive" | "occlusion";

export interface TextureSlotDef { slot: MaterialTextureSlot; label: string; }

export const TEXTURE_SLOTS: TextureSlotDef[] = [
  { slot: "baseColor", label: "Base color" },
  { slot: "normal", label: "Normal" },
  { slot: "metallicRoughness", label: "Metallic-roughness" },
  { slot: "emissive", label: "Emissive" },
  { slot: "occlusion", label: "Occlusion" },
];
```

`MaterialState` gains `textures: Record<MaterialTextureSlot, string | null>` — the current
texture id per slot (`null` = None). `readMaterialState` stays pure and continues to return
only the scalar/color fields; the Viewer composes the full `MaterialState` by adding
`textures` (see 5.2). A new `TextureChoice = { id: string; label: string }` describes a
list entry.

### 5.2 Viewer (`src/engine/Viewer.ts`)

The Viewer owns the slot → Babylon property mapping (kept private):

```
baseColor -> albedoTexture, normal -> bumpTexture, metallicRoughness -> metallicTexture,
emissive -> emissiveTexture, occlusion -> ambientTexture
```

- `listTextures(): TextureChoice[]` — `current?.textures` mapped to
  `{ id: String(texture.uniqueId), label: texture.name || "Texture N" }`.
- `getMaterialState(id)` — unchanged scalar read, plus `textures` filled by reading each
  slot's `material[prop]?.uniqueId` (as a string) or `null`.
- `setMaterialTexture(id, slot, textureId | null)` — resolve the material (PBR, editable);
  resolve the `BaseTexture` whose `String(uniqueId) === textureId` from `current.textures`,
  or `null`; assign to the slot property; call `onSceneEdit()`. No-ops on a missing
  material or unknown texture id.

Texture ids are `BaseTexture.uniqueId` stringified — stable for the session.

## 6. UI Behavior

A **Textures** section is added to `MaterialEditorPopover`'s controls, below Alpha. It
renders one labeled `<select>` per entry in `TEXTURE_SLOTS`:

- First option: `None` (value `""`).
- One option per `TextureChoice` (value = id, text = label).
- Current value = the slot's texture id from `MaterialState.textures` (or `""`).
- `onChange` → `onTextureChange(nodeId, slot, value || null)`.

`HierarchyPanel`/`HierarchyRow` thread two new props alongside the existing material ones:
`listTextures: () => TextureChoice[]` and `onTextureChange: (id, slot, textureId | null) => void`.
`App` wires them to `viewer.listTextures()` and `viewer.setMaterialTexture(...)`. The popover
reads the texture list on open and keeps the selected value in its local controlled state
(same pattern as the color/slider controls).

## 7. Color Space Caveat

Babylon honors each texture's own `gammaSpace` flag (sRGB vs linear), set by the loader for
the slot it originally came from — not the slot it is assigned to. Putting an sRGB base-color
map into a linear slot (normal/metallic/occlusion), or vice-versa, can therefore render
incorrectly. This is inherent to free assignment; the editor does **not** rewrite a texture's
`gammaSpace` on assignment (that would mutate the shared texture for all its other uses). The
behavior is documented, not blocked.

## 8. Edge Cases

- **None** clears the slot (`null`); the change serializes through the existing GLB export.
- Unknown/disposed material or unknown texture id → `setMaterialTexture` no-ops.
- The texture list is re-read each time the popover opens, so it tracks model reloads.
- Reassigning the metallic-roughness slot keeps the material's existing channel flags
  (`useRoughnessFromMetallicTextureGreen`, etc.); acceptable for free assignment.

## 9. Testing

- `materialEditing.test.ts`: `TEXTURE_SLOTS` has the five expected slots and labels, in order.
- `Viewer.test.ts`: `listTextures`, `setMaterialTexture` exist (method-existence convention);
  where practical under `NullEngine`, a functional check that `setMaterialTexture` assigns a
  texture to the mapped property and that `null` clears it.
- `MaterialEditorPopover.test.ts`: `MaterialControls` renders a `<select>` per slot with a
  `None` option plus the supplied texture choices, and the current slot value is selected.

## 10. Non-goals

- No thumbnail previews (name dropdowns only).
- No per-slot type validation or automatic `gammaSpace` correction.
- No texture import/upload, editing, or removal from the model's texture set.
- No UV/tiling/offset controls.
- No separate texture-library panel.
