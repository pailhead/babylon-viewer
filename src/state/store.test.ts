import { describe, it, expect, beforeEach } from "vitest";
import { useViewerStore } from "./store";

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

describe("viewer store — perf slice", () => {
  beforeEach(() => useViewerStore.getState().reset());

  it("starts with no perf snapshot and accepts one", () => {
    expect(useViewerStore.getState().perf).toBeNull();
    useViewerStore.getState().setPerf({
      fps: 60, cpuMs: 5, gpuMs: 3, drawCalls: 12, activeMeshes: 10, totalMeshes: 20,
    });
    expect(useViewerStore.getState().perf?.fps).toBe(60);
    expect(useViewerStore.getState().perf?.drawCalls).toBe(12);
    useViewerStore.getState().reset();
    expect(useViewerStore.getState().perf).toBeNull();
  });
});
