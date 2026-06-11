import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Provider as TooltipProvider } from "@radix-ui/react-tooltip";
import { describe, expect, it, vi } from "vitest";
import { MODEL_LABELS } from "../assets";
import { EnvironmentPanel, ModelPresetRows } from "./SceneToolbar";

describe("ModelPresetRows", () => {
  it("renders the four preset models as rows and marks the current model", () => {
    const html = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(ModelPresetRows, { modelId: "fzk", loading: false, onPick: vi.fn() }),
      ),
    );

    for (const id of ["hero", "fzk", "schependomlaan", "stress"] as const) {
      expect(html).toContain(MODEL_LABELS[id]);
    }
    expect(html).toContain('aria-current="true"');
  });
});

describe("EnvironmentPanel", () => {
  it("renders an intensity slider from 0 to 2 with the default value", () => {
    const html = renderToStaticMarkup(
      createElement(EnvironmentPanel, {
        onBlur: vi.fn(),
        onIntensity: vi.fn(),
        onMap: vi.fn(),
      }),
    );

    expect(html).toContain("Intensity");
    expect(html).toContain('min="0"');
    expect(html).toContain('max="2"');
    expect(html).toContain('value="1"');
  });
});
