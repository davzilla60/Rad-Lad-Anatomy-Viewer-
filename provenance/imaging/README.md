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

## Shoulder MRI

`shoulder-mri-case-review.csv` comes from `scripts/imaging/review_shoulder_mri_cases.py`, run on TotalSegmentator
MRI v3.0.0. Only `usb` cases (University Hospital Basel, 915) were considered; the 381 `idc` cases stay excluded until
their licences are traced. 818 cases were kept: the 22 dedicated shoulder or upper-limb studies, plus every case with
a non-empty humerus, scapula or clavicle mask.

| Column | Meaning |
|---|---|
| `shape`, `spacing_mm`, `orientation`, `plane`, `oblique_deg` | MRI grid. `plane` is the acquisition plane (the axis with the largest spacing); `oblique_deg` is the largest angle between a voxel axis and its nearest RAS axis |
| `<bone>_<side>_ml`, `shoulder_masks` | Mask volumes, and which shoulder masks are non-empty |
| `cut_at_edge` | Masks within 2 voxels of a volume face. Expected on a shoulder study, whose field of view is small |
| `laterality` | Both sides present: `ok` if each `_left` mask has the smaller RAS x. One side only: `single side` |
| `brain_in_view` | Head in the field of view (facial-identifiability flag) |
| `other_masks` | Other non-empty masks, i.e. what else is in view |
| `dedicated` | Study type is shoulder, upper arm, upper limb or brachial plexus |
| `sequence_guess` | From TR/TE: T1 (TR < 1000, TE < 25), PD (TR ≥ 2000, TE < 50), T2 (TR ≥ 2000, TE ≥ 50), gradient echo |

**Findings**

- The 22 dedicated studies are proper clinical shoulder MRI: 0.2–0.5 mm in plane, mostly 3 T, T1, PD and T2 in
  axial, oblique coronal and oblique sagittal planes. Each case is a single series.
- The 29 body MRIs with both shoulders fully in view are of little use: the shoulders are small and blurred, and most
  include the head.
- One slice per candidate was reviewed with mask outlines (kept locally, outside Git). For one-shoulder studies the
  side was checked as: on a right shoulder the humerus lies to the patient's right of the scapula.

### Selected case: `s0205` → `shoulder-mri-ts-s0205` in `data/imaging/datasets.json`

- A right shoulder, matching the right-shoulder 3D model and the right side of the CT case.
- Axial, proton-density weighted (TR 4970 / TE 34 ms), Siemens Skyra 3 T, 0.44 mm in plane, 2 mm slices every 2.6 mm,
  32 slices, about 23° oblique.
- The glenoid, labrum, subscapularis and deltoid are clearly shown. The humerus, scapula and clavicle masks fit the
  cortex; the other side's masks are empty.
- Shoulder only: no head or face.
- Alternatives: s0145 (right, oblique sagittal T2), s0058 (right, axial PD, 81 years old), s0119 and s0395 (left,
  oblique coronal T2).
- Rejected: s0473 (humerus mask labelled right, scapula and clavicle labelled left), studies of 7-year-olds.

**Limitations**

- Pathology is unknown: the MRI dataset has no pathology field, and these are routine clinical studies.
- The metadata does not say whether fat suppression was used; on review the fat looks suppressed.
- One series only, so no T1/T2 comparison for the same patient, and reformats into other planes are coarse.
- Bone masks only; no masks for muscles, tendons, labrum or capsule.

**Status:** draft, awaiting a named anatomy and rights/privacy reviewer.

### Sagittal and coronal cases

Chosen from the dedicated studies by reviewing three slices each (25, 50 and 75 % through the bone masks) with mask
outlines, kept locally outside Git.

- **`s0145` → `shoulder-mri-ts-s0145`**: right shoulder, oblique sagittal T2 (TR 4210 / TE 72 ms), Siemens Skyra fit 3 T,
  0.5 mm in plane, 3 mm slices every 3.6 mm, 27 slices, about 38° oblique. Shows the humeral head, acromion,
  coracoid and clavicle, with the rotator cuff around the head. All three right-side masks fit.
