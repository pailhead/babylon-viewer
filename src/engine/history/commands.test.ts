import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Node } from "@babylonjs/core/node";
import { LogicalScene } from "../LogicalScene";
import { VisibilityCommand, DeleteCommand, TransformCommand, readWorldTransform, isMeaningfulTransform } from "./commands";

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
