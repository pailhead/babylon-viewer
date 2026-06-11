import { isEditableTarget } from "./hierarchyActions";

function hasPlainModifier(e: KeyboardEvent): boolean {
  return (e.metaKey || e.ctrlKey) && !e.altKey;
}

export function isUndoShortcut(e: KeyboardEvent): boolean {
  if (isEditableTarget(e.target) || !hasPlainModifier(e)) return false;
  return e.key.toLowerCase() === "z" && !e.shiftKey;
}

export function isRedoShortcut(e: KeyboardEvent): boolean {
  if (isEditableTarget(e.target) || !hasPlainModifier(e)) return false;
  const key = e.key.toLowerCase();
  return (key === "z" && e.shiftKey) || key === "y";
}
