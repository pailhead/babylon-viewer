import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Node } from "@babylonjs/core/node";
import { LogicalScene } from "../LogicalScene";
import { VisibilityCommand, DeleteCommand, TransformCommand, readWorldTransform, isMeaningfulTransform } from "./commands";
import { applyMaterialProperty, type EditableMaterial } from "../materialEditing";
import { MaterialCommand, readMaterialSnapshot, materialSnapshotsEqual } from "./commands";

function tag(node: Node, globalId: string): void {
  node.metadata = { gltf: { extras: { GlobalId: globalId, IfcType: "IfcWall", Name: globalId } } };
}

describe("VisibilityCommand", () => {
  it("hides on redo and shows on undo", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    tag(storey, "GID-STOREY");
    tag(wall, "GID-WALL");
    wall.parent = storey;
    const logical = LogicalScene.fromRoots([storey]);

    const command = new VisibilityCommand(logical, "GID-WALL", false, "Hide Wall");
    command.redo();
    expect(logical.tree.nodes["GID-WALL"].visible).toBe(false);
    expect(wall.isEnabled()).toBe(false);

    command.undo();
    expect(logical.tree.nodes["GID-WALL"].visible).toBe(true);
    expect(wall.isEnabled()).toBe(true);

    engine.dispose();
  });
});

describe("DeleteCommand", () => {
  it("removes a subtree on redo, restores it on undo, frees it on dispose", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    tag(storey, "GID-STOREY");
    tag(wall, "GID-WALL");
    wall.parent = storey;
    const logical = LogicalScene.fromRoots([storey]);

    const command = new DeleteCommand(logical, ["GID-WALL"], "Delete Wall");

    command.redo();
    expect(logical.tree.nodes["GID-WALL"]).toBeUndefined();
    expect(wall.isDisposed()).toBe(false); // soft delete

    command.undo();
    expect(logical.tree.nodes["GID-WALL"]).toBeDefined();
    expect(logical.meshForId("GID-WALL")).toBe(wall);

    command.redo(); // re-delete
    expect(logical.tree.nodes["GID-WALL"]).toBeUndefined();
    command.dispose();
    expect(wall.isDisposed()).toBe(true);

    expect(command.affectedIds).toEqual(["GID-WALL"]);

    engine.dispose();
  });
});

describe("TransformCommand", () => {
  it("restores the before-world-transform on undo and re-applies after on redo", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const parent = new TransformNode("p", scene);
    parent.position.set(1, 0, 0);
    const mesh = CreateBox("m", { size: 1 }, scene);
    mesh.parent = parent;
    mesh.position.set(0, 0, 0);

    const before = readWorldTransform(mesh); // world y = 0
    mesh.position.set(0, 5, 0);
    const after = readWorldTransform(mesh); // world y = 5

    const command = new TransformCommand(
      [{ mesh, before, after }],
      () => {},
      () => {},
      "Move 1 object",
      ["m-id"],
    );

    command.undo();
    mesh.computeWorldMatrix(true);
    expect(mesh.getAbsolutePosition().x).toBeCloseTo(1); // parent offset preserved
    expect(mesh.getAbsolutePosition().y).toBeCloseTo(0);

    command.redo();
    mesh.computeWorldMatrix(true);
    expect(mesh.getAbsolutePosition().y).toBeCloseTo(5);

    expect(command.affectedIds).toEqual(["m-id"]);
    engine.dispose();
  });

  it("isMeaningfulTransform ignores sub-epsilon moves", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const mesh = CreateBox("m", { size: 1 }, scene);
    const before = readWorldTransform(mesh);
    const after = readWorldTransform(mesh);
    expect(isMeaningfulTransform([{ mesh, before, after }])).toBe(false);
    engine.dispose();
  });
});

function fakeMaterial(overrides: Partial<EditableMaterial> = {}): EditableMaterial {
  return {
    name: "Concrete",
    albedoColor: { r: 1, g: 1, b: 1 },
    emissiveColor: { r: 0, g: 0, b: 0 },
    metallic: 0,
    roughness: 0.9,
    alpha: 1,
    ...overrides,
  };
}

describe("MaterialCommand", () => {
  it("round-trips a material edit via before/after snapshots", () => {
    const mat = fakeMaterial();
    const before = readMaterialSnapshot(mat);
    applyMaterialProperty(mat, "metallic", 0.8);
    applyMaterialProperty(mat, "baseColor", "#000000");
    const after = readMaterialSnapshot(mat);

    const command = new MaterialCommand(mat, before, after, ["GID-WALL"], "Edit material of Wall");
    command.undo();
    expect(mat.metallic).toBe(0);
    expect(mat.albedoColor).toEqual({ r: 1, g: 1, b: 1 });

    command.redo();
    expect(mat.metallic).toBeCloseTo(0.8);
    expect(mat.albedoColor.r).toBeCloseTo(0);
    expect(command.affectedIds).toEqual(["GID-WALL"]);
  });

  it("materialSnapshotsEqual detects whether anything changed", () => {
    const mat = fakeMaterial();
    const a = readMaterialSnapshot(mat);
    expect(materialSnapshotsEqual(a, readMaterialSnapshot(mat))).toBe(true);
    applyMaterialProperty(mat, "roughness", 0.1);
    expect(materialSnapshotsEqual(a, readMaterialSnapshot(mat))).toBe(false);
  });
});
