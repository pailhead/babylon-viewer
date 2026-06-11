import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { useViewerStore, type LogicalTree, type ElementNode } from "../state/store";
import { theme, surface } from "./theme";
import { Tooltip } from "./Tooltip";
import { MaterialEditorPopover } from "./MaterialEditorPopover";
import type { MaterialState, MaterialProp, MaterialTextureSlot, TextureChoice } from "../engine/materialEditing";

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

const rowActions: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 2,
  marginLeft: 4,
  flexShrink: 0,
};

const actionButton: CSSProperties = {
  width: 20,
  height: 20,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 0,
  border: "none",
  borderRadius: 4,
  background: "transparent",
  color: theme.textDim,
  cursor: "pointer",
};

const rowName: CSSProperties = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  minWidth: 0,
  flex: "1 1 auto",
};

const renameInput: CSSProperties = {
  flex: "1 1 auto",
  minWidth: 0,
  height: 20,
  padding: "0 4px",
  border: `1px solid ${theme.accentBorder}`,
  borderRadius: 4,
  outline: "none",
  background: "rgba(0, 0, 0, 0.28)",
  color: theme.text,
  font: "inherit",
};

interface HierarchyPanelProps {
  onHide?: (id: string) => void;
  onVisibilityChange?: (id: string, visible: boolean) => void;
  onDelete?: (id: string) => void;
  onRename?: (id: string, name: string) => void;
  getMaterialState?: (id: string) => MaterialState | null;
  onMaterialChange?: (id: string, prop: MaterialProp, value: number | string) => void;
  listTextures?: () => TextureChoice[];
  onTextureChange?: (id: string, slot: MaterialTextureSlot, textureId: string | null) => void;
  onMaterialEditBegin?: (id: string) => void;
  onMaterialEditCommit?: (id: string) => void;
}

