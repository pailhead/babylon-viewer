import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Provider as TooltipProvider } from "@radix-ui/react-tooltip";
import { describe, expect, it, vi } from "vitest";
import type { ElementNode } from "../state/store";
import { HierarchyRow } from "./HierarchyPanel";

const node: ElementNode = {
  id: "wall",
  name: "Wall",
  parentId: null,
  childIds: [],
  selectable: true,
  visible: true,
};

const hiddenNode: ElementNode = {
  ...node,
  visible: false,
};

const materialNode: ElementNode = {
  ...node,
  hasMaterial: true,
};

describe("HierarchyPanel", () => {
  it("renders hide and delete row actions", () => {
    const html = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(HierarchyRow, {
          node,
          depth: 0,
          selected: false,
          expanded: false,
          onSelect: vi.fn(),
          onToggle: vi.fn(),
          onHide: vi.fn(),
          onDelete: vi.fn(),
          registerRef: vi.fn(),
        }),
      ),
    );

    expect(html).toContain('aria-label="Hide Wall"');
    expect(html).toContain('aria-label="Delete Wall"');
  });

  it("renders a show action for hidden rows", () => {
    const html = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(HierarchyRow, {
          node: hiddenNode,
          depth: 0,
          selected: false,
          expanded: false,
          onSelect: vi.fn(),
          onToggle: vi.fn(),
          onVisibilityChange: vi.fn(),
          onDelete: vi.fn(),
          registerRef: vi.fn(),
        }),
      ),
    );

    expect(html).toContain('aria-label="Show Wall"');
    expect(html).not.toContain("disabled");
  });

  it("renders an inline rename input while editing", () => {
    const html = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(HierarchyRow, {
          node,
          depth: 0,
          selected: false,
          expanded: false,
          editing: true,
          onSelect: vi.fn(),
          onToggle: vi.fn(),
          onRename: vi.fn(),
          registerRef: vi.fn(),
        }),
      ),
    );

    expect(html).toContain('aria-label="Rename Wall"');
    expect(html).toContain('value="Wall"');
  });

  it("renders a material editor trigger when the node has a material", () => {
    const html = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(HierarchyRow, {
          node: materialNode,
          depth: 0,
          selected: false,
          expanded: false,
          onSelect: vi.fn(),
          onToggle: vi.fn(),
          getMaterialState: () => ({
            name: "Concrete",
            sharedCount: 1,
            baseColor: "#888888",
            metallic: 0,
            roughness: 1,
            emissive: "#000000",
            alpha: 1,
          }),
          onMaterialChange: vi.fn(),
          registerRef: vi.fn(),
        }),
      ),
    );

    expect(html).toContain('aria-label="Edit material of Wall"');
  });

  it("omits the material trigger when the node has no material", () => {
    const html = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(HierarchyRow, {
          node,
          depth: 0,
          selected: false,
          expanded: false,
          onSelect: vi.fn(),
          onToggle: vi.fn(),
          getMaterialState: () => null,
          onMaterialChange: vi.fn(),
          registerRef: vi.fn(),
        }),
      ),
    );

    expect(html).not.toContain("Edit material of Wall");
  });
});
