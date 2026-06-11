import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { useViewerStore, type LogicalTree, type ElementNode } from "../state/store";
import { theme, surface } from "./theme";
import { Tooltip } from "./Tooltip";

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
  ...surface,
  position: "absolute",
  top: 12,
  left: 12,
  bottom: 12,
  zIndex: 10,
  width: 280,
  display: "flex",
  flexDirection: "column",
  font: theme.fontMono,
  overflow: "hidden",
};

const header: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "10px 12px",
  font: theme.font,
  fontWeight: 600,
  color: theme.text,
  cursor: "pointer",
  userSelect: "none",
  borderBottom: theme.panelBorder,
};

const list: CSSProperties = {
  overflowY: "auto",
  padding: "6px 4px",
  flex: 1,
};

export function HierarchyPanel() {
  const tree = useViewerStore((s) => s.tree);
  const selectedId = useViewerStore((s) => s.selectedId);
  const selectElement = useViewerStore((s) => s.selectElement);
  const selectedIds = useViewerStore((s) => s.selectedIds);
  const toggleSelection = useViewerStore((s) => s.toggleSelection);
  const [open, setOpen] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // Fully expand the tree whenever a new model loads.
  useEffect(() => {
    setExpanded(tree ? new Set(Object.keys(tree.nodes)) : new Set());
  }, [tree]);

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
    <div style={open ? panel : { ...panel, bottom: undefined }}>
      <div style={header} onClick={() => setOpen((o) => !o)}>
        <span style={{ color: theme.textDim }}>{open ? "▾" : "▸"}</span>
        Hierarchy
      </div>
      {open && (
        <div style={list}>
          {rows.map(({ id, depth }) => (
            <Row
              key={id}
              node={tree.nodes[id]}
              depth={depth}
              selected={selectedIds.includes(id)}
              expanded={expanded.has(id)}
              onSelect={(e) => {
                if (!tree.nodes[id].selectable) return;
                if (e.shiftKey) toggleSelection(id);
                else selectElement(id);
              }}
              onToggle={() => toggle(id)}
              registerRef={(el) => {
                if (el) rowRefs.current.set(id, el);
                else rowRefs.current.delete(id);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function Row({
  node,
  depth,
  selected,
  expanded,
  onSelect,
  onToggle,
  registerRef,
}: {
  node: ElementNode;
  depth: number;
  selected: boolean;
  expanded: boolean;
  onSelect: (e: MouseEvent) => void;
  onToggle: () => void;
  registerRef: (el: HTMLDivElement | null) => void;
}) {
  const [hover, setHover] = useState(false);
  const hasChildren = node.childIds.length > 0;
  const tip = node.ifcType ? `${node.name} · ${node.ifcType.replace(/^Ifc/, "")}` : node.name;
  return (
    <Tooltip label={tip} side="right">
    <div
      ref={registerRef}
      onClick={onSelect}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: "flex",
        alignItems: "center",
        paddingLeft: 6 + depth * 14,
        paddingRight: 6,
        height: 22,
        borderRadius: 5,
        cursor: node.selectable ? "pointer" : "default",
        background: selected ? theme.accentSoft : hover ? theme.buttonHover : undefined,
        color: selected ? theme.accent : node.selectable ? theme.text : theme.textFaint,
        whiteSpace: "nowrap",
        userSelect: "none",
      }}
    >
      <span
        onClick={(e) => {
          if (hasChildren) {
            e.stopPropagation();
            onToggle();
          }
        }}
        style={{
          display: "inline-block",
          width: 14,
          flexShrink: 0,
          color: theme.textDim,
          cursor: hasChildren ? "pointer" : "default",
        }}
      >
        {hasChildren ? (expanded ? "▾" : "▸") : ""}
      </span>
      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{node.name}</span>
      {node.ifcType && (
        <span style={{ color: "#6cf", marginLeft: 6, flexShrink: 0 }}>
          {node.ifcType.replace(/^Ifc/, "")}
        </span>
      )}
    </div>
    </Tooltip>
  );
}
