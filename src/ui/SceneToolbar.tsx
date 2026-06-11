import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ENV_MAPS, MODEL_LABELS, type EnvMapId } from "../assets";
import { cycleWireframeMode, useViewerStore, type ModelId, type WireframeMode } from "../state/store";
import { theme, surface } from "./theme";
import { Tooltip } from "./Tooltip";
import { Slider } from "./Slider";

const MODEL_IDS: ModelId[] = ["hero", "fzk", "schependomlaan", "stress"];

/**
 * CAD-style vertical icon toolbar pinned to the upper-right of the viewport.
 * Left-click runs a button's action (toggle/upload/frame). A button may also
 * carry a settings disclosure panel, revealed by RIGHT-clicking it — the panel
 * floats to the left of the toolbar, aligned with its button. Only one panel is
 * open at a time; clicking outside or pressing Escape closes it.
 */
export function SceneToolbar({
  onUpload,
  onPick,
  onFrame,
  onWireframe,
  onEnvironment,
  onEnvironmentBlur,
  onEnvironmentIntensity,
  onEnvironmentMap,
  onSave,
  onUndo = () => {},
  onRedo = () => {},
}: {
  onUpload: (files: readonly File[]) => void;
  onPick: (id: ModelId) => void;
  onFrame: () => void;
  onWireframe: (mode: WireframeMode) => void;
  onEnvironment: (on: boolean) => void;
  onEnvironmentBlur: (amount: number) => void;
  onEnvironmentIntensity: (amount: number) => void;
  onEnvironmentMap: (id: EnvMapId) => void;
  onSave: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
}) {
  const status = useViewerStore((s) => s.status);
  const wireframeMode = useViewerStore((s) => s.wireframeMode);
  const environmentVisible = useViewerStore((s) => s.environmentVisible);
  const hasUnsavedChanges = useViewerStore((s) => s.hasUnsavedChanges);
  const saveInProgress = useViewerStore((s) => s.saveInProgress);
  const canUndo = useViewerStore((s) => s.canUndo);
  const canRedo = useViewerStore((s) => s.canRedo);
  const undoLabel = useViewerStore((s) => s.undoLabel);
  const redoLabel = useViewerStore((s) => s.redoLabel);
  const fileRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [openPanel, setOpenPanel] = useState<string | null>(null);

  // Dismiss the open panel on outside-click or Escape (standard popover behavior).
  useEffect(() => {
    if (!openPanel) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpenPanel(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenPanel(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openPanel]);

  const toggle = (id: string) => setOpenPanel((cur) => (cur === id ? null : id));
  return (
    <div ref={wrapRef} style={wrap}>
      <input
        ref={fileRef}
        type="file"
        multiple
        accept=".glb,.gltf,.bin,.jpg,.jpeg,.png,.webp,.ktx2,.avif"
        style={{ display: "none" }}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) onUpload(files);
          e.target.value = ""; // allow re-selecting the same file
        }}
      />
      <ToolButton
        label="Upload model package  ·  right-click for presets"
        onClick={() => fileRef.current?.click()}
        panelOpen={openPanel === "models"}
        onTogglePanel={() => toggle("models")}
        panel={
          <ModelPresetPanel
            onPick={(id) => {
              setOpenPanel(null);
              onPick(id);
            }}
          />
        }
      >
        {icons.upload}
      </ToolButton>
      <SaveToolButton
        status={status}
        hasUnsavedChanges={hasUnsavedChanges}
        saveInProgress={saveInProgress}
        onSave={onSave}
      />
      <HistoryToolButtons
        canUndo={canUndo}
        canRedo={canRedo}
        undoLabel={undoLabel}
        redoLabel={redoLabel}
        onUndo={onUndo}
        onRedo={onRedo}
      />
      <ToolButton
        label="Environment skybox  ·  right-click for maps and blur"
        active={environmentVisible}
        onClick={() => onEnvironment(!environmentVisible)}
        panelOpen={openPanel === "env"}
        onTogglePanel={() => toggle("env")}
        panel={
          <EnvironmentPanel
            onBlur={onEnvironmentBlur}
            onIntensity={onEnvironmentIntensity}
            onMap={onEnvironmentMap}
          />
        }
      >
        {icons.environment}
      </ToolButton>
      <ToolButton label="Frame camera to model" onClick={onFrame}>
        {icons.frame}
      </ToolButton>
      <ToolButton
        label={wireframeMode === "overlay" ? "Wireframe over solid" : "Wireframe"}
        active={wireframeMode !== "off"}
        onClick={() => onWireframe(cycleWireframeMode(wireframeMode))}
      >
        {icons.wireframe}
      </ToolButton>
    </div>
  );
}

