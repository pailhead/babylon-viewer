import { create } from "zustand";

export type ModelId = "hero" | "fzk" | "schependomlaan" | "stress";
export type LoadStatus = "idle" | "loading" | "ready" | "error";

export interface PerfSnapshot {
  fps: number;
  cpuMs: number;
  evalMs: number;   // time in scene._evaluateActiveMeshes (frustum cull + world-matrix sync)
  renderMs: number; // time submitting draw calls
  drawCalls: number;
  activeMeshes: number;
  totalMeshes: number;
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
  instancing: boolean;
  instancingStats: InstancingStats | null;
  frozen: boolean;
  requestLoad: (id: ModelId) => void;
  loadSucceeded: () => void;
  loadFailed: (error: string) => void;
  setPerf: (snapshot: PerfSnapshot) => void;
  setInstancing: (on: boolean) => void;
  setInstancingStats: (s: InstancingStats | null) => void;
  setFrozen: (on: boolean) => void;
  reset: () => void;
}

export const useViewerStore = create<ViewerState>((set) => ({
  status: "idle",
  modelId: null,
  error: null,
  perf: null,
  instancing: false,
  instancingStats: null,
  frozen: false,
  requestLoad: (id) => set({ status: "loading", modelId: id, error: null }),
  loadSucceeded: () => set({ status: "ready" }),
  loadFailed: (error) => set({ status: "error", error }),
  setPerf: (perf) => set({ perf }),
  setInstancing: (instancing) => set({ instancing }),
  setInstancingStats: (instancingStats) => set({ instancingStats }),
  setFrozen: (frozen) => set({ frozen }),
  reset: () => set({ status: "idle", modelId: null, error: null, perf: null, instancing: false, instancingStats: null, frozen: false }),
}));
