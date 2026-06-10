import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useViewerStore, type LogicalTree } from "../state/store";

interface FlatRow {
  id: string;
  depth: number;
}

/** Flatten the tree to only the rows whose ancestors are all expanded. */
function flatten(tree: LogicalTree, expanded: Set<string>): FlatRow[] {
  const rows: FlatRow[] = [];
  const walk = (id: string, depth: number) => {
    const node = tree.nodes[id];
    if (!node) return;
    rows.push({ id, depth });
    if (expanded.has(id)) for (const c of node.childIds) walk(c, depth + 1);
  };
  for (const r of tree.rootIds) walk(r, 0);
  return rows;
}

const panel: CSSProperties = {
  position: "absolute",
  top: 92,
  left: 12,
  zIndex: 10,
  width: 280,
  maxHeight: "70vh",
  overflowY: "auto",
  background: "rgba(0,0,0,0.6)",
  color: "#ddd",
  borderRadius: 6,
  font: "12px/1.5 ui-monospace, monospace",
  padding: 8,
};

export function HierarchyPanel() {
  const tree = useViewerStore((s) => s.tree);
  const selectedId = useViewerStore((s) => s.selectedId);
  const selectElement = useViewerStore((s) => s.selectElement);
  const [open, setOpen] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // When selection arrives (e.g. from a viewport pick), expand its ancestors so it's visible.
  useEffect(() => {
    if (!tree || !selectedId) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      let pid = tree.nodes[selectedId]?.parentId ?? null;
      while (pid) {
        next.add(pid);
        pid = tree.nodes[pid]?.parentId ?? null;
      }
      return next;
    });
  }, [selectedId, tree]);

  // Scroll the selected row into view once it's rendered.
  useEffect(() => {
    if (selectedId) rowRefs.current.get(selectedId)?.scrollIntoView({ block: "nearest" });
  }, [selectedId, expanded]);

  if (!tree) return null;

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const rows = open ? flatten(tree, expanded) : [];

  return (
    <div style={panel}>
      <button onClick={() => setOpen((o) => !o)} style={{ marginBottom: open ? 8 : 0 }}>
        {open ? "≡ Hierarchy ▾" : "≡ Hierarchy ▸"}
      </button>
      {rows.map(({ id, depth }) => {
        const node = tree.nodes[id];
        const hasChildren = node.childIds.length > 0;
        const isSel = id === selectedId;
        return (
          <div
            key={id}
            ref={(el) => {
              if (el) rowRefs.current.set(id, el);
              else rowRefs.current.delete(id);
            }}
            onClick={() => node.selectable && selectElement(id)}
            style={{
              paddingLeft: 4 + depth * 14,
              cursor: node.selectable ? "pointer" : "default",
              background: isSel ? "#ffb00033" : undefined,
              color: node.selectable ? "#ddd" : "#9aa",
              whiteSpace: "nowrap",
            }}
          >
            <span
              onClick={(e) => {
                if (hasChildren) {
                  e.stopPropagation();
                  toggle(id);
                }
              }}
              style={{ display: "inline-block", width: 12, cursor: hasChildren ? "pointer" : "default" }}
            >
              {hasChildren ? (expanded.has(id) ? "▾" : "▸") : ""}
            </span>
            {node.name}
            {node.ifcType && (
              <span style={{ color: "#6cf", marginLeft: 6 }}>{node.ifcType.replace(/^Ifc/, "")}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
