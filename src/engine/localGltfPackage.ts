import { FilesInputStore } from "@babylonjs/core/Misc/filesInputStore";
import type { LoadOptions } from "./GltfLoader";

export interface LocalGltfPackage {
  source: File;
  options: LoadOptions;
}

export function prepareLocalGltfPackage(files: readonly File[]): LocalGltfPackage {
  const source = pickModelFile(files);
  if (!source) throw new Error("Select a .gltf or .glb model file");

  clearLocalFiles();
  for (const file of files) registerLocalFile(file);

  const sourcePath = localFilePath(source);
  return {
    source,
    options: {
      pluginExtension: extensionFor(source.name),
      rootUrl: `file:${folderPath(sourcePath)}`,
    },
  };
}

function pickModelFile(files: readonly File[]): File | undefined {
  return files.find((file) => extensionFor(file.name) === ".gltf")
    ?? files.find((file) => extensionFor(file.name) === ".glb");
}

function registerLocalFile(file: File): void {
  const path = localFilePath(file).toLowerCase();
  FilesInputStore.FilesToLoad[path] = file;
  FilesInputStore.FilesToLoad[file.name.toLowerCase()] = file;
}

function clearLocalFiles(): void {
  for (const key of Object.keys(FilesInputStore.FilesToLoad)) {
    delete FilesInputStore.FilesToLoad[key];
  }
}

function localFilePath(file: File): string {
  const relativePath = (file as { webkitRelativePath?: string; correctName?: string }).webkitRelativePath
    || (file as { correctName?: string }).correctName
    || file.name;
  return relativePath.replace(/\\/g, "/");
}

function folderPath(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash + 1);
}

function extensionFor(name: string): ".gltf" | ".glb" | "" {
  const lower = name.toLowerCase();
  if (lower.endsWith(".gltf")) return ".gltf";
  if (lower.endsWith(".glb")) return ".glb";
  return "";
}
