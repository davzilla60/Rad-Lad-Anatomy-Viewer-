"""Build a regional model from Human Reference Atlas (HRA) 3D reference organs, e.g. the female pelvis.

Run with Blender's Python (Blender 5.x):

    blender -b --python scripts/blender/build_hra.py -- \
        --source <folder with the HRA .glb files> \
        --config scripts/blender/configs/pelvis-female.json --repo .

Source: HuBMAP Human Reference Atlas 3D Reference Object Library (CC BY 4.0). The female organs were modelled from
the Visible Human Female, in one shared frame (glTF metres, +Y superior, +Z anterior, +X subject's left).

What it does:
  1. Imports the GLB files named in the config and takes the meshes listed as each structure's "parts".
  2. Joins a structure's parts into one mesh and welds the seams (config "weld_m").
  3. Moves everything by config "shift_m" so the midline is at x = 0. No turning, scaling or fitting.
  4. Cuts named long structures to the region (config "trim", as in extract_region.py).
  5. Gives each structure a simple tissue colour and exports GLB, with a sidecar JSON in provenance/derived/ in the
     same shape as extract_region.py writes, so the record generator reads it.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

import bmesh
import bpy
import mathutils

sys.path.insert(0, str(Path(__file__).resolve().parent))
from extract_region import TISSUE_COLOURS, trim_mesh  # noqa: E402


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True)
    ap.add_argument("--config", required=True)
    ap.add_argument("--repo", default=".")
    args = ap.parse_args(argv)
    cfg = json.loads(Path(args.config).read_text(encoding="utf8"))
    repo, src = Path(args.repo).resolve(), Path(args.source).resolve()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    colours = {**TISSUE_COLOURS, **{k: tuple(v) for k, v in cfg.get("extra_tissue_colours", {}).items()}}
    mats: dict[str, bpy.types.Material] = {}

    def tissue_mat(t: str):
        if t not in mats:
            m = bpy.data.materials.new(f"RL_{t}")
            bsdf = m.node_tree.nodes.get("Principled BSDF")
            bsdf.inputs["Base Color"].default_value = colours[t]
            bsdf.inputs["Roughness"].default_value = 0.6
            mats[t] = m
        return mats[t]

    sha: dict[str, str] = {}
    for f in sorted({s["file"] for s in cfg["structures"]}):
        sha[f] = hashlib.sha256((src / f).read_bytes()).hexdigest()
        bpy.ops.import_scene.gltf(filepath=str(src / f))
    bpy.context.view_layer.update()
    originals = {o.name: o for o in bpy.data.objects if o.type == "MESH"}

    x, y, z = cfg["shift_m"]
    shift = mathutils.Matrix.Translation((x, -z, y))  # glTF axes -> Blender axes
    col = bpy.data.collections.new("RL_EXPORT")
    bpy.context.scene.collection.children.link(col)
    records = []
    for spec in cfg["structures"]:
        bm = bmesh.new()
        tris_in = 0
        for part in spec["parts"]:
            o = originals[part]
            tmp = o.data.copy()
            tmp.transform(shift @ o.matrix_world)
            tris_in += sum(len(p.vertices) - 2 for p in tmp.polygons)
            bm.from_mesh(tmp)
            bpy.data.meshes.remove(tmp)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=cfg["weld_m"])
        mesh = bpy.data.meshes.new(spec["name"])
        bm.to_mesh(mesh)
        bm.free()
        for layer in list(mesh.uv_layers):
            mesh.uv_layers.remove(layer)
        trimmed = trim_mesh(mesh, spec["name"], cfg.get("trim"))
        mesh.materials.clear()
        mesh.materials.append(tissue_mat(spec["tissue"]))
        mesh.polygons.foreach_set("material_index", [0] * len(mesh.polygons))
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        obj = bpy.data.objects.new(spec["name"], mesh)
        col.objects.link(obj)
        assert obj.name == spec["name"], obj.name
        side = {".l": "left", ".r": "right"}.get(spec["name"][-2:], "midline_or_unsided")
        obj["source_object"] = spec["name"]
        obj["laterality"] = side
        obj["tissue"] = spec["tissue"]
        tris = sum(len(p.vertices) - 2 for p in mesh.polygons)
        # Check the side against the geometry: the source names some meshes for the wrong side.
        cx = sum(v.co.x for v in mesh.vertices) / len(mesh.vertices)
        if (side == "left" and cx < 0) or (side == "right" and cx > 0):
            sys.exit(f"{spec['name']}: lies on the other side of the body (mean x {cx:.3f} m)")
        records.append({
            "node": obj.name,
            "source": cfg["source"],
            "source_object": spec["name"],
            "source_ids": spec["parts"],
            "source_files": [{"file": spec["file"], "sha256": sha[spec["file"]], "triangles": tris_in}],
            **({"trimmed_to_blender_z": trimmed} if trimmed else {}),
            **({"note": spec["note"]} if "note" in spec else {}),
            "source_type": "GLB",
            "source_collections": [],
            "source_materials": [],
            "concept_name": spec["concept_name"],
            "concept_id": spec["concept_id"],
            "kind": spec["kind"],
            "system": spec["system"],
            "tissues": [spec["tissue"]],
            "laterality": side,
            "vertices": len(mesh.vertices),
            "triangles": tris,
        })

    out = repo / cfg["output"]
    out.parent.mkdir(parents=True, exist_ok=True)
    for o in bpy.context.scene.objects:
        o.select_set(o.name in col.objects)
    bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", use_selection=True, export_extras=True,
                              export_yup=True, export_apply=False, export_materials="EXPORT", export_normals=True)
    sidecar = {
        "asset_output": cfg["output"],
        "config_id": cfg["id"],
        "config": cfg,
        "source_file": cfg["source_note"],
        "reference_body": cfg["reference_body"],
        "blender_version": bpy.app.version_string,
        "output_sha256": hashlib.sha256(out.read_bytes()).hexdigest(),
        "output_bytes": out.stat().st_size,
        "coordinate_system": "glTF: metres, +Y superior, +Z anterior, +X subject's left; the source frame moved by the config's shift_m",
        "excluded_restricted_matches": [],
        "node_count": len(records),
        "triangles_total": sum(r["triangles"] for r in records),
        "nodes": records,
    }
    side_path = repo / "provenance" / "derived" / f"{cfg['id']}.json"
    side_path.write_text(json.dumps(sidecar, indent=2, ensure_ascii=False) + "\n", encoding="utf8")
    print(f"[rad-lad] exported {len(records)} nodes, {sidecar['triangles_total']} tris, {sidecar['output_bytes']/1e6:.2f} MB -> {out}")


if __name__ == "__main__":
    main()
