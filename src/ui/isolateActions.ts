import { isEditableTarget } from "./hierarchyActions";

type KeyboardLike = Pick<KeyboardEvent, "key" | "shiftKey" | "target">;

export function isIsolateShortcut(event: KeyboardLike): boolean {
  return event.shiftKey && event.key.toLowerCase() === "x" && !isEditableTarget(event.target);
}
