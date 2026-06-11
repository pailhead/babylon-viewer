import { describe, it, expect, beforeEach } from "vitest";
import { useViewerStore, cycleWireframeMode } from "./store";
import { DEFAULT_ENV_MAP_ID } from "../assets";

describe("viewer store", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("starts idle with no model", () => {
    const s = useViewerStore.getState();
    expect(s.status).toBe("idle");
    expect(s.modelId).toBeNull();
  });

  it("tracks a load lifecycle", () => {
    useViewerStore.getState().requestLoad("fzk");
    expect(useViewerStore.getState().status).toBe("loading");
    expect(useViewerStore.getState().modelId).toBe("fzk");

    useViewerStore.getState().loadSucceeded();
    expect(useViewerStore.getState().status).toBe("ready");

    useViewerStore.getState().loadFailed("boom");
    expect(useViewerStore.getState().status).toBe("error");
    expect(useViewerStore.getState().error).toBe("boom");
  });
});

describe("viewer store - isolate mode slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("tracks isolate mode and clears it on load and reset", () => {
    expect(useViewerStore.getState().isolateMode).toBe(false);

    useViewerStore.getState().setIsolateMode(true);
    expect(useViewerStore.getState().isolateMode).toBe(true);

    useViewerStore.getState().requestLoad("fzk");
    expect(useViewerStore.getState().isolateMode).toBe(false);

    useViewerStore.getState().setIsolateMode(true);
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().isolateMode).toBe(false);
  });
});

describe("viewer store — save dirty slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  interface DirtySaveState {
    hasUnsavedChanges: boolean;
    saveInProgress: boolean;
    markUnsavedChanges: () => void;
    clearUnsavedChanges: () => void;
    setSaveInProgress: (on: boolean) => void;
  }

  const dirtyState = () => useViewerStore.getState() as typeof useViewerStore extends { getState: () => infer S } ? S & DirtySaveState : never;

  it("starts clean and marks then clears unsaved model edits", () => {
    expect(dirtyState().hasUnsavedChanges).toBe(false);

    dirtyState().markUnsavedChanges();
    expect(dirtyState().hasUnsavedChanges).toBe(true);

    dirtyState().clearUnsavedChanges();
    expect(dirtyState().hasUnsavedChanges).toBe(false);
  });

  it("tracks save progress and clears save state on load/reset", () => {
    dirtyState().markUnsavedChanges();
    dirtyState().setSaveInProgress(true);
    expect(dirtyState().saveInProgress).toBe(true);

    useViewerStore.getState().requestLoad("fzk");
    expect(dirtyState().hasUnsavedChanges).toBe(false);
    expect(dirtyState().saveInProgress).toBe(false);

    dirtyState().markUnsavedChanges();
    dirtyState().setSaveInProgress(true);
    useViewerStore.getState().reset();
    expect(dirtyState().hasUnsavedChanges).toBe(false);
    expect(dirtyState().saveInProgress).toBe(false);
  });
});

describe("viewer store — perf slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("starts with no perf snapshot and accepts one", () => {
    expect(useViewerStore.getState().perf).toBeNull();
    useViewerStore.getState().setPerf({
      fps: 60, cpuMs: 5, evalMs: 2, renderMs: 3, drawCalls: 12, activeMeshes: 10, totalMeshes: 20,
    });
    expect(useViewerStore.getState().perf?.fps).toBe(60);
    expect(useViewerStore.getState().perf?.drawCalls).toBe(12);
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().perf).toBeNull();
  });
});

describe("viewer store — instancing slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("toggles instancing and records stats; reset clears them", () => {
    expect(useViewerStore.getState().instancing).toBe(false);
    useViewerStore.getState().setInstancing(true);
    expect(useViewerStore.getState().instancing).toBe(true);
    useViewerStore.getState().setInstancingStats({ groupsInstanced: 3, instancesCreated: 120 });
    expect(useViewerStore.getState().instancingStats?.instancesCreated).toBe(120);
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().instancing).toBe(false);
    expect(useViewerStore.getState().instancingStats).toBeNull();
  });
});

describe("viewer store — hierarchy slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("holds a tree and a selection, and clears them on load/reset", () => {
    expect(useViewerStore.getState().tree).toBeNull();
    expect(useViewerStore.getState().selectedId).toBeNull();

    const tree = {
      rootIds: ["a"],
      nodes: {
        a: { id: "a", name: "A", parentId: null, childIds: ["b"], selectable: false, visible: true },
        b: { id: "b", name: "B", parentId: "a", childIds: [], selectable: true, visible: true },
      },
    };
    useViewerStore.getState().setTree(tree);
    useViewerStore.getState().selectElement("b");
    expect(useViewerStore.getState().tree).toBe(tree);
    expect(useViewerStore.getState().selectedId).toBe("b");

    useViewerStore.getState().requestLoad("fzk");
    expect(useViewerStore.getState().tree).toBeNull();
    expect(useViewerStore.getState().selectedId).toBeNull();

    useViewerStore.getState().setTree(tree);
    useViewerStore.getState().selectElement("b");
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().tree).toBeNull();
    expect(useViewerStore.getState().selectedId).toBeNull();
  });
});

