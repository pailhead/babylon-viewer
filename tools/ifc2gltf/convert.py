#!/usr/bin/env python3
"""
IFC → glTF (.glb) converter for Babylon.js viewer demo.

Usage:
    python convert.py input.ifc output.glb

Outputs:
    <output>.glb   – self-contained binary glTF with embedded buffers
    <output>.meta.json – sidecar: GlobalId → full property-set dict

Key design decisions
--------------------
* Tessellates in LOCAL coordinates (use-world-coords=False) so that
  repeated elements (doors, windows …) produce IDENTICAL local vertex
  data that can be hashed and deduplicated into shared glTF meshes.
* One glTF node per IFC product with a 4x4 placement matrix.
* Spatial hierarchy: IfcProject → Site → Building → Storey → element
  expressed as parent/child glTF nodes.
* Materials: IFC surface-style colours when available; typed defaults
  (wall=grey, window=light-blue translucent, slab=tan …) otherwise.
* Units scaled to metres; Z-up→Y-up via root-node X-rotation.
* Metadata: node.extras = {GlobalId, IfcType, Name, PredefinedType}
  Full psets written to the sidecar JSON file.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import multiprocessing
import struct
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
import pygltflib as gltf

import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.util.element
import ifcopenshell.util.unit


# ---------------------------------------------------------------------------
# Default per-type colours (RGBA floats, linear-space approximation)
# ---------------------------------------------------------------------------

DEFAULT_COLORS: Dict[str, Tuple[float, float, float, float]] = {
    "IfcWall":             (0.70, 0.70, 0.70, 1.0),
    "IfcWallStandardCase": (0.70, 0.70, 0.70, 1.0),
    "IfcSlab":             (0.76, 0.70, 0.60, 1.0),
    "IfcWindow":           (0.53, 0.81, 0.98, 0.35),
    "IfcDoor":             (0.60, 0.40, 0.20, 1.0),
    "IfcColumn":           (0.65, 0.65, 0.65, 1.0),
    "IfcBeam":             (0.60, 0.55, 0.50, 1.0),
    "IfcRoof":             (0.55, 0.35, 0.25, 1.0),
    "IfcStair":            (0.80, 0.75, 0.65, 1.0),
    "IfcStairFlight":      (0.80, 0.75, 0.65, 1.0),
    "IfcRailing":          (0.45, 0.45, 0.45, 1.0),
    "IfcCovering":         (0.85, 0.82, 0.78, 1.0),
    "IfcFurnishingElement":(0.55, 0.40, 0.30, 1.0),
    "IfcSpace":            (0.80, 0.90, 0.95, 0.10),
    "IfcOpeningElement":   (0.90, 0.90, 0.90, 0.10),
    "_default":            (0.80, 0.80, 0.80, 1.0),
}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _ifc_type_base(ifc_type: str) -> str:
    """Map a concrete IfcType to the nearest key in DEFAULT_COLORS."""
    if ifc_type in DEFAULT_COLORS:
        return ifc_type
    # Walk up: IfcWallStandardCase -> IfcWall
    for key in DEFAULT_COLORS:
        if ifc_type.startswith(key):
            return key
    return "_default"


def _srgb_to_linear(c: float) -> float:
    """Approximate sRGB → linear for a single channel 0–1."""
    return c ** 2.2


def _color_from_material(mat) -> Tuple[float, float, float, float]:
    """Extract (r,g,b,a) linear from an ifcopenshell surface-style material."""
    try:
        d = mat.diffuse
        r = _srgb_to_linear(float(d.r))
        g = _srgb_to_linear(float(d.g))
        b = _srgb_to_linear(float(d.b))
        a = 1.0
        if mat.has_transparency():
            a = max(0.0, 1.0 - float(mat.transparency))
        return (r, g, b, a)
    except Exception:
        return (0.8, 0.8, 0.8, 1.0)


def _hash_geometry(verts: List[float], faces: List[int]) -> str:
    """MD5 hash of local (verts, faces) bytes – used to detect identical meshes."""
    v_bytes = struct.pack(f"{len(verts)}f", *verts)
    f_bytes = struct.pack(f"{len(faces)}I", *[max(0, x) for x in faces])
    return hashlib.md5(v_bytes + f_bytes).hexdigest()


def _mat4_from_tuple(m: tuple) -> List[float]:
    """
    Convert ifcopenshell's column-major 16-tuple to a glTF matrix list.
    ifcopenshell stores: [col0_r0, col0_r1, col0_r2, col0_r3,
                          col1_r0, ..., col3_r3]
    glTF also uses column-major order, so this is a direct pass-through
    after applying the unit scale to the translation columns (indices 12–14).
    """
    return list(m)


def _scale_matrix_translation(m: List[float], scale: float) -> List[float]:
    """Apply unit scale to the translation part (col 3 = indices 12,13,14)."""
    out = list(m)
    out[12] *= scale
    out[13] *= scale
    out[14] *= scale
    return out


# glTF column-major rotation matrix for -90° about X (IFC Z-up → glTF Y-up)
# R_x(-90°): [1,0,0,0,  0,0,1,0,  0,-1,0,0,  0,0,0,1]
# As a quaternion: axis=(1,0,0), angle=-π/2  →  (x,y,z,w) = (-0.7071, 0, 0, 0.7071)
YAXIS_UP_ROTATION = [-math.sqrt(0.5), 0.0, 0.0, math.sqrt(0.5)]  # [x,y,z,w]


# ---------------------------------------------------------------------------
# glTF buffer builder
# ---------------------------------------------------------------------------

class BufferBuilder:
    """Accumulates binary data and creates BufferView + Accessor entries."""

    def __init__(self):
        self._chunks: List[bytes] = []
        self._offset = 0
        self.buffer_views: List[gltf.BufferView] = []
        self.accessors: List[gltf.Accessor] = []

    def _pad(self, alignment: int = 4) -> bytes:
        """Return padding bytes so next chunk starts on an aligned offset."""
        rem = self._offset % alignment
        return b"\x00" * ((alignment - rem) % alignment)

    def add_accessor(
        self,
        data: np.ndarray,
        component_type: int,
        accessor_type: str,
        target: Optional[int] = None,
    ) -> int:
        """Append *data* to the buffer and return the new accessor index."""
        pad = self._pad(4)
        if pad:
            self._chunks.append(pad)
            self._offset += len(pad)

        raw = data.tobytes()
        bv_idx = len(self.buffer_views)
        self.buffer_views.append(
            gltf.BufferView(
                buffer=0,
                byteOffset=self._offset,
                byteLength=len(raw),
                target=target,
            )
        )
        self._chunks.append(raw)
        self._offset += len(raw)

        count = int(data.shape[0])
        # Compute min/max (required for POSITION accessors)
        if accessor_type in ("SCALAR",):
            mn = [int(data.min())]
            mx = [int(data.max())]
        elif accessor_type == "VEC3":
            mn = data.min(axis=0).tolist()
            mx = data.max(axis=0).tolist()
        else:
            mn = None
            mx = None

        acc_idx = len(self.accessors)
        self.accessors.append(
            gltf.Accessor(
                bufferView=bv_idx,
                byteOffset=0,
                componentType=component_type,
                count=count,
                type=accessor_type,
                min=mn,
                max=mx,
            )
        )
        return acc_idx

    def build_blob(self) -> bytes:
        return b"".join(self._chunks)


# ---------------------------------------------------------------------------
# Main converter class
# ---------------------------------------------------------------------------

class IfcToGltfConverter:
    """Converts an IFC model to a glTF 2.0 binary (.glb) file."""

    def __init__(self, ifc_path: str, glb_path: str):
        self.ifc_path = Path(ifc_path)
        self.glb_path = Path(glb_path)
        self.meta_path = Path(glb_path).with_suffix("").with_name(
            Path(glb_path).stem + ".meta.json"
        )

        # Will be populated during conversion
        self.model: ifcopenshell.file = None
        self.unit_scale: float = 1.0

        # Maps from ifc GlobalId → glTF node index (for hierarchy)
        self._guid_to_node_idx: Dict[str, int] = {}
        # Cache: geometry hash → glTF mesh index
        self._geom_hash_to_mesh: Dict[str, int] = {}
        # Material cache: color tuple → glTF material index
        self._color_to_material: Dict[Tuple, int] = {}

        # glTF objects being built
        self._gltf = gltf.GLTF2()
        self._gltf.asset = gltf.Asset(version="2.0", generator="ifc2gltf/convert.py")
        self._builder = BufferBuilder()

        # Statistics
        self.stats: Dict = {}

    # ------------------------------------------------------------------
    # Entry point
    # ------------------------------------------------------------------

    def convert(self):
        t0 = time.time()
        print(f"[ifc2gltf] Loading {self.ifc_path.name} …")
        self.model = ifcopenshell.open(str(self.ifc_path))

        # Unit scale (e.g. 0.001 for millimetres → metres)
        self.unit_scale = ifcopenshell.util.unit.calculate_unit_scale(self.model)
        print(f"[ifc2gltf] Unit scale: {self.unit_scale}")

        # 1. Tessellate and collect geometry
        print("[ifc2gltf] Tessellating geometry …")
        shape_data = self._tessellate_all()

        # 2. Build spatial hierarchy nodes (no mesh yet)
        print("[ifc2gltf] Building spatial hierarchy …")
        self._build_spatial_nodes()

        # 3. Build glTF meshes + per-element nodes with transform
        print("[ifc2gltf] Building glTF meshes and element nodes …")
        nodes_with_meta = self._build_element_nodes(shape_data)

        # 4. Wire up scene root with Y-up rotation
        print("[ifc2gltf] Wiring scene …")
        root_children = self._get_root_spatial_children()
        self._wire_scene(root_children)

        # 5. Attach buffer
        blob = self._builder.build_blob()
        self._gltf.buffers = [gltf.Buffer(byteLength=len(blob))]
        self._gltf.bufferViews = self._builder.buffer_views
        self._gltf.accessors = self._builder.accessors
        self._gltf.set_binary_blob(blob)

        # 6. Write .glb
        self.glb_path.parent.mkdir(parents=True, exist_ok=True)
        self._gltf.save_binary(str(self.glb_path))

        # 7. Write sidecar meta JSON
        self._write_meta_json(nodes_with_meta)

        elapsed = time.time() - t0

        # 8. Collect stats
        n_products = len([e for e in self.model.by_type("IfcProduct")])
        n_nodes = len(self._gltf.nodes)
        n_unique_meshes = len(self._gltf.meshes)
        dedup_ratio = len(shape_data) / n_unique_meshes if n_unique_meshes else 0
        glb_size = self.glb_path.stat().st_size

        self.stats = {
            "ifc_products": n_products,
            "shapes_processed": len(shape_data),
            "gltf_nodes": n_nodes,
            "unique_meshes": n_unique_meshes,
            "dedup_ratio": round(dedup_ratio, 2),
            "nodes_with_metadata": len(nodes_with_meta),
            "glb_size_mb": round(glb_size / 1_048_576, 2),
            "elapsed_s": round(elapsed, 1),
        }
        return self.stats

    # ------------------------------------------------------------------
    # Step 1: Tessellate
    # ------------------------------------------------------------------

    def _tessellate_all(self) -> List[dict]:
        """
        Run ifcopenshell.geom.iterator in LOCAL coordinates.
        Returns list of dicts with geometry and transform data.
        """
        settings = ifcopenshell.geom.settings()
        settings.set("use-world-coords", False)  # local coords → dedup works
        settings.set("weld-vertices", True)       # merge coincident verts

        n_threads = multiprocessing.cpu_count()
        it = ifcopenshell.geom.iterator(settings, self.model, n_threads)
        shapes = []

        if not it.initialize():
            print("[ifc2gltf] Warning: iterator could not initialise – no geometry.")
            return shapes

        while True:
            shape = it.get()
            geom = shape.geometry
            verts = list(geom.verts)   # flat [x,y,z, x,y,z, …]
            faces = list(geom.faces)   # flat triangle indices

            if not verts or not faces:
                if not it.next():
                    break
                continue

            # Collect materials (one per face group)
            materials = list(geom.materials) if geom.materials else []
            mat_ids = list(geom.material_ids) if geom.material_ids else []

            shapes.append({
                "guid": shape.guid,
                "ifc_type": shape.type,
                "name": shape.name,
                "matrix": list(shape.transformation.matrix),  # 16 col-major floats
                "verts": verts,
                "faces": faces,
                "materials": materials,
                "mat_ids": mat_ids,
                "geom_hash": _hash_geometry(verts, faces),
            })

            if not it.next():
                break

        print(f"[ifc2gltf] Tessellated {len(shapes)} shapes.")
        return shapes

    # ------------------------------------------------------------------
    # Step 2: Build spatial hierarchy nodes
    # ------------------------------------------------------------------

    def _build_spatial_nodes(self):
        """
        Create glTF nodes for IfcProject / Site / Building / Storey
        so elements can be parented under their container.
        """
        for ifc_type in ("IfcProject", "IfcSite", "IfcBuilding", "IfcBuildingStorey"):
            for element in self.model.by_type(ifc_type):
                idx = len(self._gltf.nodes)
                extras = {
                    "GlobalId": element.GlobalId,
                    "IfcType": element.is_a(),
                    "Name": getattr(element, "Name", None) or "",
                    "PredefinedType": str(
                        getattr(element, "PredefinedType", None) or ""
                    ),
                }
                node = gltf.Node(
                    name=f"{element.is_a()}_{element.GlobalId[:8]}",
                    extras=extras,
                    children=[],
                )
                self._gltf.nodes.append(node)
                self._guid_to_node_idx[element.GlobalId] = idx

    # ------------------------------------------------------------------
    # Step 3: Build element nodes (mesh + transform)
    # ------------------------------------------------------------------

    def _build_element_nodes(self, shape_data: List[dict]) -> List[dict]:
        """
        For each tessellated shape:
          - Ensure its glTF mesh exists (or reuse cached one by hash).
          - Create a glTF node with the placement matrix.
          - Attach metadata to node.extras.
          - Parent the node under its spatial container.
        Returns list of dicts used later for meta.json.
        """
        meta_records: List[dict] = []
        # Index shape_data by guid for quick lookup
        guid_to_shape: Dict[str, dict] = {s["guid"]: s for s in shape_data}

        for sd in shape_data:
            guid = sd["guid"]
            ifc_type = sd["ifc_type"]
            mesh_idx = self._get_or_create_mesh(sd)

            # Scale translation in the matrix
            mat = _scale_matrix_translation(sd["matrix"], self.unit_scale)

            # Look up the IFC element for metadata
            try:
                element = self.model.by_id(
                    next(e.id() for e in self.model.by_type(ifc_type)
                         if e.GlobalId == guid)
                )
            except (StopIteration, Exception):
                element = None

            # Metadata for node.extras
            name = sd["name"] or (element.Name if element and hasattr(element, "Name") else "")
            predefined_type = ""
            if element and hasattr(element, "PredefinedType"):
                predefined_type = str(element.PredefinedType or "")

            extras = {
                "GlobalId": guid,
                "IfcType": ifc_type,
                "Name": name or "",
                "PredefinedType": predefined_type,
            }

            # Full psets for meta.json
            psets = {}
            if element:
                try:
                    psets = ifcopenshell.util.element.get_psets(element)
                    # make JSON-serialisable: convert everything to str/float/int
                    psets = {
                        pset_name: {
                            k: (str(v) if not isinstance(v, (int, float, bool, type(None))) else v)
                            for k, v in props.items()
                            if k != "id"
                        }
                        for pset_name, props in psets.items()
                    }
                except Exception:
                    pass

            meta_records.append({
                "GlobalId": guid,
                "IfcType": ifc_type,
                "Name": name,
                "psets": psets,
            })

            # Create glTF node
            node_idx = len(self._gltf.nodes)
            node = gltf.Node(
                name=f"{ifc_type}_{guid[:8]}",
                mesh=mesh_idx,
                matrix=mat,
                extras=extras,
                children=[],
            )
            self._gltf.nodes.append(node)
            self._guid_to_node_idx[guid] = node_idx

            # Parent under container
            if element:
                try:
                    container = ifcopenshell.util.element.get_container(element)
                    if container and container.GlobalId in self._guid_to_node_idx:
                        c_idx = self._guid_to_node_idx[container.GlobalId]
                        if node_idx not in self._gltf.nodes[c_idx].children:
                            self._gltf.nodes[c_idx].children.append(node_idx)
                except Exception:
                    pass

        # Wire spatial nodes themselves (project → site → building → storey)
        self._wire_spatial_hierarchy()

        return meta_records

    # ------------------------------------------------------------------
    # Geometry dedup
    # ------------------------------------------------------------------

    def _get_or_create_mesh(self, sd: dict) -> int:
        """Return cached glTF mesh index or create a new mesh."""
        h = sd["geom_hash"]
        if h in self._geom_hash_to_mesh:
            return self._geom_hash_to_mesh[h]

        mesh_idx = self._create_mesh(sd)
        self._geom_hash_to_mesh[h] = mesh_idx
        return mesh_idx

    def _create_mesh(self, sd: dict) -> int:
        """Create glTF bufferViews, accessors, and a Mesh for the given shape data."""
        verts = sd["verts"]
        faces = sd["faces"]
        ifc_type = sd["ifc_type"]
        materials = sd["materials"]
        mat_ids = sd["mat_ids"]

        n_verts = len(verts) // 3
        v_arr = np.array(verts, dtype=np.float32).reshape(-1, 3)
        f_arr = np.array(faces, dtype=np.uint32)
        n_tris = len(faces) // 3

        # Group triangles by material_id to create one primitive per material
        if materials and mat_ids and len(mat_ids) >= n_tris:
            # mat_ids is per-face (triangle)
            mat_id_per_tri = mat_ids[:n_tris]
            unique_mat_ids = sorted(set(mat_id_per_tri))
        else:
            unique_mat_ids = [None]
            mat_id_per_tri = [None] * n_tris

        primitives = []
        for uid in unique_mat_ids:
            if uid is None:
                tri_mask = list(range(n_tris))
                color = self._color_for_type(ifc_type)
            else:
                tri_mask = [i for i, m in enumerate(mat_id_per_tri) if m == uid]
                if not tri_mask:
                    continue
                if uid < len(materials):
                    color = _color_from_material(materials[uid])
                else:
                    color = self._color_for_type(ifc_type)

            # Remap faces for this subset
            subset_faces = f_arr[np.array(tri_mask) * 3 :][:, :3] if False else \
                np.array([faces[i * 3:i * 3 + 3] for i in tri_mask], dtype=np.uint32).flatten()

            # All vertices referenced by this subset
            used_verts = np.unique(subset_faces)
            vmap = {int(old): new for new, old in enumerate(used_verts)}
            remapped = np.array([vmap[int(i)] for i in subset_faces], dtype=np.uint32)
            sub_v = v_arr[used_verts]

            mat_idx = self._get_or_create_material(color)

            pos_acc = self._builder.add_accessor(
                sub_v, gltf.FLOAT, gltf.VEC3, target=gltf.ARRAY_BUFFER
            )
            # Use UNSIGNED_INT for indices (always safe; viewer handles it)
            idx_acc = self._builder.add_accessor(
                remapped, gltf.UNSIGNED_INT, gltf.SCALAR,
                target=gltf.ELEMENT_ARRAY_BUFFER
            )

            primitives.append(
                gltf.Primitive(
                    attributes=gltf.Attributes(POSITION=pos_acc),
                    indices=idx_acc,
                    material=mat_idx,
                    mode=gltf.TRIANGLES,
                )
            )

        if not primitives:
            # Fallback: single primitive with default material
            mat_idx = self._get_or_create_material(self._color_for_type(ifc_type))
            pos_acc = self._builder.add_accessor(
                v_arr, gltf.FLOAT, gltf.VEC3, target=gltf.ARRAY_BUFFER
            )
            idx_acc = self._builder.add_accessor(
                f_arr, gltf.UNSIGNED_INT, gltf.SCALAR,
                target=gltf.ELEMENT_ARRAY_BUFFER
            )
            primitives.append(
                gltf.Primitive(
                    attributes=gltf.Attributes(POSITION=pos_acc),
                    indices=idx_acc,
                    material=mat_idx,
                    mode=gltf.TRIANGLES,
                )
            )

        mesh_idx = len(self._gltf.meshes)
        self._gltf.meshes.append(gltf.Mesh(primitives=primitives))
        return mesh_idx

    # ------------------------------------------------------------------
    # Materials
    # ------------------------------------------------------------------

    def _color_for_type(self, ifc_type: str) -> Tuple[float, float, float, float]:
        key = _ifc_type_base(ifc_type)
        return DEFAULT_COLORS[key]

    def _get_or_create_material(self, color: Tuple[float, float, float, float]) -> int:
        key = tuple(round(c, 4) for c in color)
        if key in self._color_to_material:
            return self._color_to_material[key]

        r, g, b, a = color
        is_transparent = a < 0.999
        mat = gltf.Material(
            pbrMetallicRoughness=gltf.PbrMetallicRoughness(
                baseColorFactor=[r, g, b, a],
                metallicFactor=0.0,
                roughnessFactor=0.8,
            ),
            alphaMode=gltf.BLEND if is_transparent else gltf.OPAQUE,
            doubleSided=is_transparent,  # windows/openings visible from both sides
        )
        idx = len(self._gltf.materials)
        self._gltf.materials.append(mat)
        self._color_to_material[key] = idx
        return idx

    # ------------------------------------------------------------------
    # Spatial hierarchy wiring
    # ------------------------------------------------------------------

    def _wire_spatial_hierarchy(self):
        """
        Wire IfcSite under IfcProject, IfcBuilding under IfcSite,
        IfcBuildingStorey under IfcBuilding using decomposition relations.
        """
        for ifc_type, parent_type in [
            ("IfcSite", "IfcProject"),
            ("IfcBuilding", "IfcSite"),
            ("IfcBuildingStorey", "IfcBuilding"),
        ]:
            for element in self.model.by_type(ifc_type):
                if element.GlobalId not in self._guid_to_node_idx:
                    continue
                child_idx = self._guid_to_node_idx[element.GlobalId]
                # Find parent via Decomposes relation
                parent = None
                try:
                    for rel in (element.Decomposes or []):
                        parent = rel.RelatingObject
                        break
                except Exception:
                    pass
                if parent and parent.GlobalId in self._guid_to_node_idx:
                    p_idx = self._guid_to_node_idx[parent.GlobalId]
                    if child_idx not in self._gltf.nodes[p_idx].children:
                        self._gltf.nodes[p_idx].children.append(child_idx)

    def _get_root_spatial_children(self) -> List[int]:
        """Return node indices for IfcProject elements (scene root children)."""
        root_children = []
        for element in self.model.by_type("IfcProject"):
            if element.GlobalId in self._guid_to_node_idx:
                root_children.append(self._guid_to_node_idx[element.GlobalId])
        # Fallback: any storey not yet parented
        if not root_children:
            for element in self.model.by_type("IfcBuildingStorey"):
                if element.GlobalId in self._guid_to_node_idx:
                    root_children.append(self._guid_to_node_idx[element.GlobalId])
        return root_children

    # ------------------------------------------------------------------
    # Scene assembly
    # ------------------------------------------------------------------

    def _wire_scene(self, root_children: List[int]):
        """Create a root node with Y-up rotation and wire the scene."""
        root_idx = len(self._gltf.nodes)
        root_node = gltf.Node(
            name="Root_YUp",
            rotation=YAXIS_UP_ROTATION,  # IFC Z-up → glTF Y-up
            children=root_children,
        )
        self._gltf.nodes.append(root_node)

        scene = gltf.Scene(nodes=[root_idx])
        self._gltf.scenes.append(scene)
        self._gltf.scene = 0

    # ------------------------------------------------------------------
    # Meta sidecar
    # ------------------------------------------------------------------

    def _write_meta_json(self, meta_records: List[dict]):
        """Write GlobalId → {IfcType, Name, psets} sidecar JSON."""
        meta = {r["GlobalId"]: r for r in meta_records}
        with open(self.meta_path, "w", encoding="utf-8") as f:
            json.dump(meta, f, indent=2, ensure_ascii=False, default=str)
        print(f"[ifc2gltf] Wrote {self.meta_path.name} ({len(meta)} entries)")


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(
        description="Convert IFC to glTF (.glb) for Babylon.js viewer."
    )
    parser.add_argument("input", help="Path to input .ifc file")
    parser.add_argument("output", help="Path to output .glb file")
    args = parser.parse_args()

    converter = IfcToGltfConverter(args.input, args.output)
    stats = converter.convert()

    print("\n=== Conversion statistics ===")
    print(f"  IFC products processed : {stats['ifc_products']}")
    print(f"  Shapes tessellated     : {stats['shapes_processed']}")
    print(f"  glTF nodes             : {stats['gltf_nodes']}")
    print(f"  Unique meshes          : {stats['unique_meshes']}")
    print(f"  Dedup ratio            : {stats['dedup_ratio']:.2f}x")
    print(f"  Nodes with metadata    : {stats['nodes_with_metadata']}")
    print(f"  .glb size              : {stats['glb_size_mb']:.2f} MB")
    print(f"  Conversion time        : {stats['elapsed_s']:.1f} s")
    print(f"\n  Output: {args.output}")
    print(f"  Meta  : {converter.meta_path}")


if __name__ == "__main__":
    main()
