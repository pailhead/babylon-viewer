import * as RP from "@radix-ui/react-popover";
import { useState, type CSSProperties } from "react";
import { theme, surface } from "./theme";
import { Slider } from "./Slider";
import { ColorField } from "./ColorField";
import type { MaterialState, MaterialProp } from "../engine/materialEditing";

export function MaterialEditorPopover({
  nodeId,
  nodeName,
  getState,
  onChange,
  onEditBegin,
  onEditCommit,
}: {
  nodeId: string;
  nodeName: string;
  getState: (id: string) => MaterialState | null;
  onChange: (id: string, prop: MaterialProp, value: number | string) => void;
  onEditBegin?: (id: string) => void;
  onEditCommit?: (id: string) => void;
}) {
  const [state, setState] = useState<MaterialState | null>(null);

  function handleOpenChange(open: boolean) {
    if (open) {
      onEditBegin?.(nodeId);
      setState(getState(nodeId));
    } else {
      onEditCommit?.(nodeId);
      setState(null);
    }
  }

  function edit(prop: MaterialProp, value: number | string) {
    onChange(nodeId, prop, value);
    setState((prev) => (prev ? ({ ...prev, [prop]: value } as MaterialState) : prev));
  }

  return (
    <RP.Root onOpenChange={handleOpenChange}>
      <RP.Trigger asChild>
        <button
          type="button"
          aria-label={`Edit material of ${nodeName}`}
          title={`Edit material of ${nodeName}`}
          onClick={(e) => e.stopPropagation()}
          style={triggerButton}
        >
          <MaterialIcon />
        </button>
      </RP.Trigger>
      <RP.Portal>
        <RP.Content
          side="right"
          align="start"
          sideOffset={8}
          style={panel}
          onClick={(e) => e.stopPropagation()}
        >
          {state ? (
            <MaterialControls state={state} onEdit={edit} />
          ) : (
            <div style={{ color: theme.textFaint }}>Material unavailable</div>
          )}
        </RP.Content>
      </RP.Portal>
    </RP.Root>
  );
}

export function MaterialControls({
  state,
  onEdit,
}: {
  state: MaterialState;
  onEdit: (prop: MaterialProp, value: number | string) => void;
}) {
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div>
        <div style={title}>{state.name || "Material"}</div>
        <div style={caption}>
          {state.sharedCount > 1 ? `Shared by ${state.sharedCount} elements` : "Used by 1 element"}
        </div>
      </div>
      <ColorField label="Base color" value={state.baseColor} onChange={(hex) => onEdit("baseColor", hex)} />
      <Slider label="Metallic" value={state.metallic} onChange={(v) => onEdit("metallic", v)} />
      <Slider label="Roughness" value={state.roughness} onChange={(v) => onEdit("roughness", v)} />
      <ColorField label="Emissive" value={state.emissive} onChange={(hex) => onEdit("emissive", hex)} />
      <Slider label="Alpha" value={state.alpha} onChange={(v) => onEdit("alpha", v)} />
    </div>
  );
}

function MaterialIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M7 14a5 5 0 0 1 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

// Matches the eye/trash row-action buttons in HierarchyPanel.
const triggerButton: CSSProperties = {
  width: 20,
  height: 20,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 0,
  border: "none",
  borderRadius: 4,
  background: "transparent",
  color: theme.textDim,
  cursor: "pointer",
};

const panel: CSSProperties = {
  ...surface,
  width: 240,
  padding: 12,
  font: theme.font,
  zIndex: 11,
};

const title: CSSProperties = { fontWeight: 600, color: theme.text };

const caption: CSSProperties = { color: theme.textDim, fontSize: 11, marginTop: 2 };
