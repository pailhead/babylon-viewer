import { create } from "zustand";

export type ModelId = "hero" | "fzk" | "schependomlaan" | "stress";
export type LoadStatus = "idle" | "loading" | "ready" | "error";

export interface PerfSnapshot {
  fps: number;
  cpuMs: number;
  gpuMs: number;
  drawCalls: number;
  activeMeshes: number;
  totalMeshes: number;
}

interface ViewerState {
  status: LoadStatus;
  modelId: ModelId | null;
  error: string | null;
  perf: PerfSnapshot | null;
  requestLoad: (id: ModelId) => void;
  loadSucceeded: () => void;
  loadFailed: (error: string) => void;
  setPerf: (snapshot: PerfSnapshot) => void;
  reset: () => void;
}

export const useViewerStore = create<ViewerState>((set) => ({
  status: "idle",
  modelId: null,
  error: null,
  perf: null,
  requestLoad: (id) => set({ status: "loading", modelId: id, error: null }),
  loadSucceeded: () => set({ status: "ready" }),
  loadFailed: (error) => set({ status: "error", error }),
  setPerf: (perf) => set({ perf }),
  reset: () => set({ status: "idle", modelId: null, error: null, perf: null }),
}));
