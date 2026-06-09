# Demo Assets

All binary assets are stored via **Git LFS** (see `.gitattributes`). They were generated
from the sources below with local tooling (an `ifcopenshell`-based IFC→glTF converter and a
gltf-transform grid generator); that tooling is kept local and not committed.

## Suite

### Hero — `assets/hero/horse_statue_01/` · texture-compression demo
- High-detail scanned statue, **4K PBR** (diffuse / normal / ARM), ~6 MB.
- Source: **Poly Haven** — https://polyhaven.com/a/horse_statue_01
- License: **CC0 1.0** (public domain). Credit appreciated: Poly Haven.

### Small BIM — `assets/bim/fzk-haus.glb` (+ `fzk-haus.meta.json`) · editing / metadata demo
- Converted from **AC20-FZK-Haus.ifc** (KIT FZK example house). 113 nodes, 45 meshes.
- Source IFC: **KIT IFC Examples** — "for unrestricted use"
  (https://www.ifcwiki.org/index.php?title=KIT_IFC_Examples), via
  https://github.com/ibpsa/project1-wp-2-2-bim (`IFC_Files/MISC/AC20-FZK-Haus.ifc`).

### Large BIM — `assets/bim/schependomlaan.glb` (+ `schependomlaan.meta.json`) · instancing / culling demo
- Converted from **Schependomlaan.ifc**. 3,510 nodes, 2,264 unique meshes (~1.55× reuse).
- Source dataset: **Schependomlaan** — modelled by ROOT bv for Hendriks Bouw en
  Ontwikkeling; curated by Jakob Beetz / openBIMstandards.
  https://github.com/jakob-beetz/DataSetSchependomlaan
- License: **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/).

### Stress — `assets/bim/schependomlaan.grid10x10.glb` · instancing stress demo
- A 10×10 (100×) grid of Schependomlaan using `EXT_mesh_gpu_instancing` (one set of meshes
  + many instance transforms) so it loads efficiently instead of ~351k separate nodes.
- Derived from the Schependomlaan dataset above — **CC BY 4.0**.

## Metadata side-cars

Each BIM glb has a `<name>.meta.json` mapping IFC `GlobalId` → full property sets.
Compact metadata (`GlobalId`, `IfcType`, `Name`) is embedded in glTF node `extras`; the
side-car holds the full psets and should be loaded **lazily on selection**
(Schependomlaan's side-car is ~24 MB).
