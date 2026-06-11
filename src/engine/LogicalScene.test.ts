import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Node } from "@babylonjs/core/node";
import { loadModelIntoScene } from "./GltfLoader";
import { LogicalScene } from "./LogicalScene";

function tag(node: Node, globalId: string, ifcType: string, name: string): void {
  node.metadata = { gltf: { extras: { GlobalId: globalId, IfcType: ifcType, Name: name } } };
}

describe("LogicalScene", () => {
  it("builds a tree with parent/child structure and IFC fields from extras", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Erdgeschoss");
    const wall = CreateBox("wall", { size: 1 }, scene);
    tag(wall, "GID-WALL", "IfcWall", "Wand-1");
    wall.parent = storey;

    const logical = LogicalScene.fromRoots([storey]);
    const { tree } = logical;

    expect(tree.rootIds).toEqual(["GID-STOREY"]);
    const root = tree.nodes["GID-STOREY"];
    expect(root.name).toBe("Erdgeschoss");
    expect(root.ifcType).toBe("IfcBuildingStorey");
    expect(root.parentId).toBeNull();
    expect(root.childIds).toEqual(["GID-WALL"]);
    expect(root.selectable).toBe(false); // transform node — no geometry

    const child = tree.nodes["GID-WALL"];
    expect(child.parentId).toBe("GID-STOREY");
    expect(child.selectable).toBe(true); // mesh with geometry
    expect(child.visible).toBe(true);

    expect(logical.meshForId("GID-WALL")).toBe(wall);
    expect(logical.idForMesh(wall)).toBe("GID-WALL");
    expect(logical.meshForId("GID-STOREY")).toBeUndefined(); // not a selectable mesh

    engine.dispose();
  });

  it("collects descendants and hides every node in a subtree", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    const opening = CreateBox("opening", { size: 1 }, scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
    tag(wall, "GID-WALL", "IfcWall", "Wall");
    tag(opening, "GID-OPENING", "IfcOpeningElement", "Opening");
    wall.parent = storey;
    opening.parent = wall;

    const logical = LogicalScene.fromRoots([storey]);

    expect(logical.descendantIds("GID-STOREY")).toEqual(["GID-STOREY", "GID-WALL", "GID-OPENING"]);

    const hidden = logical.hideSubtree("GID-STOREY");

    expect(hidden).toEqual(["GID-STOREY", "GID-WALL", "GID-OPENING"]);
    expect(logical.tree.nodes["GID-STOREY"].visible).toBe(false);
    expect(logical.tree.nodes["GID-WALL"].visible).toBe(false);
    expect(logical.tree.nodes["GID-OPENING"].visible).toBe(false);
    expect(storey.isEnabled()).toBe(false);
    expect(wall.isEnabled()).toBe(false);
    expect(opening.isEnabled()).toBe(false);

    engine.dispose();
  });

  it("restores visibility for every node in a hidden subtree", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    const opening = CreateBox("opening", { size: 1 }, scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
    tag(wall, "GID-WALL", "IfcWall", "Wall");
    tag(opening, "GID-OPENING", "IfcOpeningElement", "Opening");
    wall.parent = storey;
    opening.parent = wall;

    const logical = LogicalScene.fromRoots([storey]);
    logical.hideSubtree("GID-STOREY");

    const shown = logical.setSubtreeVisible("GID-STOREY", true);

    expect(shown).toEqual(["GID-STOREY", "GID-WALL", "GID-OPENING"]);
    expect(logical.tree.nodes["GID-STOREY"].visible).toBe(true);
    expect(logical.tree.nodes["GID-WALL"].visible).toBe(true);
    expect(logical.tree.nodes["GID-OPENING"].visible).toBe(true);
    expect(storey.isEnabled()).toBe(true);
    expect(wall.isEnabled()).toBe(true);
    expect(opening.isEnabled()).toBe(true);

    engine.dispose();
  });

  it("deletes a subtree and prunes parent/root references", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    const opening = CreateBox("opening", { size: 1 }, scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
    tag(wall, "GID-WALL", "IfcWall", "Wall");
    tag(opening, "GID-OPENING", "IfcOpeningElement", "Opening");
    wall.parent = storey;
    opening.parent = wall;

    const logical = LogicalScene.fromRoots([storey]);

    const deleted = logical.deleteSubtrees(["GID-WALL"]);

    expect(deleted).toEqual(["GID-WALL", "GID-OPENING"]);
    expect(logical.tree.rootIds).toEqual(["GID-STOREY"]);
    expect(logical.tree.nodes["GID-STOREY"].childIds).toEqual([]);
    expect(logical.tree.nodes["GID-WALL"]).toBeUndefined();
    expect(logical.tree.nodes["GID-OPENING"]).toBeUndefined();
    expect(wall.isDisposed()).toBe(true);
    expect(opening.isDisposed()).toBe(true);

    engine.dispose();
  });

  it("falls back to node-<uniqueId> and node.name when extras are absent", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const box = CreateBox("plain", { size: 1 }, scene);

    const logical = LogicalScene.fromRoots([box]);
    const id = `node-${box.uniqueId}`;
    expect(logical.tree.rootIds).toEqual([id]);
    expect(logical.tree.nodes[id].name).toBe("plain");
    expect(logical.tree.nodes[id].ifcType).toBeUndefined();
    expect(logical.idForMesh(box)).toBe(id);

    engine.dispose();
  });

  it("builds from a real IFC glb, skipping the synthetic __root__ wrapper", async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const glb = readFileSync("assets/bim/fzk-haus.glb");
    const url = "data:model/gltf-binary;base64," + glb.toString("base64");
    const container = await loadModelIntoScene(scene, url, { pluginExtension: ".glb" });

    const logical = LogicalScene.fromContainer(container);
    // The real top-level node is IfcProject, not "__root__".
    expect(logical.tree.rootIds.length).toBe(1);
    const rootId = logical.tree.rootIds[0];
    expect(logical.tree.nodes[rootId].ifcType).toBe("IfcProject");

    const wall = scene.meshes.find((m) => m.name.startsWith("IfcWallStandardCase"))!;
    const id = logical.idForMesh(wall);
    expect(id).not.toBeNull();
    expect(logical.meshForId(id!)).toBe(wall);

    engine.dispose();
  });
});
