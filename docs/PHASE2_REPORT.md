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

## Next steps

1. Review and approve or restrict the three source records, the s0197 case and the shoulder model.
2. Resolve the TypeScript 7.0.2 antivirus block: check whether it is a false positive, or pin another version.
   Then run `npm run typecheck`. The new imaging code has not been type-checked.
3. Publishing path for reviewed imaging: approve a case (rights, privacy, alignment), then a release step that
   copies only its approved annotations, accepted masks and images into the build, guarded by the release gate.
4. Image quality: s0197 is 1.5 mm resampled data, so it looks soft when enlarged. A CT at original resolution needs a
   different source with clear licence and privacy terms.
