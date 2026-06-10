#GLTF VIEWER

- GLTF carries a lot of meaning, making this task vague or open ended
- On average, a generic GLTF asset won't benefit from all the proposed optimizations if any

## Why is GLTF so broad

Graphics Library Transfer Format - meaning, it's primarily intended to be used with graphics libraries (directx, vulkan, metal, opengl, webgl etc) and primarily for rendering in realtime. While it can be edited, most of the time it will be less suitable for this task compared to a format that is designed for editing.

CAD software for mechanical engineering can describe 3d models with complex data such as NURBS. With a fairly compact mathematical representation, we can describe infinitely precise curved surfaces that can then be manufactured. However, the CAD software needs to provide feedback to the user when they are creating shapes (modeling) and this mathematical data needs to be converted to something simpler that graphics cards can understand.

Triangles, called "primitives" are used to approximate these infinitely precised mathematical surfaces.

A cube, can be represented for modeling and editing as six square (polygon) faces. For display purposes, each face needs to be triangulated, requiring a total of 12 triangles to describe the same shape. When considering how light interacts with the surface it becomes even more complex, when editing, we may need only 8 vertices - when displaying, we may need 24.

So CAD software in general has to keep track of both of these representations in memory. The display one, maps very closely to GLTF, but naturally, we don't need a file format when these conversions all happen at runtime, in memory.

Games on the other hand, don't really have to deal with editable assets. Assets are generated in other software, engines assemble them and bring them to life. A game engine may thus use the same representation both in editor, and in a live game.

The issue in the context of this assignment is that GLTF captures all of this. A game asset can be animated, textured, lit, and all of this is self contained and maps clearly to the entities found in a game engine. When gltf is an artifact of a conversion, eg a step file, or ifc, it can often carry with it additional meaning that is not native to an engine or a rendering library, but is up to the developer to integrate this into their app.

## Assumptions made

- GLTF is a hard requirement, thus the viewer has to be as generic as possible.
  - This means that it has to cover absolutely everything that the GLTF spec defines.
  - Someone may want to inspect vertex skinning.
  - Someone may want to inspect a static model of a house.
  - Someone may want to inspect the uv mapping of a mesh.
- We could make assumptions based on the space that Augrade operates in, or the optimizations that are required, but we risk rendering the whole task obsolete.
  - If the content of the GLTF is so particular, then why use GLTF in the first place (in a sense its nothing more than glorified JSON).
  - For the same reason, it makes sense that the task would be setup against some canonical file, (eg a very heavy step file that has been converted to gltf). Since we can choose our own (and these can differ widly) we should not make assumptions here.
- GLTF is first class citizen in most rendering libraries
  - odds are that the basic requirement can be addressed with a couple of lines of code
- The scope of just obtaining all the data that a gltf can hold seems daunting
  - focus on some basic concepts, like a static hierarchy of meshes, it needs to be expanded into an editor anyway
  - assume that skinning for example, just works (tm)

## Large 3d models in GLTF

- This is perhaps the biggest uknown and thus risk.
- A large 3d model can be a single mesh, say a 3d scan, with billions of triangles
- It could be a fairly compact file, that explodes once loaded - eg. millions of nodes, pointing to the same mesh.
- Since 3d models can have materials and thus textures, it could even be a light, low polygonal mesh with many incredibly large textures
- Our GLTF can be anything. If we choose something that would benefit from instancing, someone else may load a gltf that benefits from texture compression. Or worse, merging, instead of instancing.

## Proposed optimizations

> **Web Workers** — offload parsing/processing to background threads
> **WONT DO**

- This type of app in its simplicity, would not benefit from this.
- Once the user initiates an upload/processing they've already expressed intent to leave the current model, it doesn't matter if the page is blocked if there is nothing happening on it
- It has too much risk, and the only benefit is perhaps a loading spinner that wont stutter or hang

> **Level of Detail (LOD)** — dynamic mesh simplification based on camera distance
> **WONT DO**

- This seems extremely specific for large scale scenes.
- If we load a hero asset - eg a single game character, we wont zoom out so far to need LOD, nor would we benefit from them if we did
- Integrating LOD is not trivial regardless of where its done
  - Generating it in the engine when loaded is involved unless the engine supports it
  - Using a vendor specific extension (seems that babylon supports it) still requires somehow writing the lods to the gltf
  - Doing it manually and then storing meta in the gltf (eg \_lod0, \_lod1...) is involved when both generating and using them
- May need impostors instead, not LOD

> **Frustum Culling** — skip rendering objects outside the camera view
> **WONT DO**

- a noop, this is the basic functionality of most engines and rendering libraries, babylon does it out of the box
- may interfere with other optimizations, eg if we merge the scene, we loose granular culling

> **Occlusion Culling** — hide objects blocked by other geometry
> **WILL DO**

- very specific, might work in game levels, buildings etc, where a door, or a wall can occlude the rest of the level
- would have no effect on a single hero model
- would not work if everything is merged (?)
- seems to be a flip of a switch in babylon.js
- turning this flag on, may include this optimization given a specific gltf, the risk is how to test it
- **will turn the flag on**

> **Instanced Rendering** — batch render identical meshes efficiently
> **WILL DO**

- extremely low likelyhood of this being useful if attempting to apply instancing as an optimization on a gltf that doesnt call for it
- the savings if any, would probably be negligable
- **support gltfs instancing directive, if the file designates something for intancing, instance it**

> **Texture Compression** — use KTX2 / Basis Universal for GPU-compressed textures
> **WILL DO**

- support compressed textures that are defined in the gltf
  - babylon may just do this out of the box?
  - risk: obtain a suitable asset
- compress arbitrary textures
  - will help only if the gltf has a lot of textures

> **Progressive Loading** — stream model data incrementally, show a preview early
> **WONT DO**

- babylon seems to support a gltf extension that allows for http range requests
  - might be possible to load a part of the scene, different lods, different texture resolution
- this requires generating an appropriate GLTF file

> **Draw Call Batching** — merge meshes or use texture atlases to reduce calls
> **WILL DO**

- this is the most straight forward optimization, that can be applied on a generic realtime scene
- all of the meshes with the same materials can be merged
- static meshes can be merged into one group, dynamic into another
- babylon may support this without having to manually manage render targets, attributes etc.

## Editor

- babylon seems to have transform controls/gizmos as first class
- figure out if it plays well with optimizations
- implement the tree view
