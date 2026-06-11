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

  it("uses a toolbar-style button and a flush square viewport frame", () => {
    const html = renderToStaticMarkup(createElement(IsolateOverlay, { active: true, onExit: vi.fn() }));
    const frameStyle = html.match(/aria-label="Isolate mode active" style="([^"]+)"/)?.[1] ?? "";
    const buttonStyle = html.match(/<button[^>]*style="([^"]+)"/)?.[1] ?? "";

    expect(frameStyle).toContain("inset:0");
    expect(frameStyle).toContain("border-radius:0");
    expect(buttonStyle).toContain("background:rgba(13, 18, 28, 0.72)");
    expect(buttonStyle).toContain("color:#ff7a18");
  });
});
