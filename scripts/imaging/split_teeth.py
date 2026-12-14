"""Split the STS-3D-Tooth "tooth" mask of scan ROI_L_019 into single, numbered teeth, and outline the jaws (draft).

The dataset marks every tooth with the same value, so it cannot name one. This script:
  1. tightens the mask to the tooth (the source outline runs a little wide) and adds crown tips it missed;
  2. splits it with a watershed from SEEDS, points placed by Claude (AI) on axial slices and numbered by position
     (FDI tooth numbers: 1x upper right, 2x upper left, 3x lower left, 4x lower right);
  3. adds the lower jaw, the upper jaw with the bone joined to it, and the air in both maxillary sinuses, by
     brightness and connection alone.
Nothing here has been checked by a dentist or radiologist. Reads only; writes one file next to the image, outside Git.

Usage: python -I scripts/imaging/split_teeth.py <folder holding ct.nii.gz and tooth_mask.nii.gz>
Output: teeth_draft.nii.gz (uint8): FDI number; 101 lower jaw, 102 upper jaw, 103 and 104 right and left sinus.
"""
import os
import sys

import nibabel as nib
import numpy as np
import SimpleITK as sitk
from scipy import ndimage as nd

# axial slice: {tooth: [(column, row), ...]}, in voxels of the source grid (column 0 = patient right, row 0 = back)
SEEDS = {
    60:{46:[(40,277),(20,242)],45:[(63,317)],44:[(105,365)],43:[(138,396)],42:[(174,408)],41:[(198,408)],31:[(226,418)],32:[(248,380)],33:[(284,395)],34:[(316,359)],35:[(357,311)],36:[(384,265)]},
    100:{47:[(12,200)],46:[(55,282),(32,258)],45:[(78,330)],44:[(108,373)],43:[(142,402)],42:[(178,416)],41:[(203,414)],31:[(232,425)],32:[(250,393)],33:[(282,402)],34:[(316,372)],35:[(347,324)],36:[(370,282),(385,247)],37:[(405,198)]},
    140:{47:[(40,215)],46:[(60,280)],45:[(95,335)],44:[(113,375)],43:[(147,403)],42:[(180,421)],41:[(212,421)],31:[(239,431)],32:[(248,402)],33:[(282,405)],34:[(314,375)],35:[(340,335)],36:[(365,280)],37:[(395,210)],38:[(435,150)]},
    160:{48:[(23,168)],47:[(30,220)],46:[(55,280)],45:[(90,335)],44:[(108,378)],43:[(148,404)],42:[(183,421)],41:[(214,420)],32:[(247,408)],33:[(285,409)],34:[(315,375)],35:[(337,335)],36:[(362,285)],37:[(385,215)],38:[(440,150)],13:[(102,422)],11:[(185,456)],21:[(235,456)]},
    178:{24:[(345,376)],36:[(370,285)],37:[(370,235),(385,200)],23:[(322,412)],22:[(280,442)]},
    188:{24:[(345,382)],23:[(318,415)]},
    210:{24:[(335,372)],26:[(365,290),(360,262),(390,285)],27:[(375,225)],23:[(312,412)]},
    175:{48:[(25,165)],47:[(32,218)],36:[(365,280)],37:[(385,215)],38:[(440,140)],13:[(107,418)],12:[(143,444)],11:[(187,455)],21:[(240,454)],22:[(281,443)],23:[(320,417)],24:[(347,378)],14:[(78,378),(108,365)],15:[(60,346)]},
    200:{17:[(40,212),(12,232)],16:[(43,275)],15:[(64,330)],14:[(90,370)],13:[(112,415)],12:[(144,438)],11:[(187,450)],21:[(240,450)],22:[(283,437)],23:[(315,415)],24:[(318,365),(350,385),(335,390)],25:[(355,335)],26:[(350,290),(375,305),(360,262),(388,285)],27:[(361,224)]},
    220:{17:[(32,212)],16:[(40,275)],15:[(62,330)],14:[(88,370)],13:[(112,410)],12:[(144,435)],11:[(185,445)],21:[(240,445)],22:[(283,435)],23:[(312,411)],24:[(335,370)],25:[(355,332)],26:[(345,285),(388,290)],27:[(382,225)]},
    255:{17:[(35,215)],16:[(35,275),(55,262)],15:[(67,325)],14:[(75,370),(98,360)],13:[(114,403)],12:[(144,429)],11:[(184,439)],21:[(242,438)],22:[(282,430)],23:[(309,405)],24:[(322,365),(345,373)],25:[(355,330)],26:[(350,268),(380,280)],27:[(370,215),(395,225)]},
}
METAL = (slice(305, 400), slice(245, 400), slice(185, 236))  # beside the metal crowns (25, 27) streaks darken the teeth


