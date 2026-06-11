# Per-Entity Material Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a material icon to hierarchy rows that have an editable material; clicking it opens a Radix Popover with live controls for base color, metallic, roughness, emissive, and alpha of that entity's (shared) PBR material.

**Architecture:** A pure, Babylon-free `materialEditing.ts` module does all value/color-space mapping and is unit-tested with plain objects. Two thin `Viewer` methods (`getMaterialState`/`setMaterialProperty`) bridge to Babylon and reuse the existing `onSceneEdit` dirty hook. The UI is a Radix Popover (`MaterialEditorPopover`) triggered from a per-row icon, reusing an extracted `Slider` and a new `ColorField`. `ElementNode.hasMaterial` gates the icon so it appears only where it does something.

**Tech Stack:** React 18, Zustand, Babylon.js 7 (PBRMaterial), `@radix-ui/react-popover`, Vitest in node mode (NullEngine + `renderToStaticMarkup`), Vite/TypeScript.

**Design spec:** [../specs/2026-06-11-material-editor-design.md](../specs/2026-06-11-material-editor-design.md)

---

## Context an implementer needs

- **Materials are shared.** Editing one entity's material changes every mesh using it — this is intended. The panel shows a "Shared by N elements" caption. Do not clone materials.
- **Dirty tracking already exists.** `Viewer.onSceneEdit?: () => void` is wired in `App.tsx` to `store.markUnsavedChanges()`. `renameNode` already calls it. `setMaterialProperty` calls it too. Material edits are serialized into the GLB export automatically (the exporter reads live material values).
- **Color space.** Babylon PBR `albedoColor`/`emissiveColor` are linear; `<input type="color">` is sRGB. Convert with gamma 2.2 (matches Babylon's `ToGammaSpace`/`ToLinearSpace`).
- **Tests run in node** (no jsdom). UI is tested with `renderToStaticMarkup`. Radix Portal content does NOT render in static markup, so open-popover content is tested by rendering the `MaterialControls` sub-component directly.
- **`hasMaterial` is optional** on `ElementNode` (`hasMaterial?: boolean`) to avoid touching unrelated test fixtures; `LogicalScene` always sets it to a real boolean.

## File Structure

- Modify: `package.json` — add `@radix-ui/react-popover`.
- Create: `src/engine/materialEditing.ts` + `src/engine/materialEditing.test.ts` — pure value/color logic.
- Modify: `src/state/store.ts` — add `ElementNode.hasMaterial?`.
- Modify: `src/engine/LogicalScene.ts` + `src/engine/LogicalScene.test.ts` — populate `hasMaterial`.
- Modify: `src/engine/Viewer.ts` + `src/engine/Viewer.test.ts` — `getMaterialState`/`setMaterialProperty`.
- Create: `src/ui/Slider.tsx` + `src/ui/Slider.test.ts`; Modify `src/ui/SceneToolbar.tsx` — extract the shared slider.
- Create: `src/ui/ColorField.tsx` + `src/ui/ColorField.test.ts`.
- Create: `src/ui/MaterialEditorPopover.tsx` + `src/ui/MaterialEditorPopover.test.ts`.
- Modify: `src/ui/HierarchyPanel.tsx` + `src/ui/HierarchyPanel.test.ts` — render the icon/popover per row.
- Modify: `src/App.tsx` — wire `getMaterialState`/`onMaterialChange`.

---

## Task 1: Add the Radix Popover dependency

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Install the package**

Run: `npm install @radix-ui/react-popover@^1`
Expected: installs a 1.x version and adds it to `dependencies` in `package.json`.

- [ ] **Step 2: Verify it resolved**

Run: `npm ls @radix-ui/react-popover`
Expected: prints a single `@radix-ui/react-popover@1.x.y` with no unmet-peer errors.

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "build: add @radix-ui/react-popover"
```

---

## Task 2: Pure material-editing module

**Files:**
- Create: `src/engine/materialEditing.ts`
- Create: `src/engine/materialEditing.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/engine/materialEditing.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  isEditableMaterial,
  readMaterialState,
  applyMaterialProperty,
  linearToSrgbHex,
  srgbHexToLinear,
  type EditableMaterial,
} from "./materialEditing";

function fakeMaterial(overrides: Partial<EditableMaterial> = {}): EditableMaterial {
  return {
    name: "Concrete",
    albedoColor: { r: 1, g: 1, b: 1 },
    emissiveColor: { r: 0, g: 0, b: 0 },
    metallic: 0,
    roughness: 0.9,
    alpha: 1,
    ...overrides,
  };
}

