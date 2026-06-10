import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { collectPositionBuffers } from "./geometryBenchmark";

describe("collectPositionBuffers", () => {
  it("returns one standalone position buffer per mesh", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    CreateBox("a", { size: 1 }, scene);
    CreateBox("b", { size: 1 }, scene);
    const buffers = collectPositionBuffers(scene);
    expect(buffers.length).toBe(2);
    expect(buffers[0].byteLength).toBeGreaterThan(0);
    expect(buffers[0]).toBeInstanceOf(ArrayBuffer);
    engine.dispose();
  });
});
