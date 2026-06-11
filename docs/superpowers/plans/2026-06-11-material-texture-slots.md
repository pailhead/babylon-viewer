# Material Texture Slots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add per-slot texture swapping to the material editor — each material's glTF texture slots (base color, normal, metallic-roughness, emissive, occlusion) become a "None + texture-name" dropdown populated from the model's loaded textures.

**Architecture:** Extends the existing material editor. Slot identity/labels live in the pure `materialEditing.ts`; the Viewer owns the Babylon mapping (slot → PBRMaterial texture property), texture enumeration, and assignment, reusing the `onSceneEdit` dirty hook. The popover gains a Textures section of `<select>`s threaded through `HierarchyPanel` → `App`, mirroring the existing material callbacks.

**Tech Stack:** React 18, Zustand, Babylon.js 7 (PBRMaterial texture slots, `AssetContainer.textures`), Vitest in node mode (`renderToStaticMarkup` + method-existence checks).

**Design spec:** [../specs/2026-06-11-material-texture-slots-design.md](../specs/2026-06-11-material-texture-slots-design.md)

---

## Context an implementer needs

- **Builds on the material editor.** Texture edits are shared (one material = every mesh using it) and mark the model dirty via `Viewer.onSceneEdit` (already wired to `markUnsavedChanges`).
- **Textures are Babylon objects**, so they cannot enter the pure `materialEditing.ts` module. The pure module only gains the slot list + types. The Viewer reads/assigns the real `BaseTexture`s.
- **Slot → PBRMaterial property:** `baseColor→albedoTexture`, `normal→bumpTexture`, `metallicRoughness→metallicTexture`, `emissive→emissiveTexture`, `occlusion→ambientTexture`. The Viewer casts the material to `Record<string, BaseTexture | null>` to index these without a `PBRMaterial` import.
- **`MaterialState.textures` is optional** so `readMaterialState` (pure) stays scalar-only and existing test fixtures keep compiling; the Viewer fills it in `getMaterialState`.
- **Texture id** = `BaseTexture.uniqueId` stringified. `None` = `null` (empty string in the `<select>`).
- **Tests run in node** (no jsdom); UI via `renderToStaticMarkup`; Viewer glue via method-existence (the file's convention — it doesn't construct a `Viewer`).
- **Working in the main tree** on `cleanup` (user opted out of a worktree). Re-read each file immediately before editing — the user edits in parallel. `Viewer.ts` and `App.tsx` may carry the user's unrelated uncommitted edits; commit with a scoped `git add` and tell the user if a commit would include their in-progress work.

## File Structure

- Modify: `src/engine/materialEditing.ts` + `src/engine/materialEditing.test.ts` — slot list, types, optional `textures`.
- Modify: `src/engine/Viewer.ts` + `src/engine/Viewer.test.ts` — `listTextures`, `setMaterialTexture`, `getMaterialState` textures.
- Modify: `src/ui/MaterialEditorPopover.tsx` + `src/ui/MaterialEditorPopover.test.ts` — Textures section.
- Modify: `src/ui/HierarchyPanel.tsx` — thread two props to the popover.
- Modify: `src/App.tsx` — wire `listTextures` + `setMaterialTexture`.

---

## Task 1: Pure module — slot list, types, optional textures field

**Files:**
- Modify: `src/engine/materialEditing.ts`
- Modify: `src/engine/materialEditing.test.ts`

- [ ] **Step 1: Write the failing test**

In `src/engine/materialEditing.test.ts`, add `TEXTURE_SLOTS` to the existing import from `./materialEditing`, then add this test inside the `describe("materialEditing", ...)` block:

```ts
it("exposes the five glTF texture slots in order", () => {
  expect(TEXTURE_SLOTS.map((s) => s.slot)).toEqual([
    "baseColor",
    "normal",
    "metallicRoughness",
    "emissive",
    "occlusion",
  ]);
  expect(TEXTURE_SLOTS.find((s) => s.slot === "baseColor")?.label).toBe("Base color");
});
```

- [ ] **Step 2: Run the test to verify RED**