describe("materialEditing", () => {
  it("reads a material into UI state with shared count", () => {
    expect(readMaterialState(fakeMaterial(), 142)).toEqual({
      name: "Concrete",
      sharedCount: 142,
      baseColor: "#ffffff",
      metallic: 0,
      roughness: 0.9,
      emissive: "#000000",
      alpha: 1,
    });
  });

  it("defaults null metallic/roughness to glTF's 1.0", () => {
    const state = readMaterialState(fakeMaterial({ metallic: null, roughness: null }), 1);
    expect(state.metallic).toBe(1);
    expect(state.roughness).toBe(1);
  });

  it("round-trips a color through sRGB hex and back to linear", () => {
    expect(linearToSrgbHex(srgbHexToLinear("#80c0ff"))).toBe("#80c0ff");
  });

  it("writes numeric props, clamped to 0..1", () => {
    const mat = fakeMaterial();
    applyMaterialProperty(mat, "roughness", 0.25);
    expect(mat.roughness).toBe(0.25);
    applyMaterialProperty(mat, "metallic", 1.5);
    expect(mat.metallic).toBe(1);
  });

  it("writes base color as linear and flips transparency mode with alpha", () => {
    const mat = fakeMaterial();
    applyMaterialProperty(mat, "baseColor", "#000000");
    expect(mat.albedoColor).toEqual({ r: 0, g: 0, b: 0 });

    applyMaterialProperty(mat, "alpha", 0.5);
    expect(mat.alpha).toBe(0.5);
    expect(mat.transparencyMode).toBe(2); // ALPHABLEND
    applyMaterialProperty(mat, "alpha", 1);
    expect(mat.transparencyMode).toBe(0); // OPAQUE
  });

  it("duck-types PBR materials as editable and rejects non-PBR", () => {
    expect(isEditableMaterial(fakeMaterial())).toBe(true);
    expect(isEditableMaterial({ name: "Std", diffuseColor: { r: 1, g: 1, b: 1 }, alpha: 1 })).toBe(false);
    expect(isEditableMaterial(null)).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify RED**

Run: `npm test -- src/engine/materialEditing.test.ts`
Expected: FAIL — module `./materialEditing` does not exist.

- [ ] **Step 3: Implement the module**

Create `src/engine/materialEditing.ts`:

```ts
/** The subset of a Babylon PBRMaterial the editor reads and writes. Babylon's
 *  Color3 satisfies `EditableColor` structurally (it has r/g/b) and Material has
 *  name/alpha/transparencyMode, so a real PBRMaterial matches this interface and
 *  this module stays free of Babylon imports — unit-testable with plain objects. */
export interface EditableColor {
  r: number;
  g: number;
  b: number;
}

export interface EditableMaterial {
  name: string;
  albedoColor: EditableColor;
  emissiveColor: EditableColor;
  metallic: number | null;
  roughness: number | null;
  alpha: number;
  /** Babylon Material.transparencyMode; set so alpha < 1 actually blends.
   *  0 = OPAQUE, 2 = ALPHABLEND (Babylon's stable enum values). */
  transparencyMode?: number | null;
}

export interface MaterialState {
  name: string;
  sharedCount: number;
  baseColor: string; // sRGB hex "#rrggbb"
  metallic: number; // 0..1
  roughness: number; // 0..1
  emissive: string; // sRGB hex "#rrggbb"
  alpha: number; // 0..1
}

export type MaterialProp = "baseColor" | "metallic" | "roughness" | "emissive" | "alpha";

const GAMMA = 2.2;
const MATERIAL_OPAQUE = 0;
const MATERIAL_ALPHABLEND = 2;

function isColor(v: unknown): v is EditableColor {
  if (!v || typeof v !== "object") return false;
  const c = v as Record<string, unknown>;
  return typeof c.r === "number" && typeof c.g === "number" && typeof c.b === "number";
}

/** True when `mat` exposes the PBR fields the editor needs. Non-PBR materials
 *  (e.g. StandardMaterial: diffuseColor/specularPower) return false. */
export function isEditableMaterial(mat: unknown): mat is EditableMaterial {
  if (!mat || typeof mat !== "object") return false;
  const m = mat as Record<string, unknown>;
  return (
    isColor(m.albedoColor) &&
    isColor(m.emissiveColor) &&
    "metallic" in m &&
    "roughness" in m &&
    typeof m.alpha === "number"
  );
}

function clamp01(n: number): number {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function channelToHex(linear: number): string {
  const srgb = Math.round(clamp01(linear) ** (1 / GAMMA) * 255);
  return srgb.toString(16).padStart(2, "0");
}

/** Linear 0..1 rgb -> sRGB "#rrggbb" (gamma 2.2, matching Babylon ToGammaSpace). */
export function linearToSrgbHex(c: EditableColor): string {
  return `#${channelToHex(c.r)}${channelToHex(c.g)}${channelToHex(c.b)}`;
}

/** sRGB "#rrggbb" -> linear 0..1 rgb (gamma 2.2, matching Babylon ToLinearSpace). */
export function srgbHexToLinear(hex: string): EditableColor {
  const h = hex.replace(/^#/, "");
  const channel = (i: number) => (parseInt(h.slice(i, i + 2), 16) / 255) ** GAMMA;
  return { r: channel(0), g: channel(2), b: channel(4) };
}

/** glTF metallic/roughness default to 1.0 when Babylon leaves them null. */
function orDefault(n: number | null): number {
  return n == null ? 1 : n;
}

export function readMaterialState(mat: EditableMaterial, sharedCount: number): MaterialState {
  return {
    name: mat.name,
    sharedCount,
    baseColor: linearToSrgbHex(mat.albedoColor),
    metallic: orDefault(mat.metallic),
    roughness: orDefault(mat.roughness),
    emissive: linearToSrgbHex(mat.emissiveColor),
    alpha: mat.alpha,
  };
}

function assignColor(target: EditableColor, next: EditableColor): void {
  target.r = next.r;
  target.g = next.g;
  target.b = next.b;
}

export function applyMaterialProperty(
  mat: EditableMaterial,
  prop: MaterialProp,
  value: number | string,
): void {
  switch (prop) {
    case "metallic":
      mat.metallic = clamp01(value as number);
      break;
    case "roughness":
      mat.roughness = clamp01(value as number);
      break;
    case "alpha": {
      const a = clamp01(value as number);
      mat.alpha = a;
      // A PBR material only blends when its transparency mode allows it.
      mat.transparencyMode = a < 1 ? MATERIAL_ALPHABLEND : MATERIAL_OPAQUE;
      break;
    }
    case "baseColor":
      assignColor(mat.albedoColor, srgbHexToLinear(value as string));
      break;
    case "emissive":
      assignColor(mat.emissiveColor, srgbHexToLinear(value as string));
      break;
  }
}
```

- [ ] **Step 4: Run the test to verify GREEN**

Run: `npm test -- src/engine/materialEditing.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/engine/materialEditing.ts src/engine/materialEditing.test.ts
git commit -m "feat: pure material-editing value/color module"
```

---

## Task 3: Add `hasMaterial` to ElementNode and populate it in LogicalScene

**Files:**
- Modify: `src/state/store.ts`
- Modify: `src/engine/LogicalScene.ts`
- Modify: `src/engine/LogicalScene.test.ts`

- [ ] **Step 1: Write the failing test**

In `src/engine/LogicalScene.test.ts`, add this import near the other Babylon imports at the top:

```ts
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
```

Then add this test inside the `describe("LogicalScene", ...)` block:

```ts
it("flags meshes that have an editable PBR material", () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const storey = new TransformNode("storey", scene);
  const wall = CreateBox("wall", { size: 1 }, scene);
  const slab = CreateBox("slab", { size: 1 }, scene);
  tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
  tag(wall, "GID-WALL", "IfcWall", "Wall");
  tag(slab, "GID-SLAB", "IfcSlab", "Slab");
  wall.parent = storey;
  slab.parent = storey;
  wall.material = new PBRMaterial("concrete", scene);
  // slab is left without a material

  const logical = LogicalScene.fromRoots([storey]);

  expect(logical.tree.nodes["GID-WALL"].hasMaterial).toBe(true);
  expect(logical.tree.nodes["GID-SLAB"].hasMaterial).toBe(false);
  expect(logical.tree.nodes["GID-STOREY"].hasMaterial).toBe(false);

  engine.dispose();
});
```

- [ ] **Step 2: Run the test to verify RED**

Run: `npm test -- src/engine/LogicalScene.test.ts`
Expected: FAIL — `hasMaterial` is `undefined` (not yet populated).

- [ ] **Step 3: Add the optional field to the store type**

In `src/state/store.ts`, add the field to `ElementNode` (after `visible: boolean;`):

```ts
  /** Scene visibility tracked for hierarchy row state. Hidden rows remain listed. */
  visible: boolean;
  /** True when the mesh has an editable (PBR) material, so its row shows the material icon. */
  hasMaterial?: boolean;
```

- [ ] **Step 4: Populate it in LogicalScene**

In `src/engine/LogicalScene.ts`, add the import after the existing `AbstractMesh` import:

```ts
import { isEditableMaterial } from "./materialEditing";
```

In the `visit` function inside `fromRoots`, replace the node construction so it computes and stores `hasMaterial`:

```ts
    const visit = (node: Node, parentId: string | null): string => {
      const id = idOf(node);
      const ex = extrasOf(node);
      const childIds = node.getChildren().map((c) => visit(c, id));
      const selectable = node instanceof AbstractMesh && node.getTotalVertices() > 0;
      const hasMaterial = selectable && isEditableMaterial((node as AbstractMesh).material);
      nodes[id] = {
        id,
        name: ex.Name ?? node.name,
        ifcType: ex.IfcType,
        parentId,
        childIds,
        selectable,
        visible: true,
        hasMaterial,
      };
      nodeById.set(id, node);
      if (selectable) meshById.set(id, node as AbstractMesh);
      return id;
    };
```

- [ ] **Step 5: Run the test to verify GREEN**

Run: `npm test -- src/engine/LogicalScene.test.ts`
Expected: PASS (all LogicalScene tests, including the new one).

- [ ] **Step 6: Commit**

```bash
git add src/state/store.ts src/engine/LogicalScene.ts src/engine/LogicalScene.test.ts
git commit -m "feat: flag hierarchy nodes that have an editable material"
```

---

## Task 4: Viewer material read/write API

**Files:**
- Modify: `src/engine/Viewer.ts`
- Modify: `src/engine/Viewer.test.ts`

- [ ] **Step 1: Write the failing test**

In `src/engine/Viewer.test.ts`, add a new describe block at the end of the file (before the final newline):

```ts
describe("Viewer material API", () => {
  it("exposes material read/write methods for the hierarchy editor", () => {
    expect(typeof Viewer.prototype.getMaterialState).toBe("function");
    expect(typeof Viewer.prototype.setMaterialProperty).toBe("function");
  });
});
```

- [ ] **Step 2: Run the test to verify RED**

Run: `npm test -- src/engine/Viewer.test.ts`
Expected: FAIL — the two methods do not exist on `Viewer.prototype`.

- [ ] **Step 3: Implement the Viewer methods**

In `src/engine/Viewer.ts`, add the import after the `LogicalScene` import:

```ts
import { isEditableMaterial, readMaterialState, applyMaterialProperty } from "./materialEditing";
import type { MaterialState, MaterialProp } from "./materialEditing";
```

Add these two methods inside the `Viewer` class, right after `renameNode` (before `deleteSubtrees`):

```ts
  /** Snapshot the editable material for a hierarchy node, or null when it has none.
   *  `sharedCount` is how many model meshes reference the same material instance. */
  getMaterialState(id: string): MaterialState | null {
    const mesh = this.logical?.meshForId(id);
    if (!mesh) return null;
    const material = mesh.material;
    if (!isEditableMaterial(material)) return null;
    const sharedCount = this.modelMeshes().filter((m) => m.material === mesh.material).length;
    return readMaterialState(material, sharedCount);
  }

  /** Edit one property of a node's material. Materials are shared, so the change
   *  applies to every mesh using it; marks the scene dirty for GLB export. */
  setMaterialProperty(id: string, prop: MaterialProp, value: number | string): void {
    const material = this.logical?.meshForId(id)?.material;
    if (!material || !isEditableMaterial(material)) return;
    applyMaterialProperty(material, prop, value);
    this.onSceneEdit?.();
  }
```

- [ ] **Step 4: Run the test to verify GREEN**

Run: `npm test -- src/engine/Viewer.test.ts`
Expected: PASS.

> Note: the functional behavior of the read/write logic is covered by `materialEditing.test.ts`. These Viewer tests follow the file's existing convention of asserting method existence rather than constructing a full `Viewer` (which needs a real canvas/Engine).

- [ ] **Step 5: Commit**

```bash
git add src/engine/Viewer.ts src/engine/Viewer.test.ts
git commit -m "feat: Viewer getMaterialState/setMaterialProperty"
```

---

## Task 5: Extract the shared Slider

**Files:**
- Create: `src/ui/Slider.tsx`
- Create: `src/ui/Slider.test.ts`
- Modify: `src/ui/SceneToolbar.tsx`

- [ ] **Step 1: Write the failing test**

Create `src/ui/Slider.test.ts`:

```ts
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Slider } from "./Slider";

describe("Slider", () => {
  it("renders the label and a two-decimal value readout", () => {
    const html = renderToStaticMarkup(
      createElement(Slider, { label: "Roughness", value: 0.5, onChange: vi.fn() }),
    );
    expect(html).toContain("Roughness");
    expect(html).toContain("0.50");
    expect(html).toContain('type="range"');
  });
});
```

- [ ] **Step 2: Run the test to verify RED**

Run: `npm test -- src/ui/Slider.test.ts`
Expected: FAIL — module `./Slider` does not exist.

- [ ] **Step 3: Create the Slider module**

Create `src/ui/Slider.tsx` (moved verbatim from `SceneToolbar.tsx`):

```tsx
import { theme } from "./theme";

/** Labeled range input with a live two-decimal readout. Shared by the
 *  environment panel and the material editor. */
export function Slider({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label style={{ display: "block" }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
        <span style={{ color: theme.textDim }}>{label}</span>
        <span style={{ color: theme.text, font: theme.fontMono }}>{value.toFixed(2)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        style={{ width: "100%", accentColor: theme.accent, cursor: "pointer" }}
      />
    </label>
  );
}
```

- [ ] **Step 4: Replace the inline Slider in SceneToolbar with the import**

In `src/ui/SceneToolbar.tsx`, add this import after the `Tooltip` import (line 5):

```ts
import { Slider } from "./Slider";
```

Then delete the entire local `function Slider({ ... }) { ... }` definition (the block starting `function Slider({` and ending at its closing `}`, currently lines 311-343). `EnvironmentPanel` keeps calling `<Slider .../>`, now resolved from the import.

- [ ] **Step 5: Run tests to verify GREEN**

Run: `npm test -- src/ui/Slider.test.ts`
Expected: PASS.

Run: `npm run build`
Expected: PASS — confirms `SceneToolbar` no longer has a duplicate/missing `Slider` and types are clean.

- [ ] **Step 6: Commit**

```bash
git add src/ui/Slider.tsx src/ui/Slider.test.ts src/ui/SceneToolbar.tsx
git commit -m "refactor: extract shared Slider from SceneToolbar"
```

---

## Task 6: ColorField component

**Files:**
- Create: `src/ui/ColorField.tsx`
- Create: `src/ui/ColorField.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/ui/ColorField.test.ts`:

```ts
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ColorField } from "./ColorField";

describe("ColorField", () => {
  it("renders a labeled color input and hex readout", () => {
    const html = renderToStaticMarkup(
      createElement(ColorField, { label: "Base color", value: "#8a8a8a", onChange: vi.fn() }),
    );
    expect(html).toContain('aria-label="Base color"');
    expect(html).toContain('type="color"');
    expect(html).toContain("#8a8a8a");
  });
});
```

- [ ] **Step 2: Run the test to verify RED**

Run: `npm test -- src/ui/ColorField.test.ts`
Expected: FAIL — module `./ColorField` does not exist.

- [ ] **Step 3: Implement the component**

Create `src/ui/ColorField.tsx`:

```tsx
import { type CSSProperties } from "react";
import { theme } from "./theme";

/** Labeled native color swatch with a hex readout. `value` is an sRGB hex string;
 *  conversion to/from the material's linear color happens in the caller. */
export function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string; // sRGB hex "#rrggbb"
  onChange: (hex: string) => void;
}) {
  return (
    <label style={row}>
      <span style={{ color: theme.textDim }}>{label}</span>
      <span style={right}>
        <input
          type="color"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.currentTarget.value)}
          style={swatch}
        />
        <span style={{ color: theme.text, font: theme.fontMono }}>{value}</span>
      </span>
    </label>
  );
}

