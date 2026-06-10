import { describe, it, expect, afterEach, vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import type { CubeTexture } from "@babylonjs/core/Materials/Textures/cubeTexture";
import { EnvironmentController } from "./Environment";

const cubeTextureMock = vi.hoisted(() => ({
  latest: null as any,
  created: [] as any[],
  autoLoad: true,
}));

vi.mock("@babylonjs/core/Materials/Textures/cubeTexture", () => ({
  CubeTexture: Object.assign(
    vi.fn().mockImplementation((url, _scene, _extensions, _noMipmap, _files, onLoad, onError) => {
      const reflectionTexture = {
        coordinatesMode: undefined,
        dispose: vi.fn(),
      };
      const texture = {
        url,
        dispose: vi.fn(),
        clone: vi.fn().mockReturnValue(reflectionTexture),
        reflectionTexture,
        load: () => onLoad?.(),
        fail: (message = "load failed") => onError?.(message),
      };
      cubeTextureMock.latest = texture;
      cubeTextureMock.created.push(texture);
      if (cubeTextureMock.autoLoad) onLoad?.();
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
  cubeTextureMock.created = [];
  cubeTextureMock.autoLoad = true;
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
    const material = { microSurface: 1, environmentIntensity: 0 };
    const skybox = {
      material,
      isPickable: true,
      dispose: vi.fn(),
      setEnabled: vi.fn(),
    };
    const scene = {
      environmentTexture: null,
      environmentIntensity: 0,
      iblIntensity: 0,
      createDefaultSkybox: vi.fn().mockReturnValue(skybox),
    } as unknown as Scene;

    const env = new EnvironmentController(scene);

    await env.setEnvironment("example.env");

    const texture = cubeTextureMock.latest as unknown as CubeTexture;
    expect(scene.createDefaultSkybox).toHaveBeenCalledWith(texture, true, 1000, 0.4, true);
    expect(material.microSurface).toBe(0.6);
    expect(material.environmentIntensity).toBe(1);
    expect(scene.environmentIntensity).toBe(1);
    expect(scene.iblIntensity).toBe(1);
    expect(skybox.isPickable).toBe(false);
  });

  it("clamps and applies intensity to scene IBL and the visible skybox", async () => {
    const material = { microSurface: 1, environmentIntensity: 1 };
    const skybox = {
      material,
      isPickable: true,
      dispose: vi.fn(),
      setEnabled: vi.fn(),
    };
    const scene = {
      environmentTexture: null,
      environmentIntensity: 1,
      iblIntensity: 1,
      createDefaultSkybox: vi.fn().mockReturnValue(skybox),
    } as unknown as Scene;

    const env = new EnvironmentController(scene);
    await env.setEnvironment("example.env");

    env.setIntensity(1.75);
    expect(material.environmentIntensity).toBe(1.75);
    expect(scene.environmentIntensity).toBe(1.75);
    expect(scene.iblIntensity).toBe(1.75);

    env.setIntensity(3);
    expect(material.environmentIntensity).toBe(2);
    expect(scene.environmentIntensity).toBe(2);
    expect(scene.iblIntensity).toBe(2);

    env.setIntensity(-1);
    expect(material.environmentIntensity).toBe(0);
    expect(scene.environmentIntensity).toBe(0);
    expect(scene.iblIntensity).toBe(0);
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

  it("keeps the current environment active while the replacement environment loads", async () => {
    cubeTextureMock.autoLoad = false;

    const firstSkybox = {
      material: {
        microSurface: 1,
        reflectionTexture: {
          dispose: vi.fn(),
        },
      },
      isPickable: true,
      dispose: vi.fn(),
      setEnabled: vi.fn(),
    };
    const scene = {
      environmentTexture: null,
      createDefaultSkybox: vi.fn().mockImplementation((texture) => {
        scene.environmentTexture = texture;
        return firstSkybox;
      }),
    } as unknown as Scene;

    const env = new EnvironmentController(scene);

    const firstLoad = env.setEnvironment("first.env");
    const firstTexture = cubeTextureMock.created[0];
    firstTexture.load();
    await firstLoad;

    const secondLoad = env.setEnvironment("second.env");
    const secondTexture = cubeTextureMock.created[1];

    expect(scene.environmentTexture).toBe(firstTexture);
    expect(firstSkybox.dispose).not.toHaveBeenCalled();
    expect(firstTexture.dispose).not.toHaveBeenCalled();

    secondTexture.load();
    await secondLoad;

    expect(scene.environmentTexture).toBe(secondTexture);
    expect(scene.createDefaultSkybox).toHaveBeenCalledOnce();
    expect(firstSkybox.dispose).not.toHaveBeenCalled();
    expect(firstSkybox.material.reflectionTexture).toBe(secondTexture.reflectionTexture);
    expect(secondTexture.clone).toHaveBeenCalledOnce();
    expect(firstTexture.dispose).toHaveBeenCalledOnce();
  });
});
