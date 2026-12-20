# Imaging viewer (Phase 2, spec 5.2)

Development page: `imaging.html?dataset=<case id>&learner=1&layout=three|single&plane=axial|coronal|sagittal&slice=<n>`.
`plane` is the active plane (the one shown in the single layout) and `slice` is its slice.

- `ct-viewer.ts`: reusable Cornerstone3D 5.28 wrapper. It loads a NIfTI volume and an optional labelmap on the same
  grid into three viewports (axial, coronal, sagittal). It supports:
  - a three-plane layout linked by a crosshair, or a single plane
  - window/level shared by all planes, slice scrolling, pan and zoom
  - overlay fill, outline and per-label visibility
  - cine playback of the active plane (in `main.ts`: play/pause, 2–30 slices per second, back-and-forth or loop,
    Space key)
  - the label value and image value under the cursor (HU on CT, signal on MRI), jumping every plane to a label's
    centre, and orientation letters derived from the camera
  - `gridAligned`: lays each plane on the voxel grid instead of the patient axes, for oblique acquisitions (MRI, below)
- The crosshair is a small subclass of Cornerstone's `CrosshairsTool` (`LinkedCrosshairsTool`):
  - Rotation into oblique planes and slab thickness are off, so the planes stay axial, coronal and sagittal.
  - A click moves the crosshair centre directly. Cornerstone's own click-to-jump only works when rotation is on.
  - Camera resets are ignored. Cornerstone resets all three views on any camera reset, and every canvas resize
    triggers one, so without this "go to structure" and window resizes were undone.
- `main.ts`: the page. It reads the case from `data/imaging/datasets.json` and the exported label table from
  `local-imaging/<case>/case.json`.
- `annotation-format.ts`: the annotation record and file format, its runtime check and the reviewer rules. It is
  shared by the page, the dev-server endpoint and the tests. The matching schema is
  `data/schemas/imaging-annotations.schema.json`.
- `annotation-panel.ts`: the annotation editor panel (spec 5.4). It handles the structure picker, your name, the list
  with review status, Go to and Delete, and Save.
- `mask-review-format.ts` and `mask-review-panel.ts`: the mask review record and file format, its rules, and the
  review panel. The matching schema is `data/schemas/imaging-mask-reviews.schema.json`.
- `reviewed.ts` and `learner-panel.ts`: what learners may see (approved annotations, accepted masks) and the learner
  view's panel. `reviewed.ts` is also used by the 3D atlas.
- `shims/events.ts`: browser stand-in for Node's `events` (see the comment in the file).

## Data stays out of Git and out of builds

Cases are exported by `scripts/imaging/export_case.py` to `local/imaging/<case>/`, which is git-ignored. The Vite
**dev server only** serves them at `/local-imaging/` (plugin in `vite.config.ts`, which accepts only the export file
names: `ct.nii.gz` or `mri.nii.gz`, `labels.nii.gz`, `case.json`). `imaging.html` is not a build input, so `npm run build` and `build:preview` contain neither the page,
Cornerstone3D nor any image data. Before this page can ship, the source data must be approved (manifest), the
labels reviewed, and `lib-cornerstone3d` changed to `bundled-software`.

## Run it

```
python -I scripts/imaging/export_case.py "<…>/Totalsegmentator_dataset_v201" . shoulder-ct-ts-s0197
python -I scripts/imaging/export_case.py "<…>/Totalsegmentator_dataset_v300" . shoulder-mri-ts-s0205   # also s0145, s0119
npm run dev        # then open http://localhost:5173/imaging.html (CT) or imaging.html?dataset=shoulder-mri-ts-s0205
```

## MRI

Three shoulder MRI cases, one per standard plane, each a different patient and a single series:

