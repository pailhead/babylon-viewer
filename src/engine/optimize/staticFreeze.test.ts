import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { setMeshesFrozen } from "./staticFreeze";

describe("setMeshesFrozen", () => {
  it("freezes and thaws world-matrix recomputation across the given meshes", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const a = CreateBox("a", { size: 1 }, scene);
    const b = CreateBox("b", { size: 1 }, scene);

    setMeshesFrozen([a, b], true);
    expect(a.isWorldMatrixFrozen).toBe(true);
    expect(b.isWorldMatrixFrozen).toBe(true);

    setMeshesFrozen([a, b], false);
    expect(a.isWorldMatrixFrozen).toBe(false);
    expect(b.isWorldMatrixFrozen).toBe(false);
    engine.dispose();
  });

  it("a frozen mesh stops tracking in-place transform edits (matrixAutoUpdate=false)", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const m = CreateBox("m", { size: 1 }, scene);

    setMeshesFrozen([m], true);
    m.position.x = 100; // in-place edit — does not mark the node dirty
    m.computeWorldMatrix(); // non-forced: frozen + not dirty -> returns cached
    expect(m.getWorldMatrix().getTranslation().x).toBeCloseTo(0, 4);

    // Thawing (the gizmo "hold for edit" path) restores live tracking.
    setMeshesFrozen([m], false);
    expect(m.getWorldMatrix().getTranslation().x).toBeCloseTo(100, 4);
    engine.dispose();
  });
});
