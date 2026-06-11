import { describe, it, expect } from "vitest";
import {
  isEditableMaterial,
  readMaterialState,
  applyMaterialProperty,
  linearToSrgbHex,
  srgbHexToLinear,
  TEXTURE_SLOTS,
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
});
