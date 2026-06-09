import { create } from "zustand";

export type ModelId = "hero" | "fzk" | "schependomlaan" | "stress";
export type LoadStatus = "idle" | "loading" | "ready" | "error";

interface ViewerState {
  status: LoadStatus;
  modelId: ModelId | null;
  error: string | null;
  requestLoad: (id: ModelId) => void;
  loadSucceeded: () => void;
  loadFailed: (error: string) => void;
  reset: () => void;
}

export const useViewerStore = create<ViewerState>((set) => ({
  status: "idle",
  modelId: null,
  error: null,
  requestLoad: (id) => set({ status: "loading", modelId: id, error: null }),
  loadSucceeded: () => set({ status: "ready" }),
  loadFailed: (error) => set({ status: "error", error }),
  reset: () => set({ status: "idle", modelId: null, error: null }),
}));
