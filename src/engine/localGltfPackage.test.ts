import { describe, expect, it, beforeEach } from "vitest";
import { FilesInputStore } from "@babylonjs/core/Misc/filesInputStore";
import { prepareLocalGltfPackage } from "./localGltfPackage";

function file(name: string, relativePath = ""): File {
  const f = new File(["test"], name);
  if (relativePath) {
    Object.defineProperty(f, "webkitRelativePath", {
      value: relativePath,
      configurable: true,
    });
  }
  return f;
}

describe("prepareLocalGltfPackage", () => {
  beforeEach(() => {
    for (const key of Object.keys(FilesInputStore.FilesToLoad)) {
      delete FilesInputStore.FilesToLoad[key];
    }
  });

  it("selects the glTF file and registers selected companion files", () => {
    const gltf = file("MaterialsVariantsShoe.gltf");
    const bin = file("MaterialsVariantsShoe.bin");
    const texture = file("diffuseStreet.jpg");

    const prepared = prepareLocalGltfPackage([texture, gltf, bin]);

    expect(prepared.source).toBe(gltf);
    expect(prepared.options).toEqual({ pluginExtension: ".gltf", rootUrl: "file:" });
    expect(FilesInputStore.FilesToLoad["materialsvariantsshoe.gltf"]).toBe(gltf);
    expect(FilesInputStore.FilesToLoad["materialsvariantsshoe.bin"]).toBe(bin);
    expect(FilesInputStore.FilesToLoad["diffusestreet.jpg"]).toBe(texture);
  });

  it("clears stale local files before registering a new package", () => {
    FilesInputStore.FilesToLoad["old-texture.jpg"] = file("old-texture.jpg");

    prepareLocalGltfPackage([file("model.glb")]);

    expect(FilesInputStore.FilesToLoad["old-texture.jpg"]).toBeUndefined();
    expect(FilesInputStore.FilesToLoad["model.glb"]).toBeDefined();
  });

  it("uses folder-relative root urls when file relative paths are available", () => {
    const gltf = file("MaterialsVariantsShoe.gltf", "shoe/MaterialsVariantsShoe.gltf");
    const texture = file("diffuseStreet.jpg", "shoe/textures/diffuseStreet.jpg");

    const prepared = prepareLocalGltfPackage([gltf, texture]);

    expect(prepared.options).toEqual({ pluginExtension: ".gltf", rootUrl: "file:shoe/" });
    expect(FilesInputStore.FilesToLoad["shoe/materialsvariantsshoe.gltf"]).toBe(gltf);
    expect(FilesInputStore.FilesToLoad["shoe/textures/diffusestreet.jpg"]).toBe(texture);
    expect(FilesInputStore.FilesToLoad["diffusestreet.jpg"]).toBe(texture);
  });

  it("throws when the selection has no glTF or GLB model file", () => {
    expect(() => prepareLocalGltfPackage([file("diffuseStreet.jpg")])).toThrow(
      "Select a .gltf or .glb model file",
    );
  });
});
