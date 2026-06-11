import { Vector3, Quaternion } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { LogicalScene, RemovedRecord } from "../LogicalScene";
import type { Command } from "./History";
import { applyMaterialProperty, readMaterialState } from "../materialEditing";
import type { EditableMaterial, MaterialState } from "../materialEditing";

/** Show/hide a hierarchy subtree. Wraps LogicalScene.setSubtreeVisible. */
export class VisibilityCommand implements Command {
  readonly label: string;
  readonly affectedIds: string[];

  constructor(
    private readonly logical: LogicalScene,
    private readonly id: string,
    private readonly visible: boolean,
    label: string,
  ) {
    this.label = label;
    this.affectedIds = [id];
  }

  redo(): void {
    this.logical.setSubtreeVisible(this.id, this.visible);
  }

  undo(): void {
    this.logical.setSubtreeVisible(this.id, !this.visible);
  }
}

/** Soft-delete a set of subtrees. redo detaches+retains; undo restores; dispose
 *  (eviction only) performs the real Babylon dispose. */
export class DeleteCommand implements Command {
  private record: RemovedRecord | null = null;

  constructor(
    private readonly logical: LogicalScene,
    private readonly ids: string[],
    readonly label: string,
  ) {}

  redo(): void {
    this.record = this.logical.detachSubtrees(this.ids);
  }

  undo(): void {
    if (this.record) this.logical.restoreSubtrees(this.record);
  }

  dispose(): void {
    if (this.record) this.logical.disposeRemoved(this.record);
  }

  /** Top-level ids the user asked to delete, for re-selection on undo. */
  get affectedIds(): string[] {
    return this.ids;
  }
}

export interface TransformState {
  position: Vector3;
  rotationQuaternion: Quaternion;
  scaling: Vector3;
}

export interface TransformEntry {
  mesh: AbstractMesh;
  before: TransformState;
  after: TransformState;
}

type FreezeHook = (mesh: AbstractMesh) => void;

/** Decompose a mesh's current WORLD matrix into position/quaternion/scaling. */
export function readWorldTransform(mesh: AbstractMesh): TransformState {
  mesh.computeWorldMatrix(true);
  const position = new Vector3();
  const rotationQuaternion = new Quaternion();
  const scaling = new Vector3();
  mesh.getWorldMatrix().decompose(scaling, rotationQuaternion, position);
  return { position, rotationQuaternion, scaling };
}

/** Set a mesh's WORLD transform, re-baking under its current parent. Thaws and
 *  re-freezes around the write so static-frozen meshes accept it. */
function applyWorldTransform(mesh: AbstractMesh, state: TransformState, hold: FreezeHook, release: FreezeHook): void {
  hold(mesh);
  const parent = mesh.parent;
  mesh.setParent(null);
  mesh.position.copyFrom(state.position);
  mesh.rotationQuaternion = state.rotationQuaternion.clone();
  mesh.scaling.copyFrom(state.scaling);
  mesh.setParent(parent);
  release(mesh);
}

/** True when any entry's before/after differ beyond epsilon. */
export function isMeaningfulTransform(entries: TransformEntry[], epsilon = 1e-5): boolean {
  return entries.some(
    (e) =>
      !e.before.position.equalsWithEpsilon(e.after.position, epsilon) ||
      !e.before.rotationQuaternion.equalsWithEpsilon(e.after.rotationQuaternion, epsilon) ||
      !e.before.scaling.equalsWithEpsilon(e.after.scaling, epsilon),
  );
}

/** Restore/re-apply a finished gizmo drag across one or more meshes. */
export class TransformCommand implements Command {
  constructor(
    private readonly entries: TransformEntry[],
    private readonly hold: FreezeHook,
    private readonly release: FreezeHook,
    readonly label: string,
    readonly affectedIds: string[],
  ) {}

  redo(): void {
    for (const entry of this.entries) applyWorldTransform(entry.mesh, entry.after, this.hold, this.release);
  }

  undo(): void {
    for (const entry of this.entries) applyWorldTransform(entry.mesh, entry.before, this.hold, this.release);
  }
}

export type MaterialSnapshot = Pick<MaterialState, "baseColor" | "metallic" | "roughness" | "emissive" | "alpha">;

/** Read the five editable PBR value props into a plain snapshot. */
export function readMaterialSnapshot(material: EditableMaterial): MaterialSnapshot {
  const s = readMaterialState(material, 0);
  return { baseColor: s.baseColor, metallic: s.metallic, roughness: s.roughness, emissive: s.emissive, alpha: s.alpha };
}

function applyMaterialSnapshot(material: EditableMaterial, snap: MaterialSnapshot): void {
  applyMaterialProperty(material, "baseColor", snap.baseColor);
  applyMaterialProperty(material, "emissive", snap.emissive);
  applyMaterialProperty(material, "metallic", snap.metallic);
  applyMaterialProperty(material, "roughness", snap.roughness);
  applyMaterialProperty(material, "alpha", snap.alpha);
}

export function materialSnapshotsEqual(a: MaterialSnapshot, b: MaterialSnapshot): boolean {
  return (
    a.baseColor === b.baseColor &&
    a.metallic === b.metallic &&
    a.roughness === b.roughness &&
    a.emissive === b.emissive &&
    a.alpha === b.alpha
  );
}

/** Restore/re-apply one popover-session's worth of edits to a shared PBR material.
 *  Operates on the Babylon-free EditableMaterial type, so it is unit-testable. */
export class MaterialCommand implements Command {
  constructor(
    private readonly material: EditableMaterial,
    private readonly before: MaterialSnapshot,
    private readonly after: MaterialSnapshot,
    readonly affectedIds: string[],
    readonly label: string,
  ) {}

  redo(): void {
    applyMaterialSnapshot(this.material, this.after);
  }

  undo(): void {
    applyMaterialSnapshot(this.material, this.before);
  }
}
