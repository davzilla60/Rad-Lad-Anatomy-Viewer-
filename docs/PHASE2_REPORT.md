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

## Step 3: shoulder model from Z-Anatomy (6 December 2026)

- Extracted `assets/models/regions/shoulder-right.glb` with Blender 5.3 from the untouched
  `Startup.blend` (SHA-256 `9f08a17e…`, the same file Phase 1 used). Config:
  `scripts/blender/configs/shoulder.json`; sidecar: `provenance/derived/shoulder-right.json`.
- Result: 191 structures, 394,268 triangles, 8.0 MB. It covers:
  - bones: humerus, scapula, clavicle, ribs 1–7, sternum
  - joints: glenohumeral, acromioclavicular and sternoclavicular ligaments and capsules, glenoid labrum
  - muscles: rotator cuff, deltoid, pectorals, trapezius, latissimus dorsi, serratus anterior, scalenes, arm muscles
  - vessels and nerves: subclavian, axillary and thoracic vessels; brachial plexus
  - other: superior lobe of right lung, skin regions
- Two optional rules were added to `extract_region.py`. Neither applies to the wrist, whose rerun gives the same
  175 structures and triangle count. The GLB bytes are not identical between runs because Blender's export is not
  byte-reproducible.
  - `center_min`/`center_max`: an object's centre must lie in the shoulder zone. This stops long trunk structures
    that only clip the box, such as the abdominal wall or lumbar muscles.
  - `include_name_regex`: takes named midline or side-named objects such as "Body of sternum" and
    "Right subclavian artery".
- Intercostal muscles, intertransverse ligaments and larynx/pharynx structures are excluded. Without these
  exclusions the model was 17 MB.
- Registered as `rl-model-shoulder-right` in the asset manifest: Under review, preview-only.
- The CT label map now lists, for each TotalSegmentator mask, the Z-Anatomy objects it corresponds to, with
  their concept ID and TA2 ID. Z-Anatomy's names changed several IDs:
  - The sternum is split into manubrium, body and xiphoid process.
  - Costal cartilages are separate objects for each rib.
  - The subclavian arteries and brachiocephalic veins are named by side, so `subclavian-artery` became
    `right-subclavian-artery` / `left-subclavian-artery`.
  - 16 of the 21 labels have every concept in the model and 2 have some. The 3 left-only structures (left subclavian
    artery, left brachiocephalic vein, superior lobe of left lung) have none.
## Step 4: shoulder records and checks (6 December 2026)

- Ran `npm run data:generate` and `map-ta2.mjs`, creating 191 shoulder concepts and instances. The total is now
  366 of each; 357 have a TA2 ID. All are `unreviewed`. None of the 175 wrist records changed.
- The shoulder region has a viewer block (`rl-model-shoulder-right`, right side, focus on humerus, scapula and
  clavicle) but stays `planned`, so the app does not open it yet.
- Every target concept in the CT label map that is in the model now has a record, and its TA2 ID matches.
- Generator fix: Z-Anatomy's "8: Visceral systems" / "Respiratory system" now classifies as kind `organ`, system
  `respiratory`. It previously fell through to system `other`, which the validator rejects. A unit test covers it.
- Windows fixes. The Phase 1 scripts were written on Linux.
  - They built the repo path with `URL.pathname`, which gives `C:\C:\...` on Windows. They now use `fileURLToPath`.
  - The release gate and generator compared their own address against `` `file://${argv[1]}` ``, which never matches
    on Windows, so the gate ran nothing. They now use `pathToFileURL`.
- Results: `validate` passes; `npm test` passes 18/18; `build:preview` builds; the strict gate fails with
  15 blockers as intended (nothing is approved), including the two new ones for `rl-model-shoulder-right`.
- **Type check not run.** The local antivirus (Avast WebShield) blocked `typescript-7.0.2.tgz` from
  registry.npmjs.org as malicious content. It was not bypassed. The other packages were installed from the
  lockfile's pinned versions and hashes without TypeScript. Nothing else depends on it, and vitest does not need it.
  `npm ci` and `npm run typecheck` will fail on this machine until that is resolved.

## Step 5: CT viewer, first version (6 December 2026)

- `scripts/imaging/export_case.py` copies s0197's CT, checked against the registered SHA-256, and builds one uint8
  label volume from the 21 mapped masks. 584 voxels lie where masks overlap; the later label wins and the count is
  recorded. The script also writes `case.json` (label table with colours). Output goes to `local/imaging/`, which
  is git-ignored.
- `imaging.html` and `src/imaging/` (see [`src/imaging/README.md`](../src/imaging/README.md)): a Cornerstone3D 5.28
  viewer with:
  - axial, coronal and sagittal planes
  - bone, soft-tissue, mediastinum and lung windows, plus drag window/level
  - wheel and slider slice scrolling, pan and zoom
  - label overlay with fill opacity, outline and per-structure visibility
  - hover readout of structure, HU and voxel
  - "go to structure"
  - orientation letters computed from the camera
  - URL state (`dataset`, `plane`, `slice`)
- Checked in the browser:
  - CT and overlay load and line up with the bone edges.
  - The patient's right shows on the screen's left (radiological convention) on axial and coronal views.
  - Hovering over the right humeral head reports "Humerus (right)".
  - The right/left upper lobes are coloured on the correct sides.
- The dev server only serves the case at `/local-imaging/`. `imaging.html` is not a build input: the preview build
  output is byte-identical to before.
- Cornerstone3D is recorded as `lib-cornerstone3d`: dev-only, not distributed, Under review. npm audit reports
  2 moderate findings with no fix available; they are noted in the record.
- Two problems fixed along the way:
  - vtk.js loads `xmlbuilder2`, which needs Node's `events`. It is aliased to a small browser shim.
  - Cornerstone does not draw a separately loaded label volume, so the labels are copied into a labelmap derived
    from the CT.

## Step 6: CT and 3D atlas linked (6 December 2026)

- **CT → 3D:** every label with a matching atlas structure has a "3D ↗" link. It opens the shoulder viewer with
  that structure selected. Labels that cover several structures (sternum) open the first and list the others in
  the tooltip. Left-side labels open the right-side model, and the app says so.
- **3D → CT:** the 3D info panel shows "On a real scan → Show on CT ↗" for structures in a CT label map. The CT page
  opens at that structure's centre, prefers the same side, and highlights the row. The link appears on the dev
  server only (`import.meta.env.DEV`), the only place the CT page exists; builds drop the code.
- **Shoulder in previews:** new optional region field `preview_status: "available"`. Development and preview builds
  open the shoulder; release builds use `status` ("planned"). A unit test covers both.
- **Deep links show their structure:** a link to a structure now switches on that structure's layer if the region's
  default layers hide it. Before, the right subclavian artery was selected but invisible because the shoulder opens
  on bones only. This applies to the wrist as well.
- **Windows fix in `stage.mjs`:** the filter meant to keep `data/schemas` out of `public/` only matched `/`, so on
  Windows the schemas were copied into builds.
- Both directions were checked in the browser. 20/20 tests pass and `validate` passes.
- Wording on both sides says the atlas is a generic body matched by structure name, not by position (spec 5.3).

## Step 7: three-plane view with crosshair (6 December 2026)

- The CT page now opens with three linked planes: a large axial view, with coronal and sagittal stacked beside it.
  "Single plane" shows one plane full size, as before. The layout is kept in the URL (`layout=three|single`).
- A crosshair links the planes. Clicking or dragging in one plane moves the other two to that point. Each line has its
  plane's colour, which is also shown beside the pane name.
- The left button can be switched between crosshair and window/level. Window/level applies to all three planes.
- "Go to structure", and arriving from the 3D atlas, move all three planes through the structure's centre, with the
  crosshair on it. The images are not panned.
- The slider, arrow keys, URL and orientation letters follow the active plane, which is the last one clicked or
  scrolled.
- Rotation into oblique planes and slab thickness are off, so the views stay axial, coronal and sagittal for
  teaching. A small subclass of Cornerstone's crosshair works around two problems:
  - Its click-to-jump only works when rotation is on, so it did nothing. A click now moves the crosshair centre
    directly.
  - Any camera reset reset all three views, and every canvas resize causes one. "Go to structure" was undone straight
    away, and resizing the window lost the position.
- Checked in the browser:
  - opening from the 3D atlas with the right humerus selected
  - clicking the left upper lobe in the coronal view
  - single and three-plane layouts
  - shared window/level
  - window resize
- 20/20 tests and `validate` pass. The preview build still contains no imaging page or Cornerstone code.

## Step 8: cine playback (6 December 2026)

- A Cine section plays the active plane through its slices:
  - play/pause button, or the Space key
  - speed from 2 to 30 slices per second (default 10)
  - back and forth, or loop to the start
- In the three-plane layout the crosshair lines in the other planes move with it.
- Playback stops when the slider or arrow keys are used, or when the tab is hidden.
- Checked in the browser: 10 slices per second advanced 20 slices in 2 seconds; at the last slice it reversed;
  pause and Space work.

## Step 9: annotation editor, first version (6 December 2026)

Spec 5.4 asks for a private editor for "selecting structures, placing/editing landmarks and outlines, assigning
slices, importing masks and saving reviewed annotations". This step covers everything except mask import and review,
which comes next.

- **Panel on the CT page** (development only):
  - "Your name", a structure picker (all 366 concepts, plus a side), and the list of the case's annotations
  - review status, Go to and Delete for each annotation
  - Save
  - Clicking a label name, or arriving from the 3D atlas, picks that structure.
