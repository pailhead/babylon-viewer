# glTF Viewer

- glTF carries a lot of meaning, making this task vague/open-ended.
- glTF essentially means "any 3D/2D graphics that can be displayed in real time."
- On average, a generic glTF asset won't benefit from all the proposed optimizations, if any.

## Why glTF is so broad

GL Transmission Format means it is primarily intended to be used with graphics libraries (DirectX, Vulkan, Metal, OpenGL, WebGL, etc.) and primarily for rendering in real time. While it can be edited, most of the time it will be less suitable for this task compared to a format that is designed for editing.

CAD software for mechanical engineering can describe 3D models with complex data such as NURBS. With a fairly compact mathematical representation, we can describe infinitely precise curved surfaces that can then be manufactured. However, the CAD software needs to provide feedback to the user when they are creating shapes (modeling), and this mathematical data needs to be converted to something simpler that graphics cards can understand.

Triangles, called "primitives," are used to approximate these infinitely precise mathematical surfaces.

A cube can be represented for modeling and editing as six square (polygon) faces. For display purposes, each face needs to be triangulated, requiring a total of 12 triangles to describe the same shape. When considering how light interacts with the surface, it becomes even more complex: when editing, we may need only 8 vertices; when displaying, we may need 24.

CAD software in general has to keep track of both of these representations in memory. The display representation maps very closely to glTF, but naturally, we don't need a file format when these conversions all happen at runtime, in memory.

Games, on the other hand, don't really have to deal with editable assets. Assets are generated in other software; engines assemble them and bring them to life. A game engine may thus use the same representation both in the editor and in a live game.

**The issue in the context of this assignment is that glTF captures all of this.** A game asset can be animated, textured, and lit, and all of this is self-contained and maps clearly to the entities found in a game engine. When glTF is an artifact of a conversion, e.g., a STEP file or IFC file, it can often carry additional meaning that is not native to an engine or a rendering library, but is up to the developer to integrate into their app.

## Assumptions made

- glTF is a hard requirement; thus, the viewer has to be as generic as possible.
  - This means that it has to cover absolutely everything that the glTF spec defines.
  - Someone may want to inspect vertex skinning.
  - Someone may want to inspect a static model of a house.
  - Someone may want to inspect the UV mapping of a mesh.
- We could make assumptions based on the space that Augrade operates in, or the optimizations that are required, but we risk rendering the whole task obsolete.
  - If the content of the glTF is so particular, then why use glTF in the first place? In a sense, it's nothing more than glorified JSON.
  - For the same reason, it makes sense that the task would be set up against some canonical file, e.g., a very heavy STEP file that has been converted to glTF. Since we can choose our own, and these can differ widely, we should not make assumptions here.
- glTF is a first-class citizen in most rendering libraries.
  - Odds are that the basic requirement can be addressed with a couple of lines of code.
- The scope of just obtaining all the data that a glTF can hold seems daunting.
  - Focus on some basic concepts, like a static hierarchy of meshes; it needs to be expanded into an editor anyway.
  - Assume that skinning, for example, just works.

## Large 3D models in glTF

- This is perhaps the biggest unknown, and therefore the biggest risk.
- A large 3D model can be a single mesh, say a 3D scan, with billions of triangles.
- It could be a fairly compact file that explodes once loaded, e.g., millions of nodes pointing to the same mesh.
- Since 3D models can have materials and textures, it could even be a light, low-polygon mesh with many incredibly large textures.
- Our glTF can be anything. If we choose something that would benefit from instancing, someone else may load a glTF that benefits from texture compression. Or worse, it may benefit from merging instead of instancing.

## Proposed optimizations

> **Web Workers** — offload parsing/processing to background threads.
> **WON'T DO**

- This type of app, in its simplicity, would not benefit from this.
- Once the user initiates an upload/processing, they've already expressed intent to leave the current model. It doesn't matter if the page is blocked if there is nothing happening on it.
- The only benefit is perhaps a loading spinner that won't stutter or hang, but it carries too much risk.
- Serializing the mesh is tricky and may defeat the benefits.

> **Level of Detail (LOD)** — dynamic mesh simplification based on camera distance.
> **WON'T DO**

- This seems extremely specific to large-scale scenes.
- If we load a hero asset, e.g., a single game character, we won't zoom out so far that we need LOD, nor would we benefit from it if we did.
- Integrating LOD is not trivial, regardless of where it's done.
  - Generating it in the engine when loaded is involved unless the engine supports it.
  - Using a vendor-specific extension (it seems that Babylon supports it) still requires somehow writing the LODs to the glTF.
  - Doing it manually and then storing metadata in the glTF, e.g., `_lod0`, `_lod1`, etc., is involved when both generating and using them.
- May need impostors instead, not LOD.

> **Frustum Culling** — skip rendering objects outside the camera view.
> **DEFAULT BEHAVIOR**

- A no-op: this is the basic functionality of most engines and rendering libraries, and Babylon does it out of the box.
- It may interfere with other optimizations, e.g., if we merge the scene, we lose granular culling.

> **Occlusion Culling** — hide objects blocked by other geometry.
> **WON'T DO**

- Very specific; it might work in game levels, buildings, etc., where a door or a wall can occlude the rest of the level.
- It would have no effect on a single hero model.
- It would not work if everything is merged (all one draw call).
- It seems to be a flip of a switch in Babylon.js.
- Turning this flag on may include this optimization given a specific glTF; the risk is how to test it.
- **Experienced issues with meshes flickering when I turned this on.**

> **Instanced Rendering** — batch render identical meshes efficiently.
> **WILL DO**

- There is an extremely low likelihood of this being useful if attempting to apply instancing as an optimization on a glTF that doesn't call for it.
- The savings, if any, would probably be negligible.
- **Support glTF's instancing directive; if the file designates something for instancing, instance it.**

> **Texture Compression** — use KTX2 / Basis Universal for GPU-compressed textures.
> **WON'T DO**

- Support compressed textures that are defined in the glTF.
  - Babylon may just do this out of the box.
  - Risk: obtain a suitable asset.
- Compress arbitrary textures.
  - This will help only if the glTF has a lot of textures.
  - There would be no gain, and it would significantly increase the time to load the model.

> **Progressive Loading** — stream model data incrementally, show a preview early.
> **WON'T DO**

- Babylon seems to support a glTF extension that allows for HTTP range requests.
  - It might be possible to load part of the scene, different LODs, or a different texture resolution.
- This requires generating an appropriate glTF file.

> **Draw Call Batching** — merge meshes or use texture atlases to reduce calls.
> **WON'T DO**

- This is the most straightforward optimization that can be applied on a generic real-time scene.
- All of the meshes with the same materials can be merged.
- Static meshes can be merged into one group, and dynamic meshes into another.
- Babylon may support this without having to manually manage render targets, attributes, etc.
- I did not have time to experiment with this.

## Editor

- Babylon seems to have transform controls/gizmos as first-class features.
- Figure out if it plays well with optimizations.
- Implement the tree view.