export function SaveToolButton({
  status,
  hasUnsavedChanges,
  saveInProgress,
  onSave,
}: {
  status: "idle" | "loading" | "ready" | "error";
  hasUnsavedChanges: boolean;
  saveInProgress: boolean;
  onSave: () => void;
}) {
  const disabled = status !== "ready" || !hasUnsavedChanges || saveInProgress;
  const label =
    status !== "ready"
      ? "Load a model before saving"
      : saveInProgress
        ? "Saving GLB"
        : hasUnsavedChanges
          ? "Save modified GLB"
          : "No model edits to save";

  return (
    <ToolButton label={label} disabled={disabled} onClick={onSave}>
      {icons.save}
    </ToolButton>
  );
}

export function HistoryToolButtons({
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
}: {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  onUndo: () => void;
  onRedo: () => void;
}) {
  return (
    <>
      <ToolButton
        label={canUndo ? `Undo ${undoLabel ?? ""}`.trim() : "Nothing to undo"}
        disabled={!canUndo}
        onClick={onUndo}
      >
        {icons.undo}
      </ToolButton>
      <ToolButton
        label={canRedo ? `Redo ${redoLabel ?? ""}`.trim() : "Nothing to redo"}
        disabled={!canRedo}
        onClick={onRedo}
      >
        {icons.redo}
      </ToolButton>
    </>
  );
}

export function ModelPresetPanel({ onPick }: { onPick: (id: ModelId) => void }) {
  const status = useViewerStore((s) => s.status);
  const modelId = useViewerStore((s) => s.modelId);
  const loading = status === "loading";

  return <ModelPresetRows modelId={modelId} loading={loading} onPick={onPick} />;
}

