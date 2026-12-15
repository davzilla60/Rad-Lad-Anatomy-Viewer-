"""Turn the OpenEar cone-beam CT and segmentation of one specimen into a NIfTI case for the viewer.

Usage: python -I scripts/imaging/openear_to_nifti.py <source folder> <output case folder> <config json>
  e.g. python -I scripts/imaging/openear_to_nifti.py local/sources/openear-zeta local/sources/openear-zeta/cases/ZETA \
           scripts/imaging/openear-zeta.json

Source: OpenEar library (Sieber et al., Sci Data 6, 180297 (2019), doi:10.1038/sdata.2018.297; Zenodo record 1473724,
CC BY 4.0). Files: 05_Registred_Slicer_Volumes/CBCT_Unembedded.nrrd (the CT, registered to the segmentation) and
06_Segmentation/Segmentation.seg.nrrd (one binary layer per structure, 0.125 mm), saved locally as <folder>__<file>.

What it writes (outside Git):
  ct.nii.gz              the CT voxels, cut to the config's box (in the specimen frame, mm); values unchanged
  openear_labels.nii.gz  one uint8 volume on the same grid: value = the config's "labels" value of the segment
                         (nearest neighbour from the 0.125 mm segmentation grid; later labels win where they overlap)
Both files get an affine that turns the specimen's scanner frame into anatomical axes (config "axes", the same turn
as the 3D model's), so the viewer's axial, coronal and sagittal mean roughly what they say. No voxel is resampled
in the CT: only the affine changes.
"""
import json
import os
import re
import sys
import zlib

import nibabel as nib
import numpy as np

DTYPES = {"short": "<i2", "int16": "<i2", "signed short": "<i2", "ushort": "<u2", "unsigned short": "<u2", "uint16": "<u2",
          "uchar": "u1", "unsigned char": "u1", "uint8": "u1", "float": "<f4", "int": "<i4", "signed int": "<i4"}


def read_header(path):
    with open(path, "rb") as f:
        head = b""
        while b"\n\n" not in head:
            chunk = f.read(65536)
            if not chunk:
                break
            head += chunk
    end = head.index(b"\n\n") + 2
    fields = {}
    for line in head[:end].decode("latin1").splitlines()[1:]:
        if line.startswith("#") or ":" not in line:
            continue
        k, v = re.split(r":=?\s*", line, maxsplit=1)
        fields[k.strip()] = v.strip()
    return fields, end


def affine_of(h):
    dirs = re.findall(r"\(([^)]*)\)", h["space directions"])
    origin = [float(x) for x in re.findall(r"\(([^)]*)\)", h["space origin"])[0].split(",")]
    A = np.eye(4)
    for i, d in enumerate(dirs):
        A[:3, i] = [float(x) for x in d.split(",")]
    A[:3, 3] = origin
    if h["space"] in ("left-posterior-superior", "LPS"):
        A = np.diag([-1, -1, 1, 1]) @ A  # into RAS
    elif h["space"] not in ("right-anterior-superior", "RAS"):
        sys.exit(f"unhandled space {h['space']}")
    return A


def stream(path, start, encoding):
    with open(path, "rb") as f:
        f.seek(start)
        d = zlib.decompressobj(16 + zlib.MAX_WBITS) if encoding in ("gzip", "gz") else None
        while True:
            chunk = f.read(1 << 24)
            if not chunk:
                break
            yield d.decompress(chunk) if d else chunk
        if d:
            yield d.flush()


