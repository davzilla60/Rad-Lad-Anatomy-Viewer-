"""Shortlist and check TotalSegmentator CT v2.0.1 cases for the Phase 2 shoulder module (spec 5.1).

Read-only on the dataset. Writes metrics only (no image data) to
provenance/imaging/shoulder-case-review.csv.

For each candidate case (meta.csv: pathology == no_pathology, study type covering the shoulder
girdle) it checks, per side, the humerus / scapula / clavicle masks:
  - image geometry: shape, voxel spacing, orientation codes, affine identical between CT and masks
  - presence and size of each mask (voxels, ml)
  - truncation: whether the mask touches the volume edge (structure cut off by the field of view)
  - laterality: a *_left mask must lie on the patient's left (RAS x > 0) of the *_right mask
  - attenuation sanity: median HU inside bone masks (bone expected well above soft tissue)
  - how far the field of view extends above the shoulders (head coverage: facial-identifiability flag)

Usage: python -I scripts/imaging/review_shoulder_cases.py <ct_v201_root> <repo_root> [max_cases]
"""
import csv, os, sys
import numpy as np
import nibabel as nib

CT_ROOT, REPO = sys.argv[1], sys.argv[2]
MAX = int(sys.argv[3]) if len(sys.argv) > 3 else 10_000
OUT = os.path.join(REPO, "provenance", "imaging")
os.makedirs(OUT, exist_ok=True)

# Study types (meta.csv, v2.0.1) whose field of view normally includes the shoulder girdle.
SHOULDER_STUDIES = {
    "ct thorax", "ct thorax-chest", "ct chest", "ct thorax-abdomen", "ct thorax-abdomen-pelvis",
    "ct thorax-neck", "ct neck-thorax-abdomen-pelvis", "ct polytrauma", "ct whole body",
    "ct angiography thorax", "ct angiography thorax-abdomen-pelvis",
    "ct angiography neck-thx-abd-pelvis-leg",
}
BONES = ["humerus", "scapula", "clavicula"]
SIDES = ["left", "right"]


def load_meta():
    with open(os.path.join(CT_ROOT, "meta.csv"), encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f, delimiter=";"))


EDGE_MARGIN_VOX = 3  # a structure within 3 voxels (4.5 mm) of a face is treated as possibly cut off


def min_gap(mask):
    """Smallest number of voxels between the mask and any face of the volume."""
    p = np.argwhere(mask)
    lo, hi = p.min(0), np.array(mask.shape) - 1 - p.max(0)
    return int(min(lo.min(), hi.min()))


def humerus_axis_z(mask, zooms):
    """|z| component of the humerus long axis in voxel space: ~1 arm along the body, ~0 arm raised/abducted."""
    p = (np.argwhere(mask) - np.argwhere(mask).mean(0)) * np.asarray(zooms)
    w, v = np.linalg.eigh(np.cov(p.T))
    return round(float(abs(v[2, -1])), 2)


def ras_centroid(mask, affine):
    idx = np.argwhere(mask)
    c = idx.mean(axis=0)
    return (affine @ np.append(c, 1.0))[:3]


def _centroid(case, name, aff):
    m = np.asarray(nib.load(os.path.join(case, "segmentations", f"{name}.nii.gz")).dataobj) > 0
    return ras_centroid(m, aff) if m.any() else None


