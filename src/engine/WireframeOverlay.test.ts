import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import {
  WireframeOverlay,
  isWireframeOverlayMesh,
  WIREFRAME_OVERLAY_SUFFIX,
  WIREFRAME_FILL_ZOFFSET,
} from "./WireframeOverlay";

function overlayClone(scene: Scene, sourceName: string): Mesh {
  const clone = scene.meshes.find((m) => m.name === `${sourceName}${WIREFRAME_OVERLAY_SUFFIX}`);
  expect(clone).toBeDefined();
  return clone as Mesh;
}

describe("WireframeOverlay", () => {
  it("clones each mesh with shared geometry, parented and marked", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const box = CreateBox("box", { size: 1 }, scene);
    box.material = new StandardMaterial("mat", scene);

    const overlay = new WireframeOverlay();
    overlay.apply([box], scene);

    const clone = overlayClone(scene, "box");
    expect(clone.geometry).toBe(box.geometry); // shared, not duplicated
    expect(clone.parent).toBe(box);
    expect(clone.isPickable).toBe(false);
    expect(isWireframeOverlayMesh(clone)).toBe(true);
    expect(clone.material?.wireframe).toBe(true);
    expect(overlay.applied).toBe(true);

    engine.dispose();
  });

  it("pushes the base material fill back and restores it on revert", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const box = CreateBox("box", { size: 1 }, scene);
    const mat = new StandardMaterial("mat", scene);
    box.material = mat;
    expect(mat.zOffset).toBe(0);

    const overlay = new WireframeOverlay();
    overlay.apply([box], scene);
    expect(mat.zOffset).toBe(WIREFRAME_FILL_ZOFFSET);

    overlay.revert();
    expect(mat.zOffset).toBe(0);
    expect(overlay.applied).toBe(false);
    expect(scene.meshes.find((m) => m.name === `box${WIREFRAME_OVERLAY_SUFFIX}`)).toBeUndefined();

    engine.dispose();
  });

  it("is a no-op when applied twice", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const box = CreateBox("box", { size: 1 }, scene);
    box.material = new StandardMaterial("mat", scene);

    const overlay = new WireframeOverlay();
    overlay.apply([box], scene);
    overlay.apply([box], scene);

    const clones = scene.meshes.filter((m) => m.name.endsWith(WIREFRAME_OVERLAY_SUFFIX));
    expect(clones).toHaveLength(1);

    engine.dispose();
  });

  it("overlay world matrix coincides with a transformed source", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const box = CreateBox("box", { size: 1 }, scene);
    box.material = new StandardMaterial("mat", scene);
    box.position.set(3, -2, 5);
    box.rotation.set(0.4, 1.1, -0.7);
    box.scaling.set(2, 0.5, 1.5);

    const overlay = new WireframeOverlay();
    overlay.apply([box], scene);

    const clone = overlayClone(scene, "box");
    const cloneWorld = clone.computeWorldMatrix(true);
    const sourceWorld = box.computeWorldMatrix(true);
    for (let i = 0; i < 16; i++) {
      expect(cloneWorld.m[i]).toBeCloseTo(sourceWorld.m[i], 6);
    }

    engine.dispose();
  });
});
