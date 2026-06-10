import { useViewerStore } from "../state/store";

/** Toggles the static world-matrix freeze (Babylon's matrixAutoUpdate=false). Watch the
 *  CPU figure in the perf HUD flip ON vs OFF: the delta is the per-frame matrix-sync cost. */
export function FreezeToggle({ onToggle }: { onToggle: (on: boolean) => void }) {
  const on = useViewerStore((s) => s.frozen);
  return (
    <div style={{ position: "absolute", top: 92, left: 12, zIndex: 10, font: "12px/1.5 ui-monospace, monospace" }}>
      <button
        onClick={() => onToggle(!on)}
        style={{ padding: "6px 10px", fontWeight: on ? 700 : 400, background: on ? "#2b6" : undefined }}
      >
        Freeze matrices: {on ? "ON" : "OFF"}
      </button>
      <span style={{ marginLeft: 8, color: "#bcd6ff" }}>matrixAutoUpdate=false</span>
    </div>
  );
}
