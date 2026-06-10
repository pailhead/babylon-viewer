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
  it("tracks a set of selected ids, resolves picks to ids, and clears on dispose", () => {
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
    expect(sel.selectedIds).toEqual([]);

    sel.setSelection(["GID-A"]);
    expect(sel.selectedIds).toEqual(["GID-A"]);

    sel.setSelection(["GID-A", "GID-B"]);
    expect(sel.selectedIds).toEqual(["GID-A", "GID-B"]);

    sel.setSelection(["GID-B"]);
    expect(sel.selectedIds).toEqual(["GID-B"]);

    sel.setSelection([]);
    expect(sel.selectedIds).toEqual([]);

    // setSelection is forgiving of unknown ids (tracked, nothing highlighted).
    sel.setSelection(["does-not-exist"]);
    expect(sel.selectedIds).toEqual(["does-not-exist"]);

    // The pick→id resolution that the pointer observer relies on:
    expect(logical.idForMesh(a)).toBe("GID-A");

    sel.dispose();
    expect(sel.selectedIds).toEqual([]);
    engine.dispose();
  });

  it("highlights an InstancedMesh via a stand-in clone, and disposes it on deselect", () => {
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
    expect(() => sel.setSelection(["GID-INST"])).not.toThrow();
    expect(sel.selectedIds).toEqual(["GID-INST"]);
    // The instance is highlighted via a throwaway clone pinned to its transform.
    const clone = scene.getMeshByName("inst__sel");
    expect(clone).not.toBeNull();
    expect(clone!.position.equals(instance.position)).toBe(true);

    // Selecting away (to the source) disposes the stand-in clone (no leak).
    sel.setSelection(["GID-SRC"]);
    expect(scene.getMeshByName("inst__sel")).toBeNull();

    sel.dispose();
    engine.dispose();
  });

  it("highlights multiple instances at once and clears each independently", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const source = CreateBox("source", { size: 1 }, scene);
    tag(source, "GID-SRC");
    const i1 = source.createInstance("inst1");
    const i2 = source.createInstance("inst2");
    tag(i1, "GID-1");
    tag(i2, "GID-2");
    const logical = LogicalScene.fromRoots([source, i1, i2]);

    const sel = new SelectionManager(scene, logical);
    sel.setSelection(["GID-1", "GID-2"]);
    expect(scene.getMeshByName("inst1__sel")).not.toBeNull();
    expect(scene.getMeshByName("inst2__sel")).not.toBeNull();

    // Dropping one from the set keeps the other's clone alive.
    sel.setSelection(["GID-2"]);
    expect(scene.getMeshByName("inst1__sel")).toBeNull();
    expect(scene.getMeshByName("inst2__sel")).not.toBeNull();

    sel.dispose();
    expect(scene.getMeshByName("inst2__sel")).toBeNull();
    engine.dispose();
  });
});
