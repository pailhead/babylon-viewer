import type { CSSProperties } from "react";
import { useViewerStore } from "../state/store";

const row: CSSProperties = { display: "flex", justifyContent: "space-between", gap: 16 };

export function PerfHud() {
  const perf = useViewerStore((s) => s.perf); // selector: only re-renders on perf change
  if (!perf) return null;
  return (
    <div
      style={{
        position: "absolute", top: 12, right: 12, zIndex: 10,
        padding: "8px 12px", borderRadius: 6,
        background: "rgba(0,0,0,0.6)", color: "#8fef8f",
        font: "12px/1.6 ui-monospace, monospace", minWidth: 150,
      }}
    >
      <div style={row}><span>FPS</span><b>{perf.fps}</b></div>
      <div style={row}><span>CPU</span><b>{perf.cpuMs} ms</b></div>
      <div style={row}><span>· eval</span><b>{perf.evalMs} ms</b></div>
      <div style={row}><span>· render</span><b>{perf.renderMs} ms</b></div>
      <div style={row}><span>Draw calls</span><b>{perf.drawCalls}</b></div>
      <div style={row}><span>Meshes</span><b>{perf.activeMeshes}/{perf.totalMeshes}</b></div>
    </div>
  );
}
