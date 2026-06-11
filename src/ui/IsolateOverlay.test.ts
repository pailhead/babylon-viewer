import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { IsolateOverlay } from "./IsolateOverlay";

describe("IsolateOverlay", () => {
  it("renders nothing when isolate mode is inactive", () => {
    const html = renderToStaticMarkup(createElement(IsolateOverlay, { active: false, onExit: vi.fn() }));

    expect(html).toBe("");
  });

  it("renders an exit button and viewport frame when isolate mode is active", () => {
    const html = renderToStaticMarkup(createElement(IsolateOverlay, { active: true, onExit: vi.fn() }));

    expect(html).toContain("Exit isolate mode");
    expect(html).toContain('aria-label="Isolate mode active"');
  });
});