- **Drawing.** The left button can now also be Landmark, Arrow or Outline, on any of the three planes. These tools
  stay disabled until a structure is chosen. Annotations are labelled with the structure name, show only on the slice
  they were drawn on, and can be dragged to edit.
- **Format.** `src/imaging/annotation-format.ts` and `data/schemas/imaging-annotations.schema.json`. Each
  annotation stores:
  - case, series, concept, side and kind
  - plane and slice
  - camera direction
  - points in patient space (LPS mm) and as CT voxel indices
  - review status, author, reviewer, dates and notes

  No screen coordinates and no image data are stored.
- **Saving.** A dev-server-only endpoint writes `data/imaging/annotations/<case>.json`. It accepts requests only
  from this server's own pages and only files that pass the format check, and it writes atomically.
  `npm run validate` checks the files and their case and concept references. Builds leave them out.
- **Review rule.** Annotations start as drafts. "Approved" and "rejected" need a reviewer name and record it with the
  date. The editor, the schema and a unit test all enforce this.
- **Checked in the browser:**
  - Drew a landmark (axial), an arrow (coronal) and an outline (sagittal) on the right humerus; the recorded slices
    match the viewer.
  - Approving without a name was refused; with a name it was recorded.
  - Saved, reloaded: all three came back in the same places, with no false "unsaved changes".
  - Annotations hide on other slices. "Go to" returns to the annotation.
  - The test file was then deleted, so the repository has no annotations yet.
- 24/24 tests (4 new) and `validate` pass. The preview build contains no editor code and no annotation files.
- **Limits:**
  - Approval is by typed name only; there is no login on the dev page.
  - Outlines are freehand, smoothed after drawing.
  - Only the CT series can be annotated.

## Step 10: mask review (6 December 2026)

Spec 8.3 says AI segmentation must not be treated as verified. The editor can now record a decision for each
TotalSegmentator mask.

- **Mask review panel** on the CT page (development only):
  - step through the 21 labels, or jump to the next one without a decision
  - show only the current mask, and go to its first, centre and last slice in any plane
  - decide: not reviewed, in review, accepted, needs correction or rejected
  - tick issues (boundary, misses part, includes too much, leaks into a neighbour, missing slices, wrong side, wrong
    structure, artefact) and write notes
- **Rules.** Accepted, needs correction and rejected need a reviewer name and record it with the date. Needs
  correction and rejected need an issue or a note. Accepted cannot list issues. The panel, the schema and unit tests
  all enforce these.
- **Tied to the masks.** Each decision stores the checksum of the labels file. A re-export with different masks shows
  earlier decisions as out of date, so they never carry over silently.
- **Saving.** `data/imaging/mask-reviews/<case>.json`, through the same dev-server-only endpoint as annotations (now
  one plugin for both). `npm run validate` checks the files. Builds leave them out.
- **Fixed on the way:** the viewer's slice-from-position calculation had the wrong sign for points away from the
  current slice. Annotations were unaffected (they lie on the current slice), but slice ranges were mirrored.
- **Checked in the browser:**
  - The right humerus covers axial slices 15–41, coronal 30–64 and sagittal 27–57. These stay the same from any
    starting position and match the slider after First and Last slice.
  - Accepting without a name, rejecting without a reason, accepting with an issue, and removing the last reason from
    a flagged mask were all refused with a message.
  - Saved, reloaded: decisions, issues, notes and reviewer came back. A record with a different checksum showed as out
    of date and was left out of the counts.
  - Clicking a label name selects that mask.
  - The test file was then deleted, so the repository has no mask reviews yet.
- 28/28 tests (4 new) and `validate` pass.
- **Limits:**
  - The panel records what is wrong but cannot repaint a mask; corrections need a segmentation tool (for example 3D
    Slicer) and a re-export, which then shows earlier decisions as out of date.
  - Approval is by typed name only.

## Step 11: learner view and atlas links (6 December 2026)

Step 4 of the annotation editor, for spec 5.3 levels 1 and 2. What learners see is now separate from the editor and
limited to what a named reviewer approved.

- **Learner view** of the CT page (`&learner=1`):
  - shows only approved annotations and masks accepted on the current labels file
  - read-only: no drawing tools, and markers cannot be moved or deleted
  - a "Reviewed on this scan" list with reviewer and date, Go to, and a link to the same structure in the 3D atlas
  - clicking a marker on the image highlights it in the list
