import { GizmoManager } from "@babylonjs/core/Gizmos/gizmoManager";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Node } from "@babylonjs/core/node";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { LogicalScene } from "./LogicalScene";
import { groupBoundingCenter } from "./gizmo/groupTransform";

type Mode = "translate" | "rotate" | "scale";

export interface GizmoHooks {
  /** Thaw a frozen mesh so gizmo edits track (Viewer.holdForEdit). */
  holdForEdit: (mesh: AbstractMesh) => void;
  /** Re-freeze a mesh after editing (Viewer.releaseAfterEdit). */
  releaseAfterEdit: (mesh: AbstractMesh) => void;
  /** Esc pressed — owner should clear the selection. */
  onClear: () => void;
  /** Fired when a gizmo drag finishes; receives the meshes that may have moved. */
  onEdit?: (meshes: AbstractMesh[]) => void;
  /** Fired when a gizmo drag begins; receives the meshes about to move. */
  onEditStart?: (meshes: AbstractMesh[]) => void;
}

/** Owns a Babylon GizmoManager plus a temporary pivot TransformNode. On each
 *  selection change it reparents the selected meshes under a pivot at their
 *  bounding-box center and attaches the gizmo there, so 1 or N objects transform
 *  through one code path. W/E/R switch translate/rotate/scale; Esc clears. */
export class GizmoController {
  private readonly manager: GizmoManager;
  private pivot: TransformNode | null = null;
  /** Meshes currently reparented under the pivot, with the parent to restore. */
  private attached: { mesh: AbstractMesh; parent: Node | null }[] = [];
  private mode: Mode = "translate";
  private readonly onKey: (e: KeyboardEvent) => void;
  private readonly observedDragGizmos = new WeakSet<object>();

  constructor(
    private readonly scene: Scene,
    private readonly logical: LogicalScene,
    private readonly hooks: GizmoHooks,
  ) {
    this.manager = new GizmoManager(scene);
    // We attach/detach explicitly per selection — don't let clicks auto-attach.
    this.manager.usePointerToAttachGizmos = false;
    this.applyMode();
    this.onKey = (e) => this.handleKey(e);
    // Guard for headless/test environments (vitest "node") where there's no DOM.
    if (typeof window !== "undefined") window.addEventListener("keydown", this.onKey);
  }

  /** Show the gizmo on the meshes for `ids` (empty → hide). */
  setSelection(ids: string[]): void {
    this.detach();
    const meshes = ids
      .map((id) => this.logical.meshForId(id))
      .filter((m): m is AbstractMesh => !!m);
    if (meshes.length === 0) return; // detach() above already cleared the gizmo
    // Thaw every mesh we're about to attach; detach() must release this same set
    // (it iterates this.attached) so no selected mesh is left permanently thawed.
    for (const mesh of meshes) {
      this.hooks.holdForEdit(mesh); // thaw before we read/refresh its world transform
      mesh.computeWorldMatrix(true);
    }
    const pivot = new TransformNode("gizmo-pivot", this.scene);
    pivot.position = groupBoundingCenter(meshes);
    for (const mesh of meshes) {
      this.attached.push({ mesh, parent: mesh.parent });
      mesh.setParent(pivot); // preserves each mesh's world transform
    }
    this.pivot = pivot;
    this.manager.attachToNode(pivot);
  }

  /** Restore reparented meshes and tear down the current pivot. */
  private detach(): void {
    for (const { mesh, parent } of this.attached) {
      // A mesh can be disposed while selected (e.g. model reload); skip it so we
      // don't setParent/refreeze a dead node and abort the rest of teardown.
      if (mesh.isDisposed()) continue;
      mesh.setParent(parent);
      this.hooks.releaseAfterEdit(mesh);
    }
    this.attached = [];
    this.manager.attachToNode(null);
    this.pivot?.dispose();
    this.pivot = null;
  }

  private applyMode(): void {
    this.manager.positionGizmoEnabled = this.mode === "translate";
    this.manager.rotationGizmoEnabled = this.mode === "rotate";
    this.manager.scaleGizmoEnabled = this.mode === "scale";
    // Add the XY/YZ/XZ plane-drag handles to the translate gizmo (off by default,
    // and reset whenever positionGizmoEnabled recreates the gizmo, so re-assert here).
    if (this.manager.gizmos.positionGizmo) {
      this.manager.gizmos.positionGizmo.planarGizmoEnabled = true;
    }
    this.observeDrags();
    // Re-assert attachment so the freshly enabled gizmo binds to the pivot.
    if (this.pivot) this.manager.attachToNode(this.pivot);
  }

  private observeDrags(): void {
    for (const gizmo of [
      this.manager.gizmos.positionGizmo,
      this.manager.gizmos.rotationGizmo,
      this.manager.gizmos.scaleGizmo,
    ]) {
      if (!gizmo || this.observedDragGizmos.has(gizmo)) continue;
      gizmo.onDragStartObservable.add(() => this.hooks.onEditStart?.(this.attachedMeshes()));
      gizmo.onDragEndObservable.add(() => this.hooks.onEdit?.(this.attachedMeshes()));
      this.observedDragGizmos.add(gizmo);
    }
  }

  /** Live, non-disposed meshes currently reparented under the pivot. */
  private attachedMeshes(): AbstractMesh[] {
    return this.attached.map((a) => a.mesh).filter((m) => !m.isDisposed());
  }

  private handleKey(e: KeyboardEvent): void {
    if (isTextInput(e.target)) return;
    switch (e.key.toLowerCase()) {
      case "w":
        this.mode = "translate";
        this.applyMode();
        break;
      case "e":
        this.mode = "rotate";
        this.applyMode();
        break;
      case "r":
        this.mode = "scale";
        this.applyMode();
        break;
      case "escape":
        this.hooks.onClear();
        break;
      default:
    }
  }

  dispose(): void {
    if (typeof window !== "undefined") window.removeEventListener("keydown", this.onKey);
    this.detach();
    this.manager.dispose();
  }
}

function isTextInput(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
}
