import { describe, it, expect, afterEach, vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import type { CubeTexture } from "@babylonjs/core/Materials/Textures/cubeTexture";
import { EnvironmentController } from "./Environment";

const cubeTextureMock = vi.hoisted(() => ({
  latest: null as { dispose: ReturnType<typeof vi.fn> } | null,
}));

vi.mock("@babylonjs/core/Materials/Textures/cubeTexture", () => ({
  CubeTexture: Object.assign(
    vi.fn().mockImplementation((_url, _scene, _extensions, _noMipmap, _files, onLoad) => {
      const texture = { dispose: vi.fn() };
      cubeTextureMock.latest = texture;
      onLoad?.();
      return texture;
    }),
    {
      CreateFromPrefilteredData: vi.fn().mockImplementation(() => {
        const texture = { dispose: vi.fn() };
        cubeTextureMock.latest = texture;
        return texture;
      }),
    },
  ),
}));

let engine: NullEngine | null = null;

afterEach(() => {
  engine?.dispose();
  engine = null;
  cubeTextureMock.latest = null;
  vi.clearAllMocks();
});

describe("EnvironmentController", () => {
  it("constructs and disposes safely before any environment is set", () => {
    engine = new NullEngine();
    const scene = new Scene(engine);
    const env = new EnvironmentController(scene);
    expect(() => env.dispose()).not.toThrow();
    // dispose is idempotent
    expect(() => env.dispose()).not.toThrow();
    scene.dispose();
  });

  it("maps the default slider blur to 80% of its value when an environment first loads", async () => {
    const material = { microSurface: 1 };
    const skybox = {
      material,
      isPickable: true,
      dispose: vi.fn(),
      setEnabled: vi.fn(),
    };
    const scene = {
      environmentTexture: null,
      createDefaultSkybox: vi.fn().mockReturnValue(skybox),
    } as unknown as Scene;

    const env = new EnvironmentController(scene);

    await env.setEnvironment("example.env");

    const texture = cubeTextureMock.latest as unknown as CubeTexture;
    expect(scene.createDefaultSkybox).toHaveBeenCalledWith(texture, true, 1000, 0.4, true);
    expect(material.microSurface).toBe(0.6);
    expect(skybox.isPickable).toBe(false);
  });

  it("maps the maximum slider blur to 0.8 effective cubemap blur", async () => {
    const material = { microSurface: 1 };
    const skybox = {
      material,
      isPickable: true,
      dispose: vi.fn(),
      setEnabled: vi.fn(),
    };
    const scene = {
      environmentTexture: null,
      createDefaultSkybox: vi.fn().mockReturnValue(skybox),
    } as unknown as Scene;

    const env = new EnvironmentController(scene);
    await env.setEnvironment("example.env");

    env.setBlur(1);

    expect(material.microSurface).toBeCloseTo(0.2);
  });
});