const row: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
};

const right: CSSProperties = { display: "flex", alignItems: "center", gap: 8 };

const swatch: CSSProperties = {
  width: 28,
  height: 18,
  padding: 0,
  border: theme.panelBorder,
  borderRadius: 4,
  background: "transparent",
  cursor: "pointer",
};
```

- [ ] **Step 4: Run the test to verify GREEN**

Run: `npm test -- src/ui/ColorField.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/ColorField.tsx src/ui/ColorField.test.ts
git commit -m "feat: ColorField swatch control"
```

---

## Task 7: MaterialEditorPopover

**Files:**
- Create: `src/ui/MaterialEditorPopover.tsx`
- Create: `src/ui/MaterialEditorPopover.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/ui/MaterialEditorPopover.test.ts`:

```ts
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MaterialControls, MaterialEditorPopover } from "./MaterialEditorPopover";
import type { MaterialState } from "../engine/materialEditing";

const state: MaterialState = {
  name: "Concrete",
  sharedCount: 142,
  baseColor: "#8a8a8a",
  metallic: 0,
  roughness: 0.9,
  emissive: "#000000",
  alpha: 1,
};

describe("MaterialEditorPopover", () => {
  it("renders the material trigger button", () => {
    const html = renderToStaticMarkup(
      createElement(MaterialEditorPopover, {
        nodeId: "wall",
        nodeName: "Wall",
        getState: () => state,
        onChange: vi.fn(),
      }),
    );
    expect(html).toContain('aria-label="Edit material of Wall"');
  });

  it("renders all controls and the shared-count caption", () => {
    const html = renderToStaticMarkup(createElement(MaterialControls, { state, onEdit: vi.fn() }));
    expect(html).toContain("Concrete");
    expect(html).toContain("Shared by 142 elements");
    expect(html).toContain('aria-label="Base color"');
    expect(html).toContain("Metallic");
    expect(html).toContain("Roughness");
    expect(html).toContain('aria-label="Emissive"');
    expect(html).toContain("Alpha");
  });
});
```

- [ ] **Step 2: Run the test to verify RED**

Run: `npm test -- src/ui/MaterialEditorPopover.test.ts`
Expected: FAIL — module `./MaterialEditorPopover` does not exist.

- [ ] **Step 3: Implement the component**

Create `src/ui/MaterialEditorPopover.tsx`:

```tsx
import * as RP from "@radix-ui/react-popover";
import { useState, type CSSProperties } from "react";
import { theme, surface } from "./theme";
import { Slider } from "./Slider";
import { ColorField } from "./ColorField";
import type { MaterialState, MaterialProp } from "../engine/materialEditing";

