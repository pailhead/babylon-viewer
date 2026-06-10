import { describe, expect, it } from "vitest";
import { DEFAULT_ENV_MAP_ID, ENVIRONMENT_URL, ENV_MAPS, ENV_MAP_URLS } from "./assets";

describe("environment map assets", () => {
  it("defines a curated non-duplicated set of CDN .env maps", () => {
    expect(ENV_MAPS.length).toBeGreaterThan(3);

    const seenUrls = new Set<string>();
    for (const map of ENV_MAPS) {
      expect(map.label, `label for ${map.id}`).toBeTruthy();
      expect(map.url, `url for ${map.id}`).toMatch(/^https:\/\/.+\.env$/);
      expect(seenUrls.has(map.url), `duplicate url for ${map.id}`).toBe(false);
      seenUrls.add(map.url);
      expect(ENV_MAP_URLS[map.id]).toBe(map.url);
    }
  });

  it("keeps the legacy environment URL as the default map", () => {
    expect(ENV_MAP_URLS[DEFAULT_ENV_MAP_ID]).toBe(ENVIRONMENT_URL);
  });
});
