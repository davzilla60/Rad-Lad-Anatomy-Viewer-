"""Export one registered imaging case for the local development viewer (spec 5.2).

Read-only on the dataset. Writes OUTSIDE Git, to local/imaging/<case id>/ (ignored by .gitignore), because the
source data is not cleared for publication (asset manifest: distributed false, not-publishable):

  ct.nii.gz or    the original image (the case's CT or MR series), byte-for-byte, checked against the SHA-256 in
  mri.nii.gz      data/imaging/datasets.json
  labels.nii.gz   one uint8 label volume on the image grid; value k = the k-th label in the dataset's label_map
                  (1-based, 0 = background). Built from the binary TotalSegmentator masks, or from one value
                  ("source_value") of a multi-label mask such as VerSe's; where masks overlap,
                  the later label wins and the overlap is counted in the report. Labels whose mask is empty on this
                  case (e.g. the other side on a one-shoulder MRI) are left out of the table; values stay k.
                  If the series has a "crop" ({"voxels": [[i0, i1], [j0, j1], [k0, k1]]}, end-exclusive, on the source
                  grid), the image is written cropped to that box instead (a long scan cut to one region, e.g. the
                  ankles of a leg CT): same voxel values and spacing, affine shifted to the box. The labels are cropped
                  the same way. case.json records the written file's SHA-256 and the source's.
  case.json       image (file, modality, starting window), label table (value, TotalSegmentator label, concept
                  targets, colour), checksums, voxel counts

Usage: python -I scripts/imaging/export_case.py <dataset_root> <repo_root> <case_id>
  e.g. python -I scripts/imaging/export_case.py D:/.../Totalsegmentator_dataset_v201 . shoulder-ct-ts-s0197
       python -I scripts/imaging/export_case.py D:/.../Totalsegmentator_dataset_v300 . shoulder-mri-ts-s0205
"""
import hashlib
import json
import os
import shutil
import sys

import nibabel as nib
import numpy as np

DATA_ROOT, REPO, CASE_ID = sys.argv[1], sys.argv[2], sys.argv[3]

# Distinct colours, readable on greyscale CT. Assigned in label-map order.
PALETTE = [
    (230, 159, 0), (86, 180, 233), (0, 158, 115), (240, 228, 66), (0, 114, 178), (213, 94, 0), (204, 121, 167),
    (255, 255, 255), (148, 103, 189), (140, 86, 75), (188, 189, 34), (23, 190, 207), (255, 127, 14), (44, 160, 44),
    (214, 39, 40), (31, 119, 180), (227, 119, 194), (127, 127, 127), (174, 199, 232), (255, 187, 120), (152, 223, 138),
]


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def starting_window(img, modality):
    """CT opens in a bone window (HU). MR signal has no fixed scale, so its window spans the 1st to 99.5th
    percentile of the non-zero voxels (outside the patient is 0)."""
    if modality == "CT":
        return {"width": 1800, "centre": 400}
    v = np.asarray(img.dataobj)
    lo, hi = np.percentile(v[v > 0], [1, 99.5])
    return {"width": round(float(hi - lo)), "centre": round(float(hi + lo) / 2)}


def check_grid(m_img, shape, affine, name):
    # Compared before cropping: a header difference of ~1e-4 in the rotation terms (seen in s1103) grows to a few
    # hundredths of a mm at the far corner of a crop, which says nothing about the masks' alignment.
    if m_img.shape != shape or np.abs(m_img.affine - affine).max() > 1e-2:
        sys.exit(f"{name}: mask grid differs from the image")


