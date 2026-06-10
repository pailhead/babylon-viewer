import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import type { PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import type { Observer } from "@babylonjs/core/Misc/observable";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Material } from "@babylonjs/core/Materials/material";
import { Constants } from "@babylonjs/core/Engines/constants";
// Side-effect: registers the scene component HighlightLayer depends on.
import "@babylonjs/core/Layers/effectLayerSceneComponent";
import { HighlightLayer } from "@babylonjs/core/Layers/highlightLayer";
import type { LogicalScene } from "./LogicalScene";

const HIGHLIGHT = Color3.FromHexString("#ffff00");

/** One highlighted element's bookkeeping, so multiple can be cleared independently. */
interface HighlightRecord {
  /** The real Mesh we acted on: the element's own mesh, or a stand-in clone for an instance. */
  target: Mesh;
  /** Original material, if we swapped in the wireframe paint (else null). */
  swappedOriginal: Material | null;
  /** Throwaway clone created for an InstancedMesh, to dispose on clear (else null). */
  clone: Mesh | null;
}

export class SelectionManager {
  private readonly highlight: HighlightLayer;
  private readonly pickObserver: Observer<PointerInfo>;
  /** Selected element ids, in insertion order. */
  private selected: string[] = [];
  /** Per-selected-id highlight bookkeeping (keyed by id). */
  private readonly highlighted = new Map<string, HighlightRecord>();
  /** Self-lit yellow wireframe material, swapped onto selected wireframe meshes. Lazy, shared. */
  private wireMaterial: StandardMaterial | null = null;
  /** Set by the owner (Viewer); fired when the user taps in the viewport. `additive` = shift held. */
  onPick?: (id: string | null, additive: boolean) => void;

  constructor(
    private readonly scene: Scene,
    private readonly logical: LogicalScene,
  ) {
    this.highlight = new HighlightLayer("selection", scene, {
      // Render a crisp edge stroke instead of a soft radial glow.
      isStroke: true,
      // Full-res mask so a thin stroke stays crisp instead of upscaled-blurry.
      mainTextureRatio: 1,
      blurHorizontalSize: 0.4,
      blurVerticalSize: 0.4,
    });
    // Outline only — no glow bleeding across the mesh interior.
    this.highlight.innerGlow = false;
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

  /** Highlight exactly the meshes for `ids`, diffing against the current set. */
  setSelection(ids: string[]): void {
    for (const id of this.selected) {
      if (!ids.includes(id)) this.clearVisual(id);
    }
    for (const id of ids) {
      if (!this.highlighted.has(id)) this.applyVisual(id);
    }
    this.selected = [...ids];
  }

  /** Re-apply the current selection's visuals — call after a wireframe toggle, which
   *  switches selected meshes between the edge outline and the yellow wireframe paint. */
  refresh(): void {
    const ids = [...this.selected];
    for (const id of ids) this.clearVisual(id);
    for (const id of ids) this.applyVisual(id);
  }

  /** The real Mesh a selection acts on. An InstancedMesh shares its source's geometry and
   *  can't be fed to HighlightLayer or take its own material, so we stand in a throwaway clone
   *  pinned to the instance's world transform and highlight that exactly like any other mesh. */
  private resolveTarget(mesh: AbstractMesh): { target: Mesh; clone: Mesh | null } | null {
    if (mesh instanceof Mesh) return { target: mesh, clone: null };
    if (!(mesh instanceof InstancedMesh)) return null;
    const clone = mesh.sourceMesh.clone(`${mesh.name}__sel`, null, true);
    if (!clone) return null;
    clone.parent = null;
    clone.isPickable = false; // picks should hit the real instance, not this overlay
    clone.rotationQuaternion ??= new Quaternion();
    clone.unfreezeWorldMatrix();
    mesh.computeWorldMatrix(true).decompose(clone.scaling, clone.rotationQuaternion, clone.position);
    return { target: clone, clone };
  }

  /** Wireframe Mesh → paint its lines yellow (the outline layer has no faces to grab).
   *  Solid Mesh → draw the edge outline. */
  private applyVisual(id: string): void {
    const mesh = this.logical.meshForId(id);
    if (!mesh) return;
    const resolved = this.resolveTarget(mesh);
    if (!resolved) return;
    const { target, clone } = resolved;
    let swappedOriginal: Material | null = null;
    if (target.material?.wireframe) {
      swappedOriginal = target.material;
      target.material = this.wireframeMaterial();
    } else {
      this.highlight.addMesh(target, HIGHLIGHT);
    }
    this.highlighted.set(id, { target, swappedOriginal, clone });
  }

  /** Undo whatever applyVisual did for `id`: drop the outline, restore a swapped material,
   *  and dispose the instance stand-in clone if one was created. */
  private clearVisual(id: string): void {
    const rec = this.highlighted.get(id);
    if (!rec) return;
    this.highlight.removeMesh(rec.target);
    if (rec.swappedOriginal) rec.target.material = rec.swappedOriginal;
    rec.clone?.dispose();
    this.highlighted.delete(id);
  }

  private wireframeMaterial(): StandardMaterial {
    if (!this.wireMaterial) {
      const mat = new StandardMaterial("selection-wire", this.scene);
      mat.emissiveColor = HIGHLIGHT;
      mat.disableLighting = true;
      // Draw the selection lines over everything, ignoring occlusion — matches the
      // HighlightLayer outline used for solid meshes, which composites on top as a
      // post-process. ALWAYS makes the depth test always pass; disableDepthWrite
      // keeps the lines from polluting the depth buffer for later draws.
      mat.depthFunction = Constants.ALWAYS;
      mat.disableDepthWrite = true;
      this.wireMaterial = mat;
    }
    // This selection-only material should always render as lines when it is used.
    this.wireMaterial.wireframe = true;
    return this.wireMaterial;
  }

  dispose(): void {
    this.scene.onPointerObservable.remove(this.pickObserver);
    for (const id of [...this.selected]) this.clearVisual(id);
    this.wireMaterial?.dispose();
    this.highlight.dispose();
    this.selected = [];
  }
}
