import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Node } from "@babylonjs/core/node";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { GLTF2Export } from "@babylonjs/serializers/glTF/2.0/glTFSerializer";
import { configureViewerCameraControls, frameCameraToMeshes, keepPanningScaledToZoom } from "./camera";
import { loadModelIntoScene, type LoadOptions, type ModelSource } from "./GltfLoader";
import { PerfMonitor } from "./perf/PerfMonitor";
import type { PerfSnapshot } from "../state/store";
import { instanceableMeshes } from "./optimize/signature";
import { hashGeometry } from "./optimize/geometryHash";
import { InstancingPass } from "./optimize/InstancingPass";
import { setMeshesFrozen } from "./optimize/staticFreeze";
import type { InstancingStats } from "../state/store";
import { LogicalScene } from "./LogicalScene";
import { isEditableMaterial, readMaterialState, applyMaterialProperty, TEXTURE_SLOTS } from "./materialEditing";
import { History, DEFAULT_HISTORY_LIMIT, type Command, type HistoryState } from "./history/History";
import {
  VisibilityCommand,
  DeleteCommand,
  TransformCommand,
  readWorldTransform,
  isMeaningfulTransform,
  readMaterialSnapshot,
  materialSnapshotsEqual,
  MaterialCommand,
  type TransformState,
  type TransformEntry,
  type MaterialSnapshot,
} from "./history/commands";
import type { MaterialState, MaterialProp, MaterialTextureSlot, TextureChoice, EditableMaterial } from "./materialEditing";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { SelectionManager } from "./SelectionManager";
import { GizmoController } from "./GizmoController";
import { EnvironmentController } from "./Environment";
import { TransmissionBackdrop } from "./TransmissionBackdrop";
import { WireframeOverlay, isWireframeOverlayMesh } from "./WireframeOverlay";
import { ENVIRONMENT_URL } from "../assets";
import type { LogicalTree } from "../state/store";
import type { WireframeMode } from "../state/store";

export function setContainerWireframe(container: AssetContainer | null, on: boolean): void {
  for (const material of container?.materials ?? []) material.wireframe = on;
}

export interface EnvironmentMeshClassifier {
  isEnvironmentMesh(mesh: AbstractMesh): boolean;
}

export function isModelSceneMesh(mesh: AbstractMesh, environment: EnvironmentMeshClassifier): boolean {
  return !environment.isEnvironmentMesh(mesh) && !isWireframeOverlayMesh(mesh) && !isCameraBackdropMesh(mesh);
}

function isCameraBackdropMesh(mesh: AbstractMesh): boolean {
  const meta = mesh.metadata as { cameraBackdrop?: boolean } | null | undefined;
  return meta?.cameraBackdrop === true;
}

/** Maps an editor texture slot to the Babylon PBRMaterial property it drives. */
const SLOT_TO_PROP: Record<MaterialTextureSlot, string> = {
  baseColor: "albedoTexture",
  normal: "bumpTexture",
  metallicRoughness: "metallicTexture",
  emissive: "emissiveTexture",
  occlusion: "ambientTexture",
};