- **`s0119` → `shoulder-mri-ts-s0119`**: **left** shoulder, oblique coronal T2 with fat suppression on review
  (TR 3738 / TE 72 ms), GE Discovery MR750w 3 T, 0.27 mm in plane, 3.2 mm slices every 3.5 mm, 21 slices, about 45°
  oblique. The clearest view of the supraspinatus, subacromial space and glenohumeral joint in the set. On the most
  posterior slices the humerus mask has small stray islands.
- **Why the coronal is a left shoulder:** the only right-sided coronal study, s0689, is cut at an unusual angle and
  has a humerus mask only. Alternative left coronal: s0395 (T2, 50 years old).
- Both are shoulder-only (no head or face). Pathology unknown, as for s0205.

## Shoulder radiographs (X-ray view, 7 December 2026)

- **Source:** four images supplied by the Rad-Lad project owner in the development chat. The owner said "some from
  shutterstock and others from wikimedia public domain".
- **Which is which:** the match below was inferred from how the images look, and the owner confirmed it on
  7 December 2026.

  | Case | Source | How it was first identified |
  | --- | --- | --- |
  | `shoulder-xr-y-r1` | Wikimedia Commons, public domain | unprocessed radiograph with a "Dx" side marker |
  | `shoulder-xr-grashey-r1` | Wikimedia Commons, public domain | unprocessed radiograph |
  | `shoulder-xr-axillary-1` | Shutterstock | colour-tinted, stock-style framing |
  | `shoulder-xr-ap-wide-1` | Shutterstock | colour-tinted, stock-style framing, slightly blurred |

- **Storage:** stored only in `local/imaging/<case>/xray.jpg` (git-ignored). Their SHA-256 checksums, sizes and
  label points are in `data/imaging/radiographs.json`.
