import { useViewerStore } from "../state/store";

export function WorkerPanel() {
  const b = useViewerStore((s) => s.hashBench);
  if (!b) return null;
  const speedup = b.workerRoundTripMs > 0 ? (b.inlineMs / b.workerRoundTripMs).toFixed(1) : "-";
  return (
    <div
      style={{
        position: "absolute", bottom: 12, left: 12, zIndex: 10,
        padding: "8px 12px", borderRadius: 6,
        background: "rgba(0,0,0,0.6)", color: "#bcd6ff",
        font: "12px/1.5 ui-monospace, monospace", maxWidth: 320,
      }}
    >
      <div style={{ color: "#fff", marginBottom: 4 }}>Geometry hashing — {b.meshCount} meshes ({b.megabytes} MB)</div>
      <div>main-thread inline: <b>{b.inlineMs} ms</b> (blocks render)</div>
      <div>worker round-trip: <b>{b.workerRoundTripMs} ms</b> (main stays free)</div>
      <div style={{ color: "#9f9" }}>transferables move {b.megabytes} MB off-thread — {speedup}× speedup</div>
    </div>
  );
}
