import type { CSSProperties } from "react";

/**
 * Shared visual tokens so the hierarchy panel, model picker, scene toolbar and
 * perf HUD read as one system: dark translucent navy surfaces, ~10px radii, and
 * a Babylon-orange accent for the active/selected state.
 */
export const theme = {
  // Surfaces
  panelBg: "rgba(13, 18, 28, 0.72)",
  panelBorder: "1px solid rgba(255, 255, 255, 0.08)",
  radius: 10,
  blur: "blur(12px)",

  // Text
  text: "#e7ecf3",
  textDim: "#8b97a8",
  textFaint: "#5d6878",

  // Accent (active toggles, current selection)
  accent: "#ff7a18",
  accentSoft: "rgba(255, 122, 24, 0.16)",
  accentBorder: "rgba(255, 122, 24, 0.7)",

  // Interactive surfaces
  buttonBg: "rgba(255, 255, 255, 0.05)",
  buttonHover: "rgba(255, 255, 255, 0.12)",

  font: "13px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif",
  fontMono: "12px/1.5 ui-monospace, 'SF Mono', monospace",

  shadow: "0 6px 24px rgba(0, 0, 0, 0.4)",
} as const;

/** Base surface shared by floating panels/HUDs. */
export const surface: CSSProperties = {
  background: theme.panelBg,
  border: theme.panelBorder,
  borderRadius: theme.radius,
  backdropFilter: theme.blur,
  WebkitBackdropFilter: theme.blur,
  boxShadow: theme.shadow,
  color: theme.text,
};
