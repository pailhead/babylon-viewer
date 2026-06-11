import { describe, it, expect } from "vitest";
import { isUndoShortcut, isRedoShortcut } from "./historyShortcuts";

function ev(init: Partial<KeyboardEvent>): KeyboardEvent {
  return {
    key: "z",
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    target: null,
    ...init,
  } as KeyboardEvent;
}

describe("history shortcuts", () => {
  it("detects undo on cmd/ctrl+z (without shift)", () => {
    expect(isUndoShortcut(ev({ metaKey: true }))).toBe(true);
    expect(isUndoShortcut(ev({ ctrlKey: true }))).toBe(true);
    expect(isUndoShortcut(ev({ metaKey: true, shiftKey: true }))).toBe(false);
    expect(isUndoShortcut(ev({}))).toBe(false);
  });

  it("detects redo on cmd/ctrl+shift+z or ctrl+y", () => {
    expect(isRedoShortcut(ev({ metaKey: true, shiftKey: true }))).toBe(true);
    expect(isRedoShortcut(ev({ ctrlKey: true, key: "y" }))).toBe(true);
    expect(isRedoShortcut(ev({ metaKey: true }))).toBe(false);
  });

  it("ignores shortcuts while typing in an input", () => {
    const target = { tagName: "INPUT" } as unknown as EventTarget;
    expect(isUndoShortcut(ev({ metaKey: true, target }))).toBe(false);
    expect(isRedoShortcut(ev({ metaKey: true, shiftKey: true, target }))).toBe(false);
  });
});