export function MaterialEditorPopover({
  nodeId,
  nodeName,
  getState,
  onChange,
}: {
  nodeId: string;
  nodeName: string;
  getState: (id: string) => MaterialState | null;
  onChange: (id: string, prop: MaterialProp, value: number | string) => void;
}) {
  const [state, setState] = useState<MaterialState | null>(null);

  function handleOpenChange(open: boolean) {
    setState(open ? getState(nodeId) : null);
  }

  function edit(prop: MaterialProp, value: number | string) {
    onChange(nodeId, prop, value);
    setState((prev) => (prev ? ({ ...prev, [prop]: value } as MaterialState) : prev));
  }

  return (
    <RP.Root onOpenChange={handleOpenChange}>
      <RP.Trigger asChild>
        <button
          type="button"
          aria-label={`Edit material of ${nodeName}`}
          title={`Edit material of ${nodeName}`}
          onClick={(e) => e.stopPropagation()}
          style={triggerButton}
        >
          <MaterialIcon />
        </button>
      </RP.Trigger>
      <RP.Portal>
        <RP.Content
          side="right"
          align="start"
          sideOffset={8}
          style={panel}
          onClick={(e) => e.stopPropagation()}
        >
          {state ? (
            <MaterialControls state={state} onEdit={edit} />
          ) : (
            <div style={{ color: theme.textFaint }}>Material unavailable</div>
          )}
        </RP.Content>
      </RP.Portal>
    </RP.Root>
  );
}

