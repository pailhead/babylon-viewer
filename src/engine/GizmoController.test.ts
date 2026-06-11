import { describe, it, expect, vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Node } from "@babylonjs/core/node";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { LogicalScene } from "./LogicalScene";
import { GizmoController } from "./GizmoController";

function tag(node: Node, globalId: string): void {
  node.metadata = { gltf: { extras: { GlobalId: globalId, IfcType: "IfcWall", Name: globalId } } };
}

describe("GizmoController", () => {
  it("parents selected meshes under a pivot at their center, and restores on clear", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const a = CreateBox("a", { size: 1 }, scene);
    const b = CreateBox("b", { size: 1 }, scene);
    a.position.set(0, 0, 0);
    b.position.set(4, 0, 0);
    tag(a, "GID-A");
    tag(b, "GID-B");
    a.parent = storey;
    b.parent = storey;
    a.computeWorldMatrix(true);
    b.computeWorldMatrix(true);
    const logical = LogicalScene.fromRoots([storey]);

    const held: AbstractMesh[] = [];
    const released: AbstractMesh[] = [];
    const gc = new GizmoController(scene, logical, {
      holdForEdit: (m) => held.push(m),
      releaseAfterEdit: (m) => released.push(m),
      onClear: () => {},
    });

    gc.setSelection(["GID-A", "GID-B"]);
    // Both meshes now share one pivot parent, positioned at their midpoint.
    expect(a.parent).not.toBe(storey);
    expect(a.parent).toBe(b.parent);
    const pivot = a.parent as TransformNode;
    expect(pivot.position.x).toBeCloseTo(2);
    expect(held).toHaveLength(2);

    gc.setSelection([]);
    // Parents restored to the original storey; meshes released.
    expect(a.parent).toBe(storey);
    expect(b.parent).toBe(storey);
    expect(released).toHaveLength(2);

    gc.dispose();
    engine.dispose();
  });

  it("ignores an unknown id and detaches when nothing resolves", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const a = CreateBox("a", { size: 1 }, scene);
    tag(a, "GID-A");
    const logical = LogicalScene.fromRoots([a]);
    const gc = new GizmoController(scene, logical, {
      holdForEdit: () => {},
      releaseAfterEdit: () => {},
      onClear: () => {},
    });

    gc.setSelection(["does-not-exist"]);
    expect(a.parent).toBeNull(); // untouched

    gc.dispose();
    engine.dispose();
  });

  it("on re-selection, restores dropped meshes and rebuilds the pivot for the rest", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const storey = new TransformNode("storey", scene);
    const a = CreateBox("a", { size: 1 }, scene);
    const b = CreateBox("b", { size: 1 }, scene);
    const c = CreateBox("c", { size: 1 }, scene);
    a.position.set(0, 0, 0);
    b.position.set(4, 0, 0);
    c.position.set(8, 0, 0);
    tag(a, "GID-A");
    tag(b, "GID-B");
    tag(c, "GID-C");
    a.parent = storey;
    b.parent = storey;
    c.parent = storey;
    a.computeWorldMatrix(true);
    b.computeWorldMatrix(true);
    c.computeWorldMatrix(true);
    const logical = LogicalScene.fromRoots([storey]);

    const gc = new GizmoController(scene, logical, {
      holdForEdit: () => {},
      releaseAfterEdit: () => {},
      onClear: () => {},
    });

    gc.setSelection(["GID-A", "GID-B"]);
    const firstPivot = a.parent as TransformNode;

    gc.setSelection(["GID-B", "GID-C"]);
    // A dropped out → restored to storey. B and C share a NEW pivot at their midpoint (x=6).
    expect(a.parent).toBe(storey);
    expect(b.parent).toBe(c.parent);
    expect(b.parent).not.toBe(storey);
    expect(b.parent).not.toBe(firstPivot);
    const secondPivot = b.parent as TransformNode;
    expect(secondPivot.position.x).toBeCloseTo(6);

    gc.dispose();
    engine.dispose();
  });

  it("reports an edit when the active gizmo drag ends", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const a = CreateBox("a", { size: 1 }, scene);
    tag(a, "GID-A");
    const logical = LogicalScene.fromRoots([a]);
    const onEdit = vi.fn();
    const gc = new GizmoController(scene, logical, {
      holdForEdit: () => {},
      releaseAfterEdit: () => {},
      onClear: () => {},
      onEdit,
    } as any);

    gc.setSelection(["GID-A"]);
    (gc as any).manager.gizmos.positionGizmo.onDragEndObservable.notifyObservers({});

    expect(onEdit).toHaveBeenCalledOnce();

    gc.dispose();
    engine.dispose();
  });

  it("reports the attached meshes on drag start and drag end", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const a = CreateBox("a", { size: 1 }, scene);
    tag(a, "GID-A");
    const logical = LogicalScene.fromRoots([a]);

    const starts: AbstractMesh[][] = [];
    const ends: AbstractMesh[][] = [];
    const gc = new GizmoController(scene, logical, {
      holdForEdit: () => {},
      releaseAfterEdit: () => {},
      onClear: () => {},
      onEditStart: (meshes) => starts.push(meshes),
      onEdit: (meshes) => ends.push(meshes),
    } as any);

    gc.setSelection(["GID-A"]);
    (gc as any).manager.gizmos.positionGizmo.onDragStartObservable.notifyObservers({});
    (gc as any).manager.gizmos.positionGizmo.onDragEndObservable.notifyObservers({});

    expect(starts[0]).toContain(a);
    expect(ends[0]).toContain(a);

    gc.dispose();
    engine.dispose();
  });
});
