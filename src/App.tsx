import { useEffect, useRef } from "react";
import { ViewportCanvas } from "./ui/ViewportCanvas";
import { ModelPicker } from "./ui/ModelPicker";
import { PerfHud } from "./ui/PerfHud";
import { InstancingToggle } from "./ui/InstancingToggle";
import { FreezeToggle } from "./ui/FreezeToggle";
import { HierarchyPanel } from "./ui/HierarchyPanel";
import { useViewerStore, type ModelId } from "./state/store";
import { MODEL_URLS } from "./assets";
import type { Viewer } from "./engine/Viewer";

export function App() {
  const viewerRef = useRef<Viewer | null>(null);

  const selectedId = useViewerStore((s) => s.selectedId);
  useEffect(() => {
    viewerRef.current?.selectById(selectedId);
  }, [selectedId]);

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

  function handleInstancing(on: boolean) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    useViewerStore.getState().setInstancing(on);
    useViewerStore.getState().selectElement(null);
    viewer.setInstancing(on);
  }

  function handleFreeze(on: boolean) {
    const viewer = viewerRef.current;
    if (!viewer) return;
    useViewerStore.getState().setFrozen(on);
    viewer.setStaticFrozen(on);
  }

  return (
    <div style={{ height: "100%", width: "100%", position: "relative" }}>
      <ModelPicker onPick={handlePick} />
      <InstancingToggle onToggle={handleInstancing} />
      <FreezeToggle onToggle={handleFreeze} />
      <HierarchyPanel />
      <ViewportCanvas
        onReady={(v) => {
          viewerRef.current = v;
          v.onPerfSample = (s) => useViewerStore.getState().setPerf(s);
          v.onInstancingStats = (s) => useViewerStore.getState().setInstancingStats(s);
          v.onTree = (t) => useViewerStore.getState().setTree(t);
          v.onSelect = (id) => useViewerStore.getState().selectElement(id);
        }}
      />
      <PerfHud />
    </div>
  );
}
