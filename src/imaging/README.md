# Imaging viewer (Phase 2, spec 5.2)

Development page: `imaging.html?dataset=<case id>&plane=axial|coronal|sagittal&slice=<n>`.

- `ct-viewer.ts`: reusable Cornerstone3D 5.28 wrapper. It loads a NIfTI volume and an optional labelmap on the same
  grid, and supports axial/coronal/sagittal planes, window/level, slice scrolling, pan/zoom, overlay fill, outline and
  per-label visibility. It also reads the label value and HU under the cursor, can jump to a label's centre, and
  derives orientation letters from the camera.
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

Side-by-side planes or crosshairs, cine, measurement and annotation tools (spec 5.4), MRI and DICOM loading,
and a mobile layout pass.

## Links with the 3D atlas

- **CT → 3D:** the "3D ↗" link on a label opens `./?page=viewer&region=<case region>&structure=<concept>&side=<side>`.
- **3D → CT:** the info panel calls `DataStore.imagingCasesFor()` and links to
  `imaging.html?dataset=<case>&structure=<concept>&side=<side>`. This is dev only.
- The match is by concept ID only. The atlas is a generic body and is not registered to the patient (spec 5.3).
