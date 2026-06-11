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
  /** Current texture id per slot (null = None). Filled by the Viewer, not readMaterialState. */
  textures?: Record<MaterialTextureSlot, string | null>;
}

export type MaterialProp = "baseColor" | "metallic" | "roughness" | "emissive" | "alpha";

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