def main():
    with open(os.path.join(REPO, "data", "imaging", "datasets.json"), encoding="utf-8") as f:
        reg = json.load(f)
    case = next(c for c in reg["cases"] if c["id"] == CASE_ID)
    ds = next(d for d in reg["datasets"] if d["id"] == case["dataset"])
    series = next(s for s in case["series"] if s["modality"] != "SEG")  # the image series (CT or MR)
    src = os.path.join(DATA_ROOT, case["source_case"])
    img_path = os.path.join(src, series["file"])
    if sha256(img_path) != series["sha256"]:
        sys.exit("Image checksum does not match data/imaging/datasets.json; refusing to export")

    out = os.path.join(REPO, "local", "imaging", CASE_ID)
    os.makedirs(out, exist_ok=True)
    img = nib.load(img_path)
    full_shape, full_affine = img.shape, img.affine.copy()  # masks are checked against the uncropped grid
    crop = series.get("crop")
    # The viewer copy is always gzip-compressed (the dev server serves ct.nii.gz / mri.nii.gz).
    # The viewer copy is named by modality whatever the source calls it (VerSe: sub-verse071_ct.nii.gz).
    out_file = ("ct" if series["modality"] == "CT" else "mri") + ".nii.gz"
    if not crop and not series["file"].endswith(".gz"):
        crop = {"voxels": [[0, n] for n in img.shape], "shape": list(img.shape)}  # whole image, recompressed
    box = tuple(slice(a, b) for a, b in crop["voxels"]) if crop else None
    if crop:
        img = img.slicer[box]
        if list(img.shape) != crop["shape"]:
            sys.exit(f"crop shape {list(img.shape)} differs from the record {crop['shape']}")
        nib.save(img, os.path.join(out, out_file))
    else:
        shutil.copyfile(img_path, os.path.join(out, out_file))
    labels = np.zeros(img.shape, dtype=np.uint8)
    table, overlap = [], 0
    # A dataset without masks (e.g. a plain CT) has no label_map: the label volume stays empty.
    # Masks come either as one binary file per label (TotalSegmentator: segmentations/<label>.nii.gz) or, when the
    # label has a "source_value", as that value in the case's one multi-label mask file (VerSe: the SEG series file).
    seg = next((s for s in case["series"] if s["modality"] == "SEG"), None)
    multi = None
    # Where a label covers structures of several regions (the whole aorta), the ones in this case's 3D model come first;
    # the others, and labels with none, get no 3D link (the link opens the model of the case's own region).
    with open(os.path.join(REPO, "data", "anatomy", "concepts.json"), encoding="utf-8") as f:
        regions_of = {c["id"]: c["regions"] for c in json.load(f)["concepts"]}
    in_region = lambda t: t["concept_in_model"] and case.get("region") in regions_of.get(t["concept"], [])
    for k, entry in enumerate(ds.get("label_map", {}).get("labels", []), start=1):
        # A case can drop a mask that is plainly wrong on it (s0449: a "femur" on an elbow MRI); the record says why.
        if entry["label"] in case.get("exclude_labels", {}):
            continue
        if "source_value" in entry:
            if multi is None:
                seg_path = os.path.join(src, seg["file"])
                if seg.get("sha256") and sha256(seg_path) != seg["sha256"]:
                    sys.exit("Mask checksum does not match data/imaging/datasets.json; refusing to export")
                multi = nib.load(seg_path)
                check_grid(multi, full_shape, full_affine, "multi-label mask")
                if box:
                    multi = multi.slicer[box]
                multi_data = np.asarray(multi.dataobj)
            m_img = multi
        else:
            m_img = nib.load(os.path.join(src, "segmentations", f"{entry['label']}.nii.gz"))
            check_grid(m_img, full_shape, full_affine, entry["label"])
            if box:
                m_img = m_img.slicer[box]
        m = (multi_data == entry["source_value"]) if "source_value" in entry else np.asarray(m_img.dataobj) > 0
        if not m.any():
            continue  # not on this scan
        overlap += int((labels[m] > 0).sum())
        labels[m] = k
        table.append({
            "value": k,
            "label": entry["label"],
            **({"name": entry["name"]} if entry.get("name") else {}),  # shown as it is, e.g. with the tooth number
            "side": entry["side"],
            "targets": [{"concept": t["concept"], "concept_in_model": in_region(t)}
                        for t in sorted(entry["targets"], key=lambda t: not in_region(t))],
            "colour": list(PALETTE[(k - 1) % len(PALETTE)]),
            "voxels": int(m.sum()),
        })
    lab_img = nib.Nifti1Image(labels, img.affine, header=img.header.copy())
    lab_img.set_data_dtype(np.uint8)
    lab_img.header["scl_slope"], lab_img.header["scl_inter"] = 1, 0
    lab_img.header["descrip"] = b""
    lab_path = os.path.join(out, "labels.nii.gz")
    nib.save(lab_img, lab_path)

    manifest = {
        "case": CASE_ID,
        "dataset": ds["id"],
        "asset": ds["asset"],
        "review_status": case["review_status"],
        "notice": "Local development copy. Not cleared for publication; do not upload or commit.",
        "image": {"file": out_file, "modality": series["modality"],
                  "sha256": sha256(os.path.join(out, out_file)) if crop else series["sha256"],
                  **({"source_sha256": series["sha256"], "crop_voxels": crop["voxels"]} if crop else {}),
                  "shape": list(img.shape), "window": series.get("start_window") or starting_window(img, series["modality"]),
                  # The written file's voxel-to-world affine (NIfTI RAS, mm). The viewer converts crop.start_voxel
                  # with it: its own volume may order slices differently from the file (e.g. an LAS header).
                  "affine": [[round(float(v), 6) for v in row] for row in img.affine]},
        "labels": {"file": "labels.nii.gz", "sha256": sha256(lab_path), "overlapping_voxels": overlap},
        "table": table,
    }
    with open(os.path.join(out, "case.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, indent=2)
    print(f"exported {CASE_ID} -> {out}: {len(table)} labels, {overlap} overlapping voxels")


if __name__ == "__main__":
    main()