| Case | Plane | Sequence | Side | Voxels (mm) | Tilt |
|---|---|---|---|---|---|
| `shoulder-mri-ts-s0205` | axial | proton density | right | 0.44 × 0.44 × 2.6 | 23° |
| `shoulder-mri-ts-s0145` | oblique sagittal | T2 | right | 3.6 × 0.5 × 0.5 | 38° |
| `shoulder-mri-ts-s0119` | oblique coronal | T2, fat suppressed | **left** (no usable right-sided coronal) | 0.27 × 3.5 × 0.27 | 45° |

The page reads the modality from `case.json` and the acquisition plane from the series record
(`acquisition_plane` in `data/imaging/datasets.json`), and changes these things for MRI:

- **Planes on the voxel grid** (`gridAligned`). Each plane's normal is one of the voxel axes, so the acquired plane
  shows the slices as scanned instead of cutting across them. The axes are assigned to the three planes together
  (the best match over all assignments), with the thick-slice axis kept for the acquisition plane. Choosing per plane
  failed on the 45° coronal, where the coronal and sagittal planes both picked the same axis. The edge letters show
  the tilt.
- **Opens in its acquisition plane, single plane by default.** The other two planes are still available, rebuilt
  from 21–32 slices, so they look coarse.
- **Windows.** MR signal has no fixed scale. The export stores a starting window (1st to 99.5th percentile of the
  non-zero voxels); "Full range" and "More contrast" use it, and window/level drag does the rest.
- **Wording.** The readout shows "signal" instead of HU; the atlas shows "Show on MRI".
- **Other scans of this region** (case information panel) links to the CT and the other MRI planes, keeping the
  structure you arrived with.

Only the humerus, scapula and clavicle have masks on MRI. The rotator cuff, deltoid, labrum and tendons are clearly
visible but can only be taught with hand annotations.

**Two loader bugs worked around** (`fixNiftiSlicePositions()` in `ct-viewer.ts`). `@cornerstonejs/nifti-volume-loader`
5.28 gets the geometry right only for cubic voxels, which is why the CT never showed them:

- It places slice i at `origin + i × (dx·spacing_i, dy·spacing_j, dz·spacing_k)`, where every component should use the
  slice spacing. On s0205 the slices came out 2.26 mm apart instead of 2.6, and annotation positions drifted from the
  NIfTI affine by up to 9 mm.
- It writes `pixelSpacing` as `[spacing_i, spacing_j]`, but Cornerstone reads it as `[between rows, between columns]`,
  i.e. `[spacing_j, spacing_i]`. With unequal in-plane spacing (s0145: 3.6 × 0.5 mm) the image was squeezed to a sliver.

The function rewrites each slice's metadata after loading. Checked on all three MRI cases: a saved landmark's
patient-space point equals the NIfTI affine applied to its voxel index (to 0.01 mm) and lies on the right mask, and
each mask's slice range matches the label file. The CT's slice ranges are unchanged.

## Compare view

`compare.html?region=<id>&left=<case>&right=<case>[&structure=<concept>][&side=left|right][&learner=1]` shows two
scans of a region side by side, usually a CT next to an MRI. Every region with two or more registered scans in
`data/imaging/datasets.json` gets it, with nothing set per region: the Compare tile in the viewing-mode switch, the
"Compare side by side" link under "Other scans of this region", and a link in the body page's region summary all
open it. With no `left`/`right` it opens the region's CT next to its MRI (the same side first), else its first two
scans.

- Each side is the normal imaging page in a frame (`imaging.html?dataset=<case>&compare=1`), with its own plane,
  slice, window and label controls. In compare mode the page hides its header and case panel.
- The two scans are different patients, so they are linked by structure, not by slice. Going to a structure on
  one side (a label name, or "Go to" on an annotation) sends its concept and side to the other side, which goes to
  the same structure if it is labelled there: an annotation first, then a mask, the same side first. The bar
  above lists the structures labelled on both scans; a structure labelled on different sides of the body (a right
  ankle CT and a left ankle MRI) is listed once, without a side.
