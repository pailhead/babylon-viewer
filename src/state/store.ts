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

export interface HashBenchmark {
  meshCount: number;
  megabytes: number;
  inlineMs: number;          // hashing on the main thread — blocks it
  workerRoundTripMs: number; // transfer + worker hash — main thread stays free
}

interface ViewerState {
  status: LoadStatus;
  modelId: ModelId | null;
  error: string | null;
  perf: PerfSnapshot | null;
  hashBench: HashBenchmark | null;
  requestLoad: (id: ModelId) => void;
  loadSucceeded: () => void;
  loadFailed: (error: string) => void;
  setPerf: (snapshot: PerfSnapshot) => void;
  setHashBench: (b: HashBenchmark) => void;
  reset: () => void;
}

export const useViewerStore = create<ViewerState>((set) => ({
  status: "idle",
  modelId: null,
  error: null,
  perf: null,
  hashBench: null,
  requestLoad: (id) => set({ status: "loading", modelId: id, error: null }),
  loadSucceeded: () => set({ status: "ready" }),
  loadFailed: (error) => set({ status: "error", error }),
  setPerf: (perf) => set({ perf }),
  setHashBench: (hashBench) => set({ hashBench }),
  reset: () => set({ status: "idle", modelId: null, error: null, perf: null, hashBench: null }),
}));
