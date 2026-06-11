import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { FilesInputStore } from "@babylonjs/core/Misc/filesInputStore";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { loadModelIntoScene } from "./GltfLoader";
import { prepareLocalGltfPackage } from "./localGltfPackage";

class TestFileReader {
  result: string | ArrayBuffer | null = null;
  onload: ((event: { target: TestFileReader }) => void) | null = null;
  onloadend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onprogress: ((event: ProgressEvent) => void) | null = null;

  abort(): void {}

  readAsText(file: File): void {
    file.text().then((text) => this.finish(text), () => this.onerror?.());
  }

  readAsArrayBuffer(file: File): void {
    file.arrayBuffer().then((buffer) => this.finish(buffer), () => this.onerror?.());
  }

  private finish(result: string | ArrayBuffer): void {
    this.result = result;
    this.onload?.({ target: this });
    this.onloadend?.();
  }
}

function triangleGltfFile(): File {
  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ uri: "mesh.bin", byteLength: 44 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 },
      { buffer: 0, byteOffset: 36, byteLength: 6, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: "VEC3",
        min: [0, 0, 0],
        max: [1, 1, 0],
      },
      { bufferView: 1, componentType: 5123, count: 3, type: "SCALAR" },
    ],
  };
  return new File([JSON.stringify(gltf)], "model.gltf");
}

function triangleBinFile(): File {
  const buffer = new ArrayBuffer(44);
  const view = new DataView(buffer);
  const positions = [0, 0, 0, 1, 0, 0, 0, 1, 0];
  positions.forEach((value, index) => view.setFloat32(index * 4, value, true));
  [0, 1, 2].forEach((value, index) => view.setUint16(36 + index * 2, value, true));
  return new File([buffer], "mesh.bin");
}

describe("loadModelIntoScene", () => {
  beforeEach(() => {
    vi.stubGlobal("FileReader", TestFileReader);
    for (const key of Object.keys(FilesInputStore.FilesToLoad)) {
      delete FilesInputStore.FilesToLoad[key];
    }
  });

  it("parses a real glb and adds meshes to the scene", async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const glb = readFileSync("assets/bim/fzk-haus.glb");
    const dataUrl = "data:model/gltf-binary;base64," + glb.toString("base64");

    const container = await loadModelIntoScene(scene, dataUrl, { pluginExtension: ".glb" });

    expect(container.meshes.length).toBeGreaterThan(0);
    expect(scene.meshes.length).toBeGreaterThan(0);
    engine.dispose();
  });

  it("loads a loose local glTF with an external bin companion file", async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const localPackage = prepareLocalGltfPackage([triangleGltfFile(), triangleBinFile()]);

    const container = await loadModelIntoScene(scene, localPackage.source, localPackage.options);

    expect(container.meshes.length).toBeGreaterThan(0);
    expect(scene.meshes.length).toBeGreaterThan(0);
    engine.dispose();
  });
});
