"""Build the petrous temporal bone model from the OpenEar library (one specimen).

Run with Blender's Python (Blender 5.x):

    blender -b --python scripts/blender/build_openear.py -- \
        --source <folder with the specimen's 07_3D_Models PLY files> \
        --config scripts/blender/configs/petrous-temporal.json --repo .

Source: Sieber D, Erfurt P, John S, Ribeiro dos Santos G, Schurzig D, Sørensen MS, Lenarz T.
"The OpenEar library of 3D models of the human temporal bone based on computed tomography and
micro-slicing." Scientific Data 6, 180297 (2019), doi:10.1038/sdata.2018.297.
Dataset: Zenodo record 1473724, doi:10.5281/zenodo.1473724, CC BY 4.0.

What it does:
  1. Imports each PLY named in the config (millimetres, in the specimen's own scanner frame).
  2. Turns the frame so the model faces like the rest of the app (config "axes": which specimen axis
     points medial, anterior and superior), centres it (config "centre_mm") and converts to metres.
  3. Thins out the meshes that are too dense for a web viewer (config "max_triangles" per structure).
  4. Gives each structure a simple tissue colour and exports GLB, with a sidecar JSON in
     provenance/derived/ in the same shape as extract_region.py writes, so the record generator reads it.
No other change is made to the shapes.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

import bpy
import mathutils

sys.path.insert(0, str(Path(__file__).resolve().parent))
from extract_region import TISSUE_COLOURS  # noqa: E402  (same colours as the other models)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True)
    ap.add_argument("--config", required=True)
    ap.add_argument("--repo", default=".")
    args = ap.parse_args(argv)
    cfg = json.loads(Path(args.config).read_text(encoding="utf8"))
    repo = Path(args.repo).resolve()
    src = Path(args.source).resolve()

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

    # Specimen axes -> Blender (Z-up; glTF export turns this into +Y superior, +Z anterior, +X subject's left).
    # For a right ear, medial is towards the subject's left (+X).
    ax = cfg["axes"]  # each: [specimen axis index, sign]
    def row(a):
        r = [0.0, 0.0, 0.0]
        r[a[0]] = float(a[1])
        return r
    rot = mathutils.Matrix((row(ax["medial"]), [-x for x in row(ax["anterior"])], row(ax["superior"])))
    if rot.determinant() < 0:
        sys.exit("axes give a mirror image: check the config")
    m4 = rot.to_4x4() @ mathutils.Matrix.Translation([-c for c in cfg["centre_mm"]])
    m4 = mathutils.Matrix.Scale(0.001, 4) @ m4

    records = []
    for spec in cfg["structures"]:
        path = src / spec["file"]
        raw = path.read_bytes()
        before = set(bpy.data.objects)
        bpy.ops.wm.ply_import(filepath=str(path))
        obj = next(o for o in bpy.data.objects if o not in before)
        mesh = obj.data
        mesh.transform(m4)
        obj.matrix_world = mathutils.Matrix.Identity(4)
        tris_in = sum(len(p.vertices) - 2 for p in mesh.polygons)
        cap = spec.get("max_triangles")
        if cap and tris_in > cap:
            mod = obj.modifiers.new("thin", "DECIMATE")
            mod.ratio = cap / tris_in
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.modifier_apply(modifier=mod.name)
        for a in list(mesh.attributes):  # vertex colours or other extras from the source
            if a.name not in ("position", ".edge_verts", ".corner_vert", ".corner_edge", "sharp_face") and not a.name.startswith("."):
                try:
                    mesh.attributes.remove(a)
                except RuntimeError:
                    pass
        mesh.materials.clear()
        mesh.materials.append(tissue_mat(spec["tissue"]))
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        obj.name = spec["name"]
        mesh.name = spec["name"]
        assert obj.name == spec["name"], obj.name
        obj["source_object"] = spec["name"]
        obj["laterality"] = cfg["laterality"]
        obj["tissue"] = spec["tissue"]
        tris = sum(len(p.vertices) - 2 for p in mesh.polygons)
        records.append({
            "node": obj.name,
            "source": cfg["source"],
            "source_object": spec["name"],
            "source_ids": [spec["source_id"]],
            "source_files": [{"file": spec["file"], "sha256": hashlib.sha256(raw).hexdigest(), "triangles": tris_in}],
            "source_type": "PLY",
            "source_collections": [],
            "source_materials": [],
            "concept_name": spec.get("concept_name", spec["name"]),
            **({"concept_id": spec["concept_id"]} if "concept_id" in spec else {}),
            "kind": spec["kind"],
            "system": spec["system"],
            "tissues": [spec["tissue"]],
            "laterality": cfg["laterality"],
            "vertices": len(mesh.vertices),
            "triangles": tris,
        })
        print(f"[rad-lad] {spec['name']}: {tris_in} -> {tris} triangles")

    out = repo / cfg["output"]
    out.parent.mkdir(parents=True, exist_ok=True)
    for o in bpy.data.objects:
        o.select_set(True)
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
        "coordinate_system": "glTF: metres, +Y superior, +Z anterior, +X subject's left; origin at the config's centre_mm in the specimen frame",
        "excluded_restricted_matches": [],
        "node_count": len(records),
        "triangles_total": sum(r["triangles"] for r in records),
        "nodes": records,
    }
    side = repo / "provenance" / "derived" / f"{cfg['id']}.json"
    side.write_text(json.dumps(sidecar, indent=2, ensure_ascii=False) + "\n", encoding="utf8")
    print(f"[rad-lad] exported {len(records)} nodes, {sidecar['triangles_total']} tris, {sidecar['output_bytes']/1e6:.2f} MB -> {out}")


if __name__ == "__main__":
    main()
