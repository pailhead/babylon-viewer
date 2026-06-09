# Take-Home Assignment — 3D Graphics Developer

## Project Overview

Build a web-based glTF model viewer using **Babylon.js** that demonstrates the
ability to handle large 3D models with optimized performance. This assignment
evaluates technical skills, creativity, and problem-solving approach.

## Time Limit

1–2 days from receipt.

## Deliverables

- Source code repository
- Framework: **Babylon.js**

## Core Requirements

1. **glTF Model Loading**
2. **Viewer Controls**
3. **Large Model Support** — demonstrate the viewer with a large model (larger
   models can be compressed for performance).

## Performance Optimization

Implement *some* of the following. Document the implementation approach and the
**measured** performance impact.

- **Level of Detail (LOD)** — dynamic mesh simplification based on camera distance
- **Frustum Culling** — skip rendering objects outside the camera view
- **Occlusion Culling** — hide objects blocked by other geometry
- **Instanced Rendering** — batch render identical meshes efficiently
- **Texture Compression** — use KTX2 / Basis Universal for GPU-compressed textures
- **Progressive Loading** — stream model data incrementally, show a preview early
- **Draw Call Batching** — merge meshes or use texture atlases to reduce calls
- **Web Workers** — offload parsing/processing to background threads

## Bonus: Element Editing

Extra points for element editing capabilities:

- **Selection** — click to select individual mesh elements with a visual highlight
- **Transform** — move, rotate, or scale selected elements using gizmos
- **Material Edit** — modify color, opacity, or material properties of selected objects
- **Hierarchy Panel** — display scene graph tree with expand/collapse and selection
- **Properties Panel** — show and edit metadata, dimensions, or custom properties
- **Export Changes** — save the modified scene back to glTF / GLB format

---

## Notes (candidate)

Items marked as intended targets in the original brief:

- Core: glTF loading, viewer controls, large-model support — **all three**
- Optimization: frustum culling, occlusion culling (Babylon built-ins to leverage)
- Bonus: transform gizmos

Context: the company (**augrade**) works in the construction domain, so a
realistic "large model" is a BIM/IFC model converted to glTF — many discrete
elements rather than a single high-poly mesh.
