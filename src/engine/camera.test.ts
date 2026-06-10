import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { frameCameraToMeshes, keepPanningScaledToZoom } from "./camera";

describe("frameCameraToMeshes", () => {
  it("preserves the current orbit angles while fitting the model bounds", () => {
    const engine = new NullEngine({ renderWidth: 1200, renderHeight: 800 });
    const scene = new Scene(engine);
    const camera = new ArcRotateCamera("c", 0, Math.PI / 2, 10, new Vector3(0, 0, 100), scene);
    const box = CreateBox("wide", { width: 2, height: 2, depth: 12 }, scene);
    box.position.set(0, 0, 0);
    scene.render();

    const alpha = camera.alpha;
    const beta = camera.beta;
    frameCameraToMeshes(camera, [box]);

    const aspect = engine.getAspectRatio(camera);
    const horizontalFitRadius = 6 / (Math.tan(camera.fov / 2) * aspect) + 1;
    expect(camera.alpha).toBeCloseTo(alpha, 10);
    expect(camera.beta).toBeCloseTo(beta, 10);
    expect(camera.target.x).toBeCloseTo(0, 10);
    expect(camera.target.y).toBeCloseTo(0, 10);
    expect(camera.target.z).toBeCloseTo(0, 10);
    expect(camera.radius).toBeCloseTo(horizontalFitRadius * 1.05, 5);
    engine.dispose();
  });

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

  it("scales panning speed to the model so pan-per-pixel stays proportional across sizes (pan-fly-out bug)", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);

    // Pan distance per dragged pixel is 1 / panningSensibility (see arcRotateCameraPointersInput).
    const panPerPixel = (size: number) => {
      const camera = new ArcRotateCamera("c", 0, 1, 10, Vector3.Zero(), scene);
      const box = CreateBox("box", { size }, scene);
      frameCameraToMeshes(camera, [box]);
      box.dispose();
      return 1 / camera.panningSensibility;
    };

    const small = panPerPixel(0.2); // ~ the horse statue
    const large = panPerPixel(20); // 100x bigger

    // A 0.2 m model must pan far slower per pixel than a 20 m one, in proportion to size.
    expect(large / small).toBeCloseTo(100, 0);
    engine.dispose();
  });

  it("keeps pan speed proportional to zoom: pan-per-pixel halves when the user zooms to half the radius", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const camera = new ArcRotateCamera("c", 0, 1, 10, Vector3.Zero(), scene);
    const box = CreateBox("box", { size: 1 }, scene);
    frameCameraToMeshes(camera, [box]);
    const stop = keepPanningScaledToZoom(camera);

    scene.render();
    const panPerPixelFar = 1 / camera.panningSensibility;

    camera.radius /= 2; // user zooms in to half the distance
    scene.render(); // the updater runs on the next frame
    const panPerPixelNear = 1 / camera.panningSensibility;

    expect(panPerPixelNear).toBeCloseTo(panPerPixelFar / 2, 6);
    stop();
    engine.dispose();
  });

  it("stops updating panning once the disposer is called", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const camera = new ArcRotateCamera("c", 0, 1, 10, Vector3.Zero(), scene);
    const box = CreateBox("box", { size: 1 }, scene);
    frameCameraToMeshes(camera, [box]);
    const stop = keepPanningScaledToZoom(camera);
    scene.render();
    stop();

    const before = camera.panningSensibility;
    camera.radius *= 4;
    scene.render(); // should NOT touch panningSensibility anymore

    expect(camera.panningSensibility).toBe(before);
    engine.dispose();
  });
});
