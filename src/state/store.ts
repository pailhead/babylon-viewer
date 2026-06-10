import { create } from "zustand";

export type ModelId = "hero" | "fzk" | "schependomlaan" | "stress";
export type LoadStatus = "idle" | "loading" | "ready" | "error";

export interface PerfSnapshot {
  fps: number;
  cpuMs: number;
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

export interface InstancingStats {
  groupsInstanced: number;
  instancesCreated: number;
}

interface ViewerState {
  status: LoadStatus;
  modelId: ModelId | null;
  error: string | null;
  perf: PerfSnapshot | null;
  hashBench: HashBenchmark | null;
  instancing: boolean;
  instancingStats: InstancingStats | null;
  requestLoad: (id: ModelId) => void;
  loadSucceeded: () => void;
  loadFailed: (error: string) => void;
  setPerf: (snapshot: PerfSnapshot) => void;
  setHashBench: (b: HashBenchmark) => void;
  setInstancing: (on: boolean) => void;
  setInstancingStats: (s: InstancingStats | null) => void;
  reset: () => void;
}

export const useViewerStore = create<ViewerState>((set) => ({
  status: "idle",
  modelId: null,
  error: null,
  perf: null,
  hashBench: null,
  instancing: false,
  instancingStats: null,
  requestLoad: (id) => set({ status: "loading", modelId: id, error: null }),
  loadSucceeded: () => set({ status: "ready" }),
  loadFailed: (error) => set({ status: "error", error }),
  setPerf: (perf) => set({ perf }),
  setHashBench: (hashBench) => set({ hashBench }),
  setInstancing: (instancing) => set({ instancing }),
  setInstancingStats: (instancingStats) => set({ instancingStats }),
  reset: () => set({ status: "idle", modelId: null, error: null, perf: null, hashBench: null, instancing: false, instancingStats: null }),
}));
