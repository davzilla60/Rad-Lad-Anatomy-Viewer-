"""Shortlist TotalSegmentator MRI v3.0.0 cases for the Phase 2 shoulder module (spec 5.1). Read-only on the dataset.

Only 'usb' cases (University Hospital Basel); 'idc' cases are excluded until their licences are traced. Keeps the
dedicated shoulder / upper-limb studies (meta.csv study_type) and any case whose humerus, scapula or clavicle mask is
non-empty (file larger than that case's empty-mask size). For each it records geometry (shape, spacing, orientation,
acquisition plane, obliquity), which shoulder masks are present and whether they touch the volume edge, left/right
consistency, whether the brain is in view (face / identifiability flag), the other structures in view, and the
sequence guessed from TR/TE. Writes metrics only (no image data), e.g. to provenance/imaging/shoulder-mri-case-review.csv.

Usage: python -I scripts/imaging/review_shoulder_mri_cases.py <mri_v300_root> <out_csv>

The case was then chosen by eye from one slice per candidate with mask outlines (s0205; see data/imaging/datasets.json).
"""
import csv, os, sys
import numpy as np
import nibabel as nib

ROOT, OUT = sys.argv[1], sys.argv[2]
BONES = ["humerus", "scapula", "clavicula"]
SIDES = ["left", "right"]
DEDICATED = ("shoulder", "upper arm", "plexus brachialis", "upper limb", "upper extrem")


def seq_guess(r):
    try:
        tr, te = float(r["repetition_time"]), float(r["echo_time"])
    except ValueError:
        return "unknown"
    if r["scanning_sequence"].startswith("GR") and tr < 50:
        return "gradient echo"
    if tr < 1000 and te < 25:
        return "T1"
    if tr >= 2000 and te < 50:
        return "PD"
    if tr >= 2000 and te >= 50:
        return "T2"
    return "other"


def prefilter(cid):
    """True if any shoulder bone mask file is bigger than this case's empty-mask size."""
    seg = os.path.join(ROOT, cid, "segmentations")
    sizes = {f: os.path.getsize(os.path.join(seg, f)) for f in os.listdir(seg)}
    empty = min(sizes.values())
    return any(sizes[f"{b}_{s}.nii.gz"] > empty + 200 for b in BONES for s in SIDES)


def min_gap(m):
    p = np.argwhere(m)
    return int(min(p.min(0).min(), (np.array(m.shape) - 1 - p.max(0)).min()))


def review(cid):
    img = nib.load(os.path.join(ROOT, cid, "mri.nii.gz"))
    aff, shape = img.affine, img.shape[:3]
    z = img.header.get_zooms()[:3]
    rot = aff[:3, :3] / np.asarray(z)
    codes = nib.aff2axcodes(aff)
    thick = int(np.argmax(z))  # acquisition plane: through-plane axis has the largest spacing
    plane = {"S": "axial", "I": "axial", "A": "coronal", "P": "coronal", "L": "sagittal", "R": "sagittal"}[codes[thick]]
    row = {"case_id": cid, "shape": "x".join(map(str, shape)), "spacing_mm": "x".join(f"{v:.2f}" for v in z),
           "orientation": "".join(codes), "plane": plane if max(z) > 1.2 * min(z) else "isotropic",
           "oblique_deg": round(float(np.degrees(np.arccos(np.clip(np.abs(rot).max(0).min(), -1, 1)))), 1)}
    vox_ml = float(np.prod(z)) / 1000
    present, cut, cents = [], [], {}
    for b in BONES:
        for s in SIDES:
            m = np.asarray(nib.load(os.path.join(ROOT, cid, "segmentations", f"{b}_{s}.nii.gz")).dataobj) > 0
            n = int(m.sum())
            row[f"{b}_{s}_ml"] = round(n * vox_ml, 1)
            if n:
                present.append(f"{b}_{s}")
                if min_gap(m) <= 2:
                    cut.append(f"{b}_{s}")
                cents[f"{b}_{s}"] = (aff @ np.append(np.argwhere(m).mean(0), 1))[:3]
    row["shoulder_masks"] = " ".join(present)
    row["cut_at_edge"] = " ".join(cut)
    sides = {p.rsplit("_", 1)[1] for p in present}
    row["sides"] = "/".join(sorted(sides))
    lat = []
    for b in BONES:
        l, r = cents.get(f"{b}_left"), cents.get(f"{b}_right")
        if l is not None and r is not None:
            lat.append("ok" if l[0] < r[0] else f"{b} SWAPPED")
    row["laterality"] = "; ".join(lat) or "single side"
    brain = np.asarray(nib.load(os.path.join(ROOT, cid, "segmentations", "brain.nii.gz")).dataobj).any()
    row["brain_in_view"] = "yes" if brain else ""
    # all non-empty masks (other structures in view)
    seg = os.path.join(ROOT, cid, "segmentations")
    others = []
    for f in sorted(os.listdir(seg)):
        n = f[:-7]
        if n.split("_")[0] in ("humerus", "scapula", "clavicula", "brain"):
            continue
        if np.asarray(nib.load(os.path.join(seg, f)).dataobj).any():
            others.append(n)
    row["other_masks"] = " ".join(others)
    return row


def main():
    with open(os.path.join(ROOT, "meta.csv"), encoding="utf-8-sig", newline="") as f:
        meta = [r for r in csv.DictReader(f, delimiter=";") if r["source"] == "usb"]
    print(len(meta), "usb cases")
    keep = []
    for i, r in enumerate(meta):
        st = r["study_type"].strip().lower()
        ded = any(k in st for k in DEDICATED)
        if ded or prefilter(r["image_id"]):
            keep.append((r, ded))
    print(len(keep), "cases with a shoulder bone mask (or a dedicated shoulder/arm study)", flush=True)
    rows = []
    for r, ded in keep:
        try:
            out = review(r["image_id"])
        except Exception as e:
            out = {"case_id": r["image_id"], "error": str(e)}
        out.update({"dedicated": "yes" if ded else "", "study_type": r["study_type"], "sequence_guess": seq_guess(r),
                    "TR": r["repetition_time"], "TE": r["echo_time"], "field_T": r["magnetic_field_strength"],
                    "slice_mm": r["slice_thickness"], "scanner": f'{r["manufacturer"]} {r["scanner_model"]}',
                    "age": r["age"], "sex": r["gender"], "split": r["split"]})
        rows.append(out)
        print(out["case_id"], out["study_type"], out.get("shoulder_masks", out.get("error")), flush=True)
    cols = []
    for row in rows:
        cols += [k for k in row if k not in cols]
    with open(OUT, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)


if __name__ == "__main__":
    main()
