import { useEffect, useRef } from "react";
import { ViewportCanvas } from "./ui/ViewportCanvas";
import { PerfHud } from "./ui/PerfHud";
import { SceneToolbar } from "./ui/SceneToolbar";
import { HierarchyPanel } from "./ui/HierarchyPanel";
import { IsolateOverlay } from "./ui/IsolateOverlay";
import {
  applyHierarchyDelete,
  applyHierarchyVisibilityChange,
  commitHierarchyRename,
  isEditableTarget,
} from "./ui/hierarchyActions";
import { isIsolateShortcut } from "./ui/isolateActions";
import { isUndoShortcut, isRedoShortcut } from "./ui/historyShortcuts";
import { useViewerStore, type ModelId, type WireframeMode } from "./state/store";
import { DEFAULT_ENV_MAP_ID, ENV_MAP_URLS, MODEL_URLS, type EnvMapId } from "./assets";
import type { Viewer } from "./engine/Viewer";
import { prepareLocalGltfPackage } from "./engine/localGltfPackage";
import type { MaterialProp, MaterialTextureSlot } from "./engine/materialEditing";

export function App() {
  const viewerRef = useRef<Viewer | null>(null);

  const selectedIds = useViewerStore((s) => s.selectedIds);
  const isolateMode = useViewerStore((s) => s.isolateMode);
  useEffect(() => {
    viewerRef.current?.setSelection(selectedIds);
  }, [selectedIds]);

  function handleHierarchyVisibilityChange(id: string, visible: boolean) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const store = useViewerStore.getState();
    applyHierarchyVisibilityChange(
      (targetId, targetVisible) => viewer.setSubtreeVisible(targetId, targetVisible),
      store.pruneSelection,
      id,
      visible,
      store.markUnsavedChanges,
    );
  }

  function handleHierarchyDelete(ids: string[]) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const store = useViewerStore.getState();
    applyHierarchyDelete(
      (message) => window.confirm(message),
      store.tree,
      (targetIds) => viewer.deleteSubtrees(targetIds),
      store.pruneSelection,
      ids,
      store.markUnsavedChanges,
    );
  }

  function handleHierarchyRename(id: string, draftName: string) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const store = useViewerStore.getState();
    const originalName = store.tree?.nodes[id]?.name ?? "";
    commitHierarchyRename(
      (targetId, name) => viewer.renameNode(targetId, name),
      store.markUnsavedChanges,
      id,
      originalName,
      draftName,
    );
  }

  function handleMaterialChange(id: string, prop: MaterialProp, value: number | string) {
    // setMaterialProperty fires onSceneEdit -> markUnsavedChanges, so no store call here.
    viewerRef.current?.setMaterialProperty(id, prop, value);
  }

  function handleMaterialTexture(id: string, slot: MaterialTextureSlot, textureId: string | null) {
    viewerRef.current?.setMaterialTexture(id, slot, textureId);
  }

  function handleMaterialEditBegin(id: string) {
    viewerRef.current?.beginMaterialEdit(id);
  }

  function handleMaterialEditCommit(id: string) {
    viewerRef.current?.commitMaterialEdit(id);
  }

  function handleExitIsolateMode() {
    viewerRef.current?.exitIsolateMode();
    useViewerStore.getState().setIsolateMode(false);
  }

  function handleUndo() {
    viewerRef.current?.undo();
  }

  function handleRedo() {
    viewerRef.current?.redo();
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isIsolateShortcut(e)) {
        const viewer = viewerRef.current;
        const store = useViewerStore.getState();
        if (!viewer) return;
        e.preventDefault();
        if (store.isolateMode) {
          viewer.exitIsolateMode();
          store.setIsolateMode(false);
          return;
        }
        if (viewer.enterIsolateMode(store.selectedIds)) store.setIsolateMode(true);
        return;
      }

      if (isUndoShortcut(e)) {
        e.preventDefault();
        viewerRef.current?.undo();
        return;
      }
      if (isRedoShortcut(e)) {
        e.preventDefault();
        viewerRef.current?.redo();
        return;
      }

      if (e.key !== "Backspace" || isEditableTarget(e.target)) return;
      const ids = useViewerStore.getState().selectedIds;
      if (ids.length === 0) return;
      e.preventDefault();
      handleHierarchyDelete(ids);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  //TODO: Move out of body
  async function handlePick(id: ModelId) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const store = useViewerStore.getState();
    store.setInstancing(false);
    store.setInstancingStats(null);
    store.requestLoad(id);
    try {
      await viewer.loadModel(MODEL_URLS[id]);
      store.loadSucceeded();
    } catch (e) {
      store.loadFailed(e instanceof Error ? e.message : String(e));
    }
  }

  async function handleUpload(files: readonly File[]) {
    const viewer = viewerRef.current;
    if (!viewer || files.length === 0) return;
    const store = useViewerStore.getState();
    store.setInstancing(false);
    store.setInstancingStats(null);
    store.requestLoadCustom();
    try {
      const localPackage = prepareLocalGltfPackage(files);
      await viewer.loadModel(localPackage.source, localPackage.options);
      store.loadSucceeded();
    } catch (e) {
      store.loadFailed(e instanceof Error ? e.message : String(e));
    }
  }

  function handleFrame() {
    viewerRef.current?.frameCamera();
  }

  function handleWireframe(mode: WireframeMode) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    useViewerStore.getState().setWireframeMode(mode);
    viewer.setWireframeMode(mode);
  }

  function handleEnvironment(on: boolean) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    useViewerStore.getState().setEnvironmentVisible(on);
    viewer.setEnvironmentVisible(on);
  }

  function handleEnvironmentBlur(amount: number) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    useViewerStore.getState().setEnvironmentBlur(amount);
    viewer.setEnvironmentBlur(amount);
  }

  function handleEnvironmentIntensity(amount: number) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    useViewerStore.getState().setEnvironmentIntensity(amount);
    viewer.setEnvironmentIntensity(amount);
  }

  async function handleEnvironmentMap(id: EnvMapId) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const store = useViewerStore.getState();
    const previousEnvMapId = store.envMapId;
    if (id === previousEnvMapId || store.envMapLoading) return;
    store.setEnvMap(id);
    store.setEnvMapLoading(true);
    try {
      await viewer.setEnvironment(ENV_MAP_URLS[id]);
    } catch (e) {
      store.setEnvMap(previousEnvMapId);
      console.error("Failed to load environment:", e);
    } finally {
      store.setEnvMapLoading(false);
    }
  }

  async function handleSave() {
    const viewer = viewerRef.current;
    const store = useViewerStore.getState();
    if (!viewer || store.saveInProgress || !store.hasUnsavedChanges) return;
    store.setSaveInProgress(true);
    try {
      await viewer.saveGlb();
      store.clearUnsavedChanges();
    } catch (e) {
      console.error("Failed to save GLB:", e);
    } finally {
      store.setSaveInProgress(false);
    }
  }

  return (
    <div style={{ height: "100%", width: "100%", position: "relative" }}>
      <HierarchyPanel
        onVisibilityChange={handleHierarchyVisibilityChange}
        onDelete={(id) => handleHierarchyDelete([id])}
        onRename={handleHierarchyRename}
        getMaterialState={(id) => viewerRef.current?.getMaterialState(id) ?? null}
        onMaterialChange={handleMaterialChange}
        listTextures={() => viewerRef.current?.listTextures() ?? []}
        onTextureChange={handleMaterialTexture}
        onMaterialEditBegin={handleMaterialEditBegin}
        onMaterialEditCommit={handleMaterialEditCommit}
      />
      <SceneToolbar
        onUpload={handleUpload}
        onPick={handlePick}
        onFrame={handleFrame}
        onWireframe={handleWireframe}
        onEnvironment={handleEnvironment}
        onEnvironmentBlur={handleEnvironmentBlur}
        onEnvironmentIntensity={handleEnvironmentIntensity}
        onEnvironmentMap={handleEnvironmentMap}
        onSave={handleSave}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />
      <ViewportCanvas
        onReady={(v) => {
          viewerRef.current = v;
          v.onPerfSample = (s) => useViewerStore.getState().setPerf(s);
          v.onInstancingStats = (s) =>
            useViewerStore.getState().setInstancingStats(s);
          v.onTree = (t) => useViewerStore.getState().setTree(t);
          v.onSelect = (id, additive) => {
            const store = useViewerStore.getState();
            if (additive) {
              if (id) store.toggleSelection(id);
            } else {
              store.selectElement(id);
            }
          };
          v.onClearSelection = () => useViewerStore.getState().clearSelection();
          v.onSceneEdit = () => useViewerStore.getState().markUnsavedChanges();
          v.onHistory = (s) => useViewerStore.getState().setHistory(s);
          v.onSelectionChange = (ids) => useViewerStore.getState().setSelectedIds(ids);
          const { envMapId } = useViewerStore.getState();
          if (envMapId !== DEFAULT_ENV_MAP_ID) {
            const store = useViewerStore.getState();
            store.setEnvMapLoading(true);
            v.setEnvironment(ENV_MAP_URLS[envMapId])
              .catch((e) => {
                store.setEnvMap(DEFAULT_ENV_MAP_ID);
                console.error("Failed to load environment:", e);
              })
              .finally(() => store.setEnvMapLoading(false));
          }
        }}
      />
      <IsolateOverlay active={isolateMode} onExit={handleExitIsolateMode} />
      <PerfHud />
    </div>
  );
}
