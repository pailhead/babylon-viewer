import type { LogicalTree } from "../state/store";

type ConfirmFn = (message: string) => boolean;
type SubtreeAction = (ids: string[]) => string[];
type HideAction = (id: string) => string[];
type VisibilityAction = (id: string, visible: boolean) => string[];
type PruneAction = (ids: string[]) => void;
type MarkDirtyAction = () => void;
type RenameAction = (id: string, name: string) => boolean;

export function deleteConfirmationMessage(tree: LogicalTree | null, ids: string[]): string {
  if (ids.length === 1) {
    const name = tree?.nodes[ids[0]]?.name ?? ids[0];
    return `Delete "${name}" and its descendants? This cannot be undone.`;
  }
  return `Delete ${ids.length} selected hierarchy items and their descendants? This cannot be undone.`;
}

export function confirmHierarchyDelete(confirm: ConfirmFn, tree: LogicalTree | null, ids: string[]): boolean {
  if (ids.length === 0) return false;
  return confirm(deleteConfirmationMessage(tree, ids));
}

export function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || !!el.isContentEditable;
}

export function applyHierarchyHide(
  hideSubtree: HideAction,
  pruneSelection: PruneAction,
  id: string,
  markDirty?: MarkDirtyAction,
): string[] {
  const affectedIds = hideSubtree(id);
  pruneSelection(affectedIds);
  if (affectedIds.length > 0) markDirty?.();
  return affectedIds;
}

export function applyHierarchyVisibilityChange(
  setSubtreeVisible: VisibilityAction,
  pruneSelection: PruneAction,
  id: string,
  visible: boolean,
  markDirty?: MarkDirtyAction,
): string[] {
  const affectedIds = setSubtreeVisible(id, visible);
  if (!visible) pruneSelection(affectedIds);
  if (affectedIds.length > 0) markDirty?.();
  return affectedIds;
}

export function commitHierarchyRename(
  renameNode: RenameAction,
  markDirty: MarkDirtyAction,
  id: string,
  originalName: string,
  draftName: string,
): boolean {
  const nextName = draftName.trim();
  if (!nextName || nextName === originalName) return false;
  const renamed = renameNode(id, nextName);
  if (renamed) markDirty();
  return renamed;
}

export function applyHierarchyDelete(
  confirm: ConfirmFn,
  tree: LogicalTree | null,
  deleteSubtrees: SubtreeAction,
  pruneSelection: PruneAction,
  ids: string[],
  markDirty?: MarkDirtyAction,
): string[] {
  if (!confirmHierarchyDelete(confirm, tree, ids)) return [];
  const affectedIds = deleteSubtrees(ids);
  pruneSelection(affectedIds);
  if (affectedIds.length > 0) markDirty?.();
  return affectedIds;
}
