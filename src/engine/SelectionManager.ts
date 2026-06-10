import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import type { PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Material } from "@babylonjs/core/Materials/material";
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
    if (prev) this.clearVisual(prev as Mesh);
    this.currentId = id;
    const next = id ? this.logical.meshForId(id) : undefined;
    if (next) this.applyVisual(next as Mesh);
  }

  /** Re-apply the current selection's visual — call after a wireframe toggle, which
   *  switches a selected mesh between the edge outline and the yellow wireframe paint. */
  refresh(): void {
    const mesh = this.currentId ? this.logical.meshForId(this.currentId) : undefined;
    if (!mesh) return;
    this.clearVisual(mesh as Mesh);
    this.applyVisual(mesh as Mesh);
  }

  /** Wireframe mesh → paint its lines yellow (the outline layer has no faces to grab).
   *  Solid mesh → draw the edge outline. */
  private applyVisual(mesh: Mesh): void {
    if (mesh.material?.wireframe) {
      this.swappedMesh = mesh;
      this.swappedOriginal = mesh.material;
      mesh.material = this.wireframeMaterial();
    } else {
      this.highlight.addMesh(mesh, HIGHLIGHT);
    }
  }

  /** Undo whatever applyVisual did to `mesh`: drop the outline and/or restore its material. */
  private clearVisual(mesh: Mesh): void {
    this.highlight.removeMesh(mesh);
    if (this.swappedMesh === mesh) {
      mesh.material = this.swappedOriginal;
      this.swappedMesh = null;
      this.swappedOriginal = null;
    }
  }

  private wireframeMaterial(): StandardMaterial {
    if (!this.wireMaterial) {
      const mat = new StandardMaterial("selection-wire", this.scene);
      mat.emissiveColor = HIGHLIGHT;
      mat.disableLighting = true;
      this.wireMaterial = mat;
    }
    // The global wireframe toggle flips `wireframe` on every scene material, so re-assert it here.
    this.wireMaterial.wireframe = true;
    return this.wireMaterial;
  }

  dispose(): void {
    this.scene.onPointerObservable.remove(this.pickObserver);
    if (this.swappedMesh) this.swappedMesh.material = this.swappedOriginal;
    this.wireMaterial?.dispose();
    this.highlight.dispose();
    this.currentId = null;
  }
}
