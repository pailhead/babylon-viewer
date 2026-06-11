import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { AssetContainer } from "@babylonjs/core/assetContainer";
import { setContainerWireframe, Viewer } from "./Viewer";

describe("Viewer wireframe material targeting", () => {
  it("toggles only the current model container materials, leaving the background material alone", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const modelMaterial = new StandardMaterial("model", scene);
    const backgroundMaterial = new StandardMaterial("background-skybox", scene);
    const container = new AssetContainer(scene);
    container.materials.push(modelMaterial);

    setContainerWireframe(container, true);

    expect(modelMaterial.wireframe).toBe(true);
    expect(backgroundMaterial.wireframe).toBe(false);

    setContainerWireframe(container, false);

    expect(modelMaterial.wireframe).toBe(false);
    expect(backgroundMaterial.wireframe).toBe(false);

    engine.dispose();
  });
});

describe("Viewer environment API", () => {
  it("exposes an environment swap method for UI controls", () => {
    expect(typeof Viewer.prototype.setEnvironment).toBe("function");
  });

  it("exposes an environment intensity method for UI controls", () => {
    expect(typeof Viewer.prototype.setEnvironmentIntensity).toBe("function");
  });

  it("exposes hierarchy subtree action methods for UI controls", () => {
    expect(typeof Viewer.prototype.hideSubtree).toBe("function");
    expect(typeof Viewer.prototype.setSubtreeVisible).toBe("function");
    expect(typeof Viewer.prototype.renameNode).toBe("function");
    expect(typeof Viewer.prototype.deleteSubtrees).toBe("function");
  });

  it("exposes a GLB save method for the toolbar", () => {
    expect(typeof Viewer.prototype.saveGlb).toBe("function");
  });

  it("exposes a three-state wireframe mode setter", () => {
    expect(typeof Viewer.prototype.setWireframeMode).toBe("function");
  });

  it("exposes isolate mode methods for the app shortcut and overlay", () => {
    expect(typeof Viewer.prototype.enterIsolateMode).toBe("function");
    expect(typeof Viewer.prototype.exitIsolateMode).toBe("function");
    expect(typeof Viewer.prototype.isIsolateModeActive).toBe("function");
  });

  it("exposes undo and redo for the history toolbar", () => {
    expect(typeof Viewer.prototype.undo).toBe("function");
    expect(typeof Viewer.prototype.redo).toBe("function");
  });

  it("exposes material edit session methods for undoable material edits", () => {
    expect(typeof Viewer.prototype.beginMaterialEdit).toBe("function");
    expect(typeof Viewer.prototype.commitMaterialEdit).toBe("function");
  });
});

describe("Viewer material API", () => {
  it("exposes material read/write methods for the hierarchy editor", () => {
    expect(typeof Viewer.prototype.getMaterialState).toBe("function");
    expect(typeof Viewer.prototype.setMaterialProperty).toBe("function");
  });
});
