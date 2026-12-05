# Phase 2 implementation report — step 1: source inventory (5 December 2026)

Spec 5.1: "Record the exact downloaded release, original URL/DOI, checksum, licence and terms;
keep archives local and quarantined until reviewed. Inspect whether the files are image datasets,
segmentation masks, model weights or software."

## Done

- Located the Phase 2 downloads on the owner's external drive (`D:\Prometheus\Segmenters`, folders
  "Patient 1–3"), which Phase 1 could not reach.
- Identified each release against its Zenodo record and checked the archive MD5 against the
  publisher's value. Both match.
- Computed SHA-256 for every archive and every extracted file. Committed per-case summaries;
  the full per-file lists stay with the local copy.
- Replaced the single placeholder manifest entry with three records: CT v2.0.1, MRI v3.0.0, and the
  local DICOM conversion. All are `phase-2-quarantine`, `distributed: false`, `not-publishable`.
- Added `.gitignore` guards (`*.zip`, `*.7z`, `*.nii(.gz)`, `*.dcm`, `*.mha`, `*.nrrd`,
  `Totalsegmentator*/`) so originals cannot be committed by accident.

| Asset | Release / DOI | What it is | Licence | Status |
|---|---|---|---|---|
| `p2-totalsegmentator-ct-v2.0.1` | v2.0.1, 10.5281/zenodo.10047292 | 1228 CT + 117 masks each (NIfTI) | CC BY 4.0 | Under review |
| `p2-totalsegmentator-mri-v3.0.0` | v3.0.0, 10.5281/zenodo.22688334 | 1296 MRI + 50 masks each (NIfTI) | CC BY 4.0 at record level; 381 IDC-sourced cases unverified | Under review |
| `p2-local-dicom-ct-v2.0.1` | local, 2026-12-05 | DICOM conversion of 305 CT cases + label maps | inherits CC BY 4.0 | Unverified |
| `src-zanatomy-template` (existing) | commit 4b9e36c7 | Z-Anatomy repo zip ("Patient 3"); `Z-Anatomy.zip` inside it matches the Phase 1 checksum | CC BY-SA 4.0 with exceptions | Under review |

None of the downloads contain model weights or software. They are image datasets with segmentation masks.

Details, the checksum method and open findings: [`provenance/sources/README.md`](../provenance/sources/README.md).

## Open issues before any case is used

1. A named reviewer must approve the manifest records.
2. **IDC cases in MRI v3.0.0.** Trace each `idc` case to its IDC collection and licence, or exclude it.
3. **Privacy (spec 8.3).** The data comes from clinical routine. Check de-identification, facial identifiability
   for head/neck cases, and data-use terms. Copyright permission does not settle this.
4. **CT release.** The spec lists CT v3.0.0 (Zenodo 22688904, 1939 cases), but v2.0.1 is held locally.
   Decide whether v2.0.1 is enough or v3.0.0 should be downloaded.
5. **Local DICOM conversion.** It is partial and its converter script is not in the repository. Its headers carry
   age, sex and pathology. Record the script, finish the run or remove the empty `s0371.tmp` folder, and
   check orientation and label alignment against the NIfTI originals.
6. **Masks are model-assisted.** Every overlay needs anatomical review before publication.
7. `Z-Biomechanics.7z` in the Z-Anatomy snapshot has not been inspected.
8. TotalSegmentator does not cover the wrist and hand. The spec's first Phase 2 region relies on the KU Leuven wrist CT
   (doi:10.48804/DWF4RG), which is not held locally yet.

## Step 2: shoulder case (first region, chosen by Rad-Lad)

- Reviewed 177 `no_pathology` CT cases that cover the shoulder (`scripts/imaging/review_shoulder_cases.py`).
  8 passed every check.
- Selected **s0197** as draft case `shoulder-ct-ts-s0197` in `data/imaging/datasets.json`:
  - complete shoulder girdle on both sides
  - laterality and situs checks pass
  - masks on the CT grid
  - no face in the field of view
  - limitations: arms raised, proximal humerus only, 1.5 mm voxels
- Added a label map for 21 TotalSegmentator labels: shoulder bones, ribs 1–3, sternum, costal
  cartilages, subclavian and brachiocephalic vessels, and upper lung lobes. Each maps to a proposed
  Rad-Lad concept ID and side, with its TA2 code.
- Rationale and method: [`provenance/imaging/README.md`](../provenance/imaging/README.md).

## Next steps

1. Review and approve or restrict the three source records and the s0197 case.
2. Install Node.js, then run `npm run validate`, `npm test` and `npm run gate`.
3. Extract the Z-Anatomy shoulder region (Blender config like `scripts/blender/configs/wrist.json`)
   so the proposed shoulder concepts exist. Then set them to `active` in the label map.
4. Export s0197 to a web format outside Git. Start the Cornerstone3D viewer under `src/imaging/` with CT
   window/level, slice scrolling and a mask overlay linked to concept IDs.
