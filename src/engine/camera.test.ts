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

  it("scales near/far clip planes to the model so a tiny model isn't clipped (hero bug)", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const camera = new ArcRotateCamera("c", 0, 1, 10, Vector3.Zero(), scene);
    camera.minZ = 1; // Babylon's default — clips a ~0.2 m model, leaving the canvas blank
    const tiny = CreateBox("tiny", { size: 0.2 }, scene); // ~ the horse statue's size

    frameCameraToMeshes(camera, [tiny]);

    const nearestGeometry = camera.radius - 0.12; // camera distance minus ~half the box
    expect(camera.minZ).toBeLessThan(nearestGeometry);
    expect(camera.maxZ).toBeGreaterThan(camera.radius + 0.12);
    engine.dispose();
  });
});