export function MaterialControls({
  state,
  onEdit,
}: {
  state: MaterialState;
  onEdit: (prop: MaterialProp, value: number | string) => void;
}) {
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div>
        <div style={title}>{state.name || "Material"}</div>
        <div style={caption}>
          {state.sharedCount > 1 ? `Shared by ${state.sharedCount} elements` : "Used by 1 element"}
        </div>
      </div>
      <ColorField label="Base color" value={state.baseColor} onChange={(hex) => onEdit("baseColor", hex)} />
      <Slider label="Metallic" value={state.metallic} onChange={(v) => onEdit("metallic", v)} />
      <Slider label="Roughness" value={state.roughness} onChange={(v) => onEdit("roughness", v)} />
      <ColorField label="Emissive" value={state.emissive} onChange={(hex) => onEdit("emissive", hex)} />
      <Slider label="Alpha" value={state.alpha} onChange={(v) => onEdit("alpha", v)} />
    </div>
  );
}

function MaterialIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M7 14a5 5 0 0 1 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

// Matches the eye/trash row-action buttons in HierarchyPanel.
const triggerButton: CSSProperties = {
  width: 20,
  height: 20,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 0,
  border: "none",
  borderRadius: 4,
  background: "transparent",
  color: theme.textDim,
  cursor: "pointer",
};

