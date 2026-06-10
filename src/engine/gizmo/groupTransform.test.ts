import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { groupBoundingCenter } from "./groupTransform";

describe("groupBoundingCenter", () => {
  it("returns the midpoint of two unit boxes' world bounds", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const a = CreateBox("a", { size: 1 }, scene);
    const b = CreateBox("b", { size: 1 }, scene);
    a.position.set(0, 0, 0);
    b.position.set(4, 0, 0);
    a.computeWorldMatrix(true);
    b.computeWorldMatrix(true);

    const center = groupBoundingCenter([a, b]);

    expect(center.x).toBeCloseTo(2);
    expect(center.y).toBeCloseTo(0);
    expect(center.z).toBeCloseTo(0);
    engine.dispose();
  });

  it("returns a single mesh's own center", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const a = CreateBox("a", { size: 2 }, scene);
    a.position.set(1, 2, 3);
    a.computeWorldMatrix(true);

    const center = groupBoundingCenter([a]);

    expect(center.x).toBeCloseTo(1);
    expect(center.y).toBeCloseTo(2);
    expect(center.z).toBeCloseTo(3);
    engine.dispose();
  });
});