export function ModelPresetRows({
  modelId,
  loading,
  onPick,
}: {
  modelId: ModelId | null;
  loading: boolean;
  onPick: (id: ModelId) => void;
}) {
  return (
    <div style={modelList}>
      {MODEL_IDS.map((id) => {
        const active = modelId === id;
        return (
          <Tooltip key={id} label={MODEL_LABELS[id]} side="left">
            <button
              type="button"
              disabled={loading}
              aria-current={active ? "true" : undefined}
              onClick={() => onPick(id)}
              style={{
                ...modelRow,
                background: active ? theme.accentSoft : "transparent",
                color: active ? theme.accent : loading ? theme.textFaint : theme.text,
                borderColor: active ? theme.accentBorder : "transparent",
                cursor: loading ? "default" : "pointer",
              }}
            >
              {MODEL_LABELS[id]}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

function ToolButton({
  children,
  label,
  active = false,
  disabled = false,
  onClick,
  panel,
  panelOpen = false,
  onTogglePanel,
}: {
  children: ReactNode;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  panel?: ReactNode;
  panelOpen?: boolean;
  onTogglePanel?: () => void;
}) {
  const [hover, setHover] = useState(false);
  const style: CSSProperties = {
    position: "relative",
    width: 40,
    height: 40,
    display: "grid",
    placeItems: "center",
    borderRadius: theme.radius,
    border: active ? `1px solid ${theme.accentBorder}` : "1px solid transparent",
    background: active ? theme.accentSoft : hover && !disabled ? theme.buttonHover : "transparent",
    color: disabled ? theme.textFaint : active ? theme.accent : hover ? theme.text : theme.textDim,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
    transition: "background 120ms, color 120ms, border-color 120ms",
    padding: 0,
  };
  return (
    <div style={{ position: "relative", display: "flex" }}>
      <Tooltip label={label} side="left">
        <button
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
          onContextMenu={(e) => {
            if (!panel) return;
            e.preventDefault(); // suppress native menu; reveal the settings panel instead
            onTogglePanel?.();
          }}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          style={style}
        >
          {children}
          {panel && <span style={panelHint} />}
        </button>
      </Tooltip>
      {panel && panelOpen && <div style={panelBox}>{panel}</div>}
    </div>
  );
}

export function EnvironmentPanel({
  onBlur,
  onIntensity,
  onMap,
}: {
  onBlur: (amount: number) => void;
  onIntensity: (amount: number) => void;
  onMap: (id: EnvMapId) => void;
}) {
  const blur = useViewerStore((s) => s.environmentBlur);
  const intensity = useViewerStore((s) => s.environmentIntensity);
  const envMapId = useViewerStore((s) => s.envMapId);
  const envMapLoading = useViewerStore((s) => s.envMapLoading);
  return (
    <div>
      <div style={panelTitle}>Environment</div>
      <label style={{ display: "block", marginBottom: 12 }}>
        <div style={mapLabelRow}>
          <span>Map</span>
          {envMapLoading && (
            <>
              <style>{spinnerKeyframes}</style>
              <span
                aria-label="Environment map loading"
                title="Loading environment map"
                style={spinnerStyle}
              />
            </>
          )}
        </div>
        <select
          value={envMapId}
          disabled={envMapLoading}
          onChange={(e) => onMap(e.target.value as EnvMapId)}
          style={{
            ...selectStyle,
            cursor: envMapLoading ? "wait" : "pointer",
            opacity: envMapLoading ? 0.72 : 1,
          }}
        >
          {ENV_MAPS.map((map) => (
            <option key={map.id} value={map.id}>
              {map.label}
            </option>
          ))}
        </select>
      </label>
      <div style={{ display: "grid", gap: 12 }}>
        <Slider label="Blur" value={blur} onChange={onBlur} />
        <Slider label="Intensity" value={intensity} max={2} onChange={onIntensity} />
      </div>
    </div>
  );
}

const wrap: CSSProperties = {
  ...surface,
  position: "absolute",
  top: 12,
  right: 12,
  zIndex: 10,
  display: "flex",
  flexDirection: "column",
  gap: 4,
  padding: 4,
};

const panelBox: CSSProperties = {
  ...surface,
  position: "absolute",
  top: 0,
  right: "100%",
  marginRight: 8,
  width: 240,
  padding: 12,
  font: theme.font,
  zIndex: 11,
};

const panelTitle: CSSProperties = {
  fontWeight: 600,
  color: theme.text,
  marginBottom: 10,
};

const modelList: CSSProperties = {
  display: "grid",
  gap: 4,
};

const modelRow: CSSProperties = {
  width: "100%",
  minWidth: 0,
  height: 34,
  padding: "0 10px",
  border: "1px solid transparent",
  borderRadius: 6,
  background: "transparent",
  color: theme.text,
  font: theme.font,
  textAlign: "left",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const mapLabelRow: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  color: theme.textDim,
  marginBottom: 6,
  minHeight: 18,
};

const selectStyle: CSSProperties = {
  width: "100%",
  minWidth: 0,
  border: theme.panelBorder,
  borderRadius: 6,
  background: theme.buttonBg,
  color: theme.text,
  font: theme.font,
  padding: "7px 8px",
  outline: "none",
  cursor: "pointer",
};

const spinnerKeyframes = "@keyframes env-map-spin { to { transform: rotate(360deg); } }";

const spinnerStyle: CSSProperties = {
  width: 13,
  height: 13,
  borderRadius: "50%",
  border: `2px solid ${theme.textFaint}`,
  borderTopColor: theme.accent,
  animation: "env-map-spin 700ms linear infinite",
};

// Tiny corner dot hinting "this button has a right-click panel".
const panelHint: CSSProperties = {
  position: "absolute",
  right: 5,
  bottom: 5,
  width: 4,
  height: 4,
  borderRadius: "50%",
  background: theme.textDim,
};

// 20px stroke icons inheriting `currentColor` from the button.
const svg = (children: ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);

const icons = {
  upload: svg(
    <>
      <path d="M12 16V4" />
      <path d="M7 9l5-5 5 5" />
      <path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" />
    </>
  ),
  environment: svg(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z" />
    </>
  ),
  frame: svg(
    <>
      <path d="M4 9V5a1 1 0 0 1 1-1h4" />
      <path d="M20 9V5a1 1 0 0 0-1-1h-4" />
      <path d="M4 15v4a1 1 0 0 0 1 1h4" />
      <path d="M20 15v4a1 1 0 0 1-1 1h-4" />
    </>
  ),
  wireframe: svg(
    <>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
      <path d="M12 3v18" />
      <path d="M4 7.5l8 4.5 8-4.5" />
    </>
  ),
  save: svg(
    <>
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <path d="M17 21v-8H7v8" />
      <path d="M7 3v5h8" />
    </>
  ),
  undo: svg(
    <>
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h11a5 5 0 0 1 0 10h-3" />
    </>
  ),
  redo: svg(
    <>
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H9a5 5 0 0 0 0 10h3" />
    </>
  ),
} as const;
