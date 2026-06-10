import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
// Side-effect import required so Babylon registers Mesh._instancedMeshFactory
import "@babylonjs/core/Meshes/instancedMesh";
import { instanceableMeshes } from "./signature";
import { InstancingPass } from "./InstancingPass";

describe("InstancingPass", () => {
  it("collapses identical meshes into instances and reverts", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    CreateBox("a", { size: 1 }, scene);
    CreateBox("b", { size: 1 }, scene);
    CreateBox("c", { size: 1 }, scene);
    CreateBox("d", { size: 1 }, scene);
    const meshes = instanceableMeshes(scene);

    const pass = new InstancingPass();
    const stats = pass.apply(meshes, [1, 1, 1, 2]);
    expect(stats.groupsInstanced).toBe(1);
    expect(stats.instancesCreated).toBe(2);
    expect(meshes[1].isEnabled()).toBe(false);
    expect(meshes[2].isEnabled()).toBe(false);
    expect(meshes[0].isEnabled()).toBe(true);
    expect(meshes[3].isEnabled()).toBe(true);

    pass.revert();
    expect(meshes[1].isEnabled()).toBe(true);
    expect(meshes[2].isEnabled()).toBe(true);
    expect(pass.applied).toBe(false);
    engine.dispose();
  });
});