- **Wikimedia images:** both file pages were read on 7 December 2026.
  - Author: Mikael Häggström, own work, 27 August 2017.
  - Licence: **CC0 1.0** (public domain dedication). No attribution is required, but crediting the author is good
    practice.
  - Both pages describe the right shoulder of the same 31-year-old man with recurrent dislocation, with no
    abnormality shown.
  - [Grashey view](https://commons.wikimedia.org/wiki/File:Anteroposterior_glenoid_(Grashey_view)_X-ray_of_a_normal_shoulder.jpg):
    1193 × 1800 px, the same size as the local copy.
  - [Y view](https://commons.wikimedia.org/wiki/File:Y-projection_X-ray_of_a_normal_shoulder.jpg): 1546 × 2269 px.
    The local copy is a reduced version (960 × 1409 px, same proportions).
- **Shutterstock images:** the owner holds the licence and said on 7 December 2026 that these images need no source
  reference.
  - Shutterstock licences allow showing the image inside the app, but not offering the image file for download.
- **Privacy:** no patient identifiers were seen on the images. The only marking is "Dx" on `shoulder-xr-y-r1`. No
  metadata was found: no EXIF, and the files are JPEGs, not DICOM. A formal check is still listed as outstanding.

## Ankle radiographs (X-ray view, 9 December 2026)

Found on Wikimedia Commons at the owner's request and downloaded with the owner's approval. One normal adult ankle
(24-year-old man, X-rayed 3 weeks after a sprain, no injury), three views from the same series:

| Case | View | Commons file |
|---|---|---|
| `ankle-xr-ap-l1` | AP | [X-ray of normal ankle - frontal.jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_ankle_-_frontal.jpg) |
| `ankle-xr-mortise-l1` | Mortise (15° internal rotation) | [X-ray of normal ankle - 15 degrees internal rotation.jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_ankle_-_15_degrees_internal_rotation.jpg) |
| `ankle-xr-lateral-l1` | Lateral | [X-ray of normal ankle - lateral.jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_ankle_-_lateral.jpg) |

- **Licence:** CC0 1.0 (own work by Mikael Häggström, 24 October 2017), checked through the Commons API on
  9 December 2026. Attribution is not required. Suggested credit: Mikael Häggström, "X-ray of normal ankle" (AP,
  mortise and lateral views), Wikimedia Commons, 2017, CC0 1.0.
- **Files:** the originals, unchanged, in `local/imaging/<case>/xray.jpg` (a copy also in
  `local/sources/wikimedia-ankle-xr/`). SHA-1 matches the Commons record; SHA-256 is in `radiographs.json`.
- **Side:** not marked. Taken as left from the anatomy (fibula on the viewer's right on the AP and mortise views),
  matching the left-ankle MRIs and 3D model. Needs confirming at review.
- **Lateral view:** the author describes it as somewhat suboptimal (not straight through the joint).
- **Privacy:** no patient identifiers seen. The only marking is a letter "F" near the bottom of the mortise view.
- **Labels:** draft points placed by Claude: 8 (AP), 9 (mortise), 8 (lateral). Not checked by a radiologist.

## Foot imaging (9 December 2026)

### Foot radiographs

Found on Wikimedia Commons at the owner's request and downloaded with the owner's approval. One normal adult right
foot (31-year-old man), three views from the same series:

| Case | View | Commons file |
|---|---|---|
| `foot-xr-dp-r1` | Dorsoplantar | [X-ray of normal right foot by dorsoplantar projection.jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_right_foot_by_dorsoplantar_projection.jpg) |
| `foot-xr-oblique-r1` | Oblique | [X-ray of normal right foot by oblique projection.jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_right_foot_by_oblique_projection.jpg) |
| `foot-xr-lateral-r1` | Lateral (weight-bearing) | [X-ray of normal right foot by lateral projection.jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_right_foot_by_lateral_projection.jpg) |

- **Licence:** CC0 1.0 (own work by Mikael Häggström), checked through the Commons API on 9 December 2026.
  Attribution is not required. Suggested credit: Mikael Häggström, "X-ray of normal right foot" (dorsoplantar,
  oblique and lateral views), Wikimedia Commons, 2017, CC0 1.0.
- **Files:** the originals, unchanged, in `local/imaging/<case>/xray.jpg` (a copy also in
  `local/sources/wikimedia-foot-xr/`). SHA-1 matches the Commons record; SHA-256 is in `radiographs.json`.
- **Side:** right, from the "Dx" marker on each image and the Commons description.
- **Privacy:** no patient identifiers seen. The lateral view has burnt-in exposure settings only (window values and
  exposure index).
- **Labels:** draft points placed by Claude: 17 (dorsoplantar), 15 (oblique), 12 (lateral). Not checked by a
  radiologist.

### Foot CT and MRI

- **CT:** no TotalSegmentator CT is a foot study. Of the long-leg angiograms only s1104 includes both whole feet, at
  1.5 mm (the same quality as s1103, rejected for the ankle). The Zenodo study "36 h" (both whole feet, 0.98 mm,
  0.5 mm slices) is registered a second time as `foot-ct-z14283402-36h`: same file, crop and grid as the ankle case,
  opening on the right forefoot, with 10 draft labels (five metatarsals across, first ray along). The other 12 Zenodo
  studies are unlabelled zips (about 200 MB each) and were not downloaded; some may be feet.
- **MRI:** no TotalSegmentator MRI is labelled "foot"; foot studies are filed as "mri leg". Children: s0676, s0709,
  s0783. s0523 is an ankle. Adult forefoot short-axis studies: s0084 (chosen), s0553, s0524, s0102 (first metatarsal
  head looks abnormal), s0141 (possible mass). The only adult sagittal foot study, s0098 (T1), was not used: oblique,
  toes pointing down on screen, rays hard to tell apart. No adult long-axis foot study exists.
- **`s0084` → `foot-mri-ts-s0084`**: forefoot short axis, T2 with fat suppression (TR 5300 / TE 85 ms), 76-year-old
  male, Siemens Skyra 3 T, 32 slices of 3.6 mm, 0.44 mm in plane. **Right** foot: the first metatarsal lies toward the
  patient's left in the RAS header, and the viewer's orientation markers agree. 5 draft labels (the metatarsals) on
  the slice it opens at.
- The owner's own foot MRI studies (outside the repository) were not opened or used.

## Ankle MRI (9 December 2026)

Searched both TotalSegmentator datasets for ankle imaging. Neither has any mask below the knee, so ankle structures
can only be shown as hand annotations.

- **CT (TotalSegmentator):** no dedicated ankle CT. The only scans reaching the ankle are long leg angiograms: s1103 (both ankles, tried
  and rejected as too low in quality) and s0468 (table artefact). Rejected: s0783 (metal), s1104 (foot position), s0774 (ankle cut off).
  None set up yet.
- **MRI, rejected:** s0422 (labelled Achilles, but a knee), s0482 (whole leg, low detail), the children's scans,
  s0091 (bright marrow), s0604 (0.55 T). Alternatives if needed: s0086, s0136, s0094, s0134.

### Selected cases (all Siemens Skyra 3 T, all **left** ankles)

- **`s0458` → `ankle-mri-ts-s0458`**: sagittal proton density with inversion recovery (TR 4000 / TE 38 ms),
  45-year-old female, 22 slices of 3.3 mm, 0.56 mm in plane, about 10° oblique. Test split.
- **`s0405` → `ankle-mri-ts-s0405`**: coronal T2 with fat suppression (TR 4840 / TE 69 ms), 59-year-old female,
  29 slices of 3.6 mm, 0.33 mm in plane, about 21° oblique.
- **`s0165` → `ankle-mri-ts-s0165`**: axial T2 (TR 5510 / TE 81 ms), 39-year-old male, 29 slices of 3.3 mm,
  0.33 mm in plane, about 16° oblique.
- **Side:** checked from the RAS header and the anatomy. On s0165 and s0405 the fibula lies on the patient's left of
  the tibia; on s0458 the lateral slices with the fibula are at x ≈ -66 mm. No right-ankle study of comparable
  quality was found.
- Ankle only (no face or head). Pathology unknown.

### Ankle CT: Zenodo gout DECT study "36 h" → `ankle-ct-z14283402-36h`

- **Source and citation:** Udodov V, Zamyshevskaya M, Zavadskaya V, Kim TV. *DICOM DECT of patients with gout
  (hands)* [Data set]. Zenodo; 2024. doi:[10.5281/zenodo.14283402](https://doi.org/10.5281/zenodo.14283402).
  Licence CC BY 4.0. File `36 h.zip` (174,881,030 bytes), downloaded by the Rad-Lad project owner; the zip was not
  kept, so its checksum was not checked. Manifest asset `p2-zenodo-14283402-gout-dect`.
- **Why:** chosen by the project owner in place of the TotalSegmentator leg angiogram s1103, which was too low in
  quality (1.5 mm, contrast in the arteries). s1103 is no longer used.
- **Study:** dual-energy CT of both feet and ankles (the record is titled "hands", but this study is of the feet).
  Siemens Symbia Intevo 16, feet first supine, kernel Q30s. Series 9 (blended "MIX"): 327 axial images, 512 × 512,
  0.98 mm in plane, 0.75 mm slices every 0.5 mm. Converted to NIfTI with `scripts/imaging/dicom_to_nifti.py`
  (no resampling; HU kept) and cut to the width and depth of the feet.
- **Not used:** the owner's enhanced reformats (`MPR_output_36h_hires`, resampled to 0.4 mm and sharpened): they add
  no real resolution and alter the HU values.
- **Privacy:** the series 9 headers have no patient name, ID, dates, institution or private tags.
- **Pathology:** a gout cohort. Hallux valgus is visible; tophi or erosions may be present. Not a normal-anatomy case
  until a named reviewer has checked it.