def review(cid):
    case = os.path.join(CT_ROOT, cid)
    ct_img = nib.load(os.path.join(case, "ct.nii.gz"))
    ct = None  # loaded lazily (only if masks are present)
    aff, shape = ct_img.affine, ct_img.shape
    zooms = ct_img.header.get_zooms()[:3]
    vox_ml = float(np.prod(zooms)) / 1000.0
    row = {"case_id": cid, "shape": "x".join(map(str, shape)),
           "spacing_mm": "x".join(f"{z:.2f}" for z in zooms),
           "orientation": "".join(nib.aff2axcodes(aff))}
    # Obliquity: angle between the voxel axes and the RAS axes (0 = not oblique).
    rot = aff[:3, :3] / np.asarray(zooms)
    row["oblique_deg"] = round(float(np.degrees(np.arccos(np.clip(np.min(np.abs(np.diag(rot))), -1, 1)))), 1)
    problems, cents, max_diff = [], {}, 0.0
    for b in BONES:
        for s in SIDES:
            key = f"{b}_{s}"
            m_img = nib.load(os.path.join(case, "segmentations", f"{key}.nii.gz"))
            diff = float(np.abs(m_img.affine - aff).max())
            max_diff = max(max_diff, diff)
            # float32 storage gives ~1e-4 mm differences; 0.01 mm is far below a voxel
            if m_img.shape != shape or diff > 1e-2:
                problems.append(f"{key}: geometry differs from CT ({diff:.4f})")
            m = np.asarray(m_img.dataobj) > 0
            n = int(m.sum())
            row[f"{key}_ml"] = round(n * vox_ml, 1)
            gap = min_gap(m) if n else None
            row[f"{key}_edge_gap_vox"] = gap if n else ""
            row[f"{key}_cut"] = ("yes" if gap <= EDGE_MARGIN_VOX else "") if n else "absent"
            if n and b == "humerus":
                row[f"{key}_axis_z"] = humerus_axis_z(m, zooms)
            if n:
                if ct is None:
                    ct = np.asarray(ct_img.dataobj, dtype=np.float32)
                row[f"{key}_hu_median"] = int(np.median(ct[m]))
                cents[key] = ras_centroid(m, aff)
            else:
                row[f"{key}_hu_median"] = ""
    row["mask_affine_max_diff_mm"] = f"{max_diff:.5f}"
    # laterality: NIfTI world space is RAS+, so +x points to the patient's RIGHT;
    # a correct *_left structure therefore has the smaller x.
    for b in BONES:
        l, r = cents.get(f"{b}_left"), cents.get(f"{b}_right")
        if l is not None and r is not None:
            ok = l[0] < r[0]
            row[f"{b}_laterality"] = "ok" if ok else "SWAPPED"
            if not ok:
                problems.append(f"{b}: left/right swapped")
        else:
            row[f"{b}_laterality"] = "n/a"
    # The check above only shows labels agree with the affine. An image that was mirrored before
    # labelling would still pass, so also test normal situs: liver right of spleen, heart left of sternum.
    situs = []
    for a, b in (("liver", "spleen"), ("sternum", "heart")):
        ca, cb = [_centroid(case, n, aff) for n in (a, b)]
        if ca is not None and cb is not None:
            situs.append("ok" if ca[0] > cb[0] else f"{a}/{b} REVERSED")
    row["situs_check"] = "; ".join(situs) or "n/a"
    if any("REVERSED" in s for s in situs):
        problems.append("situs check failed (possible mirrored image or situs inversus)")
    # head coverage above the top of the clavicles / humeral heads (in mm, along RAS z)
    top_bone = max((c[2] for c in cents.values()), default=None)
    corners = np.array([[i, j, k, 1] for i in (0, shape[0] - 1) for j in (0, shape[1] - 1) for k in (0, shape[2] - 1)])
    z_top = float((aff @ corners.T)[2].max())
    row["fov_above_shoulder_mm"] = round(z_top - top_bone) if top_bone is not None else ""
    complete = all(row[f"{b}_{s}_cut"] == "" for b in BONES for s in SIDES)
    row["all_six_complete"] = "yes" if complete else "no"
    row["problems"] = "; ".join(problems)
    return row


def main():
    meta = load_meta()
    cands = [r for r in meta if r["pathology"] == "no_pathology" and r["study_type"] in SHOULDER_STUDIES]
    cands.sort(key=lambda r: r["image_id"])
    print(f"{len(cands)} candidate cases (no_pathology, shoulder-covering study types)")
    rows = []
    for r in cands[:MAX]:
        try:
            out = review(r["image_id"])
        except Exception as e:  # keep going; record the failure
            out = {"case_id": r["image_id"], "problems": f"error: {e}"}
        out.update({k: r[k] for k in ("study_type", "age", "gender", "manufacturer", "scanner_model", "kvp", "split")})
        rows.append(out)
        print(out["case_id"], out.get("all_six_complete"), out.get("problems", ""), flush=True)
    cols = []
    for row in rows:
        cols += [k for k in row if k not in cols]
    with open(os.path.join(OUT, "shoulder-case-review.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)


if __name__ == "__main__":
    main()
