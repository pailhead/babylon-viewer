import { useState, type CSSProperties } from "react";
import { useViewerStore, type ModelId } from "../state/store";
import { MODEL_LABELS } from "../assets";
import { theme, surface } from "./theme";

const IDS: ModelId[] = ["hero", "fzk", "schependomlaan", "stress"];

/** Floating segmented control, centered along the bottom edge of the viewport. */
export function ModelPicker({ onPick }: { onPick: (id: ModelId) => void }) {
  const { status, modelId, error } = useViewerStore();
  const loading = status === "loading";

  return (
    <div style={wrap}>
      <div style={pill}>
        {IDS.map((id) => (
          <Segment
            key={id}
            active={modelId === id}
            disabled={loading}
            onClick={() => onPick(id)}
          >
            {MODEL_LABELS[id]}
          </Segment>
        ))}
      </div>
      {(loading || error) && (
        <div style={{ ...status_, color: error ? "#ff8a8a" : theme.textDim }}>
          {error ? `Error: ${error}` : "Loading…"}
        </div>
      )}
    </div>
  );
}

function Segment({
  children,
  active,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  active: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const [hover, setHover] = useState(false);
  const style: CSSProperties = {
    padding: "8px 16px",
    border: "none",
    borderRadius: theme.radius - 3,
    background: active ? theme.accent : hover && !disabled ? theme.buttonHover : "transparent",
    color: active ? "#1a1207" : disabled ? theme.textFaint : hover ? theme.text : theme.textDim,
    fontWeight: active ? 600 : 500,
    font: theme.font,
    cursor: disabled ? "default" : "pointer",
    whiteSpace: "nowrap",
    transition: "background 120ms, color 120ms",
  };
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={style}
    >
      {children}
    </button>
  );
}

const wrap: CSSProperties = {
  position: "absolute",
  bottom: 20,
  left: "50%",
  transform: "translateX(-50%)",
  zIndex: 10,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 8,
};

const pill: CSSProperties = {
  ...surface,
  display: "flex",
  gap: 2,
  padding: 4,
  borderRadius: theme.radius,
};

const status_: CSSProperties = {
  font: theme.fontMono,
  padding: "2px 8px",
};
