"""Make maxillary sinus surfaces for the atlas from a face CT (the Z-Anatomy maxilla is solid, with no sinus).

Usage: python -I scripts/models/ct_maxillary_sinus.py <ct.nii.gz> <atlas_parts.npz> <out folder>
  atlas_parts.npz comes from scripts/models/dump_atlas_parts.py (run in Blender on the Z-Anatomy Startup.blend).

Steps (all recorded in <out>/fit.json):
  1. Air in the CT (below -400 HU). Eroding it by one voxel cuts the small openings between the sinuses and the
     nose; the two largest pieces low in the face, one each side, are the maxillary sinuses. They are grown back by
     one voxel inside the air, smoothed and turned into surfaces (marching cubes).
  2. The CT's face bones (above 300 HU, surface voxels near the maxillae) are fitted onto the atlas's face bones
     (maxillae, zygomatic, nasal, palatine bones, vomer, ethmoid) by iterative closest points with one overall scale.
  3. Each sinus is then fitted on its own (rigid with scale, nearest 80% of points) onto the inner wall of the atlas
     maxilla of its side, which has a hollow open towards the nose but no sinus object.
  4. The sinus surfaces are moved by these fits into the atlas body and written as OBJ (metres, Blender axes).
     The atlas face is a mirror image left to right, so the side that fits better (lower median distance to the maxilla wall) is kept and
     mirrored to make the other side; fit.json records both fits and which side was mirrored.
The result is one patient's sinus shape placed into the atlas skull: a teaching approximation, not the atlas's own.
"""
import json
import os
import sys

import nibabel as nib
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
import vtk
from vtk.util import numpy_support as ns

ct_path, atlas_npz, out = sys.argv[1:4]
os.makedirs(out, exist_ok=True)
img = nib.as_closest_canonical(nib.load(ct_path))
a = np.asarray(img.dataobj, np.float32)
A = img.affine  # RAS mm

def world(idx):
    return (A @ np.c_[idx, np.ones(len(idx))].T)[:3].T

# 1. maxillary sinuses
air = a < -400
er = ndi.binary_erosion(air)
lab, k = ndi.label(er)
sz = ndi.sum(er, lab, range(1, k + 1))
com = np.array(ndi.center_of_mass(er, lab, range(1, k + 1)))
cx = a.shape[0] / 2
cand = [i for i in np.argsort(sz)[::-1][:12] if sz[i] > 1500]
sinus = {}
for i in cand:
    c = com[i]
    if abs(c[0] - cx) < 8:  # midline: nose or sphenoid
        continue
    side = "r" if c[0] > cx else "l"  # RAS: higher x = patient's right
    if side not in sinus:
        sinus[side] = i + 1
assert set(sinus) == {"l", "r"}, sinus
masks = {}
for side, li in sinus.items():
    m = ndi.binary_dilation(lab == li) & air
    m = ndi.binary_fill_holes(m)
    masks[side] = m

def surface(mask):
    pad = np.pad(mask.astype(np.float32), 2)
    sm = ndi.gaussian_filter(pad, 0.8)
    vi = vtk.vtkImageData(); vi.SetDimensions(*sm.shape)
    vi.GetPointData().SetScalars(ns.numpy_to_vtk(sm.ravel(order="F"), deep=True))
    mc = vtk.vtkFlyingEdges3D(); mc.SetInputData(vi); mc.SetValue(0, 0.5); mc.Update()
    sp = vtk.vtkWindowedSincPolyDataFilter(); sp.SetInputConnection(mc.GetOutputPort()); sp.SetNumberOfIterations(20); sp.SetPassBand(0.1); sp.NormalizeCoordinatesOn(); sp.Update()
    pd = sp.GetOutput()
    v = ns.vtk_to_numpy(pd.GetPoints().GetData()) - 2
    f = ns.vtk_to_numpy(pd.GetPolys().GetData()).reshape(-1, 4)[:, 1:]
    return world(v), f

# 2. fit CT face bones to the atlas
D = np.load(atlas_npz)
parts = ["Maxilla.r", "Maxilla.l", "Zygomatic bone.r", "Palatine bone.r", "Vomer", "Ethmoid bone", "Inferior nasal concha bone.r"]
tgt = np.concatenate([D[p + "|v"] for p in parts if p + "|v" in D]) * 1000.0  # mm, Blender axes (+x subject's left, -y anterior, +z up)
bone = a > 300
surf = bone & ~ndi.binary_erosion(bone)
near = ndi.binary_dilation(masks["l"] | masks["r"], iterations=12)  # face bones around the sinuses
src = world(np.argwhere(surf & near))
to_bl = np.diag([-1.0, -1.0, 1.0])  # RAS -> Blender axes
src_b = src @ to_bl.T
s, R, t = 1.0, np.eye(3), tgt.mean(0) - src_b.mean(0)
tree = cKDTree(tgt)
for it in range(60):
    p = s * src_b @ R.T + t
    d, j = tree.query(p)
    keep = d < np.percentile(d, 85)
    X, Y = src_b[keep], tgt[j[keep]]
    mx, my = X.mean(0), Y.mean(0)
    Xc, Yc = X - mx, Y - my
    U, S, Vt = np.linalg.svd(Yc.T @ Xc / len(X))
    Dm = np.diag([1, 1, np.sign(np.linalg.det(U @ Vt))])
    R = U @ Dm @ Vt
    s = np.trace(np.diag(S) @ Dm) / (Xc ** 2).sum(1).mean()
    t = my - s * R @ mx
