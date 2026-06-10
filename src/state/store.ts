import { create } from "zustand";
import { DEFAULT_ENV_MAP_ID, type EnvMapId } from "../assets";
import { DEFAULT_ENVIRONMENT_BLUR } from "../viewerDefaults";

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

export interface ElementNode {
  id: string;
  name: string;
  ifcType?: string;
  parentId: string | null;
  childIds: string[];
  /** False for pure transform/group nodes (no geometry) — not pickable. */
  selectable: boolean;
}

export interface LogicalTree {
  rootIds: string[];
  nodes: Record<string, ElementNode>;
}

interface ViewerState {
  status: LoadStatus;
  modelId: ModelId | null;
  error: string | null;
  perf: PerfSnapshot | null;
  instancing: boolean;
  instancingStats: InstancingStats | null;
  frozen: boolean;
  wireframe: boolean;
  environmentVisible: boolean;
  environmentBlur: number;
  envMapId: EnvMapId;
  tree: LogicalTree | null;
  selectedId: string | null;
  requestLoad: (id: ModelId) => void;
  /** Begin loading an uploaded file: no preset modelId is highlighted. */
  requestLoadCustom: () => void;
  loadSucceeded: () => void;
  loadFailed: (error: string) => void;
  setPerf: (snapshot: PerfSnapshot) => void;
  setInstancing: (on: boolean) => void;
  setInstancingStats: (s: InstancingStats | null) => void;
  setFrozen: (on: boolean) => void;
  setWireframe: (on: boolean) => void;
  setEnvironmentVisible: (on: boolean) => void;
  setEnvironmentBlur: (amount: number) => void;
  setEnvMap: (id: EnvMapId) => void;
  setTree: (tree: LogicalTree | null) => void;
  selectElement: (id: string | null) => void;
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
  wireframe: false,
  environmentVisible: true,
  environmentBlur: DEFAULT_ENVIRONMENT_BLUR,
  envMapId: DEFAULT_ENV_MAP_ID,
  tree: null,
  selectedId: null,
  requestLoad: (id) => set({ status: "loading", modelId: id, error: null, tree: null, selectedId: null }),
  requestLoadCustom: () => set({ status: "loading", modelId: null, error: null, tree: null, selectedId: null }),
  loadSucceeded: () => set({ status: "ready" }),
  loadFailed: (error) => set({ status: "error", error }),
  setPerf: (perf) => set({ perf }),
  setInstancing: (instancing) => set({ instancing }),
  setInstancingStats: (instancingStats) => set({ instancingStats }),
  setFrozen: (frozen) => set({ frozen }),
  setWireframe: (wireframe) => set({ wireframe }),
  setEnvironmentVisible: (environmentVisible) => set({ environmentVisible }),
  setEnvironmentBlur: (environmentBlur) => set({ environmentBlur }),
  setEnvMap: (envMapId) => set({ envMapId }),
  setTree: (tree) => set({ tree }),
  selectElement: (selectedId) => set({ selectedId }),
  reset: () => set({ status: "idle", modelId: null, error: null, perf: null, instancing: false, instancingStats: null, frozen: false, wireframe: false, environmentVisible: true, environmentBlur: DEFAULT_ENVIRONMENT_BLUR, envMapId: DEFAULT_ENV_MAP_ID, tree: null, selectedId: null }),
}));
