import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { frameCameraToMeshes } from "./camera";

describe("frameCameraToMeshes", () => {
  it("centers the camera target on the meshes' combined bounds and sets a radius that contains them", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const camera = new ArcRotateCamera("c", 0, 1, 1, Vector3.Zero(), scene);
    const a = CreateBox("a", { size: 2 }, scene); a.position.set(-5, 0, 0);
    const b = CreateBox("b", { size: 2 }, scene); b.position.set(5, 0, 0);
    scene.render();

    frameCameraToMeshes(camera, [a, b]);

    expect(camera.target.x).toBeCloseTo(0, 4);
    expect(camera.radius).toBeGreaterThan(5);
    engine.dispose();
  });
});
