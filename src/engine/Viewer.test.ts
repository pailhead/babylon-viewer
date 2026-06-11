import { describe, it, expect } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { AssetContainer } from "@babylonjs/core/assetContainer";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { isModelSceneMesh, setContainerWireframe, Viewer } from "./Viewer";
import { WIREFRAME_OVERLAY_SUFFIX, WireframeOverlay } from "./WireframeOverlay";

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

  it("leaves the camera backdrop cube out of wireframe overlay candidates", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const model = CreateBox("model", { size: 1 }, scene);
    const backdrop = CreateBox("transmissionEnvBackdrop", { size: 1 }, scene);
    backdrop.metadata = { cameraBackdrop: true };
    const environment = { isEnvironmentMesh: (_mesh: AbstractMesh) => false };

    expect(isModelSceneMesh(model, environment)).toBe(true);
    expect(isModelSceneMesh(backdrop, environment)).toBe(false);

    const candidates = scene.meshes.filter(
      (mesh): mesh is Mesh =>
        isModelSceneMesh(mesh, environment) &&
        mesh instanceof Mesh &&
        mesh.isEnabled() &&
        mesh.getTotalVertices() > 0,
    );
    const overlay = new WireframeOverlay();
    overlay.apply(candidates, scene);

    expect(scene.meshes.some((mesh) => mesh.name === `model${WIREFRAME_OVERLAY_SUFFIX}`)).toBe(true);
    expect(scene.meshes.some((mesh) => mesh.name === `transmissionEnvBackdrop${WIREFRAME_OVERLAY_SUFFIX}`)).toBe(false);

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

describe("Viewer texture API", () => {
  it("exposes texture list/assignment methods for the material editor", () => {
    expect(typeof Viewer.prototype.listTextures).toBe("function");
    expect(typeof Viewer.prototype.setMaterialTexture).toBe("function");
  });
});