export function HierarchyPanel({
  onHide,
  onVisibilityChange,
  onDelete,
  onRename,
  getMaterialState,
  onMaterialChange,
  listTextures,
  onTextureChange,
  onMaterialEditBegin,
  onMaterialEditCommit,
}: HierarchyPanelProps = {}) {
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
            <HierarchyRow
              key={id}
              node={tree.nodes[id]}
              depth={depth}
              selected={selectedIds.includes(id)}
              expanded={expanded.has(id)}
              onSelect={(e) => {
                if (!tree.nodes[id].selectable || !tree.nodes[id].visible) return;
                if (e.shiftKey) toggleSelection(id);
                else selectElement(id);
              }}
              onToggle={() => toggle(id)}
              onHide={onHide}
              onVisibilityChange={onVisibilityChange}
              onDelete={onDelete}
              onRename={onRename}
              getMaterialState={getMaterialState}
              onMaterialChange={onMaterialChange}
              listTextures={listTextures}
              onTextureChange={onTextureChange}
              onMaterialEditBegin={onMaterialEditBegin}
              onMaterialEditCommit={onMaterialEditCommit}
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

export function HierarchyRow({
  node,
  depth,
  selected,
  expanded,
  onSelect,
  onToggle,
  onHide,
  onVisibilityChange,
  onDelete,
  onRename,
  getMaterialState,
  onMaterialChange,
  listTextures,
  onTextureChange,
  onMaterialEditBegin,
  onMaterialEditCommit,
  registerRef,
  editing = false,
}: {
  node: ElementNode;
  depth: number;
  selected: boolean;
  expanded: boolean;
  onSelect: (e: MouseEvent) => void;
  onToggle: () => void;
  onHide?: (id: string) => void;
  onVisibilityChange?: (id: string, visible: boolean) => void;
  onDelete?: (id: string) => void;
  onRename?: (id: string, name: string) => void;
  getMaterialState?: (id: string) => MaterialState | null;
  onMaterialChange?: (id: string, prop: MaterialProp, value: number | string) => void;
  listTextures?: () => TextureChoice[];
  onTextureChange?: (id: string, slot: MaterialTextureSlot, textureId: string | null) => void;
  onMaterialEditBegin?: (id: string) => void;
  onMaterialEditCommit?: (id: string) => void;
  registerRef: (el: HTMLDivElement | null) => void;
  editing?: boolean;
}) {
  const [hover, setHover] = useState(false);
  const [editingName, setEditingName] = useState(editing);
  const [draftName, setDraftName] = useState(node.name);
  const inputRef = useRef<HTMLInputElement>(null);
  const editingRef = useRef(editing);
  const hasChildren = node.childIds.length > 0;
  const visible = node.visible !== false;
  const tip = node.ifcType ? `${node.name} · ${node.ifcType.replace(/^Ifc/, "")}` : node.name;

  useEffect(() => {
    editingRef.current = editingName;
    if (editingName) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingName]);

  useEffect(() => {
    if (!editingName) setDraftName(node.name);
  }, [editingName, node.name]);

  function startRename(e: MouseEvent) {
    if (!onRename) return;
    e.preventDefault();
    e.stopPropagation();
    editingRef.current = true;
    setDraftName(node.name);
    setEditingName(true);
  }

  function commitRename() {
    if (!editingRef.current) return;
    editingRef.current = false;
    setEditingName(false);
    onRename?.(node.id, draftName);
  }

  function cancelRename() {
    if (!editingRef.current) return;
    editingRef.current = false;
    setDraftName(node.name);
    setEditingName(false);
  }

  return (
    <Tooltip label={tip} side="right">
      <div
        ref={registerRef}
        onClick={(e) => {
          if (!editingName) onSelect(e);
        }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        style={{
          display: "flex",
          alignItems: "center",
          paddingLeft: 6 + depth * 14,
          paddingRight: 4,
          height: 24,
          borderRadius: 5,
          cursor: node.selectable && visible ? "pointer" : "default",
          background: selected ? theme.accentSoft : hover ? theme.buttonHover : undefined,
          color: selected ? theme.accent : node.selectable && visible ? theme.text : theme.textFaint,
          opacity: visible ? 1 : 0.55,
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
        {editingName ? (
          <input
            ref={inputRef}
            aria-label={`Rename ${node.name}`}
            value={draftName}
            onBlur={commitRename}
            onChange={(e) => setDraftName(e.currentTarget.value)}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitRename();
              } else if (e.key === "Escape") {
                e.preventDefault();
                cancelRename();
              }
            }}
            style={renameInput}
          />
        ) : (
          <span onContextMenu={startRename} style={rowName}>
            {node.name}
          </span>
        )}
        {node.ifcType && (
          <span style={{ color: "#6cf", marginLeft: 6, flexShrink: 0 }}>
            {node.ifcType.replace(/^Ifc/, "")}
          </span>
        )}
        <span style={rowActions}>
          {node.hasMaterial && getMaterialState && onMaterialChange && (
            <MaterialEditorPopover
              nodeId={node.id}
              nodeName={node.name}
              getState={getMaterialState}
              onChange={onMaterialChange}
              listTextures={listTextures}
              onTextureChange={onTextureChange}
              onEditBegin={onMaterialEditBegin}
              onEditCommit={onMaterialEditCommit}
            />
          )}
          {(onVisibilityChange || onHide) && (
            <button
              type="button"
              aria-label={visible ? `Hide ${node.name}` : `Show ${node.name}`}
              title={visible ? `Hide ${node.name}` : `Show ${node.name}`}
              onClick={(e) => {
                e.stopPropagation();
                if (onVisibilityChange) onVisibilityChange(node.id, !visible);
                else if (visible) onHide?.(node.id);
              }}
              style={{
                ...actionButton,
                color: visible ? theme.textDim : theme.text,
                cursor: "pointer",
              }}
            >
              {visible ? <EyeIcon /> : <EyeOffIcon />}
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              aria-label={`Delete ${node.name}`}
              title={`Delete ${node.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onDelete(node.id);
              }}
              style={actionButton}
            >
              <TrashIcon />
            </button>
          )}
        </span>
      </div>
    </Tooltip>
  );
}

function EyeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.5 5.4A9.9 9.9 0 0 1 12 5c6 0 9.5 7 9.5 7a17.8 17.8 0 0 1-3.1 4.1M6.7 6.7C3.9 8.5 2.5 12 2.5 12S6 19 12 19c1 0 1.9-.2 2.7-.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