export class Viewer {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: ArcRotateCamera;
  private current: AssetContainer | null = null;
  private readonly onResize = () => this.engine.resize();
  private readonly stopPanningScale: () => void;
  private readonly stopCameraControls: () => void;
  private readonly perf: PerfMonitor;
  private readonly instancingPass = new InstancingPass();
  private staticFrozen = false;
  private wireframeMode: WireframeMode = "off";
  private readonly wireframeOverlay = new WireframeOverlay();
  private lastPerfMs = 0;
  /** Set by the app to receive throttled perf snapshots (~3 Hz). */
  onPerfSample?: (snapshot: PerfSnapshot) => void;
  onInstancingStats?: (s: InstancingStats | null) => void;
  private logical: LogicalScene | null = null;
  private selection: SelectionManager | null = null;
  private gizmo: GizmoController | null = null;
  private selectedIds: string[] = [];
  private isolateMode = false;
  private readonly history = new History(DEFAULT_HISTORY_LIMIT, (state) => this.onHistory?.(state));
  private transformBefore: { mesh: AbstractMesh; before: TransformState }[] | null = null;
  private pendingMaterial: { id: string; material: EditableMaterial; before: MaterialSnapshot } | null = null;
  private readonly environment: EnvironmentController;
  private readonly transmission: TransmissionBackdrop;
  /** Set by the app to receive the logical tree after each load (or null on reset). */
  onTree?: (tree: LogicalTree | null) => void;
  /** Set by the app to receive a viewport pick: `id` (null to clear), `additive` = shift held. */
  onSelect?: (id: string | null, additive: boolean) => void;
  /** Set by the app; fired when the user presses Esc with the gizmo active. */
  onClearSelection?: () => void;
  /** Set by the app; fired when the user mutates exported model data. */
  onSceneEdit?: () => void;
  /** Set by the app to receive history button state after every edit/undo/redo. */
  onHistory?: (state: HistoryState) => void;
  /** Set by the app; fired on undo/redo with the ids to (re)select. */
  onSelectionChange?: (ids: string[]) => void;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.1, 0.1, 0.12, 1);
    this.camera = new ArcRotateCamera("camera", Math.PI / 3, Math.PI / 3, 10, Vector3.Zero(), this.scene);
    this.camera.attachControl(canvas, true);
    this.stopCameraControls = configureViewerCameraControls(this.camera);
    this.stopPanningScale = keepPanningScaledToZoom(this.camera);
    // No analytical lights: PBR materials are lit entirely by the .env IBL
    // (scene.environmentTexture). Until the .env resolves, the model renders dark.
    this.engine.runRenderLoop(() => this.scene.render());
    window.addEventListener("resize", this.onResize);
    this.perf = new PerfMonitor(this.scene, this.engine);
    // Skybox + IBL, loaded once and shared across model loads (visible by default).
    // Fire-and-forget: the backdrop appears when the CDN fetch resolves.
    this.environment = new EnvironmentController(this.scene);
    this.environment.setEnvironment(ENVIRONMENT_URL).catch((e) => {
      console.error("Failed to load environment:", e);
    });
    // Lets transmissive (glass) materials refract the skybox instead of a black backdrop.
    this.transmission = new TransmissionBackdrop(this.scene, this.camera);
    this.scene.onAfterRenderObservable.add(() => {
      const now = performance.now();
      if (now - this.lastPerfMs >= 300) {
        this.lastPerfMs = now;
        this.onPerfSample?.(this.perf.sample());
      }
    });
  }

  /** Dispose any previous model, load `source`, frame the camera. `pluginExtension`
   *  (e.g. ".glb") forces the loader when `source` has no extension, as for File/blob URLs. */
  async loadModel(source: ModelSource, options?: LoadOptions | string): Promise<void> {
    this.exitIsolateMode();
    this.instancingPass.revert();
    this.disposeSelection();
    this.onTree?.(null);
    this.onSelect?.(null, false);
    this.current?.dispose();
    this.current = null;
    const loadOptions = typeof options === "string" ? { pluginExtension: options } : (options ?? {});
    const container = await loadModelIntoScene(this.scene, source, loadOptions);
    this.current = container;
    frameCameraToMeshes(this.camera, this.modelMeshes());
    // A transmissive material may have just created the transmission helper + its render target.
    this.transmission.refresh();
    if (this.staticFrozen) setMeshesFrozen(this.modelMeshes(), true);
    this.applyWireframeMode();
    this.logical = LogicalScene.fromContainer(container);
    this.selection = new SelectionManager(this.scene, this.logical);
    this.selection.onPick = (id, additive) => this.onSelect?.(id, additive);
    this.gizmo = new GizmoController(this.scene, this.logical, {
      holdForEdit: (m) => this.holdForEdit(m),
      releaseAfterEdit: (m) => this.releaseAfterEdit(m),
      onClear: () => this.onClearSelection?.(),
      onEditStart: (meshes) => this.beginTransform(meshes),
      onEdit: () => this.commitTransform(),
    });
    this.history.clear();
    this.onTree?.(this.logical.snapshotTree());
  }

  /** Toggle geometry instancing. Hashes mesh geometry on the main thread, then collapses groups. */
  setInstancing(on: boolean): void {
    // Clear the overlay first so its clones are never swept into the instancing pass,
    // then rebuild it over the resulting mesh set.
    this.wireframeOverlay.revert();
    if (on && !this.instancingPass.applied) {
      const meshes = instanceableMeshes(this.scene);
      const hashes = meshes.map((m) => hashGeometry(new Float32Array(m.getVerticesData(VertexBuffer.PositionKind)!).buffer));
      const stats = this.instancingPass.apply(meshes, hashes);
      this.onInstancingStats?.(stats);
    } else if (!on && this.instancingPass.applied) {
      this.instancingPass.revert();
      this.onInstancingStats?.(null);
    }
    // Instancing replaced the mesh set; re-apply the freeze so the new meshes are static too.
    if (this.staticFrozen) setMeshesFrozen(this.modelMeshes(), true);
    this.applyWireframeMode();
  }

  /** Scene meshes excluding the environment skybox — the backdrop is a scale-1000 mesh
   *  that would blow out camera framing and must not be frozen (it tracks the camera). */
  private modelMeshes(): AbstractMesh[] {
    return this.scene.meshes.filter((m) => isModelSceneMesh(m, this.environment));
  }

  /** Re-fit the camera to the current model's meshes (same framing used after load). */
  frameCamera(): void {
    frameCameraToMeshes(this.camera, this.modelMeshes());
  }

  /** Show/hide the environment skybox. IBL stays on regardless (see EnvironmentController). */
  setEnvironmentVisible(visible: boolean): void {
    this.environment.setSkyboxVisible(visible);
  }

  /** Blur the visible skybox backdrop (0..1). */
  setEnvironmentBlur(amount: number): void {
    this.environment.setBlur(amount);
  }

  /** Scale the environment skybox brightness and IBL/reflections (0..2). */
  setEnvironmentIntensity(amount: number): void {
    this.environment.setIntensity(amount);
  }

  /** Load and apply a cubemap environment (`.env` URL): skybox + IBL. */
  async setEnvironment(url: string): Promise<void> {
    await this.environment.setEnvironment(url);
  }

  /** Toggle wireframe rendering. Re-applied after each load (which brings its own meshes).
   *  `"lines"` flips the model materials to wireframe; `"overlay"` keeps the solid fill and
   *  draws a black wireframe over it via cloned, shared-geometry meshes. */
  setWireframeMode(mode: WireframeMode): void {
    this.wireframeMode = mode;
    this.applyWireframeMode();
  }

  /** Apply whatever mode is currently active to the current model. Idempotent: it tears the
   *  overlay down and rebuilds it from `wireframeMode`, so it is also safe to call after the
   *  mesh set changes (load, instancing) — stale clones never linger on disposed sources. */
  private applyWireframeMode(): void {
    this.wireframeOverlay.revert();
    setContainerWireframe(this.current, this.wireframeMode === "lines");
    if (this.wireframeMode === "overlay") {
      this.wireframeOverlay.apply(this.overlayCandidates(), this.scene);
    }
  }

  /** Enabled, geometry-bearing model meshes that should receive a wireframe overlay clone.
   *  The clones are intentionally left out of the freeze pass (modelMeshes excludes them): they
   *  are parented to frozen sources and won't move, so per-frame matrix recompute is harmless. */
  private overlayCandidates(): Mesh[] {
    return this.modelMeshes().filter(
      (m): m is Mesh => m instanceof Mesh && m.isEnabled() && m.getTotalVertices() > 0
    );
  }

  /** Drive the selection bounding box + gizmo from the full selection set (empty → clear). */
  setSelection(ids: string[]): void {
    this.selectedIds = [...ids];
    this.selection?.setSelection(ids);
    this.gizmo?.setSelection(ids);
  }

  /** Revert the most recent edit, re-selecting the nodes it affected. */
  undo(): void {
    this.setSelection([]); // detach the gizmo pivot before mutating transforms
    this.pendingMaterial = null;
    const command = this.history.undo();
    if (!command) return;
    this.afterHistoryApply(command);
  }

  /** Re-apply the most recently undone edit. */
  redo(): void {
    this.setSelection([]);
    this.pendingMaterial = null;
    const command = this.history.redo();
    if (!command) return;
    this.afterHistoryApply(command);
  }

  private afterHistoryApply(command: Command): void {
    if (this.logical) this.onTree?.(this.logical.snapshotTree());
    const present = (command.affectedIds ?? []).filter((id) => this.logical?.tree.nodes[id]);
    this.onSelectionChange?.(present);
    this.onSceneEdit?.();
  }

  /** Snapshot world transforms when a gizmo drag starts. */
  private beginTransform(meshes: AbstractMesh[]): void {
    this.transformBefore = meshes.map((mesh) => ({ mesh, before: readWorldTransform(mesh) }));
  }

  /** On drag end, record a TransformCommand if anything actually moved. */
  private commitTransform(): void {
    const before = this.transformBefore;
    this.transformBefore = null;
    if (!before || !this.logical) return;
    const entries: TransformEntry[] = before
      .filter((b) => !b.mesh.isDisposed())
      .map((b) => ({ mesh: b.mesh, before: b.before, after: readWorldTransform(b.mesh) }));
    if (entries.length === 0 || !isMeaningfulTransform(entries)) return;

    const affectedIds = entries
      .map((entry) => this.logical!.idForMesh(entry.mesh))
      .filter((id): id is string => id !== null);
    const label = `Move ${entries.length} object${entries.length === 1 ? "" : "s"}`;
    this.history.push(
      new TransformCommand(
        entries,
        (mesh) => this.holdForEdit(mesh),
        (mesh) => this.releaseAfterEdit(mesh),
        label,
        affectedIds,
      ),
    );
    this.onSceneEdit?.();
  }

  private nodeLabel(id: string): string {
    return this.logical?.tree.nodes[id]?.name ?? id;
  }

  /** Temporarily show only the selected subtree snapshot. Returns true when isolation starts. */
  enterIsolateMode(ids: string[]): boolean {
    if (!this.logical || ids.length === 0) return false;
    const isolatedIds = this.logical.setIsolatedSubtrees(ids);
    this.isolateMode = isolatedIds.length > 0;
    if (!this.isolateMode) this.logical.clearIsolation();
    return this.isolateMode;
  }

  /** Restore normal hierarchy-driven visibility after temporary isolation. */
  exitIsolateMode(): void {
    this.isolateMode = false;
    this.logical?.clearIsolation();
  }

  isIsolateModeActive(): boolean {
    return this.isolateMode;
  }

  /** Hide one hierarchy node and every descendant; returns the affected ids. */
  hideSubtree(id: string): string[] {
    return this.setSubtreeVisible(id, false);
  }

  /** Show or hide one hierarchy node and every descendant; returns the affected ids. */
  setSubtreeVisible(id: string, visible: boolean): string[] {
    if (!this.logical) return [];
    const affected = this.logical.descendantIds(id);
    if (affected.length === 0) return [];
    if (!visible) {
      const hidden = new Set(affected);
      this.setSelection(this.selectedIds.filter((selectedId) => !hidden.has(selectedId)));
    }
    const label = `${visible ? "Show" : "Hide"} ${this.nodeLabel(id)}`;
    this.history.execute(new VisibilityCommand(this.logical, id, visible, label));
    this.onTree?.(this.logical.snapshotTree());
    return affected;
  }

  /** Rename one hierarchy node; returns false for unknown ids or no loaded model. */
  renameNode(id: string, name: string): boolean {
    if (!this.logical) return false;
    const renamed = this.logical.renameNode(id, name);
    if (!renamed) return false;
    this.onTree?.(this.logical.snapshotTree());
    this.onSceneEdit?.();
    return true;
  }

  /** Snapshot the editable material for a hierarchy node, or null when it has none.
   *  `sharedCount` is how many model meshes reference the same material instance. */
  getMaterialState(id: string): MaterialState | null {
    const mesh = this.logical?.meshForId(id);
    if (!mesh) return null;
    const material = mesh.material;
    if (!isEditableMaterial(material)) return null;
    const sharedCount = this.modelMeshes().filter((m) => m.material === mesh.material).length;
    const slots = material as unknown as Record<string, BaseTexture | null>;
    const textures = Object.fromEntries(
      TEXTURE_SLOTS.map(({ slot }) => {
        const tex = slots[SLOT_TO_PROP[slot]];
        return [slot, tex ? String(tex.uniqueId) : null];
      }),
    ) as Record<MaterialTextureSlot, string | null>;
    return { ...readMaterialState(material, sharedCount), textures };
  }

  /** Edit one property of a node's material. Materials are shared, so the change
   *  applies to every mesh using it; marks the scene dirty for GLB export. */
  setMaterialProperty(id: string, prop: MaterialProp, value: number | string): void {
    const material = this.logical?.meshForId(id)?.material;
    if (!material || !isEditableMaterial(material)) return;
    applyMaterialProperty(material, prop, value);
    this.onSceneEdit?.();
  }

  /** All textures loaded with the current model, for the slot dropdowns. */
  listTextures(): TextureChoice[] {
    return (this.current?.textures ?? []).map((tex, i) => ({
      id: String(tex.uniqueId),
      label: tex.name || `Texture ${i + 1}`,
    }));
  }

  /** Point one texture slot of a node's material at a loaded texture, or clear it
   *  (`textureId` null = None). Shared like other material edits; marks dirty. */
  setMaterialTexture(id: string, slot: MaterialTextureSlot, textureId: string | null): void {
    const material = this.logical?.meshForId(id)?.material;
    if (!material || !isEditableMaterial(material)) return;
    const texture =
      textureId == null
        ? null
        : (this.current?.textures.find((t) => String(t.uniqueId) === textureId) ?? null);
    (material as unknown as Record<string, BaseTexture | null>)[SLOT_TO_PROP[slot]] = texture;
    this.onSceneEdit?.();
  }

  /** Start a material edit session: snapshot the material so the popover's live
   *  edits can be grouped into one undo step on commit. */
  beginMaterialEdit(id: string): void {
    const material = this.logical?.meshForId(id)?.material;
    if (!material || !isEditableMaterial(material)) {
      this.pendingMaterial = null;
      return;
    }
    this.pendingMaterial = { id, material, before: readMaterialSnapshot(material) };
  }

  /** End a material edit session: if anything changed, push one MaterialCommand. */
  commitMaterialEdit(id: string): void {
    const pending = this.pendingMaterial;
    this.pendingMaterial = null;
    if (!pending || pending.id !== id) return;
    const after = readMaterialSnapshot(pending.material);
    if (materialSnapshotsEqual(pending.before, after)) return;
    const label = `Edit material of ${this.nodeLabel(pending.id)}`;
    this.history.push(new MaterialCommand(pending.material, pending.before, after, [pending.id], label));
  }

  /** Delete hierarchy nodes and descendants; returns the removed ids. */
  deleteSubtrees(ids: string[]): string[] {
    if (!this.logical) return [];
    const affected = new Set<string>();
    for (const id of ids) {
      for (const descendantId of this.logical.descendantIds(id)) affected.add(descendantId);
    }
    if (affected.size === 0) return [];
    this.setSelection(this.selectedIds.filter((selectedId) => !affected.has(selectedId)));
    const label = ids.length === 1 ? `Delete ${this.nodeLabel(ids[0])}` : `Delete ${ids.length} items`;
    this.history.execute(new DeleteCommand(this.logical, ids, label));
    this.onTree?.(this.logical.snapshotTree());
    return [...affected];
  }

  private disposeSelection(): void {
    this.exitIsolateMode();
    this.selectedIds = [];
    this.pendingMaterial = null;
    this.transformBefore = null;
    this.gizmo?.dispose();
    this.gizmo = null;
    this.selection?.dispose();
    this.selection = null;
    this.logical?.dispose();
    this.logical = null;
  }

  /**
   * Static-scene mode: freeze every mesh's world matrix (Babylon's matrixAutoUpdate=false) so
   * `scene.render()` stops re-syncing transforms each frame. Re-applied after load/instancing,
   * which replace the mesh set. Leaves frustum culling alone — see `optimize/staticFreeze`.
   */
  setStaticFrozen(frozen: boolean): void {
    this.staticFrozen = frozen;
    setMeshesFrozen(this.modelMeshes(), frozen);
  }

  /** Gizmo seam: thaw one mesh so it tracks live edits while the rest of the scene stays frozen.
   *  Call on gizmo attach / drag-start — frozen meshes ignore the in-place edits gizmos make. */
  holdForEdit(mesh: AbstractMesh): void {
    mesh.unfreezeWorldMatrix();
  }

  /** Re-freeze a mesh after editing, if the scene is in static mode. Call on gizmo drag-end. */
  releaseAfterEdit(mesh: AbstractMesh): void {
    if (this.staticFrozen) mesh.freezeWorldMatrix();
  }

  /** Export the current edited model scene as a GLB download. */
  async saveGlb(fileName = "modified-model.glb"): Promise<void> {
    if (!this.current) throw new Error("No model loaded to save");

    const selectedIds = [...this.selectedIds];
    this.gizmo?.setSelection([]);
    try {
      const glb = await GLTF2Export.GLBAsync(this.scene, fileName, {
        exportWithoutWaitingForScene: true,
        shouldExportNode: (node) => this.shouldExportNode(node),
      });
      glb.downloadFiles();
    } finally {
      if (selectedIds.length > 0) this.gizmo?.setSelection(selectedIds);
    }
  }

  private shouldExportNode(node: Node): boolean {
    if (node === this.camera) return false;
    if (node.name === "gizmo-pivot") return false;
    return !isAbstractMesh(node) || isModelSceneMesh(node, this.environment);
  }

  dispose(): void {
    this.history.clear();
    this.stopCameraControls();
    this.stopPanningScale();
    this.disposeSelection();
    this.transmission.dispose();
    this.environment.dispose();
    window.removeEventListener("resize", this.onResize);
    this.current?.dispose();
    this.perf.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}

function isAbstractMesh(node: Node): node is AbstractMesh {
  return typeof (node as AbstractMesh).getTotalVertices === "function";
}
