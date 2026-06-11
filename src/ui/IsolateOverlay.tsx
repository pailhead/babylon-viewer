import type { CSSProperties } from "react";
import { theme, surface } from "./theme";

export function IsolateOverlay({ active, onExit }: { active: boolean; onExit: () => void }) {
  if (!active) return null;

  return (
    <>
      <div aria-label="Isolate mode active" style={frameStyle} />
      <button type="button" onClick={onExit} style={exitButtonStyle}>
        Exit isolate mode
      </button>
    </>
  );
}

const frameStyle: CSSProperties = {
  position: "absolute",
  inset: 6,
  border: `2px solid ${theme.accent}`,
  borderRadius: theme.radius,
  boxShadow: `inset 0 0 0 1px ${theme.accentBorder}`,
  pointerEvents: "none",
  zIndex: 9,
};

const exitButtonStyle: CSSProperties = {
  ...surface,
  position: "absolute",
  top: 14,
  left: "50%",
  transform: "translateX(-50%)",
  zIndex: 12,
  height: 34,
  padding: "0 14px",
  borderRadius: theme.radius,
  border: `1px solid ${theme.accentBorder}`,
  background: theme.accentSoft,
  color: theme.accent,
  font: theme.font,
  fontWeight: 700,
  cursor: "pointer",
};
