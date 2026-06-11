import { type CSSProperties } from "react";
import { theme } from "./theme";

/** Labeled native color swatch with a hex readout. `value` is an sRGB hex string;
 *  conversion to/from the material's linear color happens in the caller. */
export function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string; // sRGB hex "#rrggbb"
  onChange: (hex: string) => void;
}) {
  return (
    <label style={row}>
      <span style={{ color: theme.textDim }}>{label}</span>
      <span style={right}>
        <input
          type="color"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.currentTarget.value)}
          style={swatch}
        />
        <span style={{ color: theme.text, font: theme.fontMono }}>{value}</span>
      </span>
    </label>
  );
}

const row: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
};

const right: CSSProperties = { display: "flex", alignItems: "center", gap: 8 };

const swatch: CSSProperties = {
  width: 28,
  height: 18,
  padding: 0,
  border: theme.panelBorder,
  borderRadius: 4,
  background: "transparent",
  cursor: "pointer",
};
