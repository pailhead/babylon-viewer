import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import type { PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Scene } from "@babylonjs/core/scene";
// Side-effect: augments Scene with getBoundingBoxRenderer() and AbstractMesh with showBoundingBox.
import "@babylonjs/core/Rendering/boundingBoxRenderer";
import type { LogicalScene } from "./LogicalScene";

const SELECTION_COLOR = Color3.FromHexString("#ffff00");

/** Draws a wireframe bounding box around the selected meshes, on top of everything.
 *  Uses the scene's single BoundingBoxRenderer: flipping `mesh.showBoundingBox` adds a
 *  mesh to its render list, and front/back colours set the box colour. The renderer
 *  works on an InstancedMesh directly (it reads the mesh's world bounding box), so unlike
 *  an outline/highlight there's no per-instance clone to manage. */
export class SelectionManager {
  private readonly pickObserver: Observer<PointerInfo>;
  /** Selected element ids, in insertion order. */
  private selected: string[] = [];
  /** Meshes we flagged with showBoundingBox, keyed by id, so we clear exactly what we set. */
  private readonly boxed = new Map<string, AbstractMesh>();
  /** Set by the owner (Viewer); fired when the user taps in the viewport. `additive` = shift held. */
  onPick?: (id: string | null, additive: boolean) => void;

  constructor(
    private readonly scene: Scene,
    private readonly logical: LogicalScene,
  ) {
    const bbox = scene.getBoundingBoxRenderer();
    // Same front and back colour, with back lines on, draws the whole box in one colour
    // whether it's occluded or not — i.e. on top of everything. The renderer makes two
    // passes per box: back lines with depth func GREATER (the edges behind geometry) and
    // front lines with LESS (the edges in front); together they cover every edge.
    bbox.frontColor = SELECTION_COLOR;
    bbox.backColor = SELECTION_COLOR;
    bbox.showBackLines = true;
    this.pickObserver = scene.onPointerObservable.add((info) => {
      if (info.type !== PointerEventTypes.POINTERTAP) return;
      const pick = info.pickInfo;
      const mesh = pick?.hit ? pick.pickedMesh : null;
      const additive = !!(info.event as { shiftKey?: boolean }).shiftKey;
      this.onPick?.(mesh ? this.logical.idForMesh(mesh) : null, additive);
    });
  }

  get selectedIds(): string[] {
    // Copy: callers must not mutate our internal selection array.
    return [...this.selected];
  }

  /** Box exactly the meshes for `ids`, diffing against the current set. */
  setSelection(ids: string[]): void {
    for (const id of this.selected) {
      if (!ids.includes(id)) this.clearVisual(id);
    }
    for (const id of ids) {
      if (!this.boxed.has(id)) this.applyVisual(id);
    }
    this.selected = [...ids];
  }

  private applyVisual(id: string): void {
    const mesh = this.logical.meshForId(id);
    if (!mesh) return;
    mesh.showBoundingBox = true;
    this.boxed.set(id, mesh);
  }

  /** Drop the bounding box for `id` (skipping a mesh disposed while selected). */
  private clearVisual(id: string): void {
    const mesh = this.boxed.get(id);
    if (!mesh) return;
    if (!mesh.isDisposed()) mesh.showBoundingBox = false;
    this.boxed.delete(id);
  }

  dispose(): void {
    this.scene.onPointerObservable.remove(this.pickObserver);
    for (const id of [...this.selected]) this.clearVisual(id);
    this.selected = [];
  }
}
