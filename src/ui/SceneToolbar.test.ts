import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Provider as TooltipProvider } from "@radix-ui/react-tooltip";
import { describe, expect, it, vi } from "vitest";
import { MODEL_LABELS } from "../assets";
import { EnvironmentPanel, ModelPresetRows, SaveToolButton, SceneToolbar, HistoryToolButtons } from "./SceneToolbar";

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

describe("SceneToolbar upload input", () => {
  it("allows selecting a glTF package with companion files", () => {
    const html = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(SceneToolbar, {
          onUpload: vi.fn(),
          onPick: vi.fn(),
          onFrame: vi.fn(),
          onWireframe: vi.fn(),
          onEnvironment: vi.fn(),
          onEnvironmentBlur: vi.fn(),
          onEnvironmentIntensity: vi.fn(),
          onEnvironmentMap: vi.fn(),
          onSave: vi.fn(),
        }),
      ),
    );

    expect(html).toContain('type="file"');
    expect(html).toContain("multiple");
    expect(html).toContain('accept=".glb,.gltf,.bin,.jpg,.jpeg,.png,.webp,.ktx2,.avif"');
  });
});

describe("SceneToolbar history buttons", () => {
  function buttonWithLabel(html: string, label: string) {
    const button = html.match(/<button[^>]*>/g)?.find((tag) => tag.includes(`aria-label="${label}"`));
    expect(button).toBeDefined();
    return button ?? "";
  }

  function render(props: { canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }) {
    return renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(HistoryToolButtons, { ...props, onUndo: vi.fn(), onRedo: vi.fn() }),
      ),
    );
  }

  it("disables undo and redo when both stacks are empty", () => {
    const html = render({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null });
    expect(buttonWithLabel(html, "Nothing to undo")).toContain("disabled");
    expect(buttonWithLabel(html, "Nothing to redo")).toContain("disabled");
  });

  it("enables undo with its label when something is undoable", () => {
    const html = render({ canUndo: true, canRedo: false, undoLabel: "Move 1 object", redoLabel: null });
    expect(buttonWithLabel(html, "Undo Move 1 object")).not.toContain("disabled");
    expect(buttonWithLabel(html, "Nothing to redo")).toContain("disabled");
  });
});

describe("SceneToolbar save button", () => {
  function renderToolbarHtml(state: { status: "idle" | "loading" | "ready" | "error"; dirty: boolean; saving: boolean }) {
    return renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(SaveToolButton, {
          status: state.status,
          hasUnsavedChanges: state.dirty,
          saveInProgress: state.saving,
          onSave: vi.fn(),
        }),
      ),
    );
  }

  function buttonWithLabel(html: string, label: string) {
    const button = html.match(/<button[^>]*>/g)?.find((tag) => tag.includes(`aria-label="${label}"`));
    expect(button).toBeDefined();
    return button ?? "";
  }

  it("renders Save disabled when the model is clean", () => {
    const html = renderToolbarHtml({ status: "ready", dirty: false, saving: false });

    expect(buttonWithLabel(html, "No model edits to save")).toContain("disabled");
  });

  it("renders Save enabled when the model is ready and dirty", () => {
    const html = renderToolbarHtml({ status: "ready", dirty: true, saving: false });

    expect(buttonWithLabel(html, "Save modified GLB")).not.toContain("disabled");
  });

  it("renders Save disabled while a save is in progress", () => {
    const html = renderToolbarHtml({ status: "ready", dirty: true, saving: true });

    expect(buttonWithLabel(html, "Saving GLB")).toContain("disabled");
  });
});
