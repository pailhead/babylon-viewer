import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { instanceableMeshes, groupMeshesBySignature } from "./signature";

describe("instanceableMeshes wireframe-overlay exclusion", () => {
  it("ignores meshes marked as wireframe overlays", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const normal = CreateBox("normal", { size: 1 }, scene);
    const overlay = CreateBox("normal__wireframe", { size: 1 }, scene);
    overlay.metadata = { wireframeOverlay: true };

    const result = instanceableMeshes(scene);
    expect(result).toContain(normal);
    expect(result).not.toContain(overlay);

    engine.dispose();
  });
});

describe("signature grouping", () => {
  it("lists instanceable meshes and groups by hash+material", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    CreateBox("a", { size: 1 }, scene);
    CreateBox("b", { size: 1 }, scene);
    CreateBox("c", { size: 1 }, scene);
    const meshes = instanceableMeshes(scene);
    expect(meshes.length).toBe(3);
    const groups = groupMeshesBySignature(meshes, [10, 10, 20]);
    const sizes = groups.map((g) => g.length).sort();
    expect(sizes).toEqual([1, 2]);
    engine.dispose();
  });
});
