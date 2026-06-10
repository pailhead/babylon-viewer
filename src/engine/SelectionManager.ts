import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import type { PointerInfo } from "@babylonjs/core/Events/pointerEvents";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
// Side-effect: registers the scene component HighlightLayer depends on.
import "@babylonjs/core/Layers/effectLayerSceneComponent";
import { HighlightLayer } from "@babylonjs/core/Layers/highlightLayer";
import type { LogicalScene } from "./LogicalScene";

const HIGHLIGHT = Color3.FromHexString("#ffb000");

export class SelectionManager {
  private readonly highlight: HighlightLayer;
  private readonly pickObserver: Observer<PointerInfo>;
  private currentId: string | null = null;
  /** Set by the owner (Viewer); fired when the user taps in the viewport. */
  onPick?: (id: string | null) => void;

  constructor(
    private readonly scene: Scene,
    private readonly logical: LogicalScene,
  ) {
    this.highlight = new HighlightLayer("selection", scene, {
      // Render a crisp edge stroke instead of a soft radial glow.
      isStroke: true,
      blurHorizontalSize: 0.5,
      blurVerticalSize: 0.5,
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
    if (prev) this.highlight.removeMesh(prev as Mesh);
    this.currentId = id;
    const next = id ? this.logical.meshForId(id) : undefined;
    if (next) this.highlight.addMesh(next as Mesh, HIGHLIGHT);
  }

  dispose(): void {
    this.scene.onPointerObservable.remove(this.pickObserver);
    this.highlight.dispose();
    this.currentId = null;
  }
}
