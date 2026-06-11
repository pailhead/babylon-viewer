import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Node } from "@babylonjs/core/node";
import { loadModelIntoScene } from "./GltfLoader";
import { LogicalScene } from "./LogicalScene";

function tag(node: Node, globalId: string, ifcType: string, name: string): void {
  node.metadata = { gltf: { extras: { GlobalId: globalId, IfcType: ifcType, Name: name } } };
}

describe("LogicalScene", () => {
  it("flags meshes that have an editable PBR material", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    const slab = CreateBox("slab", { size: 1 }, scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
    tag(wall, "GID-WALL", "IfcWall", "Wall");
    tag(slab, "GID-SLAB", "IfcSlab", "Slab");
    wall.parent = storey;
    slab.parent = storey;
    wall.material = new PBRMaterial("concrete", scene);
    // slab is left without a material

    const logical = LogicalScene.fromRoots([storey]);

    expect(logical.tree.nodes["GID-WALL"].hasMaterial).toBe(true);
    expect(logical.tree.nodes["GID-SLAB"].hasMaterial).toBe(false);
    expect(logical.tree.nodes["GID-STOREY"].hasMaterial).toBe(false);

    engine.dispose();
  });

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

  it("renames a logical node and the underlying Babylon node", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
    tag(wall, "GID-WALL", "IfcWall", "Wall");
    wall.parent = storey;

    const logical = LogicalScene.fromRoots([storey]);

    expect(logical.renameNode("GID-WALL", "Renamed Wall")).toBe(true);
    expect(logical.tree.nodes["GID-WALL"].name).toBe("Renamed Wall");
    expect(wall.name).toBe("Renamed Wall");
    expect(logical.renameNode("missing", "Nope")).toBe(false);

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

  it("isolates selected descendants without changing hierarchy visibility", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    const opening = CreateBox("opening", { size: 1 }, scene);
    const slab = CreateBox("slab", { size: 1 }, scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
    tag(wall, "GID-WALL", "IfcWall", "Wall");
    tag(opening, "GID-OPENING", "IfcOpeningElement", "Opening");
    tag(slab, "GID-SLAB", "IfcSlab", "Slab");
    wall.parent = storey;
    opening.parent = wall;
    slab.parent = storey;

    const logical = LogicalScene.fromRoots([storey]);

    expect(logical.setIsolatedSubtrees(["GID-WALL"])).toEqual(["GID-WALL", "GID-OPENING"]);

    expect(logical.tree.nodes["GID-WALL"].visible).toBe(true);
    expect(logical.tree.nodes["GID-OPENING"].visible).toBe(true);
    expect(logical.tree.nodes["GID-SLAB"].visible).toBe(true);
    expect(wall.isVisible).toBe(true);
    expect(opening.isVisible).toBe(true);
    expect(slab.isVisible).toBe(false);

    logical.clearIsolation();

    expect(wall.isVisible).toBe(true);
    expect(opening.isVisible).toBe(true);
    expect(slab.isVisible).toBe(true);

    engine.dispose();
  });

  it("keeps hierarchy-hidden nodes hidden during and after isolation", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    const slab = CreateBox("slab", { size: 1 }, scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
    tag(wall, "GID-WALL", "IfcWall", "Wall");
    tag(slab, "GID-SLAB", "IfcSlab", "Slab");
    wall.parent = storey;
    slab.parent = storey;

    const logical = LogicalScene.fromRoots([storey]);
    logical.setSubtreeVisible("GID-SLAB", false);

    logical.setIsolatedSubtrees(["GID-STOREY"]);

    expect(wall.isEnabled()).toBe(true);
    expect(wall.isVisible).toBe(true);
    expect(slab.isEnabled()).toBe(false);
    expect(slab.isVisible).toBe(false);

    logical.clearIsolation();

    expect(wall.isEnabled()).toBe(true);
    expect(wall.isVisible).toBe(true);
    expect(slab.isEnabled()).toBe(false);
    expect(logical.tree.nodes["GID-SLAB"].visible).toBe(false);

    engine.dispose();
  });

  it("keeps selected children visible even when their parent mesh is not isolated", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const assembly = CreateBox("assembly", { size: 2 }, scene);
    const bolt = CreateBox("bolt", { size: 1 }, scene);
    tag(assembly, "GID-ASSEMBLY", "IfcElementAssembly", "Assembly");
    tag(bolt, "GID-BOLT", "IfcFastener", "Bolt");
    bolt.parent = assembly;

    const logical = LogicalScene.fromRoots([assembly]);

    logical.setIsolatedSubtrees(["GID-BOLT"]);

    expect(assembly.isEnabled()).toBe(true);
    expect(assembly.isVisible).toBe(false);
    expect(bolt.isEnabled()).toBe(true);
    expect(bolt.isVisible).toBe(true);

    logical.clearIsolation();

    expect(assembly.isVisible).toBe(true);
    expect(bolt.isVisible).toBe(true);

    engine.dispose();
  });

  it("detaches a subtree without disposing, then restores it at its original index", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wallA = CreateBox("wallA", { size: 1 }, scene);
    const wallB = CreateBox("wallB", { size: 1 }, scene);
    const opening = CreateBox("opening", { size: 1 }, scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
    tag(wallA, "GID-WALLA", "IfcWall", "WallA");
    tag(wallB, "GID-WALLB", "IfcWall", "WallB");
    tag(opening, "GID-OPENING", "IfcOpeningElement", "Opening");
    wallA.parent = storey;
    wallB.parent = storey;
    opening.parent = wallB;

    const logical = LogicalScene.fromRoots([storey]);

    const record = logical.detachSubtrees(["GID-WALLB"]);
    expect(record).not.toBeNull();
    // Removed from the tree...
    expect(logical.tree.nodes["GID-WALLB"]).toBeUndefined();
    expect(logical.tree.nodes["GID-OPENING"]).toBeUndefined();
    expect(logical.tree.nodes["GID-STOREY"].childIds).toEqual(["GID-WALLA"]);
    // ...but NOT disposed, and detached + hidden.
    expect(wallB.isDisposed()).toBe(false);
    expect(opening.isDisposed()).toBe(false);
    expect(wallB.isEnabled()).toBe(false);
    expect(wallB.parent).toBeNull();

    logical.restoreSubtrees(record!);
    // Back in the tree at the original child index (after WallA).
    expect(logical.tree.nodes["GID-STOREY"].childIds).toEqual(["GID-WALLA", "GID-WALLB"]);
    expect(logical.tree.nodes["GID-WALLB"]).toBeDefined();
    expect(logical.tree.nodes["GID-OPENING"].parentId).toBe("GID-WALLB");
    expect(wallB.parent).toBe(storey);
    expect(logical.meshForId("GID-WALLB")).toBe(wallB);
    expect(wallB.isEnabled()).toBe(true);

    engine.dispose();
  });

  it("disposes retained nodes only when disposeRemoved is called", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const wall = CreateBox("wall", { size: 1 }, scene);
    tag(storey, "GID-STOREY", "IfcBuildingStorey", "Storey");
    tag(wall, "GID-WALL", "IfcWall", "Wall");
    wall.parent = storey;

    const logical = LogicalScene.fromRoots([storey]);
    const record = logical.detachSubtrees(["GID-WALL"])!;
    expect(wall.isDisposed()).toBe(false);

    logical.disposeRemoved(record);
    expect(wall.isDisposed()).toBe(true);

    engine.dispose();
  });

  it("restores a detached root at its original root index", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const a = CreateBox("a", { size: 1 }, scene);
    const b = CreateBox("b", { size: 1 }, scene);
    const c = CreateBox("c", { size: 1 }, scene);
    tag(a, "GID-A", "IfcWall", "A");
    tag(b, "GID-B", "IfcWall", "B");
    tag(c, "GID-C", "IfcWall", "C");

    const logical = LogicalScene.fromRoots([a, b, c]);
    expect(logical.tree.rootIds).toEqual(["GID-A", "GID-B", "GID-C"]);

    const record = logical.detachSubtrees(["GID-B"])!;
    expect(logical.tree.rootIds).toEqual(["GID-A", "GID-C"]);

    logical.restoreSubtrees(record);
    expect(logical.tree.rootIds).toEqual(["GID-A", "GID-B", "GID-C"]);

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