- **3D atlas → CT.** For a selected structure, "On a real scan" now says what is reviewed ("1 approved annotation,
  mask accepted"). "Show on CT" opens the learner view at that structure, same side first. When nothing is reviewed
  it says "Not reviewed on CT yet" and offers only the editor.
- **Rules** in `src/imaging/reviewed.ts`, shared by both pages, with 3 new unit tests. An approval without a reviewer
  name, or a mask decision made on a different labels file, does not count.
- **Still development only.** The case is a draft and its images are not cleared for publication, so the learner
  view is a preview. The production bundle is byte-identical to before.
- **Checked in the browser** with temporary test approvals (one approved landmark and an accepted right humerus mask;
  two draft annotations and a flagged scapula mask):
  - The atlas showed "1 approved annotation, mask accepted" for the humerus and "Not reviewed on CT yet" for the
    scapula.
  - The learner view opened at the landmark's slice. It showed only the landmark and the humerus mask; the drafts and
    the scapula were hidden.
  - Dragging the landmark did not move it.
  - The editor was unchanged and its preview link carried the current position.
  - The test files were then deleted.
- 31/31 tests and `validate` pass.
- **Not done:** publishing. Showing a reviewed case on the public site needs the case itself approved (rights and
  privacy), and a release step that copies only approved items and the needed images into the build.

## Step 12: shoulder MRI cases (7 December 2026)

- **Search.** Checked the 915 `usb` cases of TotalSegmentator MRI v3.0.0 (read-only;
  `scripts/imaging/review_shoulder_mri_cases.py`, metrics in `provenance/imaging/shoulder-mri-case-review.csv`).
  22 are dedicated shoulder or upper-limb studies of good quality. The body MRIs that include both shoulders are too
  coarse to teach from.
- **Selected `s0205`** as draft case `shoulder-mri-ts-s0205`: a right shoulder, axial proton-density, 3 T, 0.44 mm in
  plane. Registered with the new dataset `totalsegmentator-mri-v3.0.0`, whose label map has the six shoulder bones
  with the same concept targets as the CT, so CT, MRI and the 3D atlas share concept ids. Image checksum matches
  the inventory.
- **Export.** `export_case.py` now handles any image series (`ct.nii.gz` or `mri.nii.gz`), skips labels whose mask is
  empty on the case, and writes the modality and a starting window into `case.json`. The CT case was re-exported in
  the new format: its labels file is byte-identical (SHA-256 `7f9832c7…`), so mask reviews made on it stay valid.
- **Viewer.**
  - Planes can lie on the voxel grid (`gridAligned`), so the tilted axial MRI is shown as acquired.
  - MRI opens in a single plane, with windows based on its signal range and "signal" in the readout.
  - Annotations record the series id (`mri`). In the 3D atlas, "On a real scan" lists the CT and the MRI, with
    "Show on MRI".
- **Bug found and worked around.** Cornerstone's NIfTI loader scales the slice step per axis with the in-plane
  spacing. On the CT (cubic voxels) this has no effect; on the MRI it put slices 2.26 mm apart instead of 2.6, and a
  test landmark landed 9 mm from where the NIfTI affine puts its voxel. `fixNiftiSlicePositions()` corrects the slice
  positions after loading.
- **Checked in the browser** (test files deleted afterwards):
  - The MRI and its masks line up; the patient's right is on the viewer's left.
  - Slice ranges of all three masks match the label file (humerus 13–32, scapula 7–32, clavicle 1–7 of 32).
  - A landmark saved on the clavicle lies on the clavicle mask. Its patient-space point equals the affine applied to
    its voxel index (to 0.01 mm), and it reloads at the same place.
  - The CT case is unchanged: right humerus ranges are still axial 15–41, coronal 30–64, sagittal 27–57.
- The atlas bundle changes only by the modality field in its case list; no MRI or imaging code is in the build.
- 31/31 tests and `validate` pass. The new viewer code is not unit-tested: it needs WebGL and Cornerstone, so it was
  checked in the browser.
- **Coronal and sagittal MRI added** (same day), so each standard plane has an MRI:
  - `shoulder-mri-ts-s0145`: right shoulder, oblique sagittal T2.
  - `shoulder-mri-ts-s0119`: oblique coronal T2 with fat suppression. It is a **left** shoulder: the only right-sided
    coronal study was unusable.
  - Each case opens in the plane it was acquired in (`acquisition_plane` in the series record).
  - The case information panel links to the other scans of the region, keeping the structure.
- **Two more viewer fixes found with these scans:**
  - At 45° (s0119) choosing a voxel axis per plane gave the coronal and sagittal planes the same axis. The axes are now
    assigned to the three planes together, with the thick-slice axis kept for the acquisition plane.
  - A second loader bug: `pixelSpacing` is written in the wrong order, which only matters when the in-plane spacings
    differ (s0145: 3.6 × 0.5 mm, shown as a sliver). `fixNiftiSlicePositions()` now corrects it too.
- **Checked on all three MRI cases:**
  - Each opens in its acquired plane with the masks in place.
  - The mask slice ranges match the label files.
  - A landmark lies on the right mask, its patient-space point equals the NIfTI affine applied to its voxel index (to
    0.01 mm), and it reloads at the same place.
  - The CT and s0205 ranges are unchanged.
  - Test files were deleted.
- **Not done:**
  - CT and MRI side by side.
  - Hand annotations of soft tissue (rotator cuff, labrum).
  - A named reviewer for the three MRI cases. Their pathology is unknown.

## Step 13: viewing-mode switch (7 December 2026)

- **Done:** one switch for 3D Anatomy, CT Anatomy and MRI Anatomy in the top bar of both pages. Each tile has an icon and
  a label, is fully clickable, and shows the active mode. Switching keeps the region, and the structure and side where
  supported. Details in `src/imaging/README.md`.
- **Checked:**
  - Links follow the selection on the atlas and on the CT and MRI pages (a left humerus opens the left coronal MRI).
  - Unavailable modes are greyed out with a reason (home page, wrist).
  - Keyboard navigation with a visible focus ring.
  - Layout at 1600 px, 1400 px, tablet (768 px) and mobile (375 px).
  - 31/31 tests, validation and the preview build pass. The preview bundle has no switch code.
- **Not done:** the switch is not in production builds, because CT and MRI are still draft cases.

## Step 14: shoulder X-rays with bone labels (7 December 2026)

- **Done:**
  - X-ray view (`xray.html`) with four shoulder radiographs supplied by Rad-Lad: scapular Y, Grashey, axillary,
    and AP with upper chest.
  - 35 bone labels, with Names, Test me and Off modes, pan and zoom, and image adjustments. Labels link to the 3D
    atlas.
  - The viewing-mode switch now has an X-ray tile and icon (3D, X-ray, CT, MRI).
  - Records in `data/imaging/radiographs.json`, checked by `npm run validate`. Details in `src/imaging/README.md`.
- **Found on review:**
  - The first image is a scapular Y view, not an AP.
  - Two images are colour-tinted and look like stock photographs.
  - The axillary image has no side marker.
- **Checked:**
  - Label points drawn on every image.
  - Desktop (1600 and 1500 px), 1024 px and phone (375 px) layouts.
  - Test mode and reveal.
  - Switch links in both directions (humerus and scapula, right side).
  - 31/31 tests, validation and the preview build pass. Images are git-ignored and not in the build.
- **Open:**
  - **Rights:**
    - The two plain radiographs are from Wikimedia Commons (Mikael Häggström, CC0 1.0). Both file pages were read and
      recorded.
    - The two tinted images are from Shutterstock: the licence is held by the owner and no source reference is
      needed.
    - See `provenance/imaging/README.md`.
  - A radiologist needs to review the view, side and labels of every image.

## Step 15: one region per embedding page (7 December 2026)

- **Done:**
  - `lock=1` keeps an embed inside one region, so each page of the Rad-Lad site can embed its own region from the same
    site, for example `?region=shoulder&lock=1`.
  - What it covers: the breadcrumb has no "Body" link; the logo and hub links reopen the region; search is limited to
    the region; other-region links and parent messages are kept inside it; Copy link and the 3D/X-ray/CT/MRI switch
    keep the lock. Credits stay reachable.
  - Details in `docs/WIX_EMBED.md`.
- **Checked:**
  - A mock two-page site with shoulder and wrist frames.
  - Logo, search, other-region links and the back button stay in the region.
  - The X-ray page keeps the lock.
  - A lock on an unavailable region falls back to the whole body.
  - The unlocked app is unchanged.
  - Two new URL tests: 33/33 tests pass.
- **Not done:** testing inside Wix, which needs the Netlify deployment.

## Step 16: ankle MRI cases (9 December 2026)

- **Done:** searched both datasets for ankle CT and MRI (details in `provenance/imaging/README.md`). Set up three
  left-ankle MRI cases, one per plane: s0458 (sagittal PD with inversion recovery), s0405 (coronal T2 fat-suppressed)
  and s0165 (axial T2). Records in `data/imaging/datasets.json`, images in git-ignored `local/imaging/`.
- **2D MRI in its own plane only:** MRI cases are no longer reconstructed into other planes. The axial, coronal
  and sagittal buttons switch to the region's scan acquired in that plane (ankle and shoulder). CT keeps three planes.
- **Viewer changes:** imaging-page warnings no longer assume the shoulder and explain when a region has no model
  labels; the 3D tile is disabled for regions without a 3D model.
- **Checked:** each case opens in its acquired plane with a usable window; side confirmed on the images; the mode
  switch and "Other scans of this region" are correct. 33/33 tests, validation and the preview build pass.
- **Not done:** no ankle labels (no masks below the knee: hand annotation needed), no 3D ankle model, no ankle X-rays.
  All three MRIs are left ankles.

## Step 17: ankle CT and body-page summaries (9 December 2026)

- **Ankle CT:** `ankle-ct-z14283402-36h`, a dual-energy CT of both feet and ankles from the Zenodo gout DECT dataset
  (Udodov et al. 2024, doi:10.5281/zenodo.14283402, CC BY 4.0), chosen by the project owner. 0.98 mm in plane, 0.5 mm
  slice spacing. Converted from DICOM (new `dicom_to_nifti.py`), cut to the feet (new `crop` option; no resampling).
  Opens in three planes through the right ankle. No masks. Gout cohort: needs review before teaching use. The
  TotalSegmentator leg angiogram s1103 was tried first and dropped as too low in quality.
- **Body page:** clicking a region lists its 3D viewer, X-rays, CTs and MRIs with links, and the other regions with
  content. Scans-only regions (the ankle) are blue. Dev only; builds unchanged.
- **Checked:** ankle CT in three planes; ankle and shoulder summaries; links open the right cases.

## Step 18: ankle 3D model and draft scan labels (9 December 2026)

- **3D model:** `assets/models/regions/ankle-left.glb`, extracted with Blender 5.3 from the same untouched
  `Startup.blend`. Config `scripts/blender/configs/ankle.json`; sidecar `provenance/derived/ankle-left.json`.
  - 177 structures, 151,942 triangles, 3.4 MB: all 26 foot bones plus sesamoids, tibia and fibula (whole), ankle and
    foot ligaments, the leg muscles whose tendons cross the ankle, intrinsic foot muscles, vessels, nerves and skin
    regions.
  - Left side, to match the three left-ankle MRIs. Opens in lateral view on the hindfoot and midfoot.
  - Z-Anatomy files the left foot bones in its "Right foot" collection too, so that collection is not excluded; the
    side rule keeps right-sided objects out.
  - Used by the Ankle and the Foot regions. 177 new concept and instance records (unreviewed; 175 with TA2 codes).
    No existing record changed.
- **Scan labels:** draft landmarks in `data/imaging/annotations/` (coordinates and text only):
  - CT (right ankle), 15 labels. The CT now opens through the slices that carry them: sagittal 131 (tibia, talus,
    calcaneus, navicular, first metatarsal, calcaneal tendon), coronal 100 (tibia, fibula, talus, calcaneus) and
    axial 42 (tibia, fibula). Cuboid, medial cuneiform and fifth metatarsal are on their own sagittal slices ("Go to").
  - Sagittal MRI s0458: tibia, talus, calcaneus, navicular, flexor hallucis longus.
  - Coronal MRI s0405: tibia, fibula, talus, calcaneus.
  - Axial MRI s0165: tibia, fibula, calcaneal tendon, flexor hallucis longus, fibularis brevis, calcaneus, talus,
    navicular.
  - Placed by Claude from the images and checked in all three planes; all "unreviewed", so the learner view shows
    none until a reviewer approves them in the editor.
  - Bone masks were tried on the CT and dropped: the marrow is too fatty for a threshold to separate bone from soft
    tissue reliably.
- **Checked:** 3D ankle opens on the left lateral view with all layers; every label shows on the right structure in
  the editor. 34/34 tests (the hand bone test now counts hand phalanges only; a foot bone test was added).

## Step 19: ankle X-rays and CT label placement (9 December 2026)

- **X-rays:** AP, mortise and lateral views of one normal adult left ankle from Wikimedia Commons (Mikael Häggström,
  2017, CC0), cases `ankle-xr-ap-l1`, `ankle-xr-mortise-l1`, `ankle-xr-lateral-l1` with 8, 9 and 8 draft labels.
  Images stay in `local/`. Details and credit in `provenance/imaging/README.md`.
- **X-ray page:** the case list shows only the current region's X-rays, and the title says the region ("Ankle X-ray"),
  not always "Shoulder". The warning says the image is public domain when its rights are cleared as CC0.
- **CT labels:** the CT now opens through slices that carry labels in all three planes (they were only on slices it
  did not open at).

## Step 20: foot X-rays, CT and MRI (9 December 2026)

- **X-rays:** dorsoplantar, oblique and weight-bearing lateral views of one normal adult right foot from Wikimedia
  Commons (Mikael Häggström, 2017, CC0), cases `foot-xr-dp-r1`, `foot-xr-oblique-r1`, `foot-xr-lateral-r1` with 17,
  15 and 12 draft labels. Images stay in `local/`.
- **CT:** `foot-ct-z14283402-36h`, the ankle CT's Zenodo study registered again for the foot region. It opens on the
  right forefoot, with draft labels on the five metatarsals (coronal) and along the first ray (sagittal).
- **MRI:** `foot-mri-ts-s0084`, a right forefoot short-axis T2 from TotalSegmentator ("mri leg"), with the five
  metatarsals labelled. No usable adult sagittal or long-axis foot MRI was found in the dataset.
- **3D:** the foot uses the ankle model (`ankle-left`), which is a left foot; the scans and X-rays are right feet.
- Search details and rejected studies: `provenance/imaging/README.md`, "Foot imaging".

## Step 21: lumbar spine 3D model, X-rays, CT and MRI (9-10 December 2026)

- **3D:** new model `assets/models/regions/lumbar-spine.glb` (config `scripts/blender/configs/lumbar-spine.json`,
  manifest `rl-model-lumbar-spine`): L1-L5, sacrum, discs T12-L1 to L5-S1, cauda equina, abdominal aorta, IVC,
  psoas and the lumbar back muscles, both sides. The region page now hides the other side's paired meshes, since its
  layer and structure controls act on one side.
- **Label maps:** the TotalSegmentator CT and MRI label maps gained lumbar labels (L1-L5 or the single MRI
  `vertebrae`/`intervertebral_discs` masks, sacrum, iliopsoas, autochthon; CT also aorta and IVC). A data test now
  checks label-map concepts against every region model, not only the shoulder.
- **CT:** `lumbar-ct-ts-s0191` (73 F, no pathology), opening in L3, with the masks above.
- **MRI:** `lumbar-mri-ts-s0100` (sagittal T2, 13 draft level labels) and `lumbar-mri-ts-s0424` (axial T2).
- **X-rays:** AP and lateral of one adult from Wikimedia Commons (FitBro, 2016, **CC BY-SA 4.0, attribution
  required**), cases `lumbar-xr-ap-r1` and `lumbar-xr-lateral-r1` with 15 and 11 draft labels (AP levels corrected after the owner's review: the first draft was one level low). Images stay in
  `local/`. The X-ray page now says "both sides (midline)" for midline cases.
- Levels in all hand labels are counted up from the sacrum; a reviewer should confirm there is no transitional
  vertebra. Search details: `provenance/imaging/README.md`, "Lumbar spine imaging".

## Step 22: sharper lumbar CT from VerSe (12 December 2026)

- TotalSegmentator CTs are all resampled to 1.5 mm. At the owner's request the VerSe'19 validation set (TU Munich,
  CC BY-SA 4.0, 2.2 GB) was downloaded and registered as `p2-verse19-validation`.
- New case `lumbar-ct-verse071`: 1 mm isotropic Philips spectral CT, L1-L5 from VerSe's vertebra mask, 9 draft hand
  labels (discs, S1, cauda equina, psoas). It sits beside `lumbar-ct-ts-s0191`, which keeps its muscle and vessel
  masks. It has a left hip replacement below L5.
- Export and viewer: multi-label masks (`source_value`), the viewer file always named by modality, the label notice
  names the dataset (`label_origin`), and the start voxel is converted with the file's own affine (an LAS scan
  opened at the mirror slice before).
- Details: `provenance/imaging/README.md`, "Second lumbar CT: VerSe verse071".

## Step 23: hip 3D model, X-rays, CT and MRI (12 December 2026)

- **3D:** new model `assets/models/regions/hip.glb` (config `scripts/blender/configs/hip.json`, manifest
  `rl-model-hip`): 157 structures, both sides: hip bones, femurs, sacrum, coccyx, pubic symphysis, gluteal and deep
  hip muscles, tensor fasciae latae, iliacus, psoas, hip ligaments and bursae, iliac and femoral vessels, femoral,
  obturator and sciatic nerves.
- **Records:** `generate-region-records.mjs` dropped a structure from the second model that held it (psoas major,
  sacrum and obturator nerve are in both the lumbar and hip models). Such a structure now gets a second instance whose
  id names the model (`psoas-major.right@za-adult-hip`).
- **CT:** `hip-ct-ts-s0971` (67 M, no pathology, no metal), 25 masks.
- **MRI:** `hip-mri-ts-s0668` (coronal T1) and `hip-mri-ts-s0208` (axial T2).
- **X-rays:** `hip-xr-ap-pelvis-r1` (Nevit Dilmen, **CC BY-SA 3.0, attribution required**, 22 draft labels) and
  `hip-xr-ap-r1` (Mikael Häggström, CC0, 10 draft labels). No normal lateral hip film was found. Labels can now carry
  a `side`, used for their 3D link on films that show both sides.
- Label maps: hip labels added to the CT and MRI maps; iliopsoas also maps to iliacus. The "On a real scan" list is
  limited to cases from regions whose model holds the structure.
- Details: `provenance/imaging/README.md`, "Hip imaging".

## Step 24: knee 3D model, X-rays, CT and MRI (12 December 2026)

- **3D:** new model `assets/models/regions/knee-right.glb` (config `scripts/blender/configs/knee.json`, manifest
  `rl-model-knee-right`): 71 structures of the right knee: femur, tibia, fibula, patella, menisci, cruciate and
  collateral ligaments, capsule, popliteal vessels, popliteus, gastrocnemius heads, quadriceps and hamstrings, bursae
  and nerves. Z-Anatomy has no separate patellar ligament or quadriceps tendon.
- **CT:** `knee-ct-ts-s1103` (71 M, CT angiogram, right knee crop), femur mask and 8 draft hand landmarks.
- **MRI:** `knee-mri-ts-s0529` (sagittal PD), `knee-mri-ts-s0083` (coronal T1), `knee-mri-ts-s0292` (axial PD), with
  8, 6 and 7 draft hand landmarks; only the femur has a mask.
- **X-rays:** AP, lateral and skyline views of Mikael Häggström's normal right knee (CC0), with 12, 8 and 7 draft labels.
- **Export:** mask grids are now checked against the image before cropping (an oblique CT's tiny header difference
  grew to 0.02 mm at the crop corner and stopped the export).
- Details: `provenance/imaging/README.md`, "Knee imaging".

## Step 25: elbow 3D model, X-rays, CT and MRI (13 December 2026)

- **3D:** new model `assets/models/regions/elbow.glb` (config `scripts/blender/configs/elbow.json`, manifest
  `rl-model-elbow`): 114 structures, 57 on each side: humerus, radius, ulna, capsule, collateral and annular ligaments,
  arm and forearm muscles, main vessels and nerves.
- **CT:** `elbow-ct-ts-s0903` (87 M, right arm cut from a trauma CT), humerus mask and 6 draft landmarks.
- **MRI:** `elbow-mri-ts-s0154` (axial T1), `elbow-mri-ts-s0449` (side-on gradient echo) and `elbow-mri-ts-s0369`
  (coronal; **abnormal radial head**, flagged on the case), with 9, 7 and 4 draft landmarks.
- **X-rays:** AP, lateral and two oblique views of Mikael Häggström's normal left elbow (CC0), with 10, 8, 8 and 6
  draft labels.
- **Export:** a case can leave out a mask that is plainly wrong on it (`exclude_labels`, with the reason).
- Details: `provenance/imaging/README.md`, "Elbow imaging".

## Step 26: abdomen 3D model, X-rays, CT and MRI (13 December 2026)

- **3D:** new model `assets/models/regions/abdomen.glb` (config `scripts/blender/configs/abdomen.json`, manifest
  `rl-model-abdomen`): 99 structures, with an **Organs** panel of 11 views, each with its own link. 11 structures (kidneys,
  adrenals, ureters, renal arteries, stomach, jejunum, ileum) come straight from BodyParts3D 4.0 (CC BY 4.0).
- **Viewer:** regions can show both sides together (`both_sides`), hide structures at first (`default_hidden`) and title
  the presets panel. In a `both_sides` region, a link to one structure fades the others.
- **Records:** digestive, urinary, endocrine and lymphatic systems are in use. Concepts can come from a source other than
  Z-Anatomy. The kidney/renal ban now applies to Z-Anatomy meshes only.
- **CT and MRI:** `abdomen-ct-ts-s1070`, `abdomen-mri-ts-s0260` and `abdomen-mri-ts-s0173`, with 44, 24 and 35 ready-made
  organ outlines.
- **X-rays:** plain, upright and two kidney contrast films (Nevit Dilmen, CC BY-SA 3.0), with 13, 11, 14 and 12 draft
  labels.
- Details: `provenance/imaging/README.md`, "Abdomen imaging".

## Step 27: chest 3D model, X-rays, CT and MRI (13 December 2026)

- **3D:** new model `assets/models/regions/thorax.glb` (config `scripts/blender/configs/thorax.json`, manifest
  `rl-model-thorax`): 252 structures, with an **Organs** panel of 13 views: lungs, lung segments, airways, lung vessels,
  heart, valves, coronary arteries, great vessels, mediastinum, lymph nodes, chest wall, diaphragm and pleura.
- **Extraction:** a mesh can be split by its painted materials (`split_by_material`), used for the 18 lung segments.
- **Records:** new "Heart (chambers and valves)" system; the respiratory system is in use.
- **CT and MRI:** `chest-ct-ts-s0392`, `chest-mri-ts-s0139` (axial), `chest-mri-ts-s0194` (coronal) and
  `chest-mri-ts-s0596` (sagittal), with 82, 26, 20 and 18 ready-made outlines.
- **Export:** a label that covers structures of several regions (the whole aorta) now links to the ones in the case's own
  3D model; a label with none gets no 3D link. A series can set its opening window (`start_window`).
- **X-rays:** PA and lateral of one healthy woman (Mikael Häggström, CC0) and a second PA (Ptrump16, CC BY-SA 4.0), with
  24, 17 and 23 draft labels. A label can link to another region's model (`region`), e.g. the stomach on a chest film.
- Details: `provenance/imaging/README.md`, "Chest imaging".

## Step 28: heart section with artery labels on CT (15 December 2026)

- **New region "Heart"**, separate from Thorax, with its own model `assets/models/regions/heart.glb` (config
  `scripts/blender/configs/heart.json`, manifest `rl-model-heart`): 41 structures and the views Valves, Coronary arteries
  and veins, and Arteries for calcium scoring.
- **CT:** `heart-ct-ts-s0532` (plain, calcium scoring type) and `heart-ct-ts-s0877` (contrast), cut tightly to the heart.
  They open as one large axial image with the organ masks off (`start_layout`, `start_masks` on the series).
- **Artery names:** new files `data/imaging/vessels/<case>.json` (schema `imaging-vessels`) hold each artery's centre line
  in patient space. `src/imaging/vessel-overlay.ts` draws a hollow outline and the name on every slice the artery crosses,
  in all three planes. Calcium outside the coronary arteries has its own entries.
- **Windows:** heart cases offer Calcium and 130 HU cut-off (plain) or Contrast arteries (contrast). No score is worked out.
- All artery labels are AI drafts and unreviewed, so the learner view does not show them.
- Details: `provenance/imaging/README.md`, "Heart imaging".

## Step 29: dental section with OPGs, a lateral ceph and a cone-beam CT (15 December 2026)

- **3D:** new region "Dental (teeth and jaws)", model `assets/models/regions/dental.glb` (config
  `scripts/blender/configs/dental.json`, manifest `rl-model-dental`): 183 structures and nine views. The atlas has 28 teeth:
  no wisdom teeth, and no separate enamel, dentine or pulp. Teeth can be searched by number. New system "Teeth and gums".
- **Fix for every model:** the atlas makes left-side structures by mirroring, which left their surfaces inside out.
  `src/viewer/winding.ts` turns them round when a model loads, and the extraction script now exports them correctly.
- **X-rays:** two OPGs (44 and 39 draft labels) and a lateral ceph shown twice: anatomy (26 draft labels) and the dataset's
  29 measuring points. Two children's OPGs show the baby tooth numbers (51 to 85): one with all 20 baby teeth (48 draft labels)
  and a 9-year-old with nine left (44). Baby numbers are amber, adult numbers dark, with a key beside the image. A label can have a short `tag`, drawn on the spot (`src/xray/tags.ts`): tooth numbers, "ANS".
- **CT:** `dental-ct-sts-019`, a 0.15 mm cone-beam scan of both arches with 34 outlines: 30 numbered teeth, both jaws and the
  air in both sinuses. The dataset marks all teeth alike; `scripts/imaging/split_teeth.py` splits and numbers them (AI draft).
- **CT page:** dental windows (Teeth, Bone, Fillings and crowns, Soft tissue); a label can carry its full `name`.
- Details: `provenance/imaging/README.md`, "Dental imaging".

## Step 30: soft tissue neck (15 December 2026)

- **3D:** `neck.glb` (265 objects, Z-Anatomy) with 11 views: larynx, muscles of the larynx, throat and airway, swallowing muscles, thyroid and parathyroids, arteries and veins, lymph nodes, front and side muscles, deep muscles, nerves, and a side view that matches a neck X-ray. The atlas has no superior thyroid or lingual artery, semispinalis capitis, vocal cords, phrenic nerve or recurrent laryngeal nerve.
- **Trapezius names corrected:** the atlas calls the upper part "ascending" and the lower part "descending". The names, Latin names and TA2 codes of the two records were swapped back. This also corrects the shoulder model.
- **CT:** `neck-ct-ts-s1220` (contrast, 23 M), TotalSegmentator masks plus 23 draft labels.
- **MRI:** `neck-mri-ts-s0397` (T1), `neck-mri-ts-s0451` (T2, fat-suppressed) and `neck-mri-ts-s0209` (3D, whole neck), 55 draft labels.
- **Viewer:** an MRI case without an `acquisition_plane` is a 3D scan. It opens in three planes (`start_layout`), and the plane buttons of the region's 2D scans can lead to it.
- **X-ray:** two side views (Cervical Spine X-ray Atlas by way of Zenodo, CC BY 4.0) and one front view (Wikimedia Commons, CC0), 59 draft labels.
- **X-ray page (all regions):** name labels now sit in the empty space beside the film where there is room, and a stray "null" in the Labels panel is gone.
- All labels on the scans and X-rays are AI drafts and have not been checked by a radiologist.

## Step 31: skull and brain (15 December 2026)

- **3D:** `head.glb` (414 objects, about 790,000 triangles) with 18 views: skull, skull base, sinuses, brain lobes, brain from above and below, midline, deep grey matter, ventricles, memory structures, brainstem, cranial nerves, circle of Willis, brain arteries, venous sinuses, dura, pituitary, and a bone view that matches a head CT.
- **Licences:** the cortex in Z-Anatomy uses the Destrieux names of "Brain for Blender" (Anderson Winkler, CC BY-SA 3.0), now its own source record. The atlas's "White matter" mesh (University of Washington, licence not stated) is left out of every model. Inner-ear parts stay out; the vestibulocochlear nerve stays in.
- **Fixes in the atlas:** its "Insula" object is really the subcentral gyrus, so it was renamed and the real insula added from BodyParts3D. The deep grey nuclei have their own colours.
- **Missing from the atlas:** anterior cingulate, subcallosal and temporal pole pieces of the cortex, subthalamic nucleus, substantia nigra, middle and inferior cerebellar peduncles, great cerebral vein, cortical veins and the maxillary sinus. The M2 and M3 branches of the middle cerebral artery are on the left only.
- **CT:** `head-ct-ts-s0103` (no contrast, 41 M, 29 draft labels) and `head-cta-ts-s0289` (angiogram, 55 F, 18 draft labels).
- **MRI:** `head-mri-ts-s0594` (3D T1), `head-mri-ts-s0054` (T2) and `head-mri-ts-s0537` (3D FLAIR), 54 draft labels.
- **X-ray:** a side view of the skull and sinuses and a sinus (Waters) view, both from Wikimedia Commons (CC BY-SA), 18 draft labels.
- All labels on the scans are AI drafts and have not been checked by a radiologist.

## Step 32: petrous temporal bone and IAM (15 December 2026)

- **Source:** the [OpenEar library](https://zenodo.org/records/1473724) (Sieber et al., *Scientific Data* 6, 180297, 2019, [doi:10.1038/sdata.2018.297](https://doi.org/10.1038/sdata.2018.297); CC BY 4.0), specimen ZETA, a donated right temporal bone. Only the needed files were pulled out of `ZETA.zip`. Z-Anatomy's ear parts may come from the non-commercial Dundee model, so none are used here. The citation is in the in-app sources panel, `ATTRIBUTIONS.md`, the manifest and `provenance/imaging/README.md`.
- **3D:** `petrous-temporal.glb` (13 structures, about 418,000 triangles, 9 MB, CC BY 4.0) with 5 views: whole specimen, inner ear and IAM, middle ear, facial nerve course, and carotid, sigmoid sinus and dura. It is its own reference body (`openear-zeta`), centred near the cochlea and only roughly upright. Regions can now set a smaller zoom limit (`min_radius`), and models from another body name it in their instance ids.
- **CT:** `ptb-ct-openear-zeta`, the specimen's cone-beam CT at 0.125 mm, turned to anatomical axes, with the dataset's own outlines of 11 structures as masks and 11 draft labels.
- **MRI:** `ptb-mri-ts-s0054`, the routine T2 brain study cut to the skull base, with draft labels on both IAMs, cochleae, vestibules and lateral semicircular canals (3 mm slices, so "probable").
- **Not done:** no X-ray (not used for this area in practice), no thin-slice IAM MRI, and no petrous bone of a living patient on CT.
- All labels are AI drafts and have not been checked by a radiologist.

## Step 33: paranasal sinuses (15 December 2026)

- **3D:** `sinuses.glb` (52 objects, about 121,000 triangles, 2.8 MB) with 6 views: all sinuses, sinuses from the side, nasal cavity and septum, maxillary sinus and upper teeth, sinuses around the orbit, and a coronal cut like a sinus CT.
- **Maxillary sinus:** Z-Anatomy has none (its maxilla is a shell, open towards the nose). Rad-Lad made one from the air of the left maxillary sinus on TotalSegmentator CT `s1406` (CC BY 4.0), fitted it into the atlas maxilla and mirrored it for the right (`scripts/models/ct_maxillary_sinus.py`; fit numbers in `assets/derived-meshes/maxillary_sinus_fit.json`). It is one person's sinus shape, fitted by Claude: an approximation. `extract_region.py` can now add ready-made meshes like this (`derived_meshes`).
- **Also missing from the atlas:** separate middle and superior conchae (they are part of its ethmoid bone) and the drainage channels (ostiomeatal unit).
- **CT:** `sinus-ct-ts-s1406`, the only face-bone CT in the datasets on disk (1.5 mm grid), opening on the coronal view used for sinus CT, with 12 draft labels.
- **MRI:** `sinus-mri-ts-s0594`, the 3D T1 head study cut to the face, coronal through the eyes and maxillary sinuses, with 8 draft labels. There is no dedicated sinus MRI in the datasets.
- **Labels, in every region:** names in the 3D, CT and MRI views no longer overlap (`src/ui/label-layout.ts`). A name that has to move away from its structure gets a line back to it. With a cutting plane on, 3D names sit on the cut, and structures that are cut away or hidden behind the cut are not named.
- **X-ray:** the Waters (occipitomental) and side views from Skull and brain, labelled again for the sinuses (13 draft labels).
- All labels are AI drafts and have not been checked by a radiologist.

## Step 34: cranial nerves (16 December 2026)

- **3D:** `cranial-nerves.glb` (223 objects, about 486,000 triangles, 10.3 MB) with 12 views: all twelve nerves, where they leave the brainstem, through the skull base, I and II, eye movement (III, IV, VI), V, VII, VII and VIII, IX and X, XI, XII, and the nuclei in the brainstem. Each nerve has its own colour.
- **Missing:** the separate vestibular and cochlear branches, the vestibular nuclei and the inner ear, left out because they may come from the non-commercial Dundee inner ear model. The eye, jaw and face structures come from Z-Anatomy and BodyParts3D; the nerves are the CC BY Dundee set.
- **Trapezius names:** the atlas has the upper and lower parts of the trapezius swapped. The records already correct this, so the model uses its "Ascending part" object, shown as the descending (upper) part.
- **CT:** `cn-ct-ts-s1407`, a skull base CT (1.5 mm grid). CT does not show the nerves here, so 20 draft labels mark the openings and name the nerves passing through. Foramen spinosum and the stylomastoid foramen are not labelled.
- **MRI:** `cn-mri-ax-ts-s0508` (axial T2; V, VII and VIII, IX and X, right III; 18 draft labels) and `cn-mri-cor-ts-s0554` (coronal T2; olfactory bulbs, optic nerves, chiasm, left V2; 15 draft labels). IV, VI, XI and XII are not labelled: too thin to tell from vessels on these scans.
- **X-ray:** none, at the owner's choice.
- **Nerve labels in 3D, in every region:** a nerve's name now sits on the part of the nerve that is in view (`src/viewer/anatomy-viewer.ts`). Before, it used the centre of the nerve's box, which for long nerves such as the vagus was out of view.
- All labels are AI drafts and have not been checked by a radiologist.

## Step 35: humerus and upper arm (16 December 2026)

- **3D:** `upper-arm.glb` (152 objects, 76 on each side, about 281,000 triangles, 5.4 MB) with 15 views: the humerus from the front and back, its upper and lower ends, front, deep and back muscles, rotator cuff, deltoid with the chest and back muscles, the radial nerve on the shaft, nerves, arteries, veins, and a cut through the mid-arm.
- **Bony landmarks:** the atlas has the humerus as one piece, so its tubercles, necks, grooves, fossae and epicondyles had no labels. Views can now name points on a structure (`landmarks` in `data/presets/presets.json`). Points are given on the right side and mirrored for the left. They were placed by Claude on the model surface and compared with where the muscles and nerves meet the bone.
- **CT:** `ua-ct-ts-s1045`, a whole left humerus (1.5 mm grid, contrast, 37 draft labels). The vessels that run with the radial nerve can be followed round the back of the shaft; the nerve itself is not visible.
- **MRI:** `ua-mri-ts-s0072`, the dataset's only dedicated upper arm study (shaft and elbow end, 16 draft labels), and `ua-mri-ax-ts-s1107`, a right arm cut from a whole-body scan, which holds the whole humerus (24 draft labels). Nerves are not labelled singly.
- **X-ray:** `ua-xr-upper-r1`, `ua-xr-lower-ap-l1` and `ua-xr-lower-lat-l1` reuse the CC0 shoulder and elbow X-rays, labelled for the humerus. No openly licensed X-ray of a whole normal humerus was found: Wikimedia Commons has only fractures.
- All labels are AI drafts and have not been checked by a radiologist.

## Step 36: forearm (17 December 2026)

- **3D:** `forearm.glb` (174 objects, 87 on each side, about 236,000 triangles, 4.6 MB) with 16 views: the radius and ulna from the front and back, the elbow and wrist ends, the interosseous membrane, the front muscles in three layers, the back muscles in two, the muscles that turn the forearm, nerves, the pin (posterior interosseous) nerve, arteries, veins, and a cut through the upper forearm. The atlas has no anterior interosseous artery.
- **Labels on the model:** bony points are placed on the bone surface. Labels for long muscles are pinned to the widest visible part of each muscle, so they no longer float off into space.
- **CT:** `fa-ct-hv-normal-right-arm`, a whole right forearm from elbow to wrist (1 mm slices every 0.7 mm, 0.47 mm pixels, 27 draft bony labels). It was supplied by the project owner from a Harvard Dataverse dataset released under CC0 (Cabibihan et al., doi:10.7910/DVN/TJTSCM). It is much sharper than any forearm in TotalSegmentator, where the arms are at the edge of whole-body scans on a 1.5 mm grid. The DICOM headers are not de-identified, so none of their text is copied into the project.
- **MRI:** `fa-mri-ts-s0140`, a right forearm (1.5 T Skyra, 52 draft labels on 5 slices). The dataset has no forearm masks, so every label is a hand-placed point. The median nerve is not labelled.
- **X-ray:** `fa-xr-r1`, AP and lateral views of a right forearm on one film (Nevit Dilmen, Wikimedia Commons, CC BY-SA 3.0; 19 draft labels).
- A data test that depended on the order of the scaphoid records was made independent of the order.
- All labels are AI drafts and have not been checked by a radiologist.

## Step 37: wrist and hand (17 December 2026)

- **3D:** `wrist-hand.glb` (312 objects, 156 on each side, about 306,000 triangles, 6.6 MB) replaces the right-only first-phase model on the wrist and hand pages, which now offer both sides. The old `wrist-hand-right.glb` stays in the project, because the first-phase records and a test still use it. Everything is taken by name: the lower radius and ulna, all 27 hand bones, the wrist and finger ligaments and joint capsules, the small hand muscles, the long tendons with their sheaths and the retinacula, and the arteries, veins and nerves.
- **Views:** 24 new views. The wrist has 8: the bones from the front and back, the front and back ligaments, the ligaments between the carpal bones, the six extensor tunnels, the ulnar tunnel (Guyon's canal) and the anatomical snuffbox. The hand has 16: the bones from the front and back, the thumb and little-finger muscles, lumbricals, interossei, palmar aponeurosis, flexor and extensor tendons, palm and back-of-hand arteries and nerves, veins, finger joints, and a cut through the palm. The four first-phase wrist views are kept. Bony points (tubercles of the scaphoid and trapezium, hook of hamate) are placed on the bone surface. Labels on muscles, tendons, vessels and nerves are pinned to the widest visible part.
- **CT:** `wrist-ct-hv-normal-right-arm` (25 draft labels) and `hand-ct-hv-normal-right-arm` (30 draft labels), both framed from the CC0 Harvard Dataverse arm CT already used for the forearm. The bones were separated by computer and each one identified on a colour map; every label sits inside its bone.
- **MRI:** `wrist-mri-ts-s0461`, a 3D wrist scan with 0.4 mm voxels in every direction, sharp in all three planes and opened in all three (38 draft labels: 15 coronal, 14 axial, 9 sagittal). `hand-mri-ts-s0078`, cross-sections of a hand on T1 (25 draft labels). Neither has masks, so every label was placed by hand.
- **X-ray:** five films of one normal left hand and wrist by Mikael Häggström (Wikimedia Commons, CC0): `hand-xr-pa-l1` (front view, 32 labels covering every bone of the hand), `hand-xr-lat-l1` (side, 7), `hand-xr-obl-l1` (oblique, 10), `wrist-xr-pa-l1` (front, 18) and `wrist-xr-lat-l1` (side, 7). The download was approved in the chat on 17 December 2026.
- All labels are AI drafts and have not been checked by a radiologist.

## Step 38: cervical spine (18 December 2026)

- **3D:** `cervical-spine.glb` (103 objects, about 180,000 triangles, 4.1 MB), a new Cervical spine section with both sides. It holds the occipital bone, C1 to T1, the discs, the spinal ligaments, the spinal cord with its roots, dura and ganglia, the roots and trunks of the brachial plexus, the vertebral and basilar arteries, and the deep neck muscles. The long ligaments, the cord and the vertebral veins run the whole length of the spine in the source model, so the build script gained a `trim` option that cuts named meshes at a set height; here they are cut just below T1.
- **Gaps in the source model:** Z-Anatomy has no alar, transverse or tectorial ligaments, so the ligaments that hold the dens in place are missing. The left iliocostalis colli is also left out: in the source it is an unsided copy that cannot be told apart from the right one by name.
- **Views:** 15 views: the bones from the side and the front, the atlas and axis from above and from the front, a typical vertebra (C5) from above, the discs, a midline cut, the front ligaments, the spinal cord, the vertebral artery, the brachial plexus roots, the suboccipital muscles, the deep front and back muscles, and a cross-section at C5.
- **CT:** `cspine-ct-ts-s0263`, a neck CT of a 44-year-old man from TotalSegmentator CT v2.0.1 (35 draft labels on the midline sagittal slice, axial slices through the dens and C5, and a coronal slice through the dens). The neck is within about 1 mm of straight, so one sagittal slice runs through every vertebra.
- **MRI:** `cspine-mri-ts-s0417`, a sagittal T2 of a 24-year-old man (3 T Prisma) from TotalSegmentator MRI v3.0.0 (18 draft labels on the midline slice). The vertebra and disc masks are combined masks; the levels were counted down from C2.
- All labels are AI drafts and have not been checked by a radiologist.

## Step 39: pituitary fossa (21 December 2026)

- **3D:** `pituitary-fossa.glb` (71 objects, about 168,000 triangles, 3.9 MB), a new Pituitary fossa section with both sides. It holds the sphenoid bone with its sinus, the clivus, the anterior and posterior pituitary, the hypothalamus, optic nerves, chiasm and tracts, the cavernous and intercavernous sinuses, the internal carotid arteries and circle of Willis, and cranial nerves III, IV, V (with V1 and V2) and VI.
- **Bony landmarks:** Z-Anatomy has no separate meshes for the parts of the sella. Its label lines (objects ending in `.j`) point at them, so the tip of each line gives the position of the tuberculum sellae, dorsum sellae, clinoid processes, optic canal, foramina rotundum, ovale and spinosum, and the clivus. The source has no separate pituitary stalk or diaphragma sellae; the stalk is marked by its label-line position.
- **Views:** 9 views: the sella from above, a midline cut, the gland with the hypothalamus, the optic chiasm above the gland, a coronal cut through the gland, the nerves through the cavernous sinus, the arteries (circle of Willis), the venous sinuses, and the sphenoid sinus as the surgical route.
- **CT:** `pituitary-ct-ts-s0855`, a head CT angiogram of a 55-year-old man from TotalSegmentator CT v2.0.1 (18 draft labels on the midline sagittal, coronal and axial slices through the sella). The labels were placed from the CT numbers: the gland enhances to about 80 to 150 HU between the contrast-filled carotids.
- **MRI:** `pituitary-mri-ts-s0407`, a 3D T1 scan with 1 mm voxels of a 32-year-old man from TotalSegmentator MRI v3.0.0 (15 draft labels in all three planes). The two 'mri hypophyse' studies in the dataset are of children and were not used.
- All labels are AI drafts and have not been checked by a radiologist.

## Step 40: compare view (21 December 2026)

- **Compare view:** a new development page, `compare.html`, shows two scans of one region side by side, usually the
  CT next to the MRI. Any region with two or more scans gets it automatically (21 regions today; the dental region
  has one scan, so it shows a short message instead). It opens from a new Compare tile in the viewing-mode switch,
  a link on each scan page, and a link in the body page's region summary.
- Each side keeps its own plane, slice, window and label controls; either side can be changed to any other scan of
  the region, and the sides can be swapped.
- The scans are different patients, so they are linked by structure, not slice: choosing a structure on one side,
  or a chip in the bar of structures labelled on both, moves the other side to the same structure. If it is not
  labelled there, that side says so.
- Also fixed: opening a scan with a structure that has a hand annotation but no mask now goes to the annotation
  instead of saying the structure is not labelled.
- Checked in the browser on all 21 regions (both sides load), on the pituitary fossa and ankle in both directions,
  and at phone width. See `src/imaging/README.md`.

## Step 41: pelvis (22 December 2026)

- **3D, male:** `pelvis.glb` (167 objects, about 195,000 triangles, 4.3 MB), a new Pelvis and perineum section with both sides. It holds the hip bones, sacrum and coccyx, the sacro-iliac, sacrospinous, sacrotuberous and pubic ligaments, the pelvic floor and side-wall muscles, the bladder, rectum, prostate, seminal glands and external genitalia, the iliac vessels, the pelvic nerves and the pelvic and inguinal lymph nodes. The ureters come from BodyParts3D 4.0; the build script's `trim` option now also cuts BodyParts3D pieces, so they stop at the top of the region.
- **3D, female:** `pelvis-female.glb` (30 objects, about 259,000 triangles, 4.5 MB), a second region record (`pelvis-female`). It holds the hip bones, sacrum, coccyx, uterus, cervix, the upper end of the vagina, uterine tubes, ovaries, their ligaments and peritoneal folds, bladder and ureters. The source is the Human Reference Atlas (CC BY 4.0), modelled from the Visible Human Female, a different body from the male model. `scripts/blender/build_hra.py` builds it. The source names the round ligaments the wrong way round; this is corrected.
- **Gap in the sources:** the female files have no muscles, pelvic floor, vessels, nerves, rectum or lower vagina, and none were borrowed from the male model. A link from a female scan to one of these says which model has it. The vagina record has no 3D piece of its own.
- **Male / Female switch:** region records can carry `variant` (`of`, `label`). Every page of such a region starts with the switch (`src/ui/variant-switch.ts`), which opens the same kind of page for the other version. The body page lists the two as one region, the compare page can put male next to female, and the embed lock (`lock=1`) allows both.
- **Views:** 18 male views: the bony pelvis, the hip bone from the side, the pelvis from behind, the pelvic inlet, the ligaments (back and front), the pelvic floor (above and below), the organs from the side, a midline cut, the prostate and seminal glands from behind, the male reproductive tract, arteries, veins, nerves, the sciatic nerve and piriformis, lymph nodes, and a coronal cut.
- **Female views:** 11 views: the bony pelvis, the pelvic inlet and outlet, the pelvis from behind, the organs from the front and the side, the uterus with its tubes and ovaries, the ligaments, the broad ligament, the ureters beside the cervix, and a midline section. This body is not symmetrical, so its landmarks have their own left points (`point_left`).
- **CT:** `pelvis-ct-ts-s0204`, a 36-year-old man (50 draft labels), and `pelvis-ct-female-ts-s0139`, a 30-year-old woman with contrast (53 draft labels), both from TotalSegmentator CT v2.0.1.
- **MRI:** five T2 series from TotalSegmentator MRI v3.0.0, each a different patient. Men: `pelvis-mri-male-sag-ts-s0227` (74, sagittal, 16 labels) and `pelvis-mri-male-ax-ts-s0234` (76, axial, 29 labels). Women: `pelvis-mri-female-sag-ts-s0179` (71, sagittal, 16 labels), `pelvis-mri-female-ax-ts-s0208` (28, axial, 52 labels) and `pelvis-mri-female-cor-ts-s0169` (51, coronal, 22 labels). There is no male coronal series.
- **X-ray:** `pelvis-xr-ap-male-1` reuses the AP pelvis film from Hip (CC BY-SA 3.0), with 32 draft labels for the pelvis. It is taken to be male from the soft-tissue outline. `pelvis-xr-ap-female-1` is a second film by the same author (CC BY-SA 3.0), with 35 draft labels. Wikimedia Commons lists it as a female pelvis, and the shape fits; the page gives no age or sex.
- **Masks:** TotalSegmentator's prostate mask is now linked to the prostate. Left out as wrong: the "prostate" and half-complete bladder masks on the female sagittal MRI, the "colon" masks on the female axial and coronal MRI (they cover part of the uterus), and the spinal cord masks (the cord ends above the pelvis).
- All labels are AI drafts and have not been checked by a radiologist.

## Step 42: thoracic spine (22 December 2026)

- **3D:** `thoracic-spine.glb` (143 objects, about 650,000 triangles, 14.4 MB), the first model for the Thoracic spine and back section, with both sides. It holds C7 to L1, the discs, the twelve pairs of ribs, the spinal and rib-joint ligaments, the spinal cord with its roots, ganglia, dura and the top of the cauda equina, the intercostal nerves, the sympathetic trunk, the thoracic aorta, azygos veins and intercostal arteries, the back muscles in layers and the scapulae. The long ligaments, the cord and the long back muscles are cut to the region with the `trim` option.
- **Gaps in the source model:** no thoracic duct, splanchnic nerves or artery of Adamkiewicz. The top of trapezius and the bottom of latissimus dorsi are cut off at the edges of the model.
- **Trapezius names:** as in the other regions, the atlas has the upper and lower parts swapped; the records show the correct names.
- **Views:** 23 views: the bones (side, front, back), a typical vertebra (T8) from above and from the side, the thoracolumbar junction, the parts of a rib, the rib joints, the ribs from behind, finding the level on the back, the discs, a midline cut, ligaments (front, back), the spinal cord, intercostal nerves and vessels, the aorta and azygos veins, the sympathetic trunk, the back muscles in four layers, and a cross-section at T8.
- **CT:** `tspine-ct-ts-s1338`, an 82-year-old man from TotalSegmentator CT v2.0.1 (45 draft labels). Every level from C7 to L1 is in view and numbered from its own mask. The spine shows wear in keeping with age, including gas in the L1-L2 disc.
- **MRI:** four T2 series from TotalSegmentator MRI v3.0.0, each a different woman: `tspine-mri-sag-ts-s0484` (42, sagittal, 3 T, 20 draft labels), `tspine-mri-cor-ts-s0593` (45, coronal, 28 labels), `tspine-mri-ax-ts-s0125` (64, axial, about T6 up to T1, 25 labels) and `tspine-mri-ax-lower-ts-s0586` (27, axial, L2 up to T4, 42 labels). The two axial scans overlap at T4 to T6 and together cover T1 to T12. No single axial scan in the dataset covers the whole length at this detail. The levels were counted from the first ribs, the last ribs and the discs, and need confirming.
- **X-ray:** `tspine-xr-lateral-1` reuses the side view chest film from Thorax (CC0), with 11 draft labels for the spine. The levels are not numbered. No openly licensed, normal, dedicated thoracic spine film was found on Wikimedia Commons, so there is no front view.
- All labels are AI drafts and have not been checked by a radiologist.

## Step 43: guided views for the seven older regions (23 December 2026)

The lumbar spine, shoulder, elbow, hip, knee, ankle and foot had models but no guided views. They now have 145 between them, with 854 labels.

- **Views:** lumbar spine 19, shoulder 25, elbow 20, hip 23, knee 19, ankle 20, foot 19. Each set covers bones, ligaments, muscles, nerves and vessels, and ends with cuts like CT or MRI slices.
- **Label points:** bony landmarks use the atlas's own label points, moved onto the bone surface. The rest are placed where the structure shows in that view.
- **Models extended (nothing removed):** lumbar spine (43 to 97 objects: ligaments, cord, dura, lumbar plexus, iliac vessels, more muscles, T12 and the hip bones), hip (157 to 183: thigh muscle origins, deep femoral vessels, inguinal ligament), knee (71 to 78) and ankle/foot (177 to 189: leg vessels and nerves). Source: Z-Anatomy, as before.
- **Limits of the atlas:** the lumbar dura stops with the cord instead of at S2, and the patellar tendon is part of rectus femoris. The view texts say so.
- **Viewer fixes, all regions:** the main light now points where the camera looks (close-ups high on the body came out dark). Where the left and right of a structure share data in the file, turning one the right way round no longer spoils the other (this darkened the right elbow). Cut bones are filled solid, so muscle attachments sunk into them no longer show as red patches; this is off in the head and neck group, where the air sinuses lie inside the bones.
- **Status:** draft. Labels and texts have not been checked by a radiologist.

## Step 44: femur and thigh (23 December 2026)

- **3D:** `thigh.glb` (195 objects, about 484,000 triangles, 9.4 MB), both sides, all taken by name: the femur with the bones it meets, the front, inner and back thigh muscles, the gluteal muscles and hip flexors, the fascia lata, iliotibial tract and septa, the hip and knee ligaments, the groin and popliteal lymph nodes, and the thigh's arteries, veins and nerves. The leg structures are cut just below the knee.
- **Views:** 26 views (200 labels): the femur (front, back, side, two close-ups), the muscles in layers, the fascia and septa, the femoral triangle, groin nodes, adductor canal, arteries, veins, the femoral, sciatic and obturator nerves, and cross-sections of the upper, middle and lower thigh.
- **Atlas errors corrected:** the atlas has the names of the medial and lateral supracondylar lines swapped; the views use the right ones. The right descending branch of the lateral circumflex femoral artery has no side in its atlas name; the new `rename_objects` option adds it and the record keeps the atlas name.
- **CT:** `thigh-ct-ts-s1121`, left thigh with contrast, a 30-year-old woman (55 draft labels). The dataset calls the scan "no pathology", but the right thigh is swollen, so only the left is shown.
- **MRI:** `thigh-mri-ax-ts-s0990`, right thigh in cross-section, fat dark, a 38-year-old woman (57 labels), and `thigh-mri-cor-ts-s1230`, right thigh in three planes, fat bright (64 labels). The second has no recorded age or sex; the femur is adult length and the growth plates are closed.
- **Gaps:** no X-ray. The sciatic nerve is not labelled on the CT and is marked probable on the MRI.
- All labels are AI drafts and have not been checked by a radiologist.

## Step 45: lower leg (23 December 2026)

- **3D:** `lower-leg.glb` (146 objects, about 248,000 triangles, 4.9 MB), both sides, all taken by name: the tibia and fibula with the bones they meet, the interosseous membrane, the muscles of all four compartments, the Achilles tendon, the crural fascia and septa, the retinacula, and the leg's arteries, veins and nerves.
- **Views:** 26 views (179 labels): the bones (front, back, outer side, two close-ups), the membrane, the muscles in layers from the front, outer, back and inner sides, the Achilles tendon, the fascia and septa, arteries, veins, nerves, and cross-sections of the upper, middle and lower leg.
- **New view option:** a view can set `min_radius`, the smallest area to frame. The middle and lower cuts use it, because no single structure there gives the right zoom.
- **CT:** `lower-leg-ct-ts-s0468`, left leg with contrast in the arteries, a 76-year-old man (69 draft labels). The right popliteal artery does not fill with contrast on this scan, possibly a blockage, so only the left leg is shown.
- **MRI:** `lower-leg-mri-ax-ts-s1067`, right leg in cross-section, fat dark, a 61-year-old man (56 labels), and `lower-leg-mri-cor-ts-s1230`, right leg in three planes, fat bright (83 labels). The second is the same person as the thigh three-plane MRI; age and sex are not recorded, but the tibia is adult length and the growth plates are closed.
- **Gaps:** no X-ray. The source has almost no coloured outlines below the knee, so these scans rely on point labels.
- All labels are AI drafts and have not been checked by a radiologist.

## Step 46: solid cuts, missing scans, both sides (23 December 2026)

- **Solid cuts:** cut muscles, bones and vessels now show a filled face with a thin dark edge, instead of a hollow or speckled one. `src/viewer/cut-outline.ts` traces the outline where the plane meets each structure and closes small gaps in the mesh. Tendon sheaths, bursae and joint capsules stay open, since they are hollow. Head and neck bones keep the earlier fill.
- **Heart MRI:** `heart-mri-ax-ts-s0434` (cross-sections, blood bright, 53 F, 41 labels) and `heart-mri-cor-ts-s0505` (three planes, vessels bright, 62 F, 37 labels). Neither is a moving scan and the standard cardiac views are not included.
- **Dental MRI:** `dental-mri-ax-ts-s0397` (54 M, 51 labels), the same person as the neck MRI, cut to the jaws. The right maxillary sinus holds fluid or a cyst.
- **Male pelvis coronal MRI:** `pelvis-mri-male-cor-ts-s0210` (51 M, 66 labels), so the male pelvis now has MRI in three planes.
- **Both sides:** the shoulder (379 structures), knee (156) and ankle/foot (378) models now have a right and a left. They replace the one-sided `shoulder-right`, `knee-right` and `ankle-left` files. The ankle and foot now open on the right side.
- **Right / Left switch:** at the top of the side panel, in every region that shows one side at a time.
- **Fixed:** on the left side of the hip, elbow, thigh, lower leg and similar regions, views named "outer side" showed the inner side, and front-to-back cuts missed the limb. The left now mirrors the right (`src/viewer/side-view.ts`).
- **Atlas naming:** three structures have no side letter in the atlas (right common plantar digital branches of the medial plantar nerve; left iliocostalis colli; left intra-articular ligament of the head of the rib). The `side_in_name` config option gives them, and the left- and right-named great vessels, their side.
- **Still missing:** X-rays for the heart, cervical spine, thigh and lower leg.
- All labels are AI drafts and have not been checked by a radiologist.

## Step 47: jaw joint, eye and orbit, brachial plexus, sacroiliac joints (23 December 2026)

- **3D:** four new models, each with a right and a left: `tmj.glb` (85 objects), `orbit.glb` (113), `brachial-plexus.glb` (142) and `sacroiliac.glb` (70).
- **Views:** 70 views: jaw joint 17 (73 labels), eye and orbit 19 (127), brachial plexus 18 (115), sacroiliac joints 16 (77).
- **Scans:** 12 cases, one CT and two MRIs for each region, with 472 draft labels. Sources, choices and rejected studies are in `provenance/imaging/README.md`. No X-rays.
- **CT grid:** every CT is now shown on its own voxel planes, as MRI already was. On CTs tilted by a degree or so, labels away from the centre fell outside the slice and did not show. This also fixes the older knee (`s1103`), sinus (`s1406`), upper arm (`s1045`) and cranial nerve (`s1407`) CTs.
- **Side names:** when a view is mirrored to the left, "Right" in a label's name now changes to "Left" along with the structure.
- **Atlas corrections:** the two lateral ligaments of the jaw joint were on the wrong sides and are swapped, here and in the dental model. The left retina was about 10% too small, so it is made as the mirror image of the right one (`mirrored_from` in the region config, recorded in the provenance file).
- **Atlas gaps:** there is no lateral or medial cord of the plexus, no choroid or ciliary body, no fat in the orbit, and no lumbosacral trunk. The optic nerve pokes slightly into the eyeball. The plexus is drawn a little too far back, behind the middle scalene; the views that show this say so. Only the upper slips of multifidus are present.
- **Label check:** every labelled slice of the 12 scans was looked at. One doubtful condyle label was removed, and ten pins were moved onto the right tissue.
- All labels are AI drafts and have not been checked by a radiologist.

## Next steps

1. Review and approve or restrict the three source records, the s0197 CT case, the three MRI cases (s0205, s0145,
   s0119) and the shoulder model.
2. Resolve the TypeScript 7.0.2 antivirus block: check whether it is a false positive, or pin another version.
   Then run `npm run typecheck`. The new imaging code has not been type-checked.
3. Publishing path for reviewed imaging: approve a case (rights, privacy, alignment), then a release step that
   copies only its approved annotations, accepted masks and images into the build, guarded by the release gate.
4. Image quality: s0197 is 1.5 mm resampled data, so it looks soft when enlarged. A CT at original resolution needs a
   different source with clear licence and privacy terms.
