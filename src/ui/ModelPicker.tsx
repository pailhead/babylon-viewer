import { useViewerStore, type ModelId } from "../state/store";
import { MODEL_LABELS } from "../assets";

const IDS: ModelId[] = ["hero", "fzk", "schependomlaan", "stress"];

export function ModelPicker({ onPick }: { onPick: (id: ModelId) => void }) {
  const { status, modelId, error } = useViewerStore();
  return (
    <div style={{ position: "absolute", top: 12, left: 12, display: "flex", gap: 8, zIndex: 10 }}>
      {IDS.map((id) => (
        <button
          key={id}
          disabled={status === "loading"}
          onClick={() => onPick(id)}
          style={{ padding: "6px 10px", fontWeight: modelId === id ? 700 : 400 }}
        >
          {MODEL_LABELS[id]}
        </button>
      ))}
      <span style={{ alignSelf: "center", color: "#bbb", fontSize: 12 }}>
        {status}{error ? `: ${error}` : ""}
      </span>
    </div>
  );
}
