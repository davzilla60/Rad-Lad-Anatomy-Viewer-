# Phase 2 imaging case review

Metrics only. No image data is stored here (spec 4.3, 5.1).

## Shoulder (first Phase 2 region)

`shoulder-case-review.csv` comes from `scripts/imaging/review_shoulder_cases.py`, run on TotalSegmentator
CT v2.0.1. It covers the 177 cases labelled `no_pathology` whose study type normally includes the
shoulder girdle.

Checks per case, for humerus, scapula and clavicle on each side:

| Column | Meaning |
|---|---|
| `shape`, `spacing_mm`, `orientation`, `oblique_deg` | CT grid; obliquity is the angle between the voxel axes and RAS |
| `mask_affine_max_diff_mm` | Largest difference between a mask affine and the CT affine (float32 rounding is ~0.0002 mm) |
| `<bone>_<side>_ml` | Mask volume |
| `<bone>_<side>_edge_gap_vox`, `_cut` | Voxels between the mask and the nearest volume face; `cut = yes` if 3 or fewer (structure may be cropped) |
| `<bone>_<side>_hu_median` | Median CT number inside the mask (sanity check: bone) |
| `humerus_<side>_axis_z` | About 1 means the arm lies along the body; about 0 means the arm is raised |
| `<bone>_laterality` | `ok` if the `_left` mask has the smaller RAS x. NIfTI world space is RAS+, so +x is the patient's right |
| `situs_check` | Liver right of spleen and heart left of sternum. Catches images mirrored before labelling, which the laterality check cannot |
| `fov_above_shoulder_mm` | How far the scan extends above the shoulder-bone centroids (facial-identifiability flag) |
| `all_six_complete` | All six masks present and none `cut` |

### Selected case: `s0197` → `shoulder-ct-ts-s0197` in `data/imaging/datasets.json`

**Why this case**

- Of the 177 candidates, 8 are complete (all six bones more than 3 voxels from every face) with laterality and situs checks passing.
- Six of these 8 start at the neck. The other two (s1369 whole body, s0970 polytrauma) include the head.
- Among the six, s0197 has by far the fewest air-like voxels (≤ −1015 HU) within 2 voxels of the shoulder-bone masks.
  It has 5, all beside the left clavicle, likely thin skin over the bone. The other five have 137 to 2047 at their worst bone.
  This is a sign the bones are not clipped by the scanner's reconstructed field of view.
  The voxel check was a separate one-off run, not a column in the CSV.
- The scan is barely oblique (0.7°). It starts at about C7: the skull, brain and C1–C5 masks are empty, so there is no face.
- The bone outlines follow the cortex on the coronal and axial review renders. These renders are kept locally, outside Git.
- Alternative: **s0931**, a contrast CT angiogram with the arms nearer the anatomical position. It suits the
  subclavian and brachiocephalic vessel labels. The patient is 86 and the scan is 3° oblique.

**Limitations**

- The arms are raised (thoracic CT positioning), so this is not the anatomical position.
- Only the proximal humerus (about 5 cm) is included.
- The voxel size is 1.5 mm isotropic: the dataset was resampled, which suits anatomy teaching rather than fine detail.
- There are no shoulder muscles: TotalSegmentator v2 has no rotator cuff or deltoid labels.
- `no_pathology` is the dataset's label, not a Rad-Lad radiologist's review.

**Status:** draft, awaiting a named anatomy and rights/privacy reviewer.

### Note on the method

The first version of the review only treated a mask as cut when it touched a face exactly (0 voxels).
Visual review of s0457 showed both humeri 1 voxel from the lateral faces, so the threshold is now
3 voxels and the gap is reported. The left/right test was also written with the wrong sign
convention at first. A two-case test caught it before the full run.
