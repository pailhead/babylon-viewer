import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Slider } from "./Slider";

describe("Slider", () => {
  it("renders the label and a two-decimal value readout", () => {
    const html = renderToStaticMarkup(
      createElement(Slider, { label: "Roughness", value: 0.5, onChange: vi.fn() }),
    );
    expect(html).toContain("Roughness");
    expect(html).toContain("0.50");
    expect(html).toContain('type="range"');
  });
});
