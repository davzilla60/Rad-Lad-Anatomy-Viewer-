"""Build compact per-case inventories (committed) from the full local hash lists (not committed).

Inputs (outside the repository):
  <segmenters_root>   e.g. D:/Prometheus/Segmenters  (read-only: meta.csv, labels.csv, subject.json)
  <checksums_dir>     output of hash_sources.py (archives.json, files__*.csv)
Output:
  provenance/sources/*.csv  - one row per case; no image data, only metadata and checksums.

Each case row carries the SHA-256 of the scan file and a single "mask set" SHA-256, computed
over the sorted lines "<filename> <sha256>" of that case's segmentation files, so the full
per-file list (kept locally) can be checked against the committed record.

Usage: python -I scripts/imaging/summarise_sources.py <segmenters_root> <checksums_dir> <repo_root>
"""
import csv, collections, hashlib, json, os, sys

ROOT, SUMS, REPO = sys.argv[1:4]
OUT = os.path.join(REPO, "provenance", "sources")
os.makedirs(OUT, exist_ok=True)


def read_meta(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return {r["image_id"]: r for r in csv.DictReader(f, delimiter=";")}


def read_hashes(name):
    rows = collections.defaultdict(list)
    with open(os.path.join(SUMS, name), newline="") as f:
        for r in csv.DictReader(f):
            rows[r["path"]].append(r)
    return {p: v[0] for p, v in rows.items()}


def set_hash(entries):
    h = hashlib.sha256()
    for name, sha in sorted(entries):
        h.update(f"{name} {sha}\n".encode())
    return h.hexdigest()


def summarise_nifti(prefix, files_csv, meta_csv, image_name, meta_cols, out_name):
    meta = read_meta(os.path.join(ROOT, prefix, meta_csv))
    hashes = read_hashes(files_csv)
    cases = collections.defaultdict(lambda: {"image": None, "masks": []})
    for path, r in hashes.items():
        rel = path[len(prefix) + 1:]
        parts = rel.split("/")
        if len(parts) < 2 or not parts[0].startswith("s"):
            continue
        c = cases[parts[0]]
        if parts[1] == image_name:
            c["image"] = r
        elif parts[1] == "segmentations":
            c["masks"].append((parts[-1], r["sha256"], int(r["bytes"])))
    cols = ["case_id"] + meta_cols + ["image_file", "image_bytes", "image_sha256",
                                       "mask_count", "mask_bytes", "mask_set_sha256", "in_meta_csv"]
    with open(os.path.join(OUT, out_name), "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(cols)
        for cid in sorted(cases):
            c, m = cases[cid], meta.get(cid, {})
            img = c["image"] or {}
            w.writerow([cid] + [m.get(k, "") for k in meta_cols] + [
                image_name if img else "", img.get("bytes", ""), img.get("sha256", ""),
                len(c["masks"]), sum(b for _, _, b in c["masks"]),
                set_hash([(n, s) for n, s, _ in c["masks"]]) if c["masks"] else "",
                "yes" if cid in meta else "no"])
    return len(cases), len(meta)


def summarise_dicom(prefix, files_csv, out_name):
    hashes = read_hashes(files_csv)
    cases = collections.defaultdict(lambda: {"ct": [], "labels": [], "other": []})
    for path, r in hashes.items():
        parts = path[len(prefix) + 1:].split("/")
        if len(parts) < 2:
            continue
        c = cases[parts[0]]
        key = {"01_CT": "ct", "02_Labels": "labels"}.get(parts[1], "other")
        c[key].append(("/".join(parts[1:]), r["sha256"], int(r["bytes"])))
    with open(os.path.join(OUT, out_name), "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["case_id", "complete", "ct_slices", "ct_bytes", "ct_set_sha256",
                    "label_slices", "label_bytes", "label_set_sha256", "subject_json_sha256"])
        for cid in sorted(cases):
            c = cases[cid]
            sj = next((s for n, s, _ in c["other"] if n == "subject.json"), "")
            complete = (not cid.endswith(".tmp")) and bool(sj) and len(c["ct"]) == len(c["labels"]) > 0
            w.writerow([cid, "yes" if complete else "no",
                        len(c["ct"]), sum(b for *_, b in c["ct"]), set_hash([(n, s) for n, s, _ in c["ct"]]),
                        len(c["labels"]), sum(b for *_, b in c["labels"]), set_hash([(n, s) for n, s, _ in c["labels"]]),
                        sj])
    return len(cases)


# Publisher checksums (Zenodo API, metadata files[].checksum), read 2026-12-05.
PUBLISHED = {
    "Patient 1/Totalsegmentator_dataset_v201.zip": {
        "doi": "10.5281/zenodo.10047292", "bytes": 23581218285, "md5": "fe250e5718e0a3b5df4c4ea9d58a62fe"},
    "Patient 2/TotalsegmentatorMRI_dataset_v300.zip": {
        "doi": "10.5281/zenodo.22688334", "bytes": 15201570846, "md5": "33622489fbea62de33410031fd7cbf61"},
    "Patient 3/Models-of-human-anatomy-master.zip": {
        "repository": "github.com/Z-Anatomy/Models-of-human-anatomy",
        "commit": "4b9e36c710196c7f4f93f8ce9384bd72491494da", "note": "GitHub branch zip; no published checksum"},
}
with open(os.path.join(SUMS, "archives.json")) as f:
    archives = json.load(f)
for a in archives:
    pub = PUBLISHED.get(a["path"], {})
    a["published"] = pub
    if "md5" in pub:
        a["matches_published"] = a["md5"] == pub["md5"] and a["bytes"] == pub["bytes"]
    print(a["path"], a.get("matches_published", "n/a"))
with open(os.path.join(OUT, "archives.json"), "w") as f:
    json.dump(archives, f, indent=2)
    f.write("\n")

ct_cols = ["age", "gender", "institute", "study_type", "split", "manufacturer", "scanner_model",
           "kvp", "pathology", "pathology_location"]
mri_cols = ["source", "institute", "study_type", "manufacturer", "scanner_model", "slice_thickness",
            "scanning_sequence", "magnetic_field_strength", "split", "age", "gender"]

print("CT v2.0.1", summarise_nifti("Patient 1/Totalsegmentator_dataset_v201",
      "files__Patient_1__Totalsegmentator_dataset_v201.csv", "meta.csv", "ct.nii.gz", ct_cols,
      "totalsegmentator-ct-v2.0.1-cases.csv"))
print("MRI v3.0.0", summarise_nifti("Patient 2/TotalsegmentatorMRI_dataset_v300/Totalsegmentator_dataset_v300",
      "files__Patient_2__TotalsegmentatorMRI_dataset_v300.csv", "meta.csv", "mri.nii.gz", mri_cols,
      "totalsegmentator-mri-v3.0.0-cases.csv"))
print("DICOM conversion", summarise_dicom("Patient 1/DICOM", "files__Patient_1__DICOM.csv",
      "local-dicom-conversion-ct-v2.0.1-cases.csv"))