const panel: CSSProperties = {
  ...surface,
  width: 240,
  padding: 12,
  font: theme.font,
  zIndex: 11,
};

const title: CSSProperties = { fontWeight: 600, color: theme.text };

const caption: CSSProperties = { color: theme.textDim, fontSize: 11, marginTop: 2 };
```

- [ ] **Step 4: Run the test to verify GREEN**

Run: `npm test -- src/ui/MaterialEditorPopover.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/ui/MaterialEditorPopover.tsx src/ui/MaterialEditorPopover.test.ts
git commit -m "feat: MaterialEditorPopover with live PBR controls"
```

---

## Task 8: Render the material icon in hierarchy rows

**Files:**
- Modify: `src/ui/HierarchyPanel.tsx`
- Modify: `src/ui/HierarchyPanel.test.ts`

- [ ] **Step 1: Write the failing test**

In `src/ui/HierarchyPanel.test.ts`, add a node literal after the existing `hiddenNode`:

```ts
const materialNode: ElementNode = {
  ...node,
  hasMaterial: true,
};
```

Add these tests inside the `describe("HierarchyPanel", ...)` block:

```ts
it("renders a material editor trigger when the node has a material", () => {
  const html = renderToStaticMarkup(
    createElement(
      TooltipProvider,
      null,
      createElement(HierarchyRow, {
        node: materialNode,
        depth: 0,
        selected: false,
        expanded: false,
        onSelect: vi.fn(),
        onToggle: vi.fn(),
        getMaterialState: () => ({
          name: "Concrete",
          sharedCount: 1,
          baseColor: "#888888",
          metallic: 0,
          roughness: 1,
          emissive: "#000000",
          alpha: 1,
        }),
        onMaterialChange: vi.fn(),
        registerRef: vi.fn(),
      }),
    ),
  );

  expect(html).toContain('aria-label="Edit material of Wall"');
});