rms = float(np.sqrt((tree.query(s * src_b @ R.T + t)[0] ** 2).mean()))
print("fit: scale", round(s, 3), "rms mm", round(rms, 2))

def sample(v, f, n=60000):
    P = v[f]; ar = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
    rng = np.random.default_rng(0); i = rng.choice(len(f), n, p=ar / ar.sum()); r = rng.random((n, 2)); m = r.sum(1) > 1; r[m] = 1 - r[m]
    return P[i, 0] + r[:, :1] * (P[i, 1] - P[i, 0]) + r[:, 1:] * (P[i, 2] - P[i, 0])

def refine(pts, target, iters=40, keep_pct=80):
    tr = cKDTree(target); s2, R2, t2 = 1.0, np.eye(3), np.zeros(3)
    for _ in range(iters):
        p = s2 * pts @ R2.T + t2
        d, j = tr.query(p); k = d < np.percentile(d, keep_pct)
        X, Y = pts[k], target[j[k]]; mx, my = X.mean(0), Y.mean(0); Xc, Yc = X - mx, Y - my
        U, S, Vt = np.linalg.svd(Yc.T @ Xc / len(X)); Dm = np.diag([1, 1, np.sign(np.linalg.det(U @ Vt))])
        R2 = U @ Dm @ Vt; s2 = np.trace(np.diag(S) @ Dm) / (Xc ** 2).sum(1).mean(); t2 = my - s2 * R2 @ mx
    d = tr.query(s2 * pts @ R2.T + t2)[0]
    return s2, R2, t2, float(np.sqrt((d ** 2).mean())), float(np.median(d))

# 3. write OBJ in metres
info = {"ct": os.path.basename(os.path.dirname(ct_path)), "scale": s, "rotation": R.tolist(), "translation_mm": t.tolist(), "rms_mm": rms,
        "atlas_parts": parts, "volumes_cm3": {}}
names = {"r": "Maxillary sinus.r", "l": "Maxillary sinus.l"}
for side, m in masks.items():
    v, f = surface(m)
    vb = s * (v @ to_bl.T) @ R.T + t  # mm, after the face fit
    mx_name = "Maxilla." + side  # Z-Anatomy .r/.l = subject's right/left, as here
    target = sample(D[mx_name + "|v"] * 1000.0, D[mx_name + "|t"])
    s2, R2, t2, rms2, med2 = refine(vb, target)
    vb = (s2 * vb @ R2.T + t2) / 1000.0
    info.setdefault("per_side", {})[side] = {"scale": s2, "rotation": R2.tolist(), "translation_mm": t2.tolist(), "rms_mm": rms2, "median_mm": med2}
    print(side, "refine scale", round(s2, 3), "rms", round(rms2, 2), "median", round(med2, 2))
    info["volumes_cm3"][side] = round(float(m.sum() * np.prod(img.header.get_zooms()[:3]) / 1000), 2)
    with open(os.path.join(out, f"maxillary_sinus_{side}.obj"), "w", newline="\n") as fh:
        fh.write(f"# {names[side]} from {info['ct']}, fitted into the Z-Anatomy skull (metres)\n")
        for x in vb:
            fh.write(f"v {x[0]:.6f} {x[1]:.6f} {x[2]:.6f}\n")
        for tri in f + 1:
            fh.write(f"f {tri[0]} {tri[1]} {tri[2]}\n")
    print(side, len(vb), "verts", info["volumes_cm3"][side], "cm3", vb.min(0).round(3), vb.max(0).round(3))
best = min(info["per_side"], key=lambda k: info["per_side"][k]["median_mm"])
other = "l" if best == "r" else "r"
vv, ff = [], []
for l in open(os.path.join(out, f"maxillary_sinus_{best}.obj")):
    if l.startswith("v "): vv.append([float(x) for x in l.split()[1:]])
    elif l.startswith("f "): ff.append([int(x) for x in l.split()[1:]])
with open(os.path.join(out, f"maxillary_sinus_{other}.obj"), "w", newline="\n") as fh:
    fh.write(f"# {names[other]}: mirror image of {names[best]} (the atlas face is mirrored left to right)\n")
    for x in vv: fh.write(f"v {-x[0]:.6f} {x[1]:.6f} {x[2]:.6f}\n")
    for tri in ff: fh.write(f"f {tri[0]} {tri[2]} {tri[1]}\n")  # mirroring turns the surface inside out; swap the winding back
info["mirrored"] = {"kept": best, "made_by_mirroring": other}
print("kept", best, "mirrored to", other)
json.dump(info, open(os.path.join(out, "fit.json"), "w"), indent=2)