def main():
    src, out, cfg_path = sys.argv[1:4]
    cfg = json.load(open(cfg_path, encoding="utf8"))
    os.makedirs(out, exist_ok=True)

    # --- CT
    ct_path = os.path.join(src, cfg["ct_file"])
    h, start = read_header(ct_path)
    shape = [int(x) for x in h["sizes"].split()]
    dt = np.dtype(DTYPES[h["type"]])
    if h.get("endian") == "big":
        dt = dt.newbyteorder(">")
    A = affine_of(h)
    raw = b"".join(stream(ct_path, start, h["encoding"]))
    ct = np.frombuffer(raw, dtype=dt, count=int(np.prod(shape))).reshape(shape[::-1]).transpose(2, 1, 0)  # x fastest
    del raw
    # Cut to the box (specimen frame, mm)
    lo, hi = np.array(cfg["box_mm"][0], float), np.array(cfg["box_mm"][1], float)
    iA = np.linalg.inv(A)
    corners = np.array([[x, y, z, 1] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
    vox = (iA @ corners.T)[:3]
    i0 = np.clip(np.floor(vox.min(1)).astype(int), 0, np.array(shape))
    i1 = np.clip(np.ceil(vox.max(1)).astype(int) + 1, 0, np.array(shape))
    ct = np.ascontiguousarray(ct[i0[0]:i1[0], i0[1]:i1[1], i0[2]:i1[2]])
    Ac = A.copy()
    Ac[:3, 3] = A[:3, :3] @ i0 + A[:3, 3]
    # Specimen frame -> anatomical RAS (a turn by right angles)
    M = np.eye(4)
    M[:3, :3] = np.array(cfg["specimen_to_ras"], float)
    assert round(np.linalg.det(M[:3, :3])) == 1, "the turn must not mirror"
    M[:3, 3] = -M[:3, :3] @ np.array(cfg["centre_mm"], float)
    out_dtype = np.int16 if ct.min() >= -32768 and ct.max() <= 32767 else np.float32
    img = nib.Nifti1Image(ct.astype(out_dtype), M @ Ac)
    img.header.set_xyzt_units("mm")
    img.set_sform(M @ Ac, code=2)
    img.set_qform(M @ Ac, code=0)
    nib.save(img, os.path.join(out, "ct.nii.gz"))
    print("ct", h["type"], shape, "->", list(ct.shape), "spacing", np.round(np.linalg.norm(A[:3, :3], axis=0), 4).tolist(),
          "values", int(ct.min()), int(ct.max()), "box voxels", i0.tolist(), i1.tolist())

    # --- Segmentation: one layer per segment, the layer axis fastest
    seg_path = os.path.join(src, cfg["seg_file"])
    sh, sstart = read_header(seg_path)
    ssizes = [int(x) for x in sh["sizes"].split()]
    nl, sshape = ssizes[0], ssizes[1:]
    dirs = re.findall(r"\(([^)]*)\)", sh["space directions"])
    sh2 = dict(sh, **{"space directions": " ".join(f"({d})" for d in dirs)})
    As = affine_of(sh2)
    names = {int(m.group(1)): v for k, v in sh.items() if (m := re.match(r"Segment(\d+)_Name$", k))}
    want = {s["segment"]: s["value"] for s in cfg["labels"]}
    layers = {i: names[i] for i in names if names[i] in want}
    # Map every CT voxel to its segmentation voxel (nearest neighbour)
    ii, jj, kk = np.meshgrid(*[np.arange(n) for n in ct.shape], indexing="ij")
    w = Ac @ np.stack([ii.ravel(), jj.ravel(), kk.ravel(), np.ones(ii.size)])
    del ii, jj, kk
    sv = np.rint(np.linalg.inv(As) @ w)[:3].astype(np.int64)
    del w
    inside = np.all((sv >= 0) & (sv < np.array(sshape)[:, None]), axis=0)
    flat = np.where(inside, sv[0] + sshape[0] * (sv[1] + sshape[1] * sv[2]), -1)  # x fastest in the file
    del sv
    total = int(np.prod(sshape))
    # Read the layers once, streaming: per segment voxel, which wanted layer is set (by config order, later wins)
    order = [s["segment"] for s in cfg["labels"]]
    lab_full = np.zeros(total, np.uint8)
    pos = 0
    buf = b""
    rank = {name: r for r, name in enumerate(order)}
    best = np.full(total, -1, np.int8)
    for chunk in stream(seg_path, sstart, sh["encoding"]):
        buf += chunk
        n = len(buf) // nl
        if not n:
            continue
        a = np.frombuffer(buf[: n * nl], np.uint8).reshape(n, nl)
        buf = buf[n * nl:]
        for li, name in layers.items():
            hit = np.nonzero(a[:, li])[0]
            if hit.size:
                idx = pos + hit
                r = rank[name]
                better = best[idx] < r
                lab_full[idx[better]] = want[name]
                best[idx[better]] = r
        pos += n
    assert pos == total, (pos, total)
    lab = np.zeros(flat.size, np.uint8)
    lab[flat >= 0] = lab_full[flat[flat >= 0]]
    lab = lab.reshape(ct.shape)
    limg = nib.Nifti1Image(lab, M @ Ac)
    limg.header.set_xyzt_units("mm")
    limg.set_sform(M @ Ac, code=2)
    limg.set_qform(M @ Ac, code=0)
    nib.save(limg, os.path.join(out, "openear_labels.nii.gz"))
    counts = {s["segment"]: int((lab == s["value"]).sum()) for s in cfg["labels"]}
    print("labels", counts)


if __name__ == "__main__":
    main()