it("omits the material trigger when the node has no material", () => {
  const html = renderToStaticMarkup(
    createElement(
      TooltipProvider,
      null,
      createElement(HierarchyRow, {
        node,
        depth: 0,
        selected: false,
        expanded: false,
        onSelect: vi.fn(),
        onToggle: vi.fn(),
        getMaterialState: () => null,
        onMaterialChange: vi.fn(),
        registerRef: vi.fn(),
      }),
    ),
  );

  expect(html).not.toContain("Edit material of Wall");
});
```

- [ ] **Step 2: Run the test to verify RED**

Run: `npm test -- src/ui/HierarchyPanel.test.ts`
Expected: FAIL — `getMaterialState`/`onMaterialChange` are not valid props and the trigger does not render.

- [ ] **Step 3: Add imports and prop types**

In `src/ui/HierarchyPanel.tsx`, add after the `Tooltip` import (line 4):

```ts
import { MaterialEditorPopover } from "./MaterialEditorPopover";
import type { MaterialState, MaterialProp } from "../engine/materialEditing";
```

Extend `HierarchyPanelProps`:

```ts
interface HierarchyPanelProps {
  onHide?: (id: string) => void;
  onVisibilityChange?: (id: string, visible: boolean) => void;
  onDelete?: (id: string) => void;
  onRename?: (id: string, name: string) => void;
  getMaterialState?: (id: string) => MaterialState | null;
  onMaterialChange?: (id: string, prop: MaterialProp, value: number | string) => void;
}
```

Update the `HierarchyPanel` signature and destructuring:

```ts
export function HierarchyPanel({
  onHide,
  onVisibilityChange,
  onDelete,
  onRename,
  getMaterialState,
  onMaterialChange,
}: HierarchyPanelProps = {}) {
```

- [ ] **Step 4: Pass the props down to each row**

In `src/ui/HierarchyPanel.tsx`, in the `<HierarchyRow .../>` element inside `HierarchyPanel`, add these two props alongside `onRename={onRename}`:

```ts
              onRename={onRename}
              getMaterialState={getMaterialState}
              onMaterialChange={onMaterialChange}
```

- [ ] **Step 5: Accept the props in HierarchyRow and render the trigger**

In the `HierarchyRow` destructured params, add `getMaterialState` and `onMaterialChange` after `onRename`:

```ts
  onRename,
  getMaterialState,
  onMaterialChange,
  registerRef,
  editing = false,
}: {
```

In the `HierarchyRow` prop type object, add after the `onRename?` line:

```ts
  onRename?: (id: string, name: string) => void;
  getMaterialState?: (id: string) => MaterialState | null;
  onMaterialChange?: (id: string, prop: MaterialProp, value: number | string) => void;
  registerRef: (el: HTMLDivElement | null) => void;
  editing?: boolean;
}) {
```

Then, in the `<span style={rowActions}>` block, add the material trigger as the FIRST child (before the visibility button):

```tsx
        <span style={rowActions}>
          {node.hasMaterial && getMaterialState && onMaterialChange && (
            <MaterialEditorPopover
              nodeId={node.id}
              nodeName={node.name}
              getState={getMaterialState}
              onChange={onMaterialChange}
            />
          )}
          {(onVisibilityChange || onHide) && (
```

(Leave the existing visibility and delete buttons unchanged after it.)

- [ ] **Step 6: Run the test to verify GREEN**

Run: `npm test -- src/ui/HierarchyPanel.test.ts`
Expected: PASS (all rows tests, including the two new ones).

- [ ] **Step 7: Commit**

```bash
git add src/ui/HierarchyPanel.tsx src/ui/HierarchyPanel.test.ts
git commit -m "feat: material icon + editor popover on hierarchy rows"
```

---

## Task 9: Wire the editor into App

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Add the MaterialProp import**

In `src/App.tsx`, add after the `Viewer` type import (line 16):

```ts
import type { MaterialProp } from "./engine/materialEditing";
```

- [ ] **Step 2: Add the handler**

In `src/App.tsx`, add this function after `handleHierarchyRename` (before `handleExitIsolateMode`):

```ts
  function handleMaterialChange(id: string, prop: MaterialProp, value: number | string) {
    // setMaterialProperty fires onSceneEdit -> markUnsavedChanges, so no store call here.
    viewerRef.current?.setMaterialProperty(id, prop, value);
  }
```

- [ ] **Step 3: Pass the props to HierarchyPanel**

In `src/App.tsx`, update the `<HierarchyPanel>` element:

```tsx
      <HierarchyPanel
        onVisibilityChange={handleHierarchyVisibilityChange}
        onDelete={(id) => handleHierarchyDelete([id])}
        onRename={handleHierarchyRename}
        getMaterialState={(id) => viewerRef.current?.getMaterialState(id) ?? null}
        onMaterialChange={handleMaterialChange}
      />
```

- [ ] **Step 4: Verify build and types**

Run: `npm run build`
Expected: PASS — App wires the new props with matching types.

- [ ] **Step 5: Commit**

```bash
git add src/App.tsx
git commit -m "feat: wire material editor into App"
```

---

## Task 10: Final verification

**Files:**
- All changed files

- [ ] **Step 1: Run the full test suite**

Run: `npm test`
Expected: PASS — all suites green.

- [ ] **Step 2: Run the build**

Run: `npm run build`
Expected: PASS — `tsc -b` clean, `vite build` succeeds.

- [ ] **Step 3: Manual smoke test**

Run: `npm run dev`, open the app, load a model (e.g. the FZK preset). In the hierarchy, hover a mesh row (e.g. a wall) and click the material (sphere) icon. Confirm:
- The popover opens to the right with Base color, Metallic, Roughness, Emissive, Alpha and a "Shared by N elements" caption.
- Dragging Roughness/Metallic visibly changes the mesh; changing Base color/Emissive updates it; lowering Alpha makes it translucent.
- The save (disk) icon in the toolbar becomes enabled after an edit (dirty state).
- Group/transform rows (e.g. a Storey) show no material icon.

- [ ] **Step 4: Inspect the diff**

Run: `git diff --stat main`
Expected: only material-editor files (the new modules/tests, the touched `store.ts`/`LogicalScene.ts`/`Viewer.ts`/`SceneToolbar.tsx`/`HierarchyPanel.tsx`/`App.tsx`, `package.json`, and this plan/spec) changed.

---

## Self-Review Notes

- **Spec coverage:** shared-material editing (Tasks 4, 9 — no cloning), icon only on material rows (Task 3 `hasMaterial` + Task 8 gating), the five properties (Task 7), Radix Popover positioning (Task 7), live edits + dirty via `onSceneEdit` (Task 4/9), gamma color handling and null→1.0 defaults (Task 2), "Material unavailable" fallback (Task 7), "Shared by N" caption (Task 7). All covered.
- **Type consistency:** `MaterialState`/`MaterialProp`/`EditableMaterial` are defined once in Task 2 and imported everywhere; `getMaterialState`/`setMaterialProperty`/`getState`/`onChange`/`onMaterialChange` signatures match across Viewer, Popover, HierarchyPanel, and App.
- **Non-goals respected:** no reset/undo, no per-entity cloning, no advanced PBR channels, no StandardMaterial editing (`isEditableMaterial` returns false → no icon), no new modal system.