- The frames and the compare page exchange messages only with each other, on the same origin.
- On phones each scan opens in a single plane and the controls sit below the image.

## Not done yet

Measurement tools, mask correction (the editor records what is wrong but cannot repaint a mask), DICOM loading, and
a mobile layout pass for the single-scan page (on narrow screens the three planes are small).

## Annotation editor (spec 5.4, first version)

- **Drawing.** Choose a structure from the concept list, or click a label name. Then pick Landmark, Arrow or Outline
  under "Left button" and draw on any plane. The drawing tools stay disabled until a structure is chosen.
  - Landmark is Cornerstone's `ProbeTool`, Arrow is `ArrowAnnotateTool`, and Outline is `PlanarFreehandROITool`.
  - They show the structure name only, with no intensity statistics.
  - Drag a handle to edit. Select an annotation and press Delete to remove it.
- **Storage.** Saving writes `data/imaging/annotations/<case>.json` through the dev server
  (`PUT /__dev/annotations/<case>`, plugin in `vite.config.ts`).
  - The endpoint only exists on the dev server.
  - It refuses cross-origin requests and anything that fails `checkAnnotationFile`.
  - It writes to a temporary file and then renames it.
- **Coordinates.** Each point is stored in patient space (LPS, mm) and as fractional CT voxel indices. Never screen
  pixels, so annotations stay in place under zoom, pan, resize and layout changes. Each record also stores:
  - the plane and slice index it was drawn on
  - the camera direction
  - the case, series, concept and side
- **Review.** Everything starts as `draft`. Setting `approved` or `rejected` requires your name and records it with
  the date. `npm run validate` checks the files against the schema and checks that each case and concept exists.
- **Not in builds.** `stage.mjs` leaves `data/imaging/annotations/` out of `public/`, and the page and panel are not
  build inputs.
- **The registry field.** The `annotations: []` field reserved in `data/imaging/datasets.json` (Phase 1) stays
  empty. Annotations live in one file per case, so the editor never rewrites the shared registry, and each record
  carries the reserved required fields (`id`, `case`, `concept`, `coordinate_space`, `review_status`).

## Mask review (spec 5.4 step 3, 5.3 level 2, 8.3)

TotalSegmentator masks are automatic segmentations, so none counts as checked until a named reviewer accepts it.

- **Panel.** The Mask review panel steps through the case's labels: Previous, Next, and "Next without a decision".
  Clicking a label name on the left also selects it.
  - "Show only this mask" hides the other labels (the label checkboxes follow).
  - First slice, Centre and Last slice move the active plane to the mask's extent. The panel shows that range for the
    active plane. Use them in each plane, together with the slider, cine and the fill and outline controls.
- **Decision.** Not reviewed, In review, Accepted, Needs correction or Rejected, plus issue tick boxes and notes.
  - Accepted, Needs correction and Rejected need your name (the "Your name" field in Annotations) and record it with
    the date.
  - Needs correction and Rejected need at least one issue or a note. Accepted cannot list issues.
  - The label list shows ✓ accepted, ! needs correction, ✗ rejected, ? out of date.
- **Storage.** "Save reviews" writes `data/imaging/mask-reviews/<case>.json` through the dev server
  (`PUT /__dev/mask-reviews/<case>`, the same plugin and checks as annotations). One record per label value, in label
  order, including the ones not yet reviewed.
- **Tied to the mask file.** Each record stores the SHA-256 of the `labels.nii.gz` it was made on (from `case.json`).
  If the case is re-exported with different masks, earlier decisions show as out of date and no longer count; any
  change starts a new review, keeping issues and notes.
- **Not in builds.** `stage.mjs` leaves `data/imaging/mask-reviews/` out of `public/`. `npm run validate` checks the
  files against the schema and checks the case and concept references.
- **Slice ranges.** They come from each label's voxel bounding box (one pass over the label array, cached with the
  centroids). Writing this found that `sliceAt` had the wrong sign for points off the current slice; it is fixed and
  checked in all three planes.

