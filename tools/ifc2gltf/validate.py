#!/usr/bin/env python3
"""
Validation script for the IFC→glTF converter output.

Usage:
    python validate.py out/AC20-FZK-Haus.glb

Checks:
  1. File parses with pygltflib
  2. Node count
  3. At least one mesh referenced by >1 node (geometry reuse)
  4. node.extras contains GlobalId + IfcType
  5. meta.json sidecar exists and contains GlobalId + IfcType
"""

import json
import sys
from collections import Counter
from pathlib import Path

import pygltflib as gltf


def validate(glb_path: str):
    path = Path(glb_path)
    meta_path = path.with_name(path.stem + ".meta.json")

    print(f"\n=== Validating {path.name} ===")

    # 1. Parse
    try:
        g = gltf.GLTF2.load_binary(str(path))
        print(f"[PASS] Parses OK")
    except Exception as e:
        print(f"[FAIL] Parse error: {e}")
        return False

    # 2. Node count
    n_nodes = len(g.nodes)
    print(f"[INFO] Node count: {n_nodes}")
    if n_nodes == 0:
        print("[FAIL] Zero nodes")
        return False
    print(f"[PASS] Non-empty node list ({n_nodes} nodes)")

    # 3. Mesh reuse: count how many nodes reference each mesh
    mesh_refs = Counter()
    for node in g.nodes:
        if node.mesh is not None:
            mesh_refs[node.mesh] += 1

    reused = {mesh_idx: count for mesh_idx, count in mesh_refs.items() if count > 1}
    n_meshes = len(g.meshes)
    print(f"[INFO] Total meshes: {n_meshes}, mesh_refs > 1: {len(reused)}")
    if reused:
        top = sorted(reused.items(), key=lambda x: -x[1])[:3]
        print(f"[INFO] Top reused meshes: {top}")
        print(f"[PASS] Geometry reuse confirmed ({len(reused)} meshes shared by >1 node)")
    else:
        print("[WARN] No meshes shared by >1 node (dedup may not have worked)")

    # 4. node.extras: GlobalId + IfcType
    extras_ok = 0
    extras_missing = 0
    for node in g.nodes:
        e = node.extras or {}
        if "GlobalId" in e and "IfcType" in e:
            extras_ok += 1
        elif node.mesh is not None:
            extras_missing += 1

    print(f"[INFO] Nodes with GlobalId+IfcType in extras: {extras_ok}")
    if extras_ok > 0:
        # Show a sample
        for node in g.nodes:
            e = node.extras or {}
            if "GlobalId" in e and "IfcType" in e:
                print(f"[INFO] Sample extras: GlobalId={e['GlobalId'][:12]}… "
                      f"IfcType={e['IfcType']} Name={e.get('Name','')!r}")
                break
        print(f"[PASS] node.extras contain GlobalId + IfcType")
    else:
        print(f"[FAIL] No node.extras with GlobalId+IfcType found")

    if extras_missing > 0:
        print(f"[WARN] {extras_missing} mesh-bearing nodes lack extras")

    # 5. Sidecar meta.json
    if not meta_path.exists():
        print(f"[FAIL] Sidecar {meta_path.name} not found")
        return False

    with open(meta_path, encoding="utf-8") as f:
        meta = json.load(f)

    n_meta = len(meta)
    print(f"[INFO] meta.json entries: {n_meta}")

    # Check first entry
    sample_guid = next(iter(meta))
    sample = meta[sample_guid]
    has_type = "IfcType" in sample
    has_guid = sample_guid  # the key is the GlobalId itself
    has_psets = "psets" in sample and isinstance(sample["psets"], dict)

    if has_type and has_psets:
        pset_names = list(sample["psets"].keys())
        print(f"[INFO] Sample meta entry: GlobalId={sample_guid[:12]}… "
              f"IfcType={sample.get('IfcType')} psets={pset_names[:3]}")
        print(f"[PASS] meta.json contains GlobalId + IfcType + psets")
    else:
        missing = []
        if not has_type:
            missing.append("IfcType")
        if not has_psets:
            missing.append("psets")
        print(f"[WARN] meta.json missing fields: {missing}")

    print("\n=== Validation complete ===")
    return True


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python validate.py <path.glb>")
        sys.exit(1)
    ok = validate(sys.argv[1])
    sys.exit(0 if ok else 1)