describe("viewer store — environment slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("starts and resets with a half-blurred environment", () => {
    expect(useViewerStore.getState().environmentBlur).toBe(0.5);

    useViewerStore.getState().setEnvironmentBlur(0.1);
    expect(useViewerStore.getState().environmentBlur).toBe(0.1);

    useViewerStore.getState().reset();
    expect(useViewerStore.getState().environmentBlur).toBe(0.5);
  });

  it("starts and resets with default environment intensity", () => {
    expect(useViewerStore.getState().environmentIntensity).toBe(1);

    useViewerStore.getState().setEnvironmentIntensity(1.5);
    expect(useViewerStore.getState().environmentIntensity).toBe(1.5);

    useViewerStore.getState().reset();
    expect(useViewerStore.getState().environmentIntensity).toBe(1);
  });

  it("tracks the selected environment map and resets to the default", () => {
    expect(useViewerStore.getState().envMapId).toBe(DEFAULT_ENV_MAP_ID);

    useViewerStore.getState().setEnvMap("forest");
    expect(useViewerStore.getState().envMapId).toBe("forest");

    useViewerStore.getState().reset();
    expect(useViewerStore.getState().envMapId).toBe(DEFAULT_ENV_MAP_ID);
  });

  it("tracks when an environment map swap is loading", () => {
    expect(useViewerStore.getState().envMapLoading).toBe(false);

    useViewerStore.getState().setEnvMapLoading(true);
    expect(useViewerStore.getState().envMapLoading).toBe(true);

    useViewerStore.getState().reset();
    expect(useViewerStore.getState().envMapLoading).toBe(false);
  });
});

describe("viewer store — multi-select slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("selectElement replaces the selection", () => {
    useViewerStore.getState().selectElement("a");
    expect(useViewerStore.getState().selectedIds).toEqual(["a"]);
    expect(useViewerStore.getState().selectedId).toBe("a");

    useViewerStore.getState().selectElement("b");
    expect(useViewerStore.getState().selectedIds).toEqual(["b"]);
    expect(useViewerStore.getState().selectedId).toBe("b");

    useViewerStore.getState().selectElement(null);
    expect(useViewerStore.getState().selectedIds).toEqual([]);
    expect(useViewerStore.getState().selectedId).toBeNull();
  });

  it("toggleSelection adds then removes, and keeps selectedId in sync", () => {
    useViewerStore.getState().selectElement("a");
    useViewerStore.getState().toggleSelection("b");
    expect(useViewerStore.getState().selectedIds).toEqual(["a", "b"]);
    expect(useViewerStore.getState().selectedId).toBe("a");

    useViewerStore.getState().toggleSelection("a");
    expect(useViewerStore.getState().selectedIds).toEqual(["b"]);
    expect(useViewerStore.getState().selectedId).toBe("b");

    useViewerStore.getState().toggleSelection("b");
    expect(useViewerStore.getState().selectedIds).toEqual([]);
    expect(useViewerStore.getState().selectedId).toBeNull();
  });

  it("clearSelection empties both, and reset clears them", () => {
    useViewerStore.getState().selectElement("a");
    useViewerStore.getState().toggleSelection("b");
    useViewerStore.getState().clearSelection();
    expect(useViewerStore.getState().selectedIds).toEqual([]);
    expect(useViewerStore.getState().selectedId).toBeNull();

    useViewerStore.getState().toggleSelection("c");
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().selectedIds).toEqual([]);
    expect(useViewerStore.getState().selectedId).toBeNull();
  });

  it("pruneSelection removes hidden or deleted ids and keeps selectedId in sync", () => {
    useViewerStore.getState().selectElement("a");
    useViewerStore.getState().toggleSelection("b");
    useViewerStore.getState().toggleSelection("c");

    useViewerStore.getState().pruneSelection(["a", "c"]);

    expect(useViewerStore.getState().selectedIds).toEqual(["b"]);
    expect(useViewerStore.getState().selectedId).toBe("b");
  });
});

describe("cycleWireframeMode", () => {
  it("cycles off -> lines -> overlay -> off", () => {
    expect(cycleWireframeMode("off")).toBe("lines");
    expect(cycleWireframeMode("lines")).toBe("overlay");
    expect(cycleWireframeMode("overlay")).toBe("off");
  });
});

describe("viewer store — wireframe mode", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("defaults to off and stores the selected mode", () => {
    expect(useViewerStore.getState().wireframeMode).toBe("off");
    useViewerStore.getState().setWireframeMode("overlay");
    expect(useViewerStore.getState().wireframeMode).toBe("overlay");
  });

  it("resets the mode back to off", () => {
    useViewerStore.getState().setWireframeMode("lines");
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().wireframeMode).toBe("off");
  });
});

describe("viewer store — history slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("starts empty and records can-undo/redo and labels", () => {
    expect(useViewerStore.getState().canUndo).toBe(false);
    expect(useViewerStore.getState().canRedo).toBe(false);

    useViewerStore.getState().setHistory({ canUndo: true, canRedo: false, undoLabel: "Move 1 object", redoLabel: null });
    expect(useViewerStore.getState().canUndo).toBe(true);
    expect(useViewerStore.getState().undoLabel).toBe("Move 1 object");
  });

  it("clears history flags on load and reset", () => {
    useViewerStore.getState().setHistory({ canUndo: true, canRedo: true, undoLabel: "x", redoLabel: "y" });
    useViewerStore.getState().requestLoad("fzk");
    expect(useViewerStore.getState().canUndo).toBe(false);
    expect(useViewerStore.getState().canRedo).toBe(false);
    expect(useViewerStore.getState().undoLabel).toBeNull();

    useViewerStore.getState().setHistory({ canUndo: true, canRedo: true, undoLabel: "x", redoLabel: "y" });
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().canUndo).toBe(false);
  });

  it("setSelectedIds replaces the full selection and syncs selectedId", () => {
    useViewerStore.getState().setSelectedIds(["a", "b"]);
    expect(useViewerStore.getState().selectedIds).toEqual(["a", "b"]);
    expect(useViewerStore.getState().selectedId).toBe("a");

    useViewerStore.getState().setSelectedIds([]);
    expect(useViewerStore.getState().selectedId).toBeNull();
  });
});
