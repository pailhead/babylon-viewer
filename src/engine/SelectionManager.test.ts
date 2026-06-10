import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import "@babylonjs/core/Meshes/instancedMesh"; // side-effect: registers Mesh.createInstance
import type { Node } from "@babylonjs/core/node";
import { LogicalScene } from "./LogicalScene";
import { SelectionManager } from "./SelectionManager";

function tag(node: Node, globalId: string): void {
  node.metadata = { gltf: { extras: { GlobalId: globalId, IfcType: "IfcWall", Name: globalId } } };
}

describe("SelectionManager", () => {
  it("tracks the selected id, resolves picks to ids, and clears on dispose", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const a = CreateBox("a", { size: 1 }, scene);
    const b = CreateBox("b", { size: 1 }, scene);
    tag(a, "GID-A");
    tag(b, "GID-B");
    a.parent = storey;
    b.parent = storey;
    const logical = LogicalScene.fromRoots([storey]);

    const sel = new SelectionManager(scene, logical);
    expect(sel.selectedId).toBeNull();

    sel.selectById("GID-A");
    expect(sel.selectedId).toBe("GID-A");

    sel.selectById("GID-B");
    expect(sel.selectedId).toBe("GID-B");

    sel.selectById(null);
    expect(sel.selectedId).toBeNull();

    // selectById is forgiving of unknown ids (clears to that id, no mesh highlighted)
    sel.selectById("does-not-exist");
    expect(sel.selectedId).toBe("does-not-exist");

    // The pick→id resolution that the pointer observer relies on:
    expect(logical.idForMesh(a)).toBe("GID-A");

    sel.dispose();
    expect(sel.selectedId).toBeNull();
    engine.dispose();
  });

  it("selects an InstancedMesh element without crashing (HighlightLayer needs a real Mesh)", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const source = CreateBox("source", { size: 1 }, scene);
    tag(source, "GID-SRC");
    // glTF instancing / InstancingPass collapse identical geometry into InstancedMesh nodes,
    // which are AbstractMesh but NOT Mesh — they lack onBeforeBindObservable.
    const instance = source.createInstance("inst");
    tag(instance, "GID-INST");
    const logical = LogicalScene.fromRoots([source, instance]);

    const sel = new SelectionManager(scene, logical);
    expect(() => sel.selectById("GID-INST")).not.toThrow();
    expect(sel.selectedId).toBe("GID-INST");
    // The instance is highlighted via a throwaway clone pinned to its transform.
    const clone = scene.getMeshByName("inst__sel");
    expect(clone).not.toBeNull();
    expect(clone!.position.equals(instance.position)).toBe(true);

    // Selecting away disposes the stand-in clone (no leak).
    sel.selectById("GID-SRC");
    expect(scene.getMeshByName("inst__sel")).toBeNull();

    sel.dispose();
    engine.dispose();
  });
});
