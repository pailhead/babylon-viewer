import { useViewerStore } from "../state/store";

export function InstancingToggle({ onToggle }: { onToggle: (on: boolean) => void }) {
  const on = useViewerStore((s) => s.instancing);
  const stats = useViewerStore((s) => s.instancingStats);
  return (
    <div style={{ position: "absolute", top: 52, left: 12, zIndex: 10, font: "12px/1.5 ui-monospace, monospace" }}>
      <button
        onClick={() => onToggle(!on)}
        style={{ padding: "6px 10px", fontWeight: on ? 700 : 400, background: on ? "#2b6" : undefined }}
      >
        Instancing: {on ? "ON" : "OFF"}
      </button>
      {on && stats && (
        <span style={{ marginLeft: 8, color: "#bcd6ff" }}>
          {stats.groupsInstanced} groups · {stats.instancesCreated} instances batched
        </span>
      )}
    </div>
  );
}
