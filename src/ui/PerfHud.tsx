import type { CSSProperties } from "react";
import { useViewerStore } from "../state/store";
import { theme, surface } from "./theme";

const row: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 20 };
const dim: CSSProperties = { color: theme.textDim };
const val: CSSProperties = { color: "#8fef8f", fontWeight: 600 };

export function PerfHud() {
  const perf = useViewerStore((s) => s.perf); // selector: only re-renders on perf change
  if (!perf) return null;
  return (
    <div
      style={{
        ...surface,
        position: "absolute", bottom: 20, right: 12, zIndex: 10,
        padding: "10px 14px",
        font: theme.fontMono, minWidth: 160,
      }}
    >
      <div style={row}><span style={dim}>FPS</span><b style={val}>{perf.fps}</b></div>
      <div style={row}><span style={dim}>CPU</span><b style={val}>{perf.cpuMs} ms</b></div>
      <div style={row}><span style={{ ...dim, paddingLeft: 8 }}>· eval</span><b style={val}>{perf.evalMs} ms</b></div>
      <div style={row}><span style={{ ...dim, paddingLeft: 8 }}>· render</span><b style={val}>{perf.renderMs} ms</b></div>
      <div style={row}><span style={dim}>Draw calls</span><b style={val}>{perf.drawCalls}</b></div>
      <div style={row}><span style={dim}>Meshes</span><b style={val}>{perf.activeMeshes}/{perf.totalMeshes}</b></div>
    </div>
  );
}
