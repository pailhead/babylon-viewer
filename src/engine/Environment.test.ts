import { describe, it, expect, afterEach } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { EnvironmentController } from "./Environment";

let engine: NullEngine | null = null;

afterEach(() => {
  engine?.dispose();
  engine = null;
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
});
