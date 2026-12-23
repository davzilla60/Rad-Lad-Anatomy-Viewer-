"""Extract a regional or navigation asset from the Z-Anatomy Blender template.

Run with Blender's Python (the `bpy` module, Blender 5.x) -- not with the system Python:

    python scripts/blender/extract_region.py \
        --source /path/outside/repo/Z-Anatomy/Startup.blend \
        --config scripts/blender/configs/wrist.json \
        --repo .

What it does (reproducibly, from the original source file):
  1. Opens the untouched source .blend (scripts in the file are NOT executed).
  2. Selects mesh/curve objects by config: top-level collection, side suffix,
     world-space bounding box, and exclusion rules (incl. licence-restricted sources).
  3. Evaluates each object (modifiers applied, subdivision capped) into a new mesh,
     baking the world transform so original scale (metres) and position are preserved.
  4. Replaces source materials with simple tissue materials (Bone, Cartilage, ...).
  5. Exports GLB (glTF converts Blender Z-up to Y-up: +Y superior, +Z anterior, +X left).
  6. Writes a sidecar JSON listing every exported node with its source object name,
     source collections, tissue, laterality and vertex/triangle counts.

Optionally (config key "bodyparts3d") it also adds named meshes straight from the BodyParts3D 4.0
archive (CC BY 4.0, --bodyparts3d <folder of FJ*.obj files>), scaled and moved onto the Z-Anatomy body.
They are used where Z-Anatomy's own mesh is licence-restricted (kidneys) or missing (ileum).

A config can also split a mesh into parts by its atlas materials (key "split_by_material"): the lung segments.

Key "trim" ({"name_regex", "z_min", "z_max"}, Blender metres) cuts named long structures to the region: the
atlas has one mesh for each spinal ligament and the spinal cord, running the length of the spine.

Key "rename_objects" ({atlas name: name}) adds a side suffix the atlas forgot; the record keeps the atlas name.

The sidecar is the provenance link between the derived asset and the original atlas.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix
import mathutils

TISSUE_COLOURS = {
    "Bone": (0.89, 0.85, 0.76, 1.0),
    "Cartilage": (0.68, 0.80, 0.86, 1.0),
    "Ligament": (0.80, 0.78, 0.62, 1.0),
    "Tendon": (0.86, 0.84, 0.74, 1.0),
    "Muscle": (0.70, 0.25, 0.22, 1.0),
    "Fascia": (0.85, 0.80, 0.72, 1.0),
    "Artery": (0.80, 0.12, 0.12, 1.0),
    "Vein": (0.20, 0.30, 0.75, 1.0),
    "Nerve": (0.95, 0.85, 0.25, 1.0),
    "Skin": (0.90, 0.72, 0.62, 1.0),
    "Other": (0.70, 0.70, 0.70, 1.0),
    # Organs (Z-Anatomy "8: Visceral systems" and the spleen): told apart by object name, see ORGAN_RULES.
    "Liver": (0.50, 0.20, 0.15, 1.0),
    "LiverSegment1": (0.80, 0.45, 0.35, 1.0),
    "LiverSegment2": (0.90, 0.70, 0.35, 1.0),
    "LiverSegment3": (0.60, 0.72, 0.38, 1.0),
    "LiverSegment4": (0.35, 0.65, 0.58, 1.0),
    "LiverSegment5": (0.38, 0.55, 0.78, 1.0),
    "LiverSegment6": (0.55, 0.45, 0.75, 1.0),
    "LiverSegment7": (0.78, 0.45, 0.65, 1.0),
    "LiverSegment8": (0.65, 0.55, 0.45, 1.0),
    "Gallbladder": (0.25, 0.50, 0.28, 1.0),
    "Pancreas": (0.88, 0.68, 0.42, 1.0),
    "Spleen": (0.45, 0.20, 0.36, 1.0),
    "Stomach": (0.85, 0.58, 0.52, 1.0),
    "SmallBowel": (0.90, 0.66, 0.58, 1.0),
    "Ileum": (0.82, 0.54, 0.52, 1.0),
    "Colon": (0.74, 0.52, 0.42, 1.0),
    "Oesophagus": (0.80, 0.50, 0.46, 1.0),
    "Kidney": (0.58, 0.26, 0.22, 1.0),
    "Suprarenal": (0.90, 0.74, 0.35, 1.0),
    "Urinary": (0.88, 0.78, 0.50, 1.0),
    "Peritoneum": (0.92, 0.84, 0.62, 1.0),
    # Chest: lobes, segments (same colour for the same number on both sides), airways, heart.
    "LungUpper": (0.88, 0.62, 0.62, 1.0),
    "LungMiddle": (0.78, 0.66, 0.50, 1.0),
    "LungLower": (0.72, 0.50, 0.58, 1.0),
    "LungSegment1": (0.85, 0.42, 0.38, 1.0),
    "LungSegment2": (0.92, 0.66, 0.32, 1.0),
    "LungSegment3": (0.88, 0.82, 0.42, 1.0),
    "LungSegment4": (0.52, 0.72, 0.38, 1.0),
    "LungSegment5": (0.30, 0.64, 0.54, 1.0),
    "LungSegment6": (0.36, 0.60, 0.80, 1.0),
    "LungSegment7": (0.40, 0.44, 0.74, 1.0),
    "LungSegment8": (0.62, 0.46, 0.76, 1.0),
    "LungSegment9": (0.82, 0.50, 0.70, 1.0),
    "LungSegment10": (0.66, 0.56, 0.46, 1.0),
    "Airway": (0.80, 0.84, 0.80, 1.0),
    "Pleura": (0.80, 0.74, 0.82, 1.0),
    "PulmonaryArtery": (0.34, 0.42, 0.74, 1.0),  # carries dark blood: drawn blue, as in most textbooks
    "PulmonaryVein": (0.86, 0.36, 0.34, 1.0),
    "RightAtrium": (0.50, 0.46, 0.68, 1.0),
    "RightVentricle": (0.44, 0.54, 0.76, 1.0),
    "LeftAtrium": (0.84, 0.50, 0.46, 1.0),
    "LeftVentricle": (0.72, 0.28, 0.26, 1.0),
    "Valve": (0.92, 0.88, 0.74, 1.0),
    "Thymus": (0.86, 0.74, 0.50, 1.0),
    "LymphNode": (0.42, 0.68, 0.40, 1.0),
    # Mouth and teeth.
    "Tooth": (0.97, 0.95, 0.88, 1.0),
    "Gingiva": (0.86, 0.50, 0.50, 1.0),
    "Tongue": (0.78, 0.40, 0.42, 1.0),
    "SalivaryGland": (0.90, 0.72, 0.42, 1.0),
    "Mucosa": (0.84, 0.56, 0.56, 1.0),
    # Head: given by name in the config (key "tissue_by_name"), since the atlas's own materials are mixed up there.
    "BrainFrontal": (0.46, 0.62, 0.80, 1.0),
    "BrainParietal": (0.90, 0.76, 0.42, 1.0),
    "BrainTemporal": (0.52, 0.72, 0.50, 1.0),
    "BrainOccipital": (0.84, 0.50, 0.48, 1.0),
    "BrainLimbic": (0.72, 0.56, 0.78, 1.0),
    "BrainInsula": (0.88, 0.58, 0.34, 1.0),
    "BrainSulcus": (0.62, 0.56, 0.54, 1.0),
    "BrainDeepGrey": (0.66, 0.46, 0.50, 1.0),
    "BrainThalamus": (0.86, 0.42, 0.40, 1.0),
    "BrainCaudate": (0.36, 0.58, 0.80, 1.0),
    "BrainPutamen": (0.42, 0.68, 0.46, 1.0),
    "BrainPallidum": (0.92, 0.76, 0.32, 1.0),
    "BrainHippocampus": (0.68, 0.48, 0.76, 1.0),
    "BrainAmygdala": (0.92, 0.58, 0.28, 1.0),
    "BrainWhite": (0.94, 0.91, 0.84, 1.0),
    "BrainStem": (0.86, 0.74, 0.62, 1.0),
    "Cerebellum": (0.74, 0.58, 0.48, 1.0),
    "Ventricle": (0.34, 0.68, 0.82, 1.0),
    "ChoroidPlexus": (0.78, 0.24, 0.36, 1.0),
    "Dura": (0.80, 0.76, 0.70, 1.0),
    "Pituitary": (0.80, 0.44, 0.62, 1.0),
    "Pineal": (0.60, 0.40, 0.66, 1.0),
    "Eye": (0.93, 0.93, 0.93, 1.0),
    "EyeCornea": (0.62, 0.80, 0.90, 1.0),
    "EyeAqueous": (0.70, 0.86, 0.94, 1.0),
    "EyeIris": (0.36, 0.52, 0.42, 1.0),
    "EyeLens": (0.95, 0.83, 0.45, 1.0),
    "EyeVitreous": (0.72, 0.82, 0.90, 1.0),
    "EyeRetina": (0.85, 0.48, 0.36, 1.0),
    "EyeLid": (0.86, 0.72, 0.62, 1.0),
    # Cranial nerves: one colour each in the cranial nerve model (the trigeminal divisions are shades of green).
    "NerveCN1": (0.98, 0.80, 0.18, 1.0),
    "NerveCN2": (0.95, 0.55, 0.15, 1.0),
    "NerveCN3": (0.85, 0.20, 0.24, 1.0),
    "NerveCN4": (0.93, 0.42, 0.62, 1.0),
    "NerveCN5": (0.36, 0.60, 0.22, 1.0),
    "NerveCN5V1": (0.55, 0.78, 0.30, 1.0),
    "NerveCN5V2": (0.16, 0.66, 0.52, 1.0),
    "NerveCN5V3": (0.10, 0.46, 0.36, 1.0),
    "NerveCN6": (0.62, 0.22, 0.62, 1.0),
    "NerveCN7": (0.16, 0.52, 0.86, 1.0),
    "NerveCN8": (0.12, 0.74, 0.86, 1.0),
    "NerveCN9": (0.52, 0.36, 0.84, 1.0),
    "NerveCN10": (0.96, 0.64, 0.10, 1.0),
    "NerveCN11": (0.64, 0.38, 0.20, 1.0),
    "NerveCN12": (0.20, 0.28, 0.70, 1.0),
    "BrainNucleusMotor": (0.80, 0.26, 0.24, 1.0),
    "BrainNucleusSensory": (0.24, 0.46, 0.80, 1.0),
    "BrainNucleusParasympathetic": (0.30, 0.62, 0.34, 1.0),
    "AirCell": (0.62, 0.82, 0.80, 1.0),
    # Pelvis (male): given by name in the config.
    "Prostate": (0.78, 0.46, 0.60, 1.0),
    "SeminalGland": (0.90, 0.66, 0.40, 1.0),
    "SpermDuct": (0.52, 0.70, 0.62, 1.0),
    "Testis": (0.88, 0.74, 0.70, 1.0),
    "Erectile": (0.72, 0.42, 0.48, 1.0),
    "Erectile2": (0.86, 0.60, 0.62, 1.0),
    "Urethra": (0.94, 0.88, 0.40, 1.0),
}

ORGAN_RULES = [
    (r"segment of liver \(I\)", "LiverSegment1"),
    (r"segment of liver \(II\)", "LiverSegment2"),
    (r"segment of liver \(III\)", "LiverSegment3"),
    (r"segment of liver \(IV\)", "LiverSegment4"),
    (r"segment of liver \(V\)", "LiverSegment5"),
    (r"segment of liver \(VI\)", "LiverSegment6"),
    (r"segment of liver \(VII\)", "LiverSegment7"),
    (r"segment of liver \(VIII\)", "LiverSegment8"),
    (r"^Liver$", "Liver"),
    (r"Gallbladder|Bile duct", "Gallbladder"),
    (r"^Pancreas$", "Pancreas"),
    (r"pancreatic duct", "Gallbladder"),
    (r"^Spleen$", "Spleen"),
    (r"omentum|Mesocolon|Meso-appendix", "Peritoneum"),
    (r"taenia", "Ligament"),
    (r"Stomach", "Stomach"),
    (r"Duodenum|Jejunum", "SmallBowel"),
    (r"colon|appendix", "Colon"),
    (r"Oesophagus", "Oesophagus"),
    (r"^Suprarenal gland", "Suprarenal"),
    (r"^Kidney", "Kidney"),
    (r"Ureter|Urinary bladder|Renal pelvis", "Urinary"),
    (r"^Superior lobe of (left|right) lung", "LungUpper"),
    (r"^Middle lobe of right lung", "LungMiddle"),
    (r"^Inferior lobe of (left|right) lung", "LungLower"),
    (r"bronchus|^Trachea$", "Airway"),
    (r"^Pleura$", "Pleura"),
    (r"lobe of thymus", "Thymus"),
    (r"\bnodes?\b", "LymphNode"),
    (r"^Right atrium$", "RightAtrium"),
    (r"^Right ventricle$", "RightVentricle"),
    (r"^Left atrium$", "LeftAtrium"),
    (r"^Left ventricle$", "LeftVentricle"),
    (r"leaflet", "Valve"),
    (r"papillary muscle", "Muscle"),
    (r"^Gingiva$", "Gingiva"),
    (r"^Tongue$", "Tongue"),
    (r"(parotid|submandibular|sublingual) (gland|duct)", "SalivaryGland"),
    (r"^Soft palate$|^Uvula|^Palatine tonsil|pharynx$", "Mucosa"),
]

TISSUE_RULES = [
    (r"^pulmonary artery", "PulmonaryArtery"),
    (r"^pulmonary vein", "PulmonaryVein"),
    (r"cartil", "Cartilage"),
    (r"bone|osse", "Bone"),
    (r"ligament|capsul|joint", "Ligament"),
    (r"tendon|sheath|aponeur", "Tendon"),
    (r"fasci|retinac|bursa", "Fascia"),
    (r"muscle|insertion", "Muscle"),
    (r"arter", "Artery"),
    (r"vein|venous", "Vein"),
    (r"nerve|neur", "Nerve"),
    (r"skin|region|integument", "Skin"),
]

SIDE_SUFFIX = re.compile(r"\.(l|r)$")
TOP_LEVEL = re.compile(r"^\d+: ")


def tissue_for(material_name: str | None, object_cols: list[str], object_name: str = "") -> str:
    if {"8: Visceral systems", "6: Lymphoid organs", "Heart"} & set(object_cols):
        for pattern, tissue in ORGAN_RULES:
            if re.search(pattern, object_name, re.IGNORECASE):
                return tissue
    if "Teeth" in object_cols:
        return "Tooth"
    probe = (material_name or "").lower()
    for pattern, tissue in TISSUE_RULES:
        if re.search(pattern, probe):
            return tissue
    joined = " ".join(object_cols).lower()
    if "regions of human body" in joined:
        return "Skin"
    if "skeletal" in joined:
        return "Bone"
    if "joints" in joined:
        return "Ligament"
    if "muscular" in joined:
        return "Muscle"
    if "nervous" in joined:
        return "Nerve"
    if "cardiovascular" in joined:
        return "Artery"
    return "Other"


def world_bbox(obj):
    pts = [obj.matrix_world @ mathutils.Vector(c) for c in obj.bound_box]
    lo = mathutils.Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = mathutils.Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


def intersects(lo, hi, bmin, bmax) -> bool:
    return all(lo[i] <= bmax[i] and hi[i] >= bmin[i] for i in range(3))


def select_objects(cfg: dict) -> list:
    include = set(cfg["include_collections"])
    exclude_any = set(cfg.get("exclude_collections_any", []))
    name_ex = re.compile(cfg["exclude_name_regex"]) if cfg.get("exclude_name_regex") else None
    restricted = re.compile(cfg["excluded_restricted_sources_regex"])
    # Objects named here are taken whatever their collection or side suffix: midline structures
    # ("Body of sternum") and structures whose side is in the name ("Right subclavian artery").
    # The bounding-box, centre and restricted-source rules still apply to them.
    by_name = re.compile(cfg["include_name_regex"]) if cfg.get("include_name_regex") else None
    side = cfg.get("side", "both")
    chosen, rejected_restricted = [], []
    for obj in list(bpy.data.objects):
        if obj.type not in {"MESH", "CURVE"}:
            continue
        cols = {c.name for c in obj.users_collection}
        named = bool(by_name and by_name.search(obj.name))
        if cols & exclude_any:
            continue
        if not named and not cols & include:
            continue
        m = SIDE_SUFFIX.search(obj.name)
        if named:
            pass
        elif side in ("l", "r"):
            if not m or m.group(1) != side:
                continue
        elif not m and not cfg.get("allow_unsided", False):
            continue
        if name_ex and name_ex.search(obj.name):
            continue
        if obj.type == "MESH" and len(obj.data.vertices) < cfg.get("min_vertices", 3):
            continue
        if obj.type == "CURVE" and obj.data.bevel_depth == 0 and obj.data.bevel_object is None:
            continue  # curves without thickness are guide lines, not structures
        if "bbox_min" in cfg:
            lo, hi = world_bbox(obj)
            if not intersects(lo, hi, cfg["bbox_min"], cfg["bbox_max"]):
                continue
            centre = (lo + hi) / 2
            if "require_center_x_max" in cfg and centre.x > cfg["require_center_x_max"]:
                continue
            # Optional tighter rule: the object's centre (not just any part) must lie in this box.
            # Stops long structures that only clip the region (abdominal wall, lower ribs) from coming in.
            # Objects taken by name are exempt (e.g. latissimus dorsi, whose centre is below the shoulder).
            if "center_min" in cfg and not named and not all(
                cfg["center_min"][i] <= centre[i] <= cfg["center_max"][i] for i in range(3)
            ):
                continue
        if restricted.search(obj.name):
            rejected_restricted.append(obj.name)
            continue
        chosen.append(obj)
    return chosen, rejected_restricted


def cap_subsurf(objs, max_level: int, curve_resolution: int, curve_bevel_resolution: int, plain: str | None = None):
    """plain: names whose subdivision is switched off (large sheets that are dense enough already)."""
    for obj in objs:
        if obj.type == "CURVE":
            obj.data.resolution_u = min(obj.data.resolution_u, curve_resolution)
            obj.data.bevel_resolution = min(obj.data.bevel_resolution, curve_bevel_resolution)
        for mod in obj.modifiers:
            if mod.type == "SUBSURF":
                mod.levels = 0 if plain and re.search(plain, obj.name) else min(mod.levels, max_level)


def trim_mesh(mesh, name: str, trim: dict | None):
    """Cut a named long structure to the region (config key "trim"); returns the limits used, or None."""
    if not trim or not re.search(trim["name_regex"], name):
        return None
    bm = bmesh.new()
    bm.from_mesh(mesh)
    for key, inner in (("z_min", True), ("z_max", False)):
        if key in trim:  # clear_inner removes what lies below the plane, clear_outer what lies above
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6,
                                   plane_co=(0, 0, trim[key]), plane_no=(0, 0, 1),
                                   clear_inner=inner, clear_outer=not inner)
    bm.to_mesh(mesh)
    bm.free()
    return {k: trim[k] for k in ("z_min", "z_max") if k in trim}


def bodyparts3d_mesh(folder: Path, spec: dict, transform: dict):
    """One structure from one or more BodyParts3D OBJ files (mm), moved onto the Z-Anatomy body (m)."""
    verts, faces, files = [], [], []
    for file_id in spec["files"]:
        raw = (folder / f"{file_id}.obj").read_bytes()
        files.append({"file": f"{file_id}.obj", "sha256": hashlib.sha256(raw).hexdigest()})
        start = len(verts)
        for line in raw.decode("ascii", "replace").splitlines():
            if line.startswith("v "):
                co = [float(v) / 1000 for v in line.split()[1:4]]
                verts.append(tuple(co[i] * transform["scale"][i] + transform["offset_m"][i] for i in range(3)))
            elif line.startswith("f "):
                faces.append(tuple(int(v.split("/")[0]) - 1 + start for v in line.split()[1:]))
    mesh = bpy.data.meshes.new(spec["name"])
    mesh.from_pydata(verts, [], faces)
    mesh.validate()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0002)  # joins the segments of one bowel loop
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    return mesh, files


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True)
    ap.add_argument("--config", required=True)
    ap.add_argument("--repo", default=".")
    ap.add_argument("--bodyparts3d", help="folder with the BodyParts3D 4.0 OBJ files (only for configs that use them)")
    args = ap.parse_args(argv)

    cfg = json.loads(Path(args.config).read_text())
    repo = Path(args.repo).resolve()
    source = Path(args.source).resolve()
    source_sha = hashlib.sha256(source.read_bytes()).hexdigest()

    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False)
    for old, new_name in cfg.get("rename_objects", {}).items():
        bpy.data.objects[old].name = new_name
        assert bpy.data.objects[new_name], new_name
    atlas_names = {v: k for k, v in cfg.get("rename_objects", {}).items()}
    objs, restricted = select_objects(cfg)
    cap_subsurf(objs, cfg.get("max_subsurf_level", 1), cfg.get("curve_resolution", 4),
                cfg.get("curve_bevel_resolution", 1), cfg.get("no_subsurf_name_regex"))
    dg = bpy.context.evaluated_depsgraph_get()

    tissue_mats: dict[str, bpy.types.Material] = {}

    def tissue_mat(tissue: str):
        if tissue not in tissue_mats:
            mat = bpy.data.materials.new(f"RL_{tissue}")
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            bsdf.inputs["Base Color"].default_value = TISSUE_COLOURS[tissue]
            bsdf.inputs["Roughness"].default_value = 0.6
            tissue_mats[tissue] = mat
        return tissue_mats[tissue]

    export_col = bpy.data.collections.new("RL_EXPORT")
    bpy.context.scene.collection.children.link(export_col)
    records = []
    split_objects = {spec["object"] for spec in cfg.get("split_by_material", [])}
    slot_of_face: dict[str, list[int]] = {}
    for obj in sorted(objs, key=lambda o: o.name):
        cols = sorted(c.name for c in obj.users_collection)
        src_name = obj.name
        # "mirrored_from": {"Retina.l": "Retina.r"} makes a structure as the mirror image of its partner, where the atlas has one side wrong.
        partner = cfg.get("mirrored_from", {}).get(src_name)
        shape = (bpy.data.objects.get(partner) or bpy.data.objects[partner + ".__source"]) if partner else obj
        eo = shape.evaluated_get(dg)
        mesh = bpy.data.meshes.new_from_object(eo, preserve_all_data_layers=False, depsgraph=dg)
        if len(mesh.polygons) == 0:
            bpy.data.meshes.remove(mesh)
            continue
        mesh.transform(shape.matrix_world)
        if partner:
            mesh.transform(Matrix.Scale(-1, 4, (1, 0, 0)))  # the body's midline is x = 0
        if (shape.matrix_world.determinant() < 0) != bool(partner):
            mesh.flip_normals()  # the atlas mirrors the right side to make the left, which turns surfaces inside out
        trimmed = trim_mesh(mesh, src_name, cfg.get("trim"))
        if trimmed:
            if len(mesh.polygons) == 0:
                bpy.data.meshes.remove(mesh)
                continue
        src_mats = [s.material.name if s.material else None for s in obj.material_slots] or [None]
        if src_name in split_objects:  # clearing the materials resets the faces' material numbers
            slot_of_face[src_name] = [p.material_index for p in mesh.polygons]
        mesh.materials.clear()
        tissues = []
        for name in src_mats:
            t = cfg.get("tissue_by_name", {}).get(SIDE_SUFFIX.sub("", src_name)) or tissue_for(name, cols, src_name)
            tissues.append(t)
            mesh.materials.append(tissue_mat(t))
        obj.name = src_name + ".__source"  # free the name so the export node keeps it exactly
        new = bpy.data.objects.new(src_name, mesh)
        export_col.objects.link(new)
        assert new.name == src_name, new.name
        side = SIDE_SUFFIX.search(src_name)
        new["source_object"] = src_name
        new["source_type"] = obj.type
        new["laterality"] = {"l": "left", "r": "right"}.get(side.group(1)) if side else "midline_or_unsided"
        # "side_in_name": structures whose side is in the name, not a suffix ("Left subclavian artery"), shown with that side only.
        for want, pattern in cfg.get("side_in_name", {}).items():
            if not side and re.search(pattern, src_name):
                new["laterality"] = want
        # "swapped_sides": names whose side suffix is the wrong way round in the atlas (the lateral ligament of the TMJ).
        if side and cfg.get("swapped_sides") and re.search(cfg["swapped_sides"], src_name):
            new["laterality"] = {"left": "right", "right": "left"}[new["laterality"]]
        new["tissue"] = tissues[0]
        tris = sum(len(p.vertices) - 2 for p in mesh.polygons)
        records.append({
            "node": new.name,
            "source_object": src_name,
            "source_type": obj.type,
            "source_collections": cols,
            "source_materials": src_mats,
            "tissues": sorted(set(tissues)),
            "laterality": new["laterality"],
            "vertices": len(mesh.vertices),
            "triangles": tris,
        })
        if partner:
            records[-1]["mirrored_from"] = partner
        if trimmed:
            records[-1]["trimmed_to_blender_z"] = trimmed
        if src_name in atlas_names:
            records[-1]["atlas_name"] = atlas_names[src_name]
        if src_name in cfg.get("concept_names", {}):
            records[-1]["concept_name"] = cfg["concept_names"][src_name]

    # Parts of an exported mesh that the atlas marks only by material (the lung segments on each lobe's surface).
    for spec in cfg.get("split_by_material", []):
        src = bpy.data.objects[spec["object"] + ".__source"]
        slots = {i for i, m in enumerate(src.material_slots) if m.material and m.material.name in spec["materials"]}
        bm = bmesh.new()
        bm.from_mesh(bpy.data.objects[spec["object"]].data)
        face_slots = slot_of_face[spec["object"]]
        bmesh.ops.delete(bm, geom=[f for i, f in enumerate(bm.faces) if face_slots[i] not in slots], context="FACES")
        mesh = bpy.data.meshes.new(spec["name"])
        bm.to_mesh(mesh)
        bm.free()
        assert len(mesh.polygons), spec["name"]
        mesh.materials.clear()
        mesh.materials.append(tissue_mat(spec["tissue"]))
        mesh.polygons.foreach_set("material_index", [0] * len(mesh.polygons))
        new = bpy.data.objects.new(spec["name"], mesh)
        export_col.objects.link(new)
        assert new.name == spec["name"], new.name
        new["source_object"] = spec["name"]  # the viewer finds a structure by this
        new["split_from"] = spec["object"]
        new["laterality"] = "midline_or_unsided"
        new["tissue"] = spec["tissue"]
        records.append({
            "node": new.name,
            "source_object": spec["name"],
            "split_from": {"object": spec["object"], "materials": spec["materials"]},
            "source_type": src.type,
            "source_collections": sorted(c.name for c in src.users_collection),
            "source_materials": spec["materials"],
            "tissues": [spec["tissue"]],
            "laterality": new["laterality"],
            "vertices": len(mesh.vertices),
            "triangles": sum(len(p.vertices) - 2 for p in mesh.polygons),
        })

    bp3d = cfg.get("bodyparts3d")
    if bp3d and not args.bodyparts3d:
        sys.exit("this config needs --bodyparts3d <folder of OBJ files>")
    for spec in bp3d["structures"] if bp3d else []:
        mesh, files = bodyparts3d_mesh(Path(args.bodyparts3d), spec, bp3d["transform"])
        trimmed = trim_mesh(mesh, spec["name"], cfg.get("trim"))
        mesh.materials.append(tissue_mat(spec["tissue"]))
        if spec["name"] in bpy.data.objects:  # the atlas's own object of that name, which is not exported
            bpy.data.objects[spec["name"]].name = spec["name"] + ".__source"
        new = bpy.data.objects.new(spec["name"], mesh)
        export_col.objects.link(new)
        assert new.name == spec["name"], new.name
        side = SIDE_SUFFIX.search(spec["name"])
        new["source_object"] = spec["name"]
        new["laterality"] = {"l": "left", "r": "right"}.get(side.group(1)) if side else "midline_or_unsided"
        new["tissue"] = spec["tissue"]
        records.append({
            "node": new.name,
            "source": bp3d["source"],
            "source_object": spec["name"],
            "source_ids": [spec["fma"]],
            "source_files": files,
            **({"trimmed_to_blender_z": trimmed} if trimmed else {}),
            "source_type": "OBJ",
            "source_collections": [],
            "source_materials": [],
            "kind": spec["kind"],
            "system": spec["system"],
            "tissues": [spec["tissue"]],
            "laterality": new["laterality"],
            "vertices": len(mesh.vertices),
            "triangles": sum(len(p.vertices) - 2 for p in mesh.polygons),
        })

    # Meshes made by Rad-Lad outside Blender, already in the atlas's place and scale (OBJ, metres, Blender axes):
    # the maxillary sinuses, which the atlas lacks (scripts/models/ct_maxillary_sinus.py).
    for spec in cfg.get("derived_meshes", []):
        path = repo / spec["file"]
        raw = path.read_bytes()
        verts, faces = [], []
        for line in raw.decode("ascii").splitlines():
            if line.startswith("v "):
                verts.append(tuple(float(x) for x in line.split()[1:4]))
            elif line.startswith("f "):
                faces.append(tuple(int(x.split("/")[0]) - 1 for x in line.split()[1:]))
        mesh = bpy.data.meshes.new(spec["name"])
        mesh.from_pydata(verts, [], faces)
        mesh.validate()
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.materials.append(tissue_mat(spec["tissue"]))
        new = bpy.data.objects.new(spec["name"], mesh)
        export_col.objects.link(new)
        assert new.name == spec["name"], new.name
        side = SIDE_SUFFIX.search(spec["name"])
        new["source_object"] = spec["name"]
        new["laterality"] = {"l": "left", "r": "right"}.get(side.group(1)) if side else "midline_or_unsided"
        new["tissue"] = spec["tissue"]
        records.append({
            "node": new.name,
            "source": spec["source"],
            "source_object": spec["name"],
            "source_ids": [spec["source_id"]],
            "source_files": [{"file": spec["file"], "sha256": hashlib.sha256(raw).hexdigest()}],
            "made_by": spec["made_by"],
            "source_type": "OBJ",
            "source_collections": [],
            "source_materials": [],
            "kind": spec["kind"],
            "system": spec["system"],
            "tissues": [spec["tissue"]],
            "laterality": new["laterality"],
            "vertices": len(mesh.vertices),
            "triangles": sum(len(p.vertices) - 2 for p in mesh.polygons),
        })

    # Remove everything else from the scene so only the export collection remains.
    for o in list(bpy.context.scene.objects):
        o.select_set(o.users_collection[0] == export_col if o.users_collection else False)

    out = repo / cfg["output"]
    out.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out),
        export_format="GLB",
        use_selection=True,
        export_extras=True,
        export_yup=True,
        export_apply=False,
        export_materials="EXPORT",
        export_normals=True,
    )
    glb_sha = hashlib.sha256(out.read_bytes()).hexdigest()
    sidecar = {
        "asset_output": cfg["output"],
        "config_id": cfg["id"],
        "config": cfg,
        "source_file": source.name,
        "source_sha256": source_sha,
        "blender_version": bpy.app.version_string,
        "output_sha256": glb_sha,
        "output_bytes": out.stat().st_size,
        "coordinate_system": "glTF: metres, +Y superior, +Z anterior, +X subject's left",
        "excluded_restricted_matches": sorted(restricted),
        "node_count": len(records),
        "triangles_total": sum(r["triangles"] for r in records),
        "nodes": records,
    }
    side_path = repo / "provenance" / "derived" / f"{cfg['id']}.json"
    side_path.parent.mkdir(parents=True, exist_ok=True)
    side_path.write_text(json.dumps(sidecar, indent=2))
    print(f"[rad-lad] exported {len(records)} nodes, {sidecar['triangles_total']} tris, "
          f"{sidecar['output_bytes']/1e6:.2f} MB -> {out}")


if __name__ == "__main__":
    main()
