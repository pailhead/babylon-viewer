import { theme } from "./theme";

/** Labeled range input with a live two-decimal readout. Shared by the
 *  environment panel and the material editor. */
export function Slider({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label style={{ display: "block" }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
        <span style={{ color: theme.textDim }}>{label}</span>
        <span style={{ color: theme.text, font: theme.fontMono }}>{value.toFixed(2)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        style={{ width: "100%", accentColor: theme.accent, cursor: "pointer" }}
      />
    </label>
  );
}