Run: `npm test -- src/engine/materialEditing.test.ts`
Expected: FAIL — `TEXTURE_SLOTS` is not exported.

- [ ] **Step 3: Implement the types and constant**

In `src/engine/materialEditing.ts`, add the optional `textures` field to `MaterialState` (after `alpha: number;`):

```ts
  alpha: number; // 0..1
  /** Current texture id per slot (null = None). Filled by the Viewer, not readMaterialState. */
  textures?: Record<MaterialTextureSlot, string | null>;
}
```

Then, immediately after the `export type MaterialProp = ...;` line, add:

```ts
export type MaterialTextureSlot =
  | "baseColor"
  | "normal"
  | "metallicRoughness"
  | "emissive"
  | "occlusion";

export interface TextureSlotDef {
  slot: MaterialTextureSlot;
  label: string;
}

/** The glTF 2.0 texture slots the editor exposes, in display order. */
export const TEXTURE_SLOTS: TextureSlotDef[] = [
  { slot: "baseColor", label: "Base color" },
  { slot: "normal", label: "Normal" },
  { slot: "metallicRoughness", label: "Metallic-roughness" },
  { slot: "emissive", label: "Emissive" },
  { slot: "occlusion", label: "Occlusion" },
];

/** One entry in a slot's dropdown: a texture loaded with the model. */
export interface TextureChoice {
  id: string;
  label: string;
}
```

(Note: `MaterialState.textures` references `MaterialTextureSlot`, declared below it — fine for a `type`/`interface` in TypeScript.)

- [ ] **Step 4: Run the test to verify GREEN**

Run: `npm test -- src/engine/materialEditing.test.ts`
Expected: PASS (existing tests + the new one).

- [ ] **Step 5: Commit**

```bash
git add src/engine/materialEditing.ts src/engine/materialEditing.test.ts
git commit -m "feat: texture-slot list and types for the material editor"
```

---

## Task 2: Viewer — listTextures, setMaterialTexture, getMaterialState textures

**Files:**
- Modify: `src/engine/Viewer.ts`
- Modify: `src/engine/Viewer.test.ts`

- [ ] **Step 1: Write the failing test**

In `src/engine/Viewer.test.ts`, add a new describe block at the end of the file:

```ts
describe("Viewer texture API", () => {
  it("exposes texture list/assignment methods for the material editor", () => {
    expect(typeof Viewer.prototype.listTextures).toBe("function");
    expect(typeof Viewer.prototype.setMaterialTexture).toBe("function");
  });
});
```

- [ ] **Step 2: Run the test to verify RED**

Run: `npm test -- src/engine/Viewer.test.ts`
Expected: FAIL — the two methods do not exist.

- [ ] **Step 3: Add imports and the slot→property map**

In `src/engine/Viewer.ts`, replace the two existing `materialEditing` import lines:

```ts
import { isEditableMaterial, readMaterialState, applyMaterialProperty } from "./materialEditing";
import type { MaterialState, MaterialProp } from "./materialEditing";
```

with:

```ts
import { isEditableMaterial, readMaterialState, applyMaterialProperty, TEXTURE_SLOTS } from "./materialEditing";
import type { MaterialState, MaterialProp, MaterialTextureSlot, TextureChoice } from "./materialEditing";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
```

Then add this module-level constant right after the `setContainerWireframe` function (before `export class Viewer`):

```ts
/** Maps an editor texture slot to the Babylon PBRMaterial property it drives. */
const SLOT_TO_PROP: Record<MaterialTextureSlot, string> = {
  baseColor: "albedoTexture",
  normal: "bumpTexture",
  metallicRoughness: "metallicTexture",
  emissive: "emissiveTexture",
  occlusion: "ambientTexture",
};
```

- [ ] **Step 4: Fill textures in getMaterialState**

In `src/engine/Viewer.ts`, replace the body of `getMaterialState` so it returns the texture map alongside the scalars. Replace:

```ts
    const sharedCount = this.modelMeshes().filter((m) => m.material === mesh.material).length;
    return readMaterialState(material, sharedCount);
  }
```