## Learner view (spec 5.3 levels 1 and 2, editor step 4)

`imaging.html?dataset=<case>&learner=1` shows the case as a learner would see it. It is a development-only preview
while the case is a draft.

- **Only reviewed items.** Approved annotations that carry a reviewer name and date, and masks accepted on the labels
  file now loaded (same checksum). Drafts, items in review, rejected items, masks needing correction and out-of-date
  decisions stay in the editor. The rules are in `reviewed.ts` and covered by `tests/reviewed.test.ts`.
- **Read-only.** The drawing buttons are hidden and the annotation tools are only drawn (`CtViewer.setReadOnly`), so
  markers cannot be moved or deleted. The editor and mask review panels are not loaded. Only accepted labels are
  listed and drawn.
- **Panel.** "Reviewed on this scan" lists each approved annotation and accepted mask with its reviewer and date, a
  Go to button and a "3D ↗" link to the same structure in the atlas. Clicking a marker on the image highlights it in
  the list.
- **From the atlas.** Arriving with `structure` and `side` goes to that structure's approved annotation (same side
  first), else its accepted mask. If nothing is reviewed, the page says so.
- **Switching.** The editor has a "Preview the learner view" link, and the learner view an "Open the editor" link.

## Links with the 3D atlas

- **CT → 3D:** the "3D ↗" link on a label opens `./?page=viewer&region=<case region>&structure=<concept>&side=<side>`.
- **3D → CT:** the info panel calls `DataStore.imagingCasesFor()`, then `loadReviewedCase()` and `reviewedFor()` from
  `reviewed.ts`. It reports what is reviewed for the selected structure ("1 approved annotation, mask accepted").
  - "Show on CT ↗" (or MRI) opens the learner view (`&learner=1`). It only appears when something is reviewed;
    otherwise the panel says "Not reviewed on CT yet" (or MRI).
  - "Editor ↗" always opens the editor.
  - This is dev only: the block sits behind `import.meta.env.DEV`, and the production bundle is unchanged.
- The match is by concept ID only. The atlas is a generic body and is not registered to the patient (spec 5.3).

## Viewing-mode switch (3D, X-ray, CT, MRI)

`src/ui/mode-switch.ts` adds three tiles to the top bar of the atlas and the imaging page: **3D Anatomy** (cube),
**X-ray Anatomy** (film with a bone), **CT Anatomy** (gantry) and **MRI Anatomy** (scanner). Each tile is one link with an icon and a text label.

- **What it keeps:** the region, and the structure and side where the target page supports them. CT and MRI open the
  first registered case of that region and modality, preferring the same side (or a case with both sides).
  `&learner=1` is kept between CT and MRI.
- **States:** the current mode is highlighted (`aria-current="page"`). A mode with no case for the region is greyed out
  and says why ("No CT scan of the wrist yet", or "Choose a region first" on the home page). It can still be focused.
- **Keyboard:** Tab, or Left/Right/Home/End between tiles, then Enter.
- **Sizes:** the word "Anatomy" is dropped below 1640 px wide. Below 820 px the switch takes its own full-width row.
  Below 420 px the icon sits above the text. Animations are off with reduced motion.
- The links are refreshed on hover, focus and click, and the atlas fires `radlad:url` when its URL changes, so they
  follow the current selection.
- Dev only: the atlas loads the module behind `import.meta.env.DEV`. The preview build has no switch code.

## X-ray view (`xray.html`, `src/xray/`)

Four shoulder radiographs with bone labels. Each case is listed in `data/imaging/radiographs.json`, with its view,
side, image checksum and label points. The images themselves are in `local/imaging/<case>/xray.jpg` (outside Git) and
only the dev server sends them.

