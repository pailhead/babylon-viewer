import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ColorField } from "./ColorField";

describe("ColorField", () => {
  it("renders a labeled color input and hex readout", () => {
    const html = renderToStaticMarkup(
      createElement(ColorField, { label: "Base color", value: "#8a8a8a", onChange: vi.fn() }),
    );
    expect(html).toContain('aria-label="Base color"');
    expect(html).toContain('type="color"');
    expect(html).toContain("#8a8a8a");
  });
});
