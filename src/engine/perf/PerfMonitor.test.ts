import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { PerfMonitor } from "./PerfMonitor";

describe("PerfMonitor", () => {
  it("samples a numeric snapshot reflecting the scene mesh count", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    new ArcRotateCamera("c", 0, 1, 10, Vector3.Zero(), scene);
    CreateBox("a", { size: 1 }, scene);
    CreateBox("b", { size: 1 }, scene);
    const monitor = new PerfMonitor(scene, engine);

    scene.render();
    const s = monitor.sample();

    expect(s.totalMeshes).toBe(2);
    for (const k of ["fps", "cpuMs", "evalMs", "renderMs", "drawCalls", "activeMeshes", "totalMeshes"] as const) {
      expect(typeof s[k]).toBe("number");
      expect(Number.isFinite(s[k])).toBe(true);
    }
    monitor.dispose();
    engine.dispose();
  });

  it("excludes geometry-less wrapper meshes (e.g. glTF '__root__') from counts", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    new ArcRotateCamera("c", 0, 1, 10, Vector3.Zero(), scene);
    CreateBox("a", { size: 1 }, scene);
    new Mesh("__root__", scene); // empty wrapper, zero vertices
    const monitor = new PerfMonitor(scene, engine);

    scene.render();
    const s = monitor.sample();

    expect(scene.meshes.length).toBe(2); // wrapper is present in the scene
    expect(s.totalMeshes).toBe(1); // but not counted
    monitor.dispose();
    engine.dispose();
  });
});