with:

```ts
    const sharedCount = this.modelMeshes().filter((m) => m.material === mesh.material).length;
    const slots = material as unknown as Record<string, BaseTexture | null>;
    const textures = Object.fromEntries(
      TEXTURE_SLOTS.map(({ slot }) => {
        const tex = slots[SLOT_TO_PROP[slot]];
        return [slot, tex ? String(tex.uniqueId) : null];
      }),
    ) as Record<MaterialTextureSlot, string | null>;
    return { ...readMaterialState(material, sharedCount), textures };
  }
```

- [ ] **Step 5: Add listTextures and setMaterialTexture**

In `src/engine/Viewer.ts`, add these two methods immediately after `setMaterialProperty` (before the `deleteSubtrees` doc comment):

```ts
  /** All textures loaded with the current model, for the slot dropdowns. */
  listTextures(): TextureChoice[] {
    return (this.current?.textures ?? []).map((tex, i) => ({
      id: String(tex.uniqueId),
      label: tex.name || `Texture ${i + 1}`,
    }));
  }

  /** Point one texture slot of a node's material at a loaded texture, or clear it
   *  (`textureId` null = None). Shared like other material edits; marks dirty. */
  setMaterialTexture(id: string, slot: MaterialTextureSlot, textureId: string | null): void {
    const material = this.logical?.meshForId(id)?.material;
    if (!material || !isEditableMaterial(material)) return;
    const texture =
      textureId == null
        ? null
        : (this.current?.textures.find((t) => String(t.uniqueId) === textureId) ?? null);
    (material as unknown as Record<string, BaseTexture | null>)[SLOT_TO_PROP[slot]] = texture;
    this.onSceneEdit?.();
  }
```

- [ ] **Step 6: Run the test + type-check to verify GREEN**

Run: `npm test -- src/engine/Viewer.test.ts`
Expected: PASS.

