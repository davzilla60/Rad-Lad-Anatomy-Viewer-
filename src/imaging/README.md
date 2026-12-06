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
  - the label value and HU under the cursor, jumping every plane to a label's centre, and orientation letters
    derived from the camera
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
**dev server only** serves them at `/local-imaging/` (plugin in `vite.config.ts`, which accepts only the three export
file names). `imaging.html` is not a build input, so `npm run build` and `build:preview` contain neither the page,
Cornerstone3D nor any image data. Before this page can ship, the source data must be approved (manifest), the
labels reviewed, and `lib-cornerstone3d` changed to `bundled-software`.

## Run it

```
python -I scripts/imaging/export_case.py "<…>/Totalsegmentator_dataset_v201" . shoulder-ct-ts-s0197
npm run dev        # then open http://localhost:5173/imaging.html
```

## Not done yet

Measurement tools, mask correction (the editor records what is wrong but cannot repaint a mask), MRI and DICOM loading, and a mobile layout pass (on narrow
screens the three planes are small).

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
  - "Show on CT ↗" opens the learner view (`&learner=1`). It only appears when something is reviewed; otherwise the
    panel says "Not reviewed on CT yet".
  - "Editor ↗" always opens the editor.
  - This is dev only: the block sits behind `import.meta.env.DEV`, and the production bundle is unchanged.
- The match is by concept ID only. The atlas is a generic body and is not registered to the patient (spec 5.3).
