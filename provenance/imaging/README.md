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

## Lumbar spine imaging (9-10 December 2026)

### Lumbar spine radiographs

Found on Wikimedia Commons at the owner's request and downloaded with the owner's approval (10 December 2026).
Commons has no normal lumbar series by Mikael Häggström; this AP and lateral pair is one adult (34-year-old man).

| Case | View | Commons file |
|---|---|---|
| `lumbar-xr-ap-r1` | AP (spine and pelvis) | [AP lumbar xray.jpg](https://commons.wikimedia.org/wiki/File:AP_lumbar_xray.jpg) |
| `lumbar-xr-lateral-r1` | Lateral | [Lateral lumbar x ray.jpg](https://commons.wikimedia.org/wiki/File:Lateral_lumbar_x_ray.jpg) |

- **Licence:** CC BY-SA 4.0, own work by the uploader FitBro (uploaded 22 February 2016), checked through the
  Commons API on 9 December 2026. **Attribution is required** and adaptations must be shared alike. Credit:
  FitBro, "AP lumbar xray" / "Lateral lumbar x ray", Wikimedia Commons, 2016, CC BY-SA 4.0.
- **Files:** the originals, unchanged, in `local/imaging/<case>/xray.jpg` (a copy also in
  `local/sources/wikimedia-lumbar-xr/`). SHA-1 matches the Commons record; SHA-256 is in `radiographs.json`.
- **Side:** midline region (`both`). No side marker; the AP labels for right and left follow the standard display
  (patient's right on the viewer's left).
- **Privacy:** no patient identifiers or burnt-in text seen.
- **Labels:** draft points placed by Claude: 15 (AP) and 11 (lateral). On the AP the first draft called the top of the sacrum L5, so every level was one too low; the owner caught this and the levels were moved up one vertebra on 11 December 2026. Levels are counted up from the sacrum assuming
  five lumbar vertebrae; no transitional vertebra or 12th rib was checked. Not checked by a radiologist.
- Not used: Nevit Dilmen's lumbar X-rays (CC BY-SA 3.0): photographs of film on a light box, and the lateral views
  show spondylolisthesis.

### Lumbar spine CT

- 41 TotalSegmentator CTs are "ct spine"; 15 have all five lumbar vertebra masks. **`s0191` →
  `lumbar-ct-ts-s0191`**: 73-year-old woman, Siemens Sensation 64, "no_pathology", 1.5 mm (resampled, like every
  TotalSegmentator v2 CT). Cropped to the lowest 200 slices (upper sacrum to just above T11); opens in the body of L3.
- Masks shown: L1-L5 (one mask each), sacrum, iliopsoas and autochthon (left and right), aorta, inferior vena cava.
  The `spinal_cord` mask is not linked: below L1-L2 the canal holds the cauda equina.
- The scan ends at about S2: the lower sacrum and coccyx are missing.
- Alternatives: s0345 (53 M, whole-body trauma CT), s0221 (62 F). Rejected: s0068, s0579 (streak artefact), s0009,
  s0313 (contrast in the canal), s0129 (noisy), s1289 (no sacrum).

### Second lumbar CT: VerSe verse071 (12 December 2026)

- **Why:** the owner asked for a sharper lumbar CT. Every TotalSegmentator CT is resampled to 1.5 mm, so no
  TotalSegmentator case can be sharper.
- **Source:** VerSe'19 validation set (Sekuboyina, Löffler, Kirschke et al., TU Munich), downloaded with the owner's
  approval from `s3.bonescreen.de/public/VerSe-complete/dataset-verse19validation.zip` (2,162,900,394 bytes; size
  matches the server and the zip passes its CRC test; no published checksum). Kept outside the repository in
  `../Rad-Lad-Phase2-local/sources/verse/`; SHA-256 in `provenance/sources/archives.json`. Manifest asset
  `p2-verse19-validation`.
- **Licence:** CC BY-SA 4.0 (stated in the GitHub README for the whole dataset; the OSF record is not yet checked).
  Attribution and share-alike required; the README asks users to cite Sekuboyina et al. 2021 (Med Image Anal),
  Löffler et al. 2020 (Radiol Artif Intell) and Liebl, Schinz et al. 2021.
- **Search:** 40 CTs; 23 have L1-L5 labelled; 11 of those are 1 mm isotropic (the rest 2-3 mm between slices).
  None is at scanner resolution: VerSe resampled them too. Compared on midline sagittal slices.
- **`sub-verse071` → `lumbar-ct-verse071`:** Philips IQon spectral CT, 120 kVp, 1 mm isotropic, 350 x 350 x 292,
  float HU. No age, sex or diagnosis in the source. L1 (its top touches the upper edge) down through the sacrum.
  Bone edges and trabecular texture are sharper than in s0191; soft tissue is noisier; the lower lumbar discs look
  degenerated (not reviewed). A **left hip replacement** fills the lowest 65 mm (found after selection; no streaks
  from L1 to S1).
- **Labels:** the VerSe vertebra mask gives L1-L5 (values 20-24). VerSe has no sacrum, disc, muscle or vessel
  labels, so 9 draft hand labels were added: the five lumbar discs, S1, cauda equina (midline sagittal) and left and
  right psoas (axial, L4). The aorta and IVC are not labelled: without contrast, and with this noise, they could not
  be placed confidently.
- **Viewer fixes found with this case:** the export now names the viewer copy `ct.nii.gz` whatever the source calls
  it, reads labels from one value of a multi-label mask (`source_value`), and records the written file's affine. The
  viewer converts the start voxel with that affine, because Cornerstone orders this LAS scan's slices the other way
  from the file and opened 118 slices too low.
- **Alternatives:** verse124, verse073 (1 mm, lumbar). Elsewhere in the set, on the thumbnails only: verse080 and verse093 appear to have hardware or
  streaks, and verse026 a fracture at the thoracolumbar junction (not checked further).

### Lumbar spine MRI

- Searched the 20 "mri lumbar spine" and 35 "mri spine" studies; one adult study chosen per plane.
- **`s0100` → `lumbar-mri-ts-s0100`**: sagittal T2 (TR 2800 / TE 98 ms), 36-year-old woman, Siemens Skyra 3 T,
  14 slices of 4 mm (every 4.4 mm), 0.55 mm in plane.
- **`s0424` → `lumbar-mri-ts-s0424`**: axial T2 (TR 4770 / TE 106 ms), 41-year-old woman, Siemens Skyra 3 T,
  22 slices of 4 mm (every 4.4 mm), 0.59 mm in plane. Upper and mid lumbar spine; no sacrum. Levels not yet counted.
- The MRI model has one `vertebrae` and one `intervertebral_discs` mask for all levels, so `s0100` also has 13 draft
  hand labels on its opening slice (L1-L5, the discs from T12-L1 to L5-S1, sacrum, cauda equina), counted up from
  the sacrum.
- Alternatives: sagittal s0375 (52 M), s0400 (76 M), s0543 (50 M); axial s0462 (68 M). Not used: s0297 (labelled
  lumbar but a thoracic T1), children's studies (s0865, s0886, s0956, s0970, s1147, s1156) and `idc` studies.
- The owner's own spine studies (outside the repository) were not opened or used.

## Hip imaging (12 December 2026)

### Hip radiographs

Found on Wikimedia Commons at the owner's request and downloaded with the owner's approval (12 December 2026).
No normal lateral (frog-leg) hip film was found on Commons: the laterals there show a prosthesis, a fracture or a
diseased hip, so the second view is a close-up AP of one normal hip.

| Case | View | Commons file |
|---|---|---|
| `hip-xr-ap-pelvis-r1` | AP pelvis, both hips | [Medical X-Ray imaging TTY07 nevit.jpg](https://commons.wikimedia.org/wiki/File:Medical_X-Ray_imaging_TTY07_nevit.jpg) |
| `hip-xr-ap-r1` | AP right hip (detail) | [X-ray of a normal hip.jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_a_normal_hip.jpg) |

- **Licences:** the pelvis film is own work by Nevit Dilmen (2011), CC BY-SA 3.0 Unported or GFDL 1.2+:
  **attribution is required** and adaptations must be shared alike. Credit: © Nevit Dilmen, "Medical X-Ray imaging
  TTY07 nevit", Wikimedia Commons, 2011, CC BY-SA 3.0. The hip detail is own work by Mikael Häggström (2019), CC0,
  with a recorded note that written informed consent was obtained, including online publication.
- **Files:** the originals, unchanged, in `local/imaging/<case>/xray.jpg` (copies in
  `local/sources/wikimedia-hip-xr/`). SHA-1 matches the Commons record; SHA-256 is in `radiographs.json`.
- **Side:** the pelvis film has an "R" marker on the viewer's left; paired labels carry their own `side`, which the
  X-ray page now uses for the label's 3D link. The detail is the right hip of a 51-year-old woman whose left femoral
  head has avascular necrosis (the author's description).
- **Privacy:** no patient identifiers or burnt-in text seen (the pelvis film has a 4 cm scale bar).
- **Labels:** draft points placed by Claude: 22 (pelvis) and 10 (hip detail). Not checked by a radiologist. The
  right lesser trochanter on the pelvis film is less prominent than the left (the leg is probably slightly rotated).
- Not used: the other Nevit Dilmen pelvis films (SQB07 is a child, TVF07 cuts the iliac crests, TRI07 has metal
  objects beside the pelvis, TJC07 cuts the femurs); "Normal adult male human pelvis" (a 27 MB photograph of film,
  shown in negative).

### Hip CT

- 55 "ct pelvis" and 4 "ct hip right" TotalSegmentator CTs; 57 have all 17 hip masks. Seven "no_pathology" scans
  with no voxel above 2500 HU were compared on a coronal slice through the femoral heads.
- **`s0971` → `hip-ct-ts-s0971`**: 67-year-old man, Siemens Somatom Force, 1.5 mm (resampled), whole scan (L3 to just
  below the lesser trochanters); both iliac crests inside. Opens in the right femoral head.
- Masks shown (25 on this scan): femurs, hip bones, gluteus maximus, medius and minimus, iliopsoas, iliac arteries and
  veins (each side), sacrum, L3-L5, aorta, IVC.
- Alternatives: s0442 (74 M), s0426 (42 M; the left iliac crest is cut by the top slice). Rejected: s0381, s1009,
  s0611 (noisy), s0074 (bowel gas over the pelvis).

### Hip MRI

- Searched the University Hospital Basel ("usb") "mri hip", "mri pelvis hip" and "mri pelvis" studies; 50 have all
  12 hip masks, most of them children's. One adult study chosen per plane.
- **`s0668` → `hip-mri-ts-s0668`**: coronal T1 (TR 689 / TE 23 ms), 25-year-old man, Siemens Skyra 3 T, 32 slices
  of 3 mm (every 3.3 mm), 0.63 mm in plane. The slab is 105 mm front to back, so most of the iliac vessels are
  outside it.
- **`s0208` → `hip-mri-ts-s0208`**: axial T2 (TR 8500 / TE 104 ms), 28-year-old woman, Siemens Skyra 3 T, 55 slices
  of 3 mm, 0.63 mm in plane, tilted about 13 degrees. The hip bone masks reach the top slice, so the iliac crests are
  probably cut.
- Both open in the right femoral head. Alternatives: coronal s0200 (64 M, fat-suppressed T2), s0218 (64 F); axial
  s0191 (23 M), s0298 (31 M, T1). Not used: s0160 (0.55 T, noisier), s0220 (artefact), children's and `idc` studies.

### Label map changes

- The CT and MRI label maps gained `femur`, `hip`, `gluteus_maximus/medius/minimus`, `iliac_artery` and `iliac_vena`
  (left and right). Each iliac vessel mask maps to the common and external iliac vessels; the `iliopsoas` masks now
  also map to iliacus.
- The structure panel's "On a real scan" list now shows only cases from regions whose model holds the structure (it
  listed every case of the dataset, e.g. the femur on shoulder CTs).

## Knee imaging (12 December 2026)

The knee model is a right knee, so every case below is a right knee.

### Knee radiographs

Found on Wikimedia Commons at the owner's request and downloaded with the owner's approval (12 December 2026). All
three are Mikael Häggström's own normal right knee (31-year-old man, self-examination at Uddevalla Hospital, the same
person as his normal foot series), **CC0**.

| Case | View | Commons file |
|---|---|---|
| `knee-xr-ap-r1` | AP | [X-ray of a normal knee by anteroposterior projection.jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_a_normal_knee_by_anteroposterior_projection.jpg) |
| `knee-xr-lateral-r1` | Lateral | [X-ray of a normal knee by lateral projection.jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_a_normal_knee_by_lateral_projection.jpg) |
| `knee-xr-skyline-r1` | Skyline (patella) | [X-ray of a normal patella.jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_a_normal_patella.jpg) |

- **Files:** the originals, unchanged, in `local/imaging/<case>/xray.jpg` (copies in `local/sources/wikimedia-knee-xr/`).
  SHA-1 matches the Commons record; SHA-256 is in `radiographs.json`.
- **Side:** right, by the author's description and the "Dx" marker on the AP and lateral films. The skyline view has no
  marker: which facet is lateral is inferred from the longer lateral facet.
- **Labels:** draft points placed by Claude: 12 (AP), 8 (lateral), 7 (skyline). Not checked by a radiologist. The author
  notes a minimal patellar osteophyte on the lateral view (not labelled). The skyline file is small (684 x 433 px).

### Knee CT

- TotalSegmentator v2 has no tibia, fibula or patella masks, so only CTs reaching below the knee help. Seven leg,
  whole-body or polytrauma CTs extend at least 9 cm below the right femur; their right knees were compared.
- **`s1103` → `knee-ct-ts-s1103`**: 71-year-old man, CT angiogram of the pelvis and legs (Siemens Somatom Force, 80 kV),
  dataset label "vascular, abdomen and pelvis". Cut to the right knee (300 mm, right leg only). The popliteal artery is
  bright with contrast. The skin just touches the scan edge laterally and behind the knee; the bones are inside.
- Masks: only `femur_right`. 8 draft hand landmarks: patella, medial and lateral tibial plateau, fibular head,
  popliteal artery, infrapatellar fat pad, medial and lateral heads of gastrocnemius.
- Alternatives: s1104 (57 M, "inflammation, extremity"), s0468 (76 M). Rejected: s1121 (knee cut off), s1226 (femur
  mask wrong), s0774, s0287.

### Knee MRI

- Searched the 67 University Hospital Basel ("usb") "mri knee" studies; one adult right knee chosen per plane. The MRI
  model labels only the femur at the knee, so the other structures are draft hand landmarks.
- **`s0529` → `knee-mri-ts-s0529`**: sagittal proton density (TR 3500 / TE 42 ms), 56-year-old man, Siemens Skyra 3 T,
  29 slices of 3 mm, tilted about 24 degrees (oblique sagittal along the ACL). 8 landmarks: ACL, PCL, medial meniscus
  (posterior horn), lateral meniscus (anterior horn), patella, infrapatellar fat pad, tibia, medial gastrocnemius.
- **`s0083` → `knee-mri-ts-s0083`**: coronal T1 (TR 499 / TE 15 ms), 38-year-old man, GE SIGNA Pioneer 3 T, 27 slices
  of 3 mm. 6 landmarks: medial and lateral meniscus, PCL, medial collateral ligament, tibia, fibular head.
- **`s0292` → `knee-mri-ts-s0292`**: axial proton density (TR 3490 / TE 40 ms), 42-year-old man, Siemens Prisma 3 T,
  31 slices of 3 mm. 7 landmarks: patella, popliteal artery and vein, medial gastrocnemius, tibia, fibular head,
  popliteus.
- Alternatives: sagittal s0562, s0475, s0488; coronal s0103, s0105, s0082; axial s0380, s0440. Not used: left knees,
  children's studies and `idc` studies.

### Notes on the hand landmarks

- On tilted scans the viewer cuts each plane along the scan's own voxel axes, so a landmark's stored view direction and
  slice number follow the viewer's grid (read back from the viewer), not the standard planes.

## Elbow imaging (13 December 2026)

The CT and MRI cases are right elbows and the X-rays a left elbow, so the elbow model has both sides.

### Elbow radiographs

Found on Wikimedia Commons at the owner's request and downloaded with the owner's approval (13 December 2026). All four
are Mikael Häggström's normal left elbow series (31-year-old man, Uddevalla Hospital), **CC0**.

| Case | View | Commons file | Draft labels |
|---|---|---|---|
| `elbow-xr-ap-l1` | AP | [anteroposterior](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_elbow_by_anteroposterior_projection.jpg) | 10 |
| `elbow-xr-lateral-l1` | Lateral | [lateral](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_elbow_by_lateral_projection.jpg) | 8 |
| `elbow-xr-external-oblique-l1` | External oblique, 30 degrees | [external oblique](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_elbow_by_30_degrees_external_oblique_projection.jpg) | 8 |
| `elbow-xr-internal-oblique-l1` | Internal oblique, 30 degrees | [internal oblique](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_elbow_by_30_degrees_internal_oblique_projection.jpg) | 6 |

- **Files:** the originals, unchanged, in `local/imaging/<case>/xray.jpg` (copies in `local/sources/wikimedia-elbow-xr/`).
  SHA-1 matches the Commons record; SHA-256 is in `radiographs.json`.
- **Side:** left, by the author's description and the "Sin" marker. The marker is **back to front** on the AP and oblique
  films (mirrored for display, or the marker lay face down). The radius is on the viewer's right, as expected for a left
  elbow seen from the front. The lateral view has no marker.
- **Labels:** placed by Claude, not checked by a radiologist.

### Elbow CT

- TotalSegmentator v2 has no elbow studies and no radius or ulna masks, so CTs that happen to include a whole arm were
  searched; twelve right elbows were compared.
- **`s0903` → `elbow-ct-ts-s0903`**: 87-year-old man, "ct polytrauma", "no_pathology", Siemens Somatom Force, 1.5 mm
  (resampled). Cut to the right arm, 218 mm long. Mask: humerus only. 6 draft landmarks: radial head, olecranon,
  brachial artery (contrast-filled), brachialis, triceps, brachioradialis.
- Alternative: s1369 (73 F, arm raised). The others were cut by the scan edge or had lines or metal over the elbow.

### Elbow MRI

- Adult elbows from University Hospital Basel ("usb"): right s0154, s0449, s0369; left s0076, s0457 (both axial). The
  MRI model labels only the humerus here, so the rest are draft hand landmarks.
- **`s0154` → `elbow-mri-ts-s0154`**: axial T1 (TR 844 / TE 12 ms), 60-year-old woman, Skyra fit 3 T. 9 landmarks.
- **`s0449` → `elbow-mri-ts-s0449`**: gradient echo, 60-year-old woman, Philips Intera 1.5 T. The scanner plane is
  coronal to the body, but the arm was turned, so it shows the elbow from the side and is listed as sagittal.
  7 landmarks. The model also marked a false "femur" here; it is left out (`exclude_labels`).
- **`s0369` → `elbow-mri-ts-s0369`**: coronal, fat-suppressed (TR 3250 / TE 64 ms), 52-year-old man, Espree 1.5 T.
  **Not a normal elbow:** the radial head and neck are very bright and there is joint fluid, which looks like an injury
  (AI observation, not a diagnosis). Kept as the only adult coronal study; 4 landmarks.
- No side markers: the right side was checked from the positions of the radial head, olecranon and front of the elbow.
- Not used: "upper limb" studies that show a shoulder (s0452, s0117) and children's studies (s0775, s0896).

## Abdomen imaging (13 December 2026)

### Abdomen model

- 99 structures, both sides shown together. 88 come from Z-Anatomy, 11 straight from **BodyParts3D 4.0** (CC BY 4.0,
  `partof_BP3D_4.0_obj_99.zip`, 64,785,437 bytes, downloaded with the owner's approval): kidneys, suprarenal glands,
  ureters (with the renal pelvis), renal arteries, stomach, jejunum and ileum.
- **Why:** Z-Anatomy includes a non-commercial kidney (Lissie Cowley, CC BY-NC 4.0) without saying which meshes use it, so
  nothing named kidney or renal is taken from it. Its jejunum and ileum are one tube, and its stomach has a window cut in
  the front wall.
- **Fit:** Z-Anatomy stretched the same BodyParts3D body by 7.57% in height. With that scale and one shift, the duodenum
  (in both) matches within 0.1 mm (median) and the gallbladder within 1.3 mm.
- **Names corrected:** Z-Anatomy's "Sigmoid colon" is the rectum (same mesh as BodyParts3D "Rectum", in front of the
  sacrum), and its "Descending colon" also covers the sigmoid. They are shown as "Rectum" and "Descending and sigmoid
  colon".
- **Missing:** a separate caecum, and the renal veins.

### Abdomen radiographs

Found on Wikimedia Commons at the owner's request and downloaded with the owner's approval. All by Nevit Dilmen,
**CC BY-SA 3.0** / GFDL: credit and share-alike required.

| Case | View | Commons file | Draft labels |
|---|---|---|---|
| `abdomen-xr-plain` | Plain abdomen | [AJX02](https://commons.wikimedia.org/wiki/File:Medical_X-Ray_imaging_AJX02_nevit.jpg) | 13 |
| `abdomen-xr-upright` | Upright abdomen | [AKX02](https://commons.wikimedia.org/wiki/File:Medical_X-Ray_imaging_AKX02_nevit.jpg) | 11 |
| `abdomen-xr-ivp-5min` | Kidney contrast study (IVP), 5 min | [BBD02](https://commons.wikimedia.org/wiki/File:Medical_X-Ray_imaging_BBD02_nevit.jpg) | 14 |
| `abdomen-xr-ivp-15min` | Kidney contrast study (IVP), 15 min | [BBE02](https://commons.wikimedia.org/wiki/File:Medical_X-Ray_imaging_BBE02_nevit.jpg) | 12 |

- **Files:** the originals, unchanged, in `local/imaging/<case>/xray.jpg`. SHA-1 matches the Commons record.
- **Side:** an R marker on every film, and the anatomy agrees. On the two contrast films the lead number marker reads
  back to front.
- **To check:** a small bright spot at the top of the right ureter on the 5 minute film (a stone, or the ureter seen
  end-on?); AJX02 is filed as upright but shows no fluid levels.
- **Labels:** placed by Claude, not checked by a radiologist.

### Abdomen CT and MRI

- **`s1070` → `abdomen-ct-ts-s1070`**: 37-year-old woman, venous-phase contrast, "no_pathology", 1.5 mm. 44 outlines.
- **`s0260` → `abdomen-mri-ts-s0260`**: 46-year-old man, axial contrast T1. 24 outlines.
- **`s0173` → `abdomen-mri-ts-s0173`**: 48-year-old woman, coronal T2. 35 outlines.
- The outlines are TotalSegmentator's own masks, including the kidneys and adrenal glands. They still need review. How
  each case was chosen, and the alternatives, are in `data/imaging/datasets.json`.

## Chest imaging (13 December 2026)

### Chest model

- 252 structures, both sides shown together: 250 from Z-Anatomy and 2 from **BodyParts3D 4.0** (CC BY 4.0): the anterior
  leaflets of the mitral (FJ2420) and tricuspid (FJ2421) valves, placed with the same fit as the abdomen organs.
- **Lung segments:** cut from the lobes along the colours painted on them in Z-Anatomy, so they are surface patches, not
  solid blocks. On the left, segments I+II and VII+VIII are joined.
- **Missing:** phrenic and vagus nerves, thoracic duct, posterior interventricular (posterior descending) artery.
  Innermost intercostal muscles are left out.

### Chest radiographs

Found on Wikimedia Commons at the owner's request and downloaded with the owner's approval.

| Case | View | Commons file | Licence | Draft labels |
|---|---|---|---|---|
| `chest-xr-pa-1` | PA | [Normal posteroanterior (PA) chest radiograph](https://commons.wikimedia.org/wiki/File:Normal_posteroanterior_(PA)_chest_radiograph_(X-ray).jpg) | CC0, Mikael Häggström | 24 |
| `chest-xr-lateral-1` | Lateral, same person | [Normal lateral chest radiograph](https://commons.wikimedia.org/wiki/File:Normal_lateral_chest_radiograph_(X-ray).jpg) | CC0, Mikael Häggström | 17 |
| `chest-xr-pa-2` | PA, second person | [Chest X-ray](https://commons.wikimedia.org/wiki/File:Chest_X-ray.jpg) | **CC BY-SA 4.0**, Ptrump16: credit and share-alike required | 23 |

- **Files:** the originals, unchanged, in `local/imaging/<case>/xray.jpg`. SHA-1 matches the Commons record.
- **Side:** "Dx" and "Sin" markers on the first PA, an "R" marker on the second; the anatomy agrees on both.
- **To check:** which dome of the diaphragm is which on the lateral film.
- **Labels:** placed by Claude, not checked by a radiologist.

### Chest CT and MRI

- **`s0392` → `chest-ct-ts-s0392`**: 21-year-old man, contrast in the heart and arteries, "no_pathology", 1.5 mm, cut to
  the chest. 82 outlines. Monitoring wires lie on the skin.
- **`s0139` → `chest-mri-ts-s0139`**: 49-year-old man, axial T1 gradient echo. 26 outlines.
- **`s0194` → `chest-mri-ts-s0194`**: 41-year-old man, coronal spin echo, 7.7 mm slices. 20 outlines.
- **`s0596` → `chest-mri-ts-s0596`**: 57-year-old woman, sagittal T2, turned about 26 degrees, middle of the chest only.
  18 outlines.
- The MRI dataset does not say whether a study is normal. The outlines are TotalSegmentator's own masks and still need
  review. How each case was chosen is in `data/imaging/datasets.json`.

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

## Heart imaging (15 December 2026)

Both scans are 'ct heart' studies from TotalSegmentator CT v2.0.1, already on disk; nothing new was downloaded. They are two
different patients, resampled to 1.5 mm by the dataset.

| Case | Patient | Scan | Used for |
|---|---|---|---|
| `heart-ct-ts-s0532` | 56 M | plain, 120 kVp | calcium in the left main, LAD, circumflex and right coronary arteries |
| `heart-ct-ts-s0877` | 47 F | contrast, 100 kVp | the course of each artery |

**Artery paths** (`data/imaging/vessels/`): AI drafts, not checked by a radiologist. On s0877 they are lowest-cost paths through
the contrast between hand-placed points. On s0532 they were placed by hand. Both were checked by overlay on the slices.

**Less certain, marked "probable":** the ramus/marginal branch and the posterior descending artery (s0877); the diagonal branch,
and the three places labelled as calcium outside the coronary arteries (s0532): aortic root wall, aortic valve and near the mitral valve.

**Limits:** on s0532 the far circumflex and the last part of the right coronary cannot be followed. s0877 stops just above the left
main origin. Scoring scans use 3 mm slices, so these are for learning the anatomy, not for working out a score.

### Heart MRI (23 December 2026)

| Case | Source | Scan |
| --- | --- | --- |
| `heart-mri-ax-ts-s0434` | TotalSegmentator MRI v3.0.0 | axial, blood bright, 53 F, 1.67 x 1.67 x 12 mm |
| `heart-mri-cor-ts-s0505` | TotalSegmentator MRI v3.0.0 | three planes, vessels bright, 62 F, 1.1 x 1.1 x 1.2 mm |

The 39 adult "mri heart" studies were compared. Not used: s0453 (fluid round the lungs and heart), s0466 (black-blood), s0471 (larger aorta).

## Dental imaging (15 December 2026)

The owner approved these downloads on 15 December 2026. Originals are in `local/sources/dental/` (outside Git). No MRI, by request.

| Case | Source | Licence |
|---|---|---|
| `dental-xr-opg-1` | "Basic panoramic radiograph.jpg", Coronation Dental Specialty Group, Wikimedia Commons | CC BY 3.0 |
| `dental-xr-opg-2` | Panoramic radiography database, Fretes López et al., doi:10.5281/zenodo.4457648, file 379.jpg | CC BY 4.0 |
| `dental-xr-opg-child-1` | Children's Dental Panoramic Radiographs Dataset, Zhang et al., doi:10.6084/m9.figshare.21621705.v1, cate6_0002.png | CC0 |
| `dental-xr-opg-child-2` | "Mixed dentition pan.jpg", Coronation Dental Specialty Group, Wikimedia Commons | CC BY 3.0 |
| `dental-xr-ceph-1`, `dental-xr-ceph-1-landmarks` | Aariz dataset, Khalid et al., doi:10.6084/m9.figshare.27986417.v1 | CC BY 4.0 |
| `dental-ct-sts-019` | STS-3D-Tooth, Wang et al., doi:10.5281/zenodo.10597292, scan ROI_L_019 | CC BY 4.0 |

**How they were chosen:** 12 OPGs and 12 cephs were taken out of the source zips and compared. Four cephs have blurred patient text
along the bottom edge and were ruled out, because the blurring may not hide it fully. For the CT, all 22 tooth masks were compared
and only the image of the scan with both whole arches was downloaded.

Fifteen children's OPGs from the figshare set were compared; the chosen one shows all 20 baby teeth clearly.

**Children's tooth numbers** are AI drafts, not checked by a dentist. Adult teeth that look as if they have not come through are
marked "not through yet". 15 and 25 on the younger child, and the 38 bud on the 9-year-old, are marked "probable". Baby teeth have
no 3D link, because the model has adult teeth only.

**Teeth on the CT:** the dataset's mask has one value for every tooth, although its description suggests numbered teeth.
`split_teeth.py` tightens it and splits it from hand-placed points, numbered by position. Checked by overlay on about 20 slices;
not checked by a dentist.

**Ceph points:** the dataset's senior orthodontists placed them. Points where the junior ones differ by more than 2 mm are marked
"probable" (B point, Menton, Articulare, Porion, upper incisor root tip). Most junior points are identical to the senior ones, so
the two sets are not independent.

**Limits:**
- Left and right: OPG 1 and the 9-year-old's OPG have no marker, and nothing in the CT confirms its header. OPG 2 has R and L markers; the younger
  child's has an L. That child's age is not given (the dataset covers ages 2 to 13).
- OPG 2 has its exam date and exposure settings burnt in; no name is visible.
- The CT is 8 cm wide: teeth 47 and 48 touch the edge, and the lowest root tips and the jaw's lower border are cut off.
- Cone-beam CT values are not true Hounsfield units.
- The CT came from a Hugging Face mirror and was not compared with the Zenodo copy.

### Dental MRI (23 December 2026)

`dental-mri-ax-ts-s0397` (TotalSegmentator MRI v3.0.0): axial, fat bright, 54 M, cropped to the jaws from the neck scan of the same person. Not used: s0116
("mri jaw", mass behind the nose), s0135 (movement), s0129 (possible tongue mass).

## Neck imaging

| Case | Source | Study |
| --- | --- | --- |
| `neck-ct-ts-s1220` | TotalSegmentator CT v2.0.1 (CC BY 4.0) | Contrast CT, 23 M |
| `neck-mri-ts-s0397` | TotalSegmentator MRI v3.0.0 | T1 axial, 54 M |
| `neck-mri-ts-s0451` | TotalSegmentator MRI v3.0.0 | T2 fat-suppressed axial, 59 F |
| `neck-mri-ts-s0209` | TotalSegmentator MRI v3.0.0 | 3D gradient echo, 50 M |

The image files stay in the git-ignored `local/` folder. How each case was chosen, its crop and its open points are in `data/imaging/datasets.json`; the draft labels are in `data/imaging/annotations/`.

X-rays (records in `data/imaging/radiographs.json`):

| Case | Source | Licence |
| --- | --- | --- |
| `neck-xr-lat-1` | CSXA film 0394135, from Zenodo record 23538718 | CC BY 4.0 |
| `neck-xr-lat-2` | CSXA film 1574043, from Zenodo record 23538718 | CC BY 4.0 |
| `neck-xr-ap-1` | Wikimedia Commons, "Cervical Xray Lower AP View.jpg" | CC0 |

Downloaded but not used: ten more CSXA side views (nothing wrong with them; the two above show the airway best) and three more Commons films (side, lower side and open-mouth views, better suited to a cervical spine section).

Left unlabelled for the reviewer: a small very bright spot in or next to the left vocal cord on s1220, and rounded bright areas in the lower right parotid gland on s0451.

## Head imaging

| Case | Source | Study |
| --- | --- | --- |
| `head-ct-ts-s0103` | TotalSegmentator CT v2.0.1 (CC BY 4.0) | Head CT without contrast, 41 M |
| `head-cta-ts-s0289` | TotalSegmentator CT v2.0.1 (CC BY 4.0) | CT angiogram of the head, 55 F |
| `head-mri-ts-s0594` | TotalSegmentator MRI v3.0.0 | 3D T1, 31 M |
| `head-mri-ts-s0054` | TotalSegmentator MRI v3.0.0 | T2 axial, 50 M |
| `head-mri-ts-s0537` | TotalSegmentator MRI v3.0.0 | 3D FLAIR, 43 M |

The image files stay in the git-ignored `local/` folder. How each case was chosen, its crop and its open points are in `data/imaging/datasets.json`; the draft labels are in `data/imaging/annotations/`. The faces were blurred by the dataset.

Left unlabelled for the reviewer, on s0103: the fluid spaces over the right side of the brain look slightly wider than on the left, and the right maxillary sinus is partly filled. Dental metal causes streaks low in the face. Calcified pineal gland and choroid plexus are labelled as common normal findings.

X-rays (records in `data/imaging/radiographs.json`):

| Case | Source | Licence |
| --- | --- | --- |
| `head-xr-lat-1` | Wikimedia Commons, "X-Ray Skull.jpg" (Mnolf; a photograph of a film) | CC BY-SA 3.0 |
| `head-xr-om-1` | Wikimedia Commons, "Paranasal sinuses radiograph occipitomental projection.jpg" (Ptrump16) | CC BY-SA 4.0 |

Downloaded but not used: "Caldwell-view-angled-skull-pa-radiograph.jpg" turned out to be a diagram, not an X-ray. No Towne view was found.

## Petrous temporal bone and IAM imaging

| Case | Source | Study |
| --- | --- | --- |
| `ptb-ct-openear-zeta` | OpenEar library, specimen ZETA (CC BY 4.0) | Cone-beam CT of one donated right temporal bone, with the dataset's own outlines of 12 structures |
| `ptb-mri-ts-s0054` | TotalSegmentator MRI v3.0.0 | The T2 head study also used in Skull and brain, cut to the skull base at the level of both IAMs |

**Citation (required by the CC BY 4.0 licence):** Sieber D, Erfurt P, John S, Ribeiro dos Santos G, Schurzig D, Sørensen MS, Lenarz T. The OpenEar library of 3D models of the human temporal bone based on computed tomography and micro-slicing. *Scientific Data* 6, 180297 (2019), [doi:10.1038/sdata.2018.297](https://doi.org/10.1038/sdata.2018.297). Dataset: [Zenodo record 1473724](https://zenodo.org/records/1473724), doi:10.5281/zenodo.1473724.

Only single files were taken out of `ZETA.zip` (3.87 GB) by HTTP range requests, with the owner's approval (15 December 2026): the 12 structure surfaces and the bone surface (`07_3D_Models`), the segmentation (`06_Segmentation/Segmentation.seg.nrrd`) and the registered cone-beam CT (`05_Registred_Slicer_Volumes/CBCT_Unembedded.nrrd`). They are in the git-ignored `local/sources/openear-zeta/`. `scripts/imaging/openear_to_nifti.py` (config `scripts/imaging/openear-zeta.json`) cuts the CT to the inner and middle ear, turns its axes to match the body (the specimen was scanned at an angle, so the planes are only roughly axial, coronal and sagittal) and puts the dataset's outlines on the CT grid as labels. The outlines were made by the dataset's authors; the label names and text are Rad-Lad's draft.

The MRI is a routine 3 mm brain T2, not a thin-slice IAM study, so the nerves inside the IAM are not seen apart. Its labels are AI drafts marked "probable".

## Paranasal sinus imaging

| Case | Source | Study |
| --- | --- | --- |
| `sinus-ct-ts-s1406` | TotalSegmentator CT v2.0.1 (CC BY 4.0) | Face-bone CT without contrast, 47 M, 1.5 mm grid |
| `sinus-mri-ts-s0594` | TotalSegmentator MRI v3.0.0 | The 3D T1 study also used in Skull and brain, cut to the face |
| `sinus-xr-om-1`, `sinus-xr-lat-1` | Wikimedia Commons (CC BY-SA) | The same two X-rays as `head-xr-om-1` and `head-xr-lat-1`, labelled for the sinuses |

s1406 was the only face-bone CT among the head CTs on disk; all its sinuses are clear. Its left maxillary sinus also gave the shape of the maxillary sinus in the 3D model (see `rl-mesh-maxillary-sinus` in the manifest). Its face was blurred by the dataset. The image files stay in the git-ignored `local/` folder.

## Cranial nerve imaging

| Case | Source | Study |
| --- | --- | --- |
| `cn-ct-ts-s1407` | TotalSegmentator CT v2.0.1 (CC BY 4.0) | Skull base CT without contrast, 30 M, 1.5 mm grid |
| `cn-mri-ax-ts-s0508` | TotalSegmentator MRI v3.0.0 | Axial T2 head study, 3 T, 55 F |
| `cn-mri-cor-ts-s0554` | TotalSegmentator MRI v3.0.0 | Coronal T2 head study through the optic chiasm and orbits, 3 T, 65 M |

On s1407 the right maxillary sinus and part of the nose are filled; the cause is not given. On s0554 there are small bright spots in the white matter; the cause is not given. The front slices of s0554 are left out because the dataset blurred the face there. The image files stay in the git-ignored `local/` folder.

## Pelvis imaging

| Case | Source | Study |
| --- | --- | --- |
| `pelvis-ct-ts-s0204` | TotalSegmentator CT v2.0.1 (CC BY 4.0) | Abdomen-pelvis CT, 36 M, "no pathology", 1.5 mm grid, cut to the pelvis |
| `pelvis-mri-male-sag-ts-s0227` | TotalSegmentator MRI v3.0.0 | Pelvis MRI, sagittal T2, 1.5 T, 74 M |
| `pelvis-mri-male-ax-ts-s0234` | TotalSegmentator MRI v3.0.0 | Pelvis MRI, axial T2, 3 T, 76 M |
| `pelvis-mri-female-sag-ts-s0179` | TotalSegmentator MRI v3.0.0 | Pelvis MRI, sagittal T2, 1.5 T, 71 F |
| `pelvis-ct-female-ts-s0139` | TotalSegmentator CT v2.0.1 (CC BY 4.0) | Abdomen-pelvis CT with contrast, 30 F, "no pathology", 1.5 mm grid, cut to the pelvis |
| `pelvis-mri-female-ax-ts-s0208` | TotalSegmentator MRI v3.0.0 | Pelvis MRI, axial T2, 3 T, 28 F (the same scan as `hip-mri-ts-s0208`) |
| `pelvis-mri-female-cor-ts-s0169` | TotalSegmentator MRI v3.0.0 | Pelvis MRI, coronal T2, 0.55 T, 51 F |
| `pelvis-xr-ap-male-1` | Wikimedia Commons, Nevit Dilmen (CC BY-SA 3.0, attribution required) | The same X-ray as `hip-xr-ap-pelvis-r1`, labelled for the pelvis. Taken to be male from the soft-tissue outline; the source page gives no sex |
| `pelvis-xr-ap-female-1` | Wikimedia Commons, Nevit Dilmen (CC BY-SA 3.0, attribution required) | [Medical X-Ray imaging SAL07 nevit.jpg](https://commons.wikimedia.org/wiki/File:Medical_X-Ray_imaging_SAL07_nevit.jpg). Commons lists it as a female pelvis; the page gives no age or sex |

The image files stay in the git-ignored `local/` folder.

### Male pelvis, coronal MRI (23 December 2026)

`pelvis-mri-male-cor-ts-s0210` (TotalSegmentator MRI v3.0.0): coronal, fat bright, 51 M, whole pelvis and both hips, 0.99 x 0.99 x 6 mm. Not used: s0212 and s0269
(middle of the pelvis only), s0200 (irregular lower rectum and prostate), s0668 (very full bladder).

## Pituitary fossa imaging

| Case | Source | Study |
| --- | --- | --- |
| `pituitary-ct-ts-s0855` | TotalSegmentator CT v2.0.1 | Head CT angiogram, Siemens Somatom Definition Flash, 55 M, resampled to 1.5 mm |
| `pituitary-mri-ts-s0407` | TotalSegmentator MRI v3.0.0 | 3D T1 gradient echo with inversion, 1 mm voxels, 1.5 T Siemens Espree, 32 M |

- Neither scan has masks for the gland, sella or vessels, so every label is hand-placed. On the CT a stray
  "prostate" mask in the head is a segmentation error and is left out (`exclude_labels`).
- The MRI's contrast is not recorded; the bright carotid arteries suggest an injection.
- The dataset's two 'mri hypophyse' studies are of children and were not used.

The image files stay in the git-ignored `local/` folder.

## Jaw joint, orbit, brachial plexus and sacroiliac imaging

| Case | Source | What it is |
|---|---|---|
| `tmj-ct-ts-s1407` | TotalSegmentator CT v2.0.1 (CC BY 4.0) | Skull base CT, 30 M; same scan as `cn-ct-ts-s1407` |
| `tmj-mri-ts-s0601` | TotalSegmentator MRI v3.0.0 | Three-plane head MRI, fat bright, 49 F |
| `tmj-mri-cor-ts-s0388` | TotalSegmentator MRI v3.0.0 | Coronal head MRI, 75 M, cut to the chewing muscles |
| `orbit-ct-ts-s0289` | TotalSegmentator CT v2.0.1 | Head CT angiogram, "no pathology", 55 F |
| `orbit-mri-ax-ts-s0611` | TotalSegmentator MRI v3.0.0 | Head MRI in cross-section, fluid bright, 58 F |
| `orbit-mri-cor-ts-s0388` | TotalSegmentator MRI v3.0.0 | The same scan as the jaw one above, cut to the orbits |
| `plexus-ct-ts-s0326` | TotalSegmentator CT v2.0.1 | Neck CT with the arms down, "no pathology", 56 M |
| `plexus-mri-cor-ts-s0378` | TotalSegmentator MRI v3.0.0 | Coronal neck MRI, nerves and fluid bright, 47 F |
| `plexus-mri-ts-s0460` | TotalSegmentator MRI v3.0.0 | Head and neck MRI, vessels bright, 59 M |
| `sij-ct-ts-s0426` | TotalSegmentator CT v2.0.1 | Pelvis CT, "no pathology", 42 M |
| `sij-mri-ax-ts-s0390` | TotalSegmentator MRI v3.0.0 | Sacroiliac MRI in cross-section, fat bright, 50 F |
| `sij-mri-cor-ts-s0382` | TotalSegmentator MRI v3.0.0 | Sacroiliac MRI, coronal, fluid bright, 31 F |

- **Jaw joint:** the MRI dataset has no adult study made for this joint, so head scans are used. There is no open-mouth scan. s0116 was left out because of a jaw mass.
- **Orbit:** the studies marked "ct orbita" were made for injury, bleeding or inflammation (s1177 has a broken orbital floor), so a head CT is used.
- **Brachial plexus:** the only study marked "mri plexus brachialis" (s0991) is of an 8-year-old, and children are not used. s0371 has masses in both parotid glands.
- **Sacroiliac joints:** s0406 and s0489 show abnormal areas in or behind the sacrum, and s0459 has a dark area in the sacrum.

The image files stay in the git-ignored `local/` folder.

## Lower leg imaging

| Case | Source | What it is |
|---|---|---|
| `lower-leg-ct-ts-s0468` | TotalSegmentator CT v2.0.1 (CC BY 4.0) | Leg CT angiogram, 76 M, cropped to the left leg |
| `lower-leg-mri-ax-ts-s1067` | TotalSegmentator MRI v3.0.0 | Whole-body MRI, fat-suppressed, 61 M, cropped to the right leg |
| `lower-leg-mri-cor-ts-s1230` | TotalSegmentator MRI v3.0.0 | Leg MRI, fat bright, adult (age and sex not recorded), cropped to the right leg; same scan as `thigh-mri-cor-ts-s1230` |

- The right popliteal artery of s0468 does not fill with contrast, so the right leg is left out.

The image files stay in the git-ignored `local/` folder.

## Thigh imaging

| Case | Source | What it is |
|---|---|---|
| `thigh-ct-ts-s1121` | TotalSegmentator CT v2.0.1 (CC BY 4.0) | Leg CT angiogram, 30 F, cropped to the left thigh |
| `thigh-mri-ax-ts-s0990` | TotalSegmentator MRI v3.0.0 | Whole-body MRI, fat-suppressed, 38 F, cropped to the right thigh |
| `thigh-mri-cor-ts-s1230` | TotalSegmentator MRI v3.0.0 | Leg MRI, fat bright, adult (age and sex not recorded), cropped to the right thigh |

- The scans were chosen by the length of femur in the masks (23 December 2026). The right thigh of s1121 is swollen in spite of its "no pathology" label and is left out.

The image files stay in the git-ignored `local/` folder.

## Thoracic spine imaging

| Case | Source | What it is |
|---|---|---|
| `tspine-ct-ts-s1338` | TotalSegmentator CT v2.0.1 (CC BY 4.0) | Spine CT, 82 M, "no pathology", 1.5 mm grid, C6 to L1 |
| `tspine-mri-sag-ts-s0484` | TotalSegmentator MRI v3.0.0 | Thoracic spine MRI, sagittal T2, 3 T, 42 F |
| `tspine-mri-ax-ts-s0125` | TotalSegmentator MRI v3.0.0 | Thoracic spine MRI, axial T2, 1.5 T, 64 F, about T6 to T1 |
| `tspine-mri-cor-ts-s0593` | TotalSegmentator MRI v3.0.0 | Thoracic spine MRI, coronal T2, 45 F, C7 to L1 |
| `tspine-mri-ax-lower-ts-s0586` | TotalSegmentator MRI v3.0.0 | Spine MRI, axial T2, 27 F, L2 to T4 |
| `tspine-xr-lateral-1` | Wikimedia Commons, Mikael Häggström (CC0) | The same X-ray as `chest-xr-lateral-1`, labelled for the spine |

- All 1,296 MRI series were searched by scan header for a full-length axial scan (23 December 2026). s1286 and s0732 are 3D chest scans that show every level, but at about 1 mm detail and with no recorded age, so they were not used.
- Wikimedia Commons was searched for a dedicated thoracic spine X-ray (22 December 2026). Those found show disease, surgery or low detail, or are of the lower back. Nothing was downloaded.

## Cervical spine imaging

| Case | Source | Study |
| --- | --- | --- |
| `cspine-ct-ts-s0263` | TotalSegmentator CT v2.0.1 | Neck CT, Siemens Somatom Definition Flash, 44 M, resampled to 1.5 mm |
| `cspine-mri-ts-s0417` | TotalSegmentator MRI v3.0.0 | Sagittal T2 of the cervical spine, 3 T Siemens Prisma, 24 M |

- The CT was picked for a straight neck (C1 and C7 within about 1 mm from side to side) and full cover from the skull
  base to T1. The MRI has 13 sagittal slices, 3.6 mm apart, and is shown in the sagittal plane only.
- The MRI vertebra and disc masks are single combined masks. The levels were counted down from C2; C1 has no mask.

The image files stay in the git-ignored `local/` folder.

## Wrist and hand imaging

| Case | Source | Study |
| --- | --- | --- |
| `wrist-ct-hv-normal-right-arm` | Harvard Dataverse, doi:[10.7910/DVN/TJTSCM](https://doi.org/10.7910/DVN/TJTSCM) (CC0 1.0) | The same right-arm CT as `fa-ct-hv-normal-right-arm`, framed on the wrist |
| `hand-ct-hv-normal-right-arm` | Harvard Dataverse, as above | The same CT, framed on the hand |
| `wrist-mri-ts-s0461` | TotalSegmentator MRI v3.0.0 | Right wrist, 3D gradient echo with 0.4 mm voxels, 3 T Skyra, 27 F |
| `hand-mri-ts-s0078` | TotalSegmentator MRI v3.0.0 | Right hand, axial T1 spin echo (0.36 mm in plane, 3.3 mm slices), 3 T Skyra, 35 M |
| `hand-xr-pa-l1` | Wikimedia Commons, [X-ray of normal hand by dorsoplantar projection.jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_hand_by_dorsoplantar_projection.jpg), Mikael Häggström (CC0) | Left hand, front view |
| `hand-xr-lat-l1` | Wikimedia Commons, [X-ray of normal hand by lateral projection.jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_hand_by_lateral_projection.jpg), Mikael Häggström (CC0) | Left hand, side view |
| `hand-xr-obl-l1` | Wikimedia Commons, [X-ray of normal hand by oblique projection.jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_hand_by_oblique_projection.jpg), Mikael Häggström (CC0) | Left hand, oblique view |
| `wrist-xr-pa-l1` | Wikimedia Commons, [X-ray of normal wrist by dorsoplantar projection (crop).jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_wrist_by_dorsoplantar_projection_(crop).jpg), Mikael Häggström (CC0) | Left wrist, front view |
| `wrist-xr-lat-l1` | Wikimedia Commons, [X-ray of normal wrist by lateral projection (crop).jpg](https://commons.wikimedia.org/wiki/File:X-ray_of_normal_wrist_by_lateral_projection_(crop).jpg), Mikael Häggström (CC0) | Left wrist, side view |

- The citation, checks and privacy notes for the Harvard CT are under "Forearm imaging" below.
- **Side:** all four are right hands. For the MRIs this was worked out from the anatomy together with the NIfTI
  orientation: with the fingers pointing up the stack and the palm facing the back of the image, the thumb lies on the
  patient's right.
- **X-rays:** all five are the same normal left hand and wrist of a 31-year-old man, taken at Uddevalla Hospital
  (29 October 2017), according to the Commons description. They were downloaded on 17 December 2026 and checked against
  the SHA-1 that Commons gives; the local copies are the original files. CC0, so attribution is not required, but each
  record gives a suggested credit.
- Neither MRI has masks, so every label is hand-placed. On the wrist MRI the carpal bones were told apart by their
  outlines of bright cartilage on the coronal slices.

The image files stay in the git-ignored `local/` folder.

## Forearm imaging

| Case | Source | Study |
| --- | --- | --- |
| `fa-ct-hv-normal-right-arm` | Harvard Dataverse, doi:[10.7910/DVN/TJTSCM](https://doi.org/10.7910/DVN/TJTSCM) (CC0 1.0) | CT of the uninjured right arm of a 26-year-old woman, scanned to design a prosthesis for her other arm. Series 3: 1 mm slices every 0.7 mm, 0.47 mm pixels, kernel B60s, 130 kV |
| `fa-mri-ts-s0140` | TotalSegmentator MRI v3.0.0 | Right forearm, 1.5 T Skyra, 46 M, arm above the head |
| `fa-xr-r1` | Wikimedia Commons, [Medical X-Ray imaging PTT06 nevit.jpg](https://commons.wikimedia.org/wiki/File:Medical_X-Ray_imaging_PTT06_nevit.jpg), Nevit Dilmen (CC BY-SA 3.0) | AP and lateral views of a right forearm on one film |

- **Forearm CT source and citation:** Cabibihan J-J. *CT Data for Upper Limb Prostheses and Lifelike Robotic Arms* [Data set].
  Harvard Dataverse; 2018. doi:[10.7910/DVN/TJTSCM](https://doi.org/10.7910/DVN/TJTSCM). Paper: Cabibihan J-J, Abubasha MK, Thakor N.
  A Method for 3D Printing Patient-Specific Prosthetic Arms with High Accuracy Shape and Size. *IEEE Access* 6:25029-25039 (2018).
  CC0 needs no attribution; it is cited as good practice. Manifest asset `p2-harvard-dataverse-tjtscm-arm-ct`.
- **Checks:** the project owner's zip matches the MD5 published on Dataverse. Series 3 was converted with
  `scripts/imaging/dicom_to_nifti.py` into `local/sources/harvard-tjtscm/normal-right-arm/ct.nii`. The source folder name holds a
  date, so it is not used.
- **Side:** right. The dataset says so, and the anatomy agrees. The patient-name field in the DICOM headers says "Normal Left Arm";
  this is taken to be a slip.
- **Privacy:** the DICOM headers keep a birth date, the hospital and the radiographer's name. None of this is copied into the
  project; the NIfTI file holds no header text. A privacy sign-off is still needed before any publication.

The image files stay in the git-ignored `local/` folder.

## Humerus and upper arm imaging

| Case | Source | Study |
| --- | --- | --- |
| `ua-ct-ts-s1045` | TotalSegmentator CT v2.0.1 (CC BY 4.0) | Whole-body trauma CT with contrast, 62 M, "no pathology", 1.5 mm grid, cut to the left arm |
| `ua-mri-ts-s0072` | TotalSegmentator MRI v3.0.0 | Left upper arm study, 1.5 T, 46 M |
| `ua-mri-ax-ts-s1107` | TotalSegmentator MRI v3.0.0 | Whole-body study, 1.5 T, 67 M, cut to the right arm |
| `ua-xr-upper-r1` | Wikimedia Commons (CC0) | The same X-ray as `shoulder-xr-grashey-r1`, labelled for the humerus |
| `ua-xr-lower-ap-l1`, `ua-xr-lower-lat-l1` | Wikimedia Commons (CC0) | The same X-rays as `elbow-xr-ap-l1` and `elbow-xr-lateral-l1`, labelled for the humerus |

The image files stay in the git-ignored `local/` folder.