Run: `npx tsc -b 2>&1 | grep -E "error TS" || echo "(no tsc errors)"`
Expected: no errors referencing `Viewer.ts` or `materialEditing.ts` (the user's unrelated in-progress files may still report errors — those are not yours).

> Functional texture behavior (assignment/clearing) is exercised by the popover render test in Task 3 and manual smoke in Task 6 — the Viewer test file follows the codebase convention of asserting method existence rather than constructing a `Viewer` (which needs a real Engine + loaded model).

- [ ] **Step 7: Commit**

```bash
git add src/engine/Viewer.ts src/engine/Viewer.test.ts
git commit -m "feat: Viewer listTextures + setMaterialTexture + texture state"
```

(If `git status` shows the user's unrelated `Viewer.ts` edits would be included, tell them before committing.)

---

## Task 3: Popover — Textures section

**Files:**
- Modify: `src/ui/MaterialEditorPopover.tsx`
- Modify: `src/ui/MaterialEditorPopover.test.ts`

- [ ] **Step 1: Write the failing test**

In `src/ui/MaterialEditorPopover.test.ts`, add this test inside the `describe("MaterialEditorPopover", ...)` block:

```ts
it("renders a select per texture slot with None plus the available textures", () => {
  const html = renderToStaticMarkup(
    createElement(MaterialControls, {
      state: {
        ...state,
        textures: {
          baseColor: "7",
          normal: null,
          metallicRoughness: null,
          emissive: null,
          occlusion: null,
        },
      },
      onEdit: vi.fn(),
      availableTextures: [
        { id: "7", label: "wood" },
        { id: "9", label: "metal" },
      ],
      onTexture: vi.fn(),
    }),
  );
  expect(html).toContain('aria-label="Base color texture"');
  expect(html).toContain('aria-label="Normal texture"');
  expect(html).toContain(">None<");
  expect(html).toContain(">wood<");
  expect(html).toContain(">metal<");
});
```

- [ ] **Step 2: Run the test to verify RED**

Run: `npm test -- src/ui/MaterialEditorPopover.test.ts`
Expected: FAIL — `MaterialControls` ignores `availableTextures`, so no texture selects render.

- [ ] **Step 3: Add imports**

In `src/ui/MaterialEditorPopover.tsx`, change the materialEditing import line:

```ts
import type { MaterialState, MaterialProp } from "../engine/materialEditing";
```

to:

```ts
import { TEXTURE_SLOTS } from "../engine/materialEditing";
import type { MaterialState, MaterialProp, MaterialTextureSlot, TextureChoice } from "../engine/materialEditing";
```

- [ ] **Step 4: Add texture props to the popover and wire open/edit**

In `MaterialEditorPopover`, extend the props type with two optional callbacks (after `onChange`):

```ts
  onChange: (id: string, prop: MaterialProp, value: number | string) => void;
  listTextures?: () => TextureChoice[];
  onTextureChange?: (id: string, slot: MaterialTextureSlot, textureId: string | null) => void;
}) {
```

Add a textures state and load it on open. Replace:

```ts
  const [state, setState] = useState<MaterialState | null>(null);

  function handleOpenChange(open: boolean) {
    setState(open ? getState(nodeId) : null);
  }
```

with:

```ts
  const [state, setState] = useState<MaterialState | null>(null);
  const [available, setAvailable] = useState<TextureChoice[]>([]);

  function handleOpenChange(open: boolean) {
    setState(open ? getState(nodeId) : null);
    setAvailable(open && listTextures ? listTextures() : []);
  }

  function editTexture(slot: MaterialTextureSlot, textureId: string | null) {
    onTextureChange?.(nodeId, slot, textureId);
    setState((prev) =>
      prev ? { ...prev, textures: { ...(prev.textures ?? EMPTY_TEXTURES), [slot]: textureId } } : prev,
    );
  }
```

Then pass the texture props into `MaterialControls`. Replace:

```ts
          {state ? (
            <MaterialControls state={state} onEdit={edit} />
          ) : (
```

with:

```ts
          {state ? (
            <MaterialControls
              state={state}
              onEdit={edit}
              availableTextures={onTextureChange ? available : undefined}
              onTexture={editTexture}
            />
          ) : (
```

- [ ] **Step 5: Render the Textures section in MaterialControls**

In `src/ui/MaterialEditorPopover.tsx`, extend `MaterialControls`'s props and body. Replace its signature:

```ts
export function MaterialControls({
  state,
  onEdit,
}: {
  state: MaterialState;
  onEdit: (prop: MaterialProp, value: number | string) => void;
}) {
```

with:

```ts
export function MaterialControls({
  state,
  onEdit,
  availableTextures,
  onTexture,
}: {
  state: MaterialState;
  onEdit: (prop: MaterialProp, value: number | string) => void;
  availableTextures?: TextureChoice[];
  onTexture?: (slot: MaterialTextureSlot, textureId: string | null) => void;
}) {
```

Then replace the function's tail — the `Alpha` slider line followed by its closing `</div> ); }` — with the slider **plus** the Textures section and a new `TextureSelect` component. The replacement block below begins with that same `Alpha` slider line (the anchor) so it is a single find-and-replace:

```tsx
      <Slider label="Alpha" value={state.alpha} onChange={(v) => onEdit("alpha", v)} />
      {availableTextures && onTexture && (
        <div style={{ display: "grid", gap: 8 }}>
          <div style={caption}>Textures</div>
          {TEXTURE_SLOTS.map(({ slot, label }) => (
            <TextureSelect
              key={slot}
              label={label}
              value={state.textures?.[slot] ?? ""}
              choices={availableTextures}
              onChange={(textureId) => onTexture(slot, textureId)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TextureSelect({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string;
  choices: TextureChoice[];
  onChange: (textureId: string | null) => void;
}) {
  return (
    <label style={texRow}>
      <span style={{ color: theme.textDim }}>{label}</span>
      <select
        aria-label={`${label} texture`}
        value={value}
        onChange={(e) => onChange(e.currentTarget.value || null)}
        style={texSelect}
      >
        <option value="">None</option>
        {choices.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}
```

This single replacement keeps one closing `</div> ); }` for `MaterialControls` and appends the `TextureSelect` component after it.

- [ ] **Step 6: Add the module constant and styles**

In `src/ui/MaterialEditorPopover.tsx`, add near the other `const` styles at the bottom of the file:

```ts
const EMPTY_TEXTURES: Record<MaterialTextureSlot, string | null> = {
  baseColor: null,
  normal: null,
  metallicRoughness: null,
  emissive: null,
  occlusion: null,
};

const texRow: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
};

const texSelect: CSSProperties = {
  flex: "0 1 140px",
  minWidth: 0,
  border: theme.panelBorder,
  borderRadius: 6,
  background: theme.buttonBg,
  color: theme.text,
  font: theme.font,
  padding: "4px 6px",
  outline: "none",
  cursor: "pointer",
};
```

- [ ] **Step 7: Run the test to verify GREEN**

Run: `npm test -- src/ui/MaterialEditorPopover.test.ts`
Expected: PASS (the existing controls test + the new texture-slots test).

Run: `npx tsc -b 2>&1 | grep -E "MaterialEditorPopover" || echo "(no popover tsc errors)"`
Expected: `(no popover tsc errors)`.

- [ ] **Step 8: Commit**

```bash
git add src/ui/MaterialEditorPopover.tsx src/ui/MaterialEditorPopover.test.ts
git commit -m "feat: texture-slot selects in the material popover"
```

---

## Task 4: HierarchyPanel — thread texture props to the popover

**Files:**
- Modify: `src/ui/HierarchyPanel.tsx`

- [ ] **Step 1: Extend the type imports**

In `src/ui/HierarchyPanel.tsx`, change:

```ts
import type { MaterialState, MaterialProp } from "../engine/materialEditing";
```

to:

```ts
import type { MaterialState, MaterialProp, MaterialTextureSlot, TextureChoice } from "../engine/materialEditing";
```

- [ ] **Step 2: Add the two props to HierarchyPanelProps and forward them**

In `HierarchyPanelProps`, add after `onMaterialChange`:

```ts
  onMaterialChange?: (id: string, prop: MaterialProp, value: number | string) => void;
  listTextures?: () => TextureChoice[];
  onTextureChange?: (id: string, slot: MaterialTextureSlot, textureId: string | null) => void;
}
```

Add them to the `HierarchyPanel` destructure (after `onMaterialChange,`):

```ts
  onMaterialChange,
  listTextures,
  onTextureChange,
}: HierarchyPanelProps = {}) {
```

And pass them into the `<HierarchyRow .../>` element (after `onMaterialChange={onMaterialChange}`):

```ts
              onMaterialChange={onMaterialChange}
              listTextures={listTextures}
              onTextureChange={onTextureChange}
```

- [ ] **Step 3: Accept them in HierarchyRow and pass to the popover**

In the `HierarchyRow` destructure, add after `onMaterialChange,`:

```ts
  onMaterialChange,
  listTextures,
  onTextureChange,
  registerRef,
```

In the `HierarchyRow` prop type object, add after the `onMaterialChange?` line:

```ts
  onMaterialChange?: (id: string, prop: MaterialProp, value: number | string) => void;
  listTextures?: () => TextureChoice[];
  onTextureChange?: (id: string, slot: MaterialTextureSlot, textureId: string | null) => void;
  registerRef: (el: HTMLDivElement | null) => void;
```

Then pass them into `MaterialEditorPopover`:

```tsx
            <MaterialEditorPopover
              nodeId={node.id}
              nodeName={node.name}
              getState={getMaterialState}
              onChange={onMaterialChange}
              listTextures={listTextures}
              onTextureChange={onTextureChange}
            />
```

(The render gate stays `node.hasMaterial && getMaterialState && onMaterialChange` — the texture props are optional, so the existing `HierarchyPanel.test.ts` tests still pass.)

- [ ] **Step 4: Run tests + type-check**

Run: `npm test -- src/ui/HierarchyPanel.test.ts`
Expected: PASS (unchanged tests).

Run: `npx tsc -b 2>&1 | grep -E "HierarchyPanel" || echo "(no hierarchy tsc errors)"`
Expected: `(no hierarchy tsc errors)`.

- [ ] **Step 5: Commit**

```bash
git add src/ui/HierarchyPanel.tsx
git commit -m "feat: thread texture props through HierarchyPanel"
```

---

## Task 5: App — wire texture list + assignment

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Extend the type import**

In `src/App.tsx`, change:

```ts
import type { MaterialProp } from "./engine/materialEditing";
```

to:

```ts
import type { MaterialProp, MaterialTextureSlot } from "./engine/materialEditing";
```

- [ ] **Step 2: Add the handler**

In `src/App.tsx`, add right after `handleMaterialChange`:

```ts
  function handleMaterialTexture(id: string, slot: MaterialTextureSlot, textureId: string | null) {
    viewerRef.current?.setMaterialTexture(id, slot, textureId);
  }
```

- [ ] **Step 3: Pass the props to HierarchyPanel**

In `src/App.tsx`, extend the `<HierarchyPanel>` element (after `onMaterialChange={handleMaterialChange}`):

```tsx
        getMaterialState={(id) => viewerRef.current?.getMaterialState(id) ?? null}
        onMaterialChange={handleMaterialChange}
        listTextures={() => viewerRef.current?.listTextures() ?? []}
        onTextureChange={handleMaterialTexture}
      />
```

- [ ] **Step 4: Type-check**

Run: `npx tsc -b 2>&1 | grep -E "App.tsx" || echo "(no App tsc errors)"`
Expected: `(no App tsc errors)`.

- [ ] **Step 5: Commit**

```bash
git add src/App.tsx
git commit -m "feat: wire texture slots into App"
```

(If `git status` shows the user's unrelated `App.tsx` edits would be included, tell them before committing.)

---

## Task 6: Final verification

**Files:**
- All changed files

- [ ] **Step 1: Full test suite**

Run: `npm test`
Expected: PASS — all suites green.

- [ ] **Step 2: Build**

Run: `npm run build`
Expected: PASS (`tsc -b` + `vite build`). If `tsc -b` reports errors only in the user's unrelated in-progress files (e.g. `Transmission.ts`, `transmissionDiagnostics.ts`), note them and run `npx vite build` to confirm the bundle still builds.

- [ ] **Step 3: Manual smoke test**

Run `npm run dev`, load a textured model (e.g. the FZK or hero preset), open a mesh's material popover, and confirm:
- A **Textures** section lists Base color / Normal / Metallic-roughness / Emissive / Occlusion, each a dropdown of `None` + the model's texture names, with the current texture pre-selected.
- Choosing **None** removes the map (e.g. base color flattens to its factor color); choosing another texture swaps it live.
- The save (disk) toolbar icon enables after a change (dirty state), and an exported GLB round-trips the change.

- [ ] **Step 4: Inspect the diff**

Run: `git diff --stat main`
Expected: only the material-editor/texture files listed in the File Structure section changed (plus this plan/spec).

---

## Self-Review Notes

- **Spec coverage:** name dropdowns per slot (Task 3); the five glTF slots (Task 1 `TEXTURE_SLOTS`, Task 2 `SLOT_TO_PROP`); free assignment (Task 2 — any id assignable, no validation); shared edit + dirty (Task 2 `onSceneEdit`); labels with `Texture N` fallback (Task 2); `None` = null (Tasks 2-3); list refreshes on open (Task 3 `handleOpenChange`). Color-space caveat is a documented non-behavior (no code). All covered.
- **Type consistency:** `MaterialTextureSlot`, `TextureChoice`, `TEXTURE_SLOTS`, and the optional `MaterialState.textures` are defined once in Task 1; `listTextures`/`setMaterialTexture`/`onTextureChange`/`onTexture` signatures match across Viewer, popover, HierarchyPanel, and App.
- **Non-goals respected:** no thumbnails, no type validation / gammaSpace rewrite, no texture import, no UV controls, no separate library panel.
