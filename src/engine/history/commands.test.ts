import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Node } from "@babylonjs/core/node";
import { LogicalScene } from "../LogicalScene";
import { VisibilityCommand } from "./commands";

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
