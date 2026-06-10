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

export const MODEL_LABELS: Record<ModelId, string> = {
  hero: "Hero (4K textures)",
  fzk: "FZK-Haus (small BIM)",
  schependomlaan: "Schependomlaan (large BIM)",
  stress: "Stress (100× grid)",
};
