import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MODEL_LABELS } from "../assets";
import { ModelPresetRows } from "./SceneToolbar";

describe("ModelPresetRows", () => {
  it("renders the four preset models as rows and marks the current model", () => {
    const html = renderToStaticMarkup(
      createElement(ModelPresetRows, { modelId: "fzk", loading: false, onPick: vi.fn() }),
    );

    for (const id of ["hero", "fzk", "schependomlaan", "stress"] as const) {
      expect(html).toContain(MODEL_LABELS[id]);
    }
    expect(html).toContain('aria-current="true"');
  });
});
