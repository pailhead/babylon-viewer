import * as RP from "@radix-ui/react-popover";
import { useState, type CSSProperties } from "react";
import { theme, surface } from "./theme";
import { Slider } from "./Slider";
import { ColorField } from "./ColorField";
import { TEXTURE_SLOTS } from "../engine/materialEditing";
import type { MaterialState, MaterialProp, MaterialTextureSlot, TextureChoice } from "../engine/materialEditing";

export function MaterialEditorPopover({
  nodeId,
  nodeName,
  getState,
  onChange,
  listTextures,
  onTextureChange,
  onEditBegin,
  onEditCommit,
}: {
  nodeId: string;
  nodeName: string;
  getState: (id: string) => MaterialState | null;
  onChange: (id: string, prop: MaterialProp, value: number | string) => void;
  listTextures?: () => TextureChoice[];
  onTextureChange?: (id: string, slot: MaterialTextureSlot, textureId: string | null) => void;
  onEditBegin?: (id: string) => void;
  onEditCommit?: (id: string) => void;
}) {
  const [state, setState] = useState<MaterialState | null>(null);
  const [available, setAvailable] = useState<TextureChoice[]>([]);

  function handleOpenChange(open: boolean) {
    if (open) {
      onEditBegin?.(nodeId);
      setState(getState(nodeId));
      setAvailable(listTextures ? listTextures() : []);
    } else {
      onEditCommit?.(nodeId);
      setState(null);
      setAvailable([]);
    }
  }

  function editTexture(slot: MaterialTextureSlot, textureId: string | null) {
    onTextureChange?.(nodeId, slot, textureId);
    setState((prev) =>
      prev ? { ...prev, textures: { ...(prev.textures ?? EMPTY_TEXTURES), [slot]: textureId } } : prev,
    );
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
            <MaterialControls
              state={state}
              onEdit={edit}
              availableTextures={onTextureChange ? available : undefined}
              onTexture={editTexture}
            />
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
  availableTextures,
  onTexture,
}: {
  state: MaterialState;
  onEdit: (prop: MaterialProp, value: number | string) => void;
  availableTextures?: TextureChoice[];
  onTexture?: (slot: MaterialTextureSlot, textureId: string | null) => void;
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
      {availableTextures && onTexture && (
        <div style={{ display: "grid", gap: 8 }}>
          <div style={caption}>Textures</div>
          {TEXTURE_SLOTS.map(({ slot, label }) => (
            <TextureSelect
              key={slot}
              label={label}
              value={state.textures?.[slot] ?? ""}
              choices={availableTextures}
              onChange={(textureId) => onTexture(slot, textureId)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TextureSelect({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string;
  choices: TextureChoice[];
  onChange: (textureId: string | null) => void;
}) {
  return (
    <label style={texRow}>
      <span style={{ color: theme.textDim }}>{label}</span>
      <select
        aria-label={`${label} texture`}
        value={value}
        onChange={(e) => onChange(e.currentTarget.value || null)}
        style={texSelect}
      >
        <option value="">None</option>
        {choices.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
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

const EMPTY_TEXTURES: Record<MaterialTextureSlot, string | null> = {
  baseColor: null,
  normal: null,
  metallicRoughness: null,
  emissive: null,
  occlusion: null,
};

const texRow: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
};

const texSelect: CSSProperties = {
  flex: "0 1 140px",
  minWidth: 0,
  border: theme.panelBorder,
  borderRadius: 6,
  background: theme.buttonBg,
  color: theme.text,
  font: theme.font,
  padding: "4px 6px",
  outline: "none",
  cursor: "pointer",
};
