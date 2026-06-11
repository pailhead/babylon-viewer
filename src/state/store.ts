import { create } from "zustand";
import { DEFAULT_ENV_MAP_ID, type EnvMapId } from "../assets";
import { DEFAULT_ENVIRONMENT_BLUR, DEFAULT_ENVIRONMENT_INTENSITY } from "../viewerDefaults";

export type ModelId = "hero" | "fzk" | "schependomlaan" | "stress";
export type LoadStatus = "idle" | "loading" | "ready" | "error";
export type WireframeMode = "off" | "lines" | "overlay";

/** Advance the wireframe toolbar button: off -> lines (replace fill) -> overlay (over solid) -> off. */
export function cycleWireframeMode(mode: WireframeMode): WireframeMode {
  switch (mode) {
    case "off":
      return "lines";
    case "lines":
      return "overlay";
    case "overlay":
      return "off";
  }
}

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
  /** Scene visibility tracked for hierarchy row state. Hidden rows remain listed. */
  visible: boolean;
  /** True when the mesh has an editable (PBR) material, so its row shows the material icon. */
  hasMaterial?: boolean;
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
  wireframeMode: WireframeMode;
  environmentVisible: boolean;
  environmentBlur: number;
  environmentIntensity: number;
  envMapId: EnvMapId;
  envMapLoading: boolean;
  tree: LogicalTree | null;
  selectedId: string | null;
  /** Full multi-selection. `selectedId` is kept = `selectedIds[0] ?? null` for back-compat. */
  selectedIds: string[];
  /** True while the viewport is temporarily showing only the isolated selection snapshot. */
  isolateMode: boolean;
  /** True after a model mutation that should be included in exported GLB output. */
  hasUnsavedChanges: boolean;
  /** True while a GLB export/download is in progress. */
  saveInProgress: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  requestLoad: (id: ModelId) => void;
  /** Begin loading an uploaded file: no preset modelId is highlighted. */
  requestLoadCustom: () => void;
  loadSucceeded: () => void;
  loadFailed: (error: string) => void;
  setPerf: (snapshot: PerfSnapshot) => void;
  setInstancing: (on: boolean) => void;
  setInstancingStats: (s: InstancingStats | null) => void;
  setFrozen: (on: boolean) => void;
  setWireframeMode: (mode: WireframeMode) => void;
  setEnvironmentVisible: (on: boolean) => void;
  setEnvironmentBlur: (amount: number) => void;
  setEnvironmentIntensity: (amount: number) => void;
  setEnvMap: (id: EnvMapId) => void;
  setEnvMapLoading: (loading: boolean) => void;
  setTree: (tree: LogicalTree | null) => void;
  selectElement: (id: string | null) => void;
  /** Add `id` if absent, remove it if present (shift-click path). */
  toggleSelection: (id: string) => void;
  /** Remove ids that were hidden or deleted, keeping `selectedId` in sync. */
  pruneSelection: (ids: string[]) => void;
  clearSelection: () => void;
  setIsolateMode: (on: boolean) => void;
  markUnsavedChanges: () => void;
  clearUnsavedChanges: () => void;
  setSaveInProgress: (on: boolean) => void;
  setHistory: (state: { canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }) => void;
  /** Replace the full multi-selection (used by undo/redo re-selection). */
  setSelectedIds: (ids: string[]) => void;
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
  wireframeMode: "off",
  environmentVisible: true,
  environmentBlur: DEFAULT_ENVIRONMENT_BLUR,
  environmentIntensity: DEFAULT_ENVIRONMENT_INTENSITY,
  envMapId: DEFAULT_ENV_MAP_ID,
  envMapLoading: false,
  tree: null,
  selectedId: null,
  selectedIds: [],
  isolateMode: false,
  hasUnsavedChanges: false,
  saveInProgress: false,
  canUndo: false,
  canRedo: false,
  undoLabel: null,
  redoLabel: null,
  requestLoad: (id) => set({ status: "loading", modelId: id, error: null, tree: null, selectedId: null, selectedIds: [], isolateMode: false, hasUnsavedChanges: false, saveInProgress: false, canUndo: false, canRedo: false, undoLabel: null, redoLabel: null }),
  requestLoadCustom: () => set({ status: "loading", modelId: null, error: null, tree: null, selectedId: null, selectedIds: [], isolateMode: false, hasUnsavedChanges: false, saveInProgress: false, canUndo: false, canRedo: false, undoLabel: null, redoLabel: null }),
  loadSucceeded: () => set({ status: "ready" }),
  loadFailed: (error) => set({ status: "error", error }),
  setPerf: (perf) => set({ perf }),
  setInstancing: (instancing) => set({ instancing }),
  setInstancingStats: (instancingStats) => set({ instancingStats }),
  setFrozen: (frozen) => set({ frozen }),
  setWireframeMode: (wireframeMode) => set({ wireframeMode }),
  setEnvironmentVisible: (environmentVisible) => set({ environmentVisible }),
  setEnvironmentBlur: (environmentBlur) => set({ environmentBlur }),
  setEnvironmentIntensity: (environmentIntensity) => set({ environmentIntensity }),
  setEnvMap: (envMapId) => set({ envMapId }),
  setEnvMapLoading: (envMapLoading) => set({ envMapLoading }),
  setTree: (tree) => set({ tree }),
  selectElement: (id) => set({ selectedIds: id ? [id] : [], selectedId: id }),
  toggleSelection: (id) =>
    set((s) => {
      const selectedIds = s.selectedIds.includes(id)
        ? s.selectedIds.filter((x) => x !== id)
        : [...s.selectedIds, id];
      return { selectedIds, selectedId: selectedIds[0] ?? null };
    }),
  pruneSelection: (ids) =>
    set((s) => {
      const remove = new Set(ids);
      const selectedIds = s.selectedIds.filter((id) => !remove.has(id));
      return { selectedIds, selectedId: selectedIds[0] ?? null };
    }),
  clearSelection: () => set({ selectedIds: [], selectedId: null }),
  setIsolateMode: (isolateMode) => set({ isolateMode }),
  markUnsavedChanges: () => set({ hasUnsavedChanges: true }),
  clearUnsavedChanges: () => set({ hasUnsavedChanges: false }),
  setSaveInProgress: (saveInProgress) => set({ saveInProgress }),
  setHistory: (h) => set({ canUndo: h.canUndo, canRedo: h.canRedo, undoLabel: h.undoLabel, redoLabel: h.redoLabel }),
  setSelectedIds: (ids) => set({ selectedIds: ids, selectedId: ids[0] ?? null }),
  reset: () => set({ status: "idle", modelId: null, error: null, perf: null, instancing: false, instancingStats: null, frozen: false, wireframeMode: "off", environmentVisible: true, environmentBlur: DEFAULT_ENVIRONMENT_BLUR, environmentIntensity: DEFAULT_ENVIRONMENT_INTENSITY, envMapId: DEFAULT_ENV_MAP_ID, envMapLoading: false, tree: null, selectedId: null, selectedIds: [], isolateMode: false, hasUnsavedChanges: false, saveInProgress: false, canUndo: false, canRedo: false, undoLabel: null, redoLabel: null }),
}));
