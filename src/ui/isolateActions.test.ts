import { describe, expect, it } from "vitest";
import { isIsolateShortcut } from "./isolateActions";

describe("isIsolateShortcut", () => {
  it("matches Shift+X case-insensitively", () => {
    expect(isIsolateShortcut({ key: "X", shiftKey: true, target: null })).toBe(true);
    expect(isIsolateShortcut({ key: "x", shiftKey: true, target: null })).toBe(true);
  });

  it("ignores plain X and editable targets", () => {
    expect(isIsolateShortcut({ key: "x", shiftKey: false, target: null })).toBe(false);
    expect(isIsolateShortcut({ key: "x", shiftKey: true, target: { tagName: "INPUT" } as HTMLElement })).toBe(false);
    expect(isIsolateShortcut({ key: "x", shiftKey: true, target: { tagName: "TEXTAREA" } as HTMLElement })).toBe(false);
    expect(isIsolateShortcut({ key: "x", shiftKey: true, target: { tagName: "DIV", isContentEditable: true } as HTMLElement })).toBe(false);
  });
});
