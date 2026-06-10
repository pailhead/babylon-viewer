import type { ModelId } from "./state/store";

// Vite resolves these relative paths (outside src) to served/built URLs.
export const MODEL_URLS: Record<ModelId, string> = {
  hero: new URL("../assets/hero/horse_statue_01/horse_statue_01_4k.gltf", import.meta.url).href,
  fzk: new URL("../assets/bim/fzk-haus.glb", import.meta.url).href,
  schependomlaan: new URL("../assets/bim/schependomlaan.glb", import.meta.url).href,
  stress: new URL("../assets/bim/schependomlaan.grid10x10.glb", import.meta.url).href,
};

// Prefiltered .env cubemap (IBL + skybox) served from Babylon's CDN — fetched at
// runtime, nothing committed. Swap for a bundled file under public/ to go offline.
export const ENVIRONMENT_URL = "https://assets.babylonjs.com/environments/environmentSpecular.env";

export type EnvMapId =
  | "environmentSpecular"
  | "studio"
  | "runyonCanyon"
  | "country"
  | "forest"
  | "night"
  | "starry"
  | "underwater"
  | "sanGiuseppeBridge"
  | "ulmerMuenster";

export interface EnvMapAsset {
  id: EnvMapId;
  label: string;
  url: string;
}

export const ENV_MAPS: EnvMapAsset[] = [
  { id: "environmentSpecular", label: "Environment Specular", url: ENVIRONMENT_URL },
  { id: "studio", label: "Studio", url: "https://assets.babylonjs.com/environments/studio.env" },
  { id: "runyonCanyon", label: "Runyon Canyon", url: "https://assets.babylonjs.com/ibl/Runyon_Canyon_A_2k_cube_specular.env" },
  { id: "country", label: "Country", url: "https://assets.babylonjs.com/ibl/country.env" },
  { id: "forest", label: "Forest", url: "https://assets.babylonjs.com/ibl/forest.env" },
  { id: "night", label: "Night", url: "https://assets.babylonjs.com/ibl/night.env" },
  { id: "starry", label: "Starry", url: "https://assets.babylonjs.com/environments/demos90/starry.env" },
  { id: "underwater", label: "Underwater", url: "https://assets.babylonjs.com/environments/demos90/underwater.env" },
  { id: "sanGiuseppeBridge", label: "San Giuseppe Bridge", url: "https://assets.babylonjs.com/environments/sanGiuseppeBridge.env" },
  { id: "ulmerMuenster", label: "Ulmer Muenster", url: "https://assets.babylonjs.com/environments/ulmerMuenster.env" },
];

export const DEFAULT_ENV_MAP_ID: EnvMapId = "environmentSpecular";

export const ENV_MAP_URLS: Record<EnvMapId, string> = {
  environmentSpecular: ENVIRONMENT_URL,
  studio: "https://assets.babylonjs.com/environments/studio.env",
  runyonCanyon: "https://assets.babylonjs.com/ibl/Runyon_Canyon_A_2k_cube_specular.env",
  country: "https://assets.babylonjs.com/ibl/country.env",
  forest: "https://assets.babylonjs.com/ibl/forest.env",
  night: "https://assets.babylonjs.com/ibl/night.env",
  starry: "https://assets.babylonjs.com/environments/demos90/starry.env",
  underwater: "https://assets.babylonjs.com/environments/demos90/underwater.env",
  sanGiuseppeBridge: "https://assets.babylonjs.com/environments/sanGiuseppeBridge.env",
  ulmerMuenster: "https://assets.babylonjs.com/environments/ulmerMuenster.env",
};

export const MODEL_LABELS: Record<ModelId, string> = {
  hero: "Hero (4K textures)",
  fzk: "FZK-Haus (small BIM)",
  schependomlaan: "Schependomlaan (large BIM)",
  stress: "Stress (100× grid)",
};
