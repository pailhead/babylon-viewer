import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { loadModelIntoScene } from "./GltfLoader";

describe("loadModelIntoScene", () => {
  it("parses a real glb and adds meshes to the scene", async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const glb = readFileSync("assets/bim/fzk-haus.glb");
    const dataUrl = "data:model/gltf-binary;base64," + glb.toString("base64");

    const container = await loadModelIntoScene(scene, dataUrl, { pluginExtension: ".glb" });

    expect(container.meshes.length).toBeGreaterThan(0);
    expect(scene.meshes.length).toBeGreaterThan(0);
    engine.dispose();
  });
});
