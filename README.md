# Babylon.js glTF Viewer

A browser-based glTF/GLB viewer and lightweight editor built with React, Vite,
TypeScript, and Babylon.js.

## Quick start

### Prerequisites

- Node.js 18 or newer
- npm
- Git LFS, required for the bundled `.glb`, `.gltf`, image, and metadata assets

### Install

```bash
git lfs install
git clone <repo-url>
cd babylon-gltf
git lfs pull
npm ci
```

If you already have the repository checked out:

```bash
git lfs pull
npm ci
```

### Run

```bash
npm run dev
```

Vite prints the local URL, usually `http://localhost:5173`.

### Build and test

```bash
npm run build
npm test
```

To preview a production build locally:

```bash
npm run preview
```

## What it does

- Loads local `.glb` files or `.gltf` packages with companion `.bin` and texture
  files.
- Includes demo presets for a 4K hero asset, a small BIM model, a large BIM
  model, and a 100x BIM stress scene.
- Shows a hierarchy panel with expand/collapse, selection,
  visibility, rename, delete, and material editing controls.
- Supports single and multi-selection in both the viewport and hierarchy.
- Provides transform gizmos for translating, rotating, and scaling selected
  elements.
- Edits PBR material properties: base color, metallic, roughness, emissive,
  alpha, and texture slots.
- Toggles environment skyboxes, environment blur/intensity, and wireframe modes.
- Tracks undo/redo for hierarchy, transform, visibility, delete, and material
  edits.
- Exports edited model content back to a downloadable GLB.
- Displays a live performance HUD with FPS, CPU time, draw calls, and mesh
  counts.

Environment maps are fetched from Babylon's public asset CDN at runtime. The
bundled demo models are stored with Git LFS; asset attribution lives in
[ASSETS.md](ASSETS.md).

## Controls and shortcuts

| Action                   | Control                                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------------- |
| Load local model         | Click the upload button. For `.gltf`, select the `.gltf` plus its `.bin` and texture files.           |
| Load demo preset         | Right-click the upload button and choose a preset.                                                    |
| Camera                   | Drag in the viewport to navigate, use the wheel to zoom, or use `Alt` + right-drag for vertical zoom. |
| Frame model              | Click the frame button in the toolbar.                                                                |
| Select                   | Click an element in the viewport or hierarchy.                                                        |
| Multi-select             | `Shift` + click a viewport element or hierarchy row.                                                  |
| Translate gizmo          | `W`                                                                                                   |
| Rotate gizmo             | `E`                                                                                                   |
| Scale gizmo              | `R`                                                                                                   |
| Clear selection          | `Esc`                                                                                                 |
| Isolate selection        | `Shift` + `X`; use the isolate overlay button to exit.                                                |
| Delete selection         | `Backspace`, or use the trash button in the hierarchy.                                                |
| Rename hierarchy item    | Right-click the item name, then `Enter` to save or `Esc` to cancel.                                   |
| Hide/show hierarchy item | Use the eye button on the hierarchy row.                                                              |
| Edit material            | Use the material button on rows with editable PBR materials.                                          |
| Undo                     | `Cmd`/`Ctrl` + `Z`, or the undo toolbar button.                                                       |
| Redo                     | `Cmd`/`Ctrl` + `Shift` + `Z`, `Cmd`/`Ctrl` + `Y`, or the redo toolbar button.                         |
| Environment              | Click the environment button to show/hide the skybox; right-click it for maps, blur, and intensity.   |
| Wireframe                | Click the wireframe button to cycle off, wireframe-only, and wireframe-over-solid modes.              |
| Save edited model        | Click the save button after making edits; it downloads `modified-model.glb`.                          |

Keyboard shortcuts are ignored while typing in editable fields.

## Background

glTF is a runtime 3D format, not a single kind of asset. A scanned statue, a
game prop, and a BIM model can all be valid glTF, but each stresses the viewer
in different ways: textures, geometry count, draw calls, hierarchy size, or
metadata.

This viewer treats that variety as the main constraint. It loads the model
generically, preserves element identity for editing, and avoids assuming that a
specific optimization or workflow fits every file. The included BIM assets are
there to exercise the construction-style case: many named elements, a useful
hierarchy, selection/editing needs, and enough scene size to make performance
visible.
