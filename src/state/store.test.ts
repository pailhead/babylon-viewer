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
