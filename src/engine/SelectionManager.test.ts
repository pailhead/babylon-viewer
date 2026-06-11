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
  it("tracks a set of selected ids, boxes their meshes, resolves picks, and clears on dispose", () => {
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

    // Selecting a mesh boxes it; deselecting drops the box. Boxing is per-mesh, so the
    // diff leaves the still-selected mesh boxed and only toggles the ones that changed.
    sel.setSelection(["GID-A"]);
    expect(sel.selectedIds).toEqual(["GID-A"]);
    expect(a.showBoundingBox).toBe(true);

    sel.setSelection(["GID-A", "GID-B"]);
    expect(sel.selectedIds).toEqual(["GID-A", "GID-B"]);
    expect(a.showBoundingBox).toBe(true);
    expect(b.showBoundingBox).toBe(true);

    sel.setSelection(["GID-B"]);
    expect(sel.selectedIds).toEqual(["GID-B"]);
    expect(a.showBoundingBox).toBe(false);
    expect(b.showBoundingBox).toBe(true);

    sel.setSelection([]);
    expect(sel.selectedIds).toEqual([]);
    expect(b.showBoundingBox).toBe(false);

    // setSelection is forgiving of unknown ids (tracked, nothing to box).
    sel.setSelection(["does-not-exist"]);
    expect(sel.selectedIds).toEqual(["does-not-exist"]);

    // The pick→id resolution that the pointer observer relies on:
    expect(logical.idForMesh(a)).toBe("GID-A");

    sel.dispose();
    expect(sel.selectedIds).toEqual([]);
    engine.dispose();
  });

  it("boxes an InstancedMesh directly (no stand-in clone) and clears it on deselect", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const source = CreateBox("source", { size: 1 }, scene);
    tag(source, "GID-SRC");
    // glTF instancing / InstancingPass collapse identical geometry into InstancedMesh nodes,
    // which are AbstractMesh but NOT Mesh. The bounding-box renderer reads their world box,
    // so they're boxed exactly like any other mesh — no clone overlay needed.
    const instance = source.createInstance("inst");
    tag(instance, "GID-INST");
    const logical = LogicalScene.fromRoots([source, instance]);

    const sel = new SelectionManager(scene, logical);
    sel.setSelection(["GID-INST"]);
    expect(sel.selectedIds).toEqual(["GID-INST"]);
    expect(instance.showBoundingBox).toBe(true);
    // No throwaway clone is created for the instance.
    expect(scene.getMeshByName("inst__sel")).toBeNull();

    // Selecting away (to the source) drops the instance's box and boxes the source.
    sel.setSelection(["GID-SRC"]);
    expect(instance.showBoundingBox).toBe(false);
    expect(source.showBoundingBox).toBe(true);

    sel.dispose();
    expect(source.showBoundingBox).toBe(false);
    engine.dispose();
  });

  it("boxes multiple instances at once and clears each independently", () => {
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
    expect(i1.showBoundingBox).toBe(true);
    expect(i2.showBoundingBox).toBe(true);

    // Dropping one from the set keeps the other boxed.
    sel.setSelection(["GID-2"]);
    expect(i1.showBoundingBox).toBe(false);
    expect(i2.showBoundingBox).toBe(true);

    sel.dispose();
    expect(i2.showBoundingBox).toBe(false);
    engine.dispose();
  });
});
