# IFC → glTF converter

Converts IFC building models to glTF (`.glb`) for the viewer, preserving the properties
the viewer's optimizer and panels depend on:

- **Geometry reuse** — identical local geometry becomes one glTF mesh referenced by many
  nodes (each with its own placement). This is the instancing signal the viewer detects.
- **Per-element metadata** — `GlobalId`, `IfcType`, `Name` in node `extras`; full IFC
  property sets in a `<output>.meta.json` side-car keyed by `GlobalId`.
- **Spatial hierarchy** — elements parented under their `IfcBuildingStorey`.
- **Units + axis** — mm→m scaling and IFC Z-up → glTF Y-up.

## Setup

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

## Use

```sh
.venv/bin/python convert.py input.ifc out/output.glb
.venv/bin/python validate.py out/output.glb
```

## Source models (not committed — re-download)

- AC20-FZK-Haus.ifc — https://raw.githubusercontent.com/ibpsa/project1-wp-2-2-bim/master/IFC_Files/MISC/AC20-FZK-Haus.ifc
- Schependomlaan.ifc — https://raw.githubusercontent.com/ibpsa/project1-wp-2-2-bim/master/IFC_Files/MISC/Schependomlaan.ifc

## Notes

- Normals are auto-computed by Babylon (the tessellator doesn't emit them in this wheel).
- Geometry reuse is glTF mesh-sharing, **not** `EXT_mesh_gpu_instancing` — the viewer's
  runtime instancer is what turns shared meshes into GPU instances.
