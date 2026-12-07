# Phase 2 source inventory

Records of the imaging and segmentation sources Rad-Lad holds locally (spec 5.1, 8.1).
**The original files are not in this repository.** They stay on the owner's external drive and are
listed in `.gitignore`. This folder holds only metadata and checksums.

| File | What it is |
|---|---|
| `totalsegmentator-ct-v2.0.1-cases.csv` | One row per CT case: meta.csv fields, SHA-256 of `ct.nii.gz`, mask count and a mask-set SHA-256 |
| `totalsegmentator-mri-v3.0.0-cases.csv` | The same for each MRI case (`mri.nii.gz`), including the `source` column (`usb` / `idc`) |
| `local-dicom-conversion-ct-v2.0.1-cases.csv` | Local DICOM conversion of CT v2.0.1 cases (Rad-Lad derivative, partial) |
| `archives.json` | Size, MD5 and SHA-256 of each downloaded archive, with the publisher's MD5 for comparison |

The registered asset records (licence, permissions, status) are in `data/asset-manifest.json`
(`p2-*` entries). This README describes the local copies and how the checksums were made.

## Local holdings (external drive `D:\Prometheus\Segmenters`)

| Folder | Contents | Source | Licence (as published) |
|---|---|---|---|
| `Patient 1/Totalsegmentator_dataset_v201.zip` + extracted folder | 1228 CT volumes (`ct.nii.gz`) with 117 binary masks each, `meta.csv` | TotalSegmentator CT dataset v2.0.1, Zenodo, DOI [10.5281/zenodo.10047292](https://doi.org/10.5281/zenodo.10047292) (concept DOI 10.5281/zenodo.6802613), published 2023-10-27, J. Wasserthal, University Hospital Basel | CC BY 4.0 (record-level) |
| `Patient 1/DICOM` | DICOM series converted locally from part of CT v2.0.1: `01_CT` (HU) and `02_Labels` (single label map, values in `labels.csv`), `subject.json` per case | Rad-Lad local derivative of the record above | Inherits CC BY 4.0 obligations; Rad-Lad changes must be stated |
| `Patient 2/TotalsegmentatorMRI_dataset_v300.zip` + extracted folder | 1296 MRI volumes (`mri.nii.gz`) with 50 masks each, `meta.csv` | TotalSegmentator MRI dataset v3.0.0, Zenodo, DOI [10.5281/zenodo.22688334](https://doi.org/10.5281/zenodo.22688334) (concept DOI 10.5281/zenodo.11367004), published 2026-09-10, J. Wasserthal and T. Akinci D'Antonoli, University Hospital Basel | CC BY 4.0 (record-level); see IDC caveat |
| `Patient 3/Models-of-human-anatomy-master.zip` + extracted folder | Z-Anatomy repository snapshot (not imaging): `Z-Anatomy.zip`, `Z-Biomechanics.7z`, `TA2.csv`, `License.txt` … | GitHub Z-Anatomy/Models-of-human-anatomy, commit `4b9e36c7` (the Phase 1 source) | CC BY-SA 4.0 with exceptions (see Phase 1 records) |

The folder names "Patient 1/2/3" are the owner's storage labels, not patient identities.

## Findings that affect approval

1. **Release check.** Both TotalSegmentator archives match the Zenodo file size, and their MD5 matches the
   value Zenodo publishes (see `archives.json`). They are the published releases, unaltered.
2. **CT is v2.0.1, not v3.** The spec's register lists CT v3.0.0 (Zenodo 22688904, 1939 cases). The
   local CT download is the earlier v2.0.1 release (1228 cases). Both are CC BY 4.0 at record level.
3. **MRI v3.0.0 mixes two sources.** `meta.csv` `source` = `usb` (915 cases, University Hospital Basel)
   or `idc` (381 cases, NCI Imaging Data Commons). The Zenodo record gives one CC BY 4.0 licence but
   names no IDC collection, and IDC collections carry their own terms (some are non-commercial).
   **Treat `idc` cases as Unverified; use `usb` cases first.**
4. **Licence covers copyright only.** The records are from clinical routine. De-identification, consent and data-use
   terms still need an independent check (spec 8.3). A pathology label is present for many CT cases
   (`pathology` column). Choose `no_pathology` cases for normal anatomy.
5. **Masks are model-assisted.** TotalSegmentator labels are not verified anatomy. Rad-Lad must review any overlay
   before publication (spec 8.3, 5.3 level 2).
6. **The local DICOM conversion is partial.** It covers 305 of 1228 CT cases (all 305 complete) plus one empty
   leftover `s0371.tmp` folder. The headers use pseudonyms (`TS^S0000`), blank dates and DerivationDescription
   noting the source, but they carry age, sex and pathology from `meta.csv`. The converter script
   is not in this repository: record it before using the conversion.
7. **Patient 3 is not imaging.** It is the Z-Anatomy snapshot already registered in Phase 1. Its
   `License.txt` matches `licenses/z-anatomy/License.txt` (only line endings differ). `Z-Biomechanics.7z`
   is new and has not been inspected.

## Reproducing the checksums

```
python -I scripts/imaging/hash_sources.py "D:/Prometheus/Segmenters" "<local folder outside repo>/checksums"
python -I scripts/imaging/summarise_sources.py "D:/Prometheus/Segmenters" "<local folder>/checksums" .
```

`hash_sources.py` only reads the drive. It writes `archives.json` and one `files__*.csv` per folder,
with a SHA-256 for every file, to a folder outside the repository. `summarise_sources.py` reduces
these to the per-case CSVs here. A case's mask-set SHA-256 is the SHA-256 of its sorted lines
`"<file name> <sha256>\n"`. The full per-file lists are kept with the local copy, not in Git.
