import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MaterialControls, MaterialEditorPopover } from "./MaterialEditorPopover";
import type { MaterialState } from "../engine/materialEditing";

const state: MaterialState = {
  name: "Concrete",
  sharedCount: 142,
  baseColor: "#8a8a8a",
  metallic: 0,
  roughness: 0.9,
  emissive: "#000000",
  alpha: 1,
};

describe("MaterialEditorPopover", () => {
  it("renders the material trigger button", () => {
    const html = renderToStaticMarkup(
      createElement(MaterialEditorPopover, {
        nodeId: "wall",
        nodeName: "Wall",
        getState: () => state,
        onChange: vi.fn(),
      }),
    );
    expect(html).toContain('aria-label="Edit material of Wall"');
  });

  it("renders all controls and the shared-count caption", () => {
    const html = renderToStaticMarkup(createElement(MaterialControls, { state, onEdit: vi.fn() }));
    expect(html).toContain("Concrete");
    expect(html).toContain("Shared by 142 elements");
    expect(html).toContain('aria-label="Base color"');
    expect(html).toContain("Metallic");
    expect(html).toContain("Roughness");
    expect(html).toContain('aria-label="Emissive"');
    expect(html).toContain("Alpha");
  });
});