def largest(mask, count):
    lab, _ = nd.label(mask)
    size = np.bincount(lab.ravel())
    size[0] = 0
    return lab, np.argsort(size)[::-1][:count]


def split_teeth(hu, tooth):
    g = nd.gaussian_filter(hu, 0.8)
    m = tooth & (g > 650)
    m[METAL] |= (tooth & (g > 380))[METAL]
    tips = np.zeros_like(tooth)
    tips[:, :, 145:200] = g[:, :, 145:200] > 1500
    lab, _ = nd.label(tips | m)
    ids = np.unique(lab[m])
    m = np.isin(lab, ids[ids > 0]) & (tooth | tips)
    for z in range(m.shape[2]):
        m[:, :, z] = nd.binary_fill_holes(m[:, :, z])  # pulp
    m = nd.binary_opening(m) | (m & (g > 1500))
    depth = np.minimum(nd.distance_transform_edt(m), 14)
    marks = np.zeros(m.shape, np.uint8)
    for z, teeth in SEEDS.items():
        for fdi, points in teeth.items():
            for x, y in points:
                box = (slice(max(0, x - 3), x + 4), slice(y - 3, y + 4), z)
                marks[box][m[box]] = fdi
    marks[nd.binary_erosion(~m)] = 99  # background
    cost = np.where(m, -depth, 1).astype(np.float32)
    out = sitk.GetArrayFromImage(sitk.MorphologicalWatershedFromMarkers(
        sitk.GetImageFromArray(cost), sitk.GetImageFromArray(marks), markWatershedLine=False, fullyConnected=False)).copy()
    out[(out == 99) | ~m] = 0
    for fdi in np.unique(out)[1:]:  # drop loose crumbs
        lab, n = nd.label(out == fdi)
        if n > 1:
            size = np.bincount(lab.ravel())
            size[0] = 0
            out[(out == fdi) & ~(size >= max(0.04 * size.max(), 1 if fdi == 48 else 1500))[lab]] = 0
    return out.astype(np.uint8)


def add_jaws(hu, out):
    g = nd.gaussian_filter(hu, 1.2)
    teeth = out > 0
    lab, (a, b) = largest(nd.binary_opening((g > 380) & ~nd.binary_dilation(teeth, iterations=2)), 2)
    lower, upper = sorted((a, b), key=lambda i: np.argwhere(lab == i)[:, 2].mean())
    x, y = np.ogrid[:hu.shape[0], :hu.shape[1]]
    inside = ((x - 255.5) ** 2 + (y - 255.5) ** 2) < 250 ** 2  # the round field of view
    air = (g < -400) & inside[:, :, None]
    for value, bone in ((101, lab == lower), (102, lab == upper)):
        bone = nd.binary_dilation(bone, iterations=2) & (g > 300) | bone
        for z in range(bone.shape[2]):  # marrow spaces
            if not bone[:, :, z].any():
                continue
            b, t = bone[:, :, z], teeth[:, :, z]
            full = nd.binary_fill_holes(nd.binary_closing(b, iterations=3) | t) & ~nd.binary_fill_holes(t)
            parts, _ = nd.label(full)  # only what joins this bone, not gaps between teeth
            ids = np.unique(parts[b])
            bone[:, :, z] = np.isin(parts, ids[ids > 0])
        if value == 102:
            bone[:, :, :228] = False  # below the gum line only metal streaks are left
        out[bone & (out == 0) & (g > -250)] = value
    core, ids = largest(nd.binary_erosion(air, iterations=2), 12)
    for i in ids:
        where = np.argwhere(core == i)
        cx, _, _ = where.mean(0)
        # the two sinuses: closed air pockets above the back teeth, reaching the top of the scan
        if where[:, 2].max() > 390 and where[:, 2].min() > 330 and (cx < 90 or cx > 340):
            out[nd.binary_dilation(core == i, iterations=3) & (g < -150) & (out == 0)] = 103 if cx < 256 else 104
    return out


def main():
    root = sys.argv[1]
    img = nib.load(os.path.join(root, "ct.nii.gz"))
    mask = nib.load(os.path.join(root, "tooth_mask.nii.gz"))
    if img.shape != mask.shape or np.abs(img.affine - mask.affine).max() > 1e-3:
        sys.exit("The tooth mask is not on the image grid")
    hu = np.asarray(img.dataobj).astype(np.float32)
    out = add_jaws(hu, split_teeth(hu, np.asarray(mask.dataobj) > 0))
    res = nib.Nifti1Image(out, img.affine)
    res.set_data_dtype(np.uint8)
    nib.save(res, os.path.join(root, "teeth_draft.nii.gz"))
    vox = abs(np.linalg.det(img.affine[:3, :3]))
    print({int(v): round(float((out == v).sum() * vox)) for v in np.unique(out)[1:]}, "mm3")


if __name__ == "__main__":
    main()
