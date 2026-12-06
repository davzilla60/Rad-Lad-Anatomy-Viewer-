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

Measurement and annotation tools (spec 5.4), MRI and DICOM loading, and a mobile layout pass (on narrow
screens the three planes are small).

## Links with the 3D atlas

- **CT → 3D:** the "3D ↗" link on a label opens `./?page=viewer&region=<case region>&structure=<concept>&side=<side>`.
- **3D → CT:** the info panel calls `DataStore.imagingCasesFor()` and links to
  `imaging.html?dataset=<case>&structure=<concept>&side=<side>`. This is dev only.
- The match is by concept ID only. The atlas is a generic body and is not registered to the patient (spec 5.3).