| Case | View | Side | Labels |
| --- | --- | --- | --- |
| `shoulder-xr-y-r1` | Scapular Y (lateral) | right ("Dx" marker) | 8 |
| `shoulder-xr-grashey-r1` | Grashey (true AP) | right (display convention) | 10 |
| `shoulder-xr-axillary-1` | Axillary (lateral), colour-tinted | not known | 6 |
| `shoulder-xr-ap-wide-1` | AP with upper chest, colour-tinted | right (display convention) | 11 |

- **Labels:** each label is a point in image pixels, a name, a `concept`, and a `confidence` ("clear" or
  "probable"; probable labels have dashed outlines). The `concept` is the bone it belongs to, used for the 3D link;
  ribs, the spine and the joint have none.
- **Label modes:**
  - **Names:** name tags in two columns at the image edges, spread so they never overlap.
  - **Test me:** numbered pins, with the names hidden in the list until revealed.
  - **Off:** only the label picked in the list.
- **Image:** pan, zoom, brightness, contrast, invert and greyscale. Greyscale is on by default for the two
  colour-tinted images.
- **Links:** opening the page with `structure=<concept>` picks the first label for that bone. The switch carries the
  picked label's bone to 3D, CT and MRI.
- **Placement:** the label points were placed by Claude from the images and checked by drawing them on each image. A
  radiologist has not reviewed them.
- **Validation:** `npm run validate` checks the file against `imaging-radiographs.schema.json`, that case ids are
  unique, that concepts are known, and that points are inside the image.

## Ankle MRI (second region, imaging only)

Three left-ankle MRI cases (`ankle-mri-ts-s0458` sagittal, `ankle-mri-ts-s0405` coronal, `ankle-mri-ts-s0165` axial)
are registered in `data/imaging/datasets.json` and exported to `local/imaging/` with
`scripts/imaging/export_case.py`. The MRI model has no ankle classes, so the label table is empty and every structure
needs a hand annotation. Each case opens in its acquired plane and lists the other two under "Other scans of this
region".

Draft landmarks for the ankle CT and the three MRIs are in `data/imaging/annotations/` (step 18 of
`docs/PHASE2_REPORT.md`). They were placed by Claude, not a radiologist, and are all "unreviewed": approve, move or
delete them in the editor before teaching use.

**2D MRI is shown only in its acquired plane.** Every MRI series here is thick 2D slices, which cannot be honestly
rebuilt in other planes, so an MRI case with an `acquisition_plane` has no three-plane layout and ignores `layout=three`
or another `plane` in the link. The other plane buttons (marked ↗) open the region's MRI acquired in that plane,
keeping the structure, side and learner view, or are greyed out when there is none. This applies to the shoulder MRIs
too. CT is unchanged (three planes). There is no 3D ankle model yet, so the 3D tile is greyed out ("No 3D model of the ankle yet"); the switch
now only links to 3D when the region has an available (or preview-available) viewer.

**Cropped cases.** A series may carry `crop` (`voxels` box on the source grid, end-exclusive, and the resulting
`shape`). `scripts/imaging/export_case.py` then writes the image and labels cut to that box (no resampling) and records
the written file's SHA-256 with the source's. Annotation voxel indices are on the cropped grid. `crop.start_voxel`
sets where the crosshair starts. Used for the ankle CT (`ankle-ct-z14283402-36h`), cut to the feet. A source in DICOM is first converted with
`scripts/imaging/dicom_to_nifti.py` (uncompressed `.nii`, so its checksum is repeatable); the export always writes a
compressed viewer copy.

## Body page: region summaries (dev only)

Clicking a region on the body (or in the list) shows what exists for it: the 3D viewer, and each X-ray, CT and MRI
with a link, plus links to the other regions that have content. Regions with scans but no 3D model are blue and
tagged "scans only" (e.g. the ankle). The imaging list comes from `regionImaging()` in `src/ui/mode-switch.ts`, loaded
only by the dev server (`app.setImaging`), so builds show the body page as before.
