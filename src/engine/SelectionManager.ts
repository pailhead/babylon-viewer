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

export class SelectionManager {
  private readonly highlight: HighlightLayer;
  private readonly pickObserver: Observer<PointerInfo>;
  private currentId: string | null = null;
  /** Self-lit yellow wireframe material, swapped onto a selected wireframe mesh. Lazy. */
  private wireMaterial: StandardMaterial | null = null;
  /** The mesh currently wearing `wireMaterial`, and the material to put back. */
  private swappedMesh: Mesh | null = null;
  private swappedOriginal: Material | null = null;
  /** Throwaway Mesh standing in for a selected InstancedMesh (see `resolveTarget`). */
  private instanceClone: Mesh | null = null;
  /** Set by the owner (Viewer); fired when the user taps in the viewport. */
  onPick?: (id: string | null) => void;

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
      this.onPick?.(mesh ? this.logical.idForMesh(mesh) : null);
    });
  }

  get selectedId(): string | null {
    return this.currentId;
  }

  /** Highlight the mesh for `id` (or clear when null / unresolved). Idempotent. */
  selectById(id: string | null): void {
    if (id === this.currentId) return;
    const prev = this.currentId ? this.logical.meshForId(this.currentId) : undefined;
    if (prev) this.clearVisual(prev);
    this.currentId = id;
    const next = id ? this.logical.meshForId(id) : undefined;
    if (next) this.applyVisual(next);
  }

  /** Re-apply the current selection's visual — call after a wireframe toggle, which
   *  switches a selected mesh between the edge outline and the yellow wireframe paint. */
  refresh(): void {
    const mesh = this.currentId ? this.logical.meshForId(this.currentId) : undefined;
    if (!mesh) return;
    this.clearVisual(mesh);
    this.applyVisual(mesh);
  }

  /** The real Mesh a selection acts on. An InstancedMesh shares its source's geometry and
   *  can't be fed to HighlightLayer or take its own material, so we stand in a throwaway clone
   *  pinned to the instance's world transform and highlight that exactly like any other mesh. */
  private resolveTarget(mesh: AbstractMesh): Mesh | null {
    if (mesh instanceof Mesh) return mesh;
    if (!(mesh instanceof InstancedMesh)) return null;
    const clone = mesh.sourceMesh.clone(`${mesh.name}__sel`, null, true);
    if (!clone) return null;
    clone.parent = null;
    clone.isPickable = false; // picks should hit the real instance, not this overlay
    clone.rotationQuaternion ??= new Quaternion();
    clone.unfreezeWorldMatrix();
    mesh.computeWorldMatrix(true).decompose(clone.scaling, clone.rotationQuaternion, clone.position);
    this.instanceClone = clone;
    return clone;
  }

  /** Wireframe Mesh → paint its lines yellow (the outline layer has no faces to grab).
   *  Solid Mesh → draw the edge outline. */
  private applyVisual(mesh: AbstractMesh): void {
    const target = this.resolveTarget(mesh);
    if (!target) return;
    if (target.material?.wireframe) {
      this.swappedMesh = target;
      this.swappedOriginal = target.material;
      target.material = this.wireframeMaterial();
    } else {
      this.highlight.addMesh(target, HIGHLIGHT);
    }
  }

  /** Undo whatever applyVisual did: drop the outline, restore a swapped material, and
   *  dispose the instance stand-in clone if one was created. */
  private clearVisual(mesh: AbstractMesh): void {
    const target = mesh instanceof Mesh ? mesh : this.instanceClone;
    if (!target) return;
    this.highlight.removeMesh(target);
    if (this.swappedMesh === target) {
      target.material = this.swappedOriginal;
      this.swappedMesh = null;
      this.swappedOriginal = null;
    }
    if (target === this.instanceClone) {
      this.instanceClone.dispose();
      this.instanceClone = null;
    }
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
    if (this.swappedMesh) this.swappedMesh.material = this.swappedOriginal;
    this.instanceClone?.dispose();
    this.instanceClone = null;
    this.wireMaterial?.dispose();
    this.highlight.dispose();
    this.currentId = null;
  }
}
