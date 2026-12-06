# Imaging viewer (Phase 2, spec 5.2)

Development page: `imaging.html?dataset=<case id>&layout=three|single&plane=axial|coronal|sagittal&slice=<n>`.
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

Measurement tools, mask review (editor step 3), MRI and DICOM loading, and a mobile layout pass (on narrow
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

## Links with the 3D atlas

- **CT → 3D:** the "3D ↗" link on a label opens `./?page=viewer&region=<case region>&structure=<concept>&side=<side>`.
- **3D → CT:** the info panel calls `DataStore.imagingCasesFor()` and links to
  `imaging.html?dataset=<case>&structure=<concept>&side=<side>`. This is dev only.
- The match is by concept ID only. The atlas is a generic body and is not registered to the patient (spec 5.3).
