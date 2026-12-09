"""Convert one DICOM CT series to an uncompressed NIfTI for the local imaging pipeline (Phase 2).

Read-only on the source. The output goes OUTSIDE Git (local/sources/...), because the source data is not cleared
for publication. Voxel values (HU) and the native grid are kept: no resampling. The output is uncompressed (.nii) so
its SHA-256 is repeatable and can be recorded in data/imaging/datasets.json; export_case.py then crops and compresses.

It also prints the SHA-256 of the series (the sorted per-file SHA-256 values, one per line, hashed again), so the
DICOM files used can be checked later.

Usage: python -I scripts/imaging/dicom_to_nifti.py <dicom_dir> <series_number> <out.nii>
  e.g. python -I scripts/imaging/dicom_to_nifti.py "D:/.../36 h/hand/P00001/S0001" 9 "local/sources/zenodo-14283402/36 h/ct.nii"
"""
import glob
import hashlib
import os
import sys

import pydicom
import SimpleITK as sitk

SRC, SERIES, OUT = sys.argv[1], sys.argv[2], sys.argv[3]


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    files = [f for f in sorted(glob.glob(os.path.join(SRC, "*.dcm")))
             if str(pydicom.dcmread(f, stop_before_pixels=True).SeriesNumber) == SERIES]
    if not files:
        sys.exit(f"no files of series {SERIES} in {SRC}")
    uid = pydicom.dcmread(files[0], stop_before_pixels=True).SeriesInstanceUID
    reader = sitk.ImageSeriesReader()
    names = reader.GetGDCMSeriesFileNames(SRC, uid)  # sorted by position along the slice normal
    if len(names) != len(files):
        sys.exit(f"series {SERIES}: {len(files)} files, but {len(names)} share its UID")
    reader.SetFileNames(names)
    img = reader.Execute()
    os.makedirs(os.path.dirname(OUT) or ".", exist_ok=True)
    sitk.WriteImage(img, OUT, useCompression=False)
    set_hash = hashlib.sha256("\n".join(sorted(sha256(f) for f in files)).encode()).hexdigest()
    print(f"series {SERIES}: {len(files)} files, series_sha256 {set_hash}")
    print(f"wrote {OUT}: size {img.GetSize()}, spacing {img.GetSpacing()}, sha256 {sha256(OUT)}, bytes {os.path.getsize(OUT)}")


if __name__ == "__main__":
    main()
