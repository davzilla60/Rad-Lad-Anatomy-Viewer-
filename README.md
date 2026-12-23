# Rad-Lad Anatomy Engine

Interactive 3D anatomy for medical imaging education: **one anatomical structure, many ways to explore it.**
This repository holds Phase 1 of the [master specification](PROJECT_SPECIFICATION.md): the full-body
navigation hub, one reusable regional/systemic viewer (shown with a right wrist/hand prototype), the
central data model, deep links, and the licensing release gate.

> **Status: preview.** The models are derived from Z-Anatomy / BodyParts3D (CC BY-SA 4.0) and are
> *Under review*. The release gate blocks a public build until a named Rad-Lad reviewer approves
> each asset and Rad-Lad chooses a code licence. See [docs/PHASE1_REPORT.md](docs/PHASE1_REPORT.md).

## Quick start

```bash
npm install
npm run dev          # stages data + models into public/ (preview mode) and starts Vite
```

Open http://localhost:5173/. Example deep links:

- `/?region=wrist&structure=scaphoid` – wrist viewer with the scaphoid selected
- `/?preset=carpal-tunnel` – axial cut through the carpal tunnel
- `/?region=wrist&system=muscular&mode=dissection`
- `/?page=credits` – sources and licences

## Commands

| Command | What it does |
|---|---|
| `npm run validate` | Schema validation and cross-reference checks for everything in `data/` |
| `npm run gate` | Licensing/publication release gate (fails while anything is unapproved) |
| `npm test` | Unit tests (Vitest) |
| `npm run e2e -- http://localhost:5173/` | Browser smoke test (Playwright) against a running app |
| `npm run build:preview` | Validated build that is allowed to contain unapproved assets; shows a PREVIEW banner |
| `npm run build` | Release build: validate → **gate** → stage → build. Fails until everything is approved |
| `npm run data:generate` | Rebuild concept/instance records from extraction sidecars (keeps IDs and curated fields) |

## Layout

```
src/core          data store, URL/deep-link state, Wix bridge, types
src/viewer        AnatomyViewer (Three.js engine) and the regional viewer page
src/navigation    full-body hub
src/dissection    visibility state, undo/redo, layer removal
src/education     structure information panel incl. Medical Imaging Relevance
src/ui            DOM helpers, attribution panel, credits page
src/{imaging,clinical,quizzes,admin,cross-section}  placeholders for later phases
data/             JSON content (schemas in data/schemas) – edit without touching code
assets/models     derived GLB models (CC BY-SA 4.0)
scripts/blender   reproducible extraction from the original Z-Anatomy .blend
scripts/data      record generation, TA2 mapping
provenance/       source records and per-asset extraction sidecars (checksums, node lists)
licenses/         third-party licence texts
```

## Rebuilding the models

The original Z-Anatomy files stay **outside** the repository.

```bash
git clone --depth 1 https://github.com/Z-Anatomy/Models-of-human-anatomy ../sources/zanatomy
unzip ../sources/zanatomy/Z-Anatomy.zip -d ../sources/za
pip install bpy==5.3.0          # Blender as a Python module (Python 3.13)
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/wrist.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/hub.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/shoulder.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/ankle.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/lumbar-spine.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/hip.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/knee.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/elbow.json
# abdomen: also needs the OBJ files from BodyParts3D 4.0 (partof_BP3D_4.0_obj_99.zip), unpacked into one folder
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/abdomen.json --bodyparts3d ../sources/bp3d/obj
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/dental.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/neck.json
# petrous temporal bone (OpenEar specimen ZETA, CC BY 4.0; PLY files taken from ZETA.zip into local/sources/openear-zeta)
"/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --python scripts/blender/build_openear.py -- --source local/sources/openear-zeta --config scripts/blender/configs/petrous-temporal.json --repo .
# head (skull and brain): needs the same BodyParts3D folder for the insula
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/head.json --bodyparts3d ../sources/bp3d/obj
# sinuses: the maxillary sinuses come from a face CT (TotalSegmentator s1406), already made into assets/derived-meshes/;
# to remake them: dump the atlas face bones with scripts/models/dump_atlas_parts.py (in Blender), then
# python scripts/models/ct_maxillary_sinus.py <s1406 ct.nii.gz> <atlas parts .npz> <out folder>
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/sinuses.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/cranial-nerves.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/upper-arm.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/forearm.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/wrist-hand.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/cervical-spine.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/thoracic-spine.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/thigh.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/lower-leg.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/tmj.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/orbit.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/brachial-plexus.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/sacroiliac.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/pituitary-fossa.json
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/pelvis.json --bodyparts3d ../sources/bp3d/obj
# female pelvis (Human Reference Atlas, Visible Human Female, CC BY 4.0): the 10 GLB files listed in the config, in one folder
"/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --python scripts/blender/build_hra.py -- --source <folder> --config scripts/blender/configs/pelvis-female.json
# thorax and heart (heart.json): need the same BodyParts3D folder
python scripts/blender/extract_region.py --source ../sources/za/Z-Anatomy/Startup.blend --config scripts/blender/configs/thorax.json --bodyparts3d ../sources/bp3d/obj
# or with an installed Blender: blender -b --factory-startup --python scripts/blender/extract_region.py -- --source ... --config ...
# Phase 2 imaging (development only; data stays in git-ignored local/): see src/imaging/README.md
python -I scripts/imaging/export_case.py <TotalSegmentator v2.0.1 folder> . shoulder-ct-ts-s0197   # then npm run dev, open /imaging.html
npm run data:generate && node scripts/data/map-ta2.mjs ../sources/zanatomy/TA2.csv && npm run validate
```

Adding a region means adding a config in `scripts/blender/configs/`, a manifest entry in
`data/asset-manifest.json`, and a `viewer` block on the region in `data/regions/regions.json`.
No viewer code changes are needed.

More: [data model](docs/DATA_MODEL.md) · [Wix embedding](docs/WIX_EMBED.md) · [attributions](ATTRIBUTIONS.md) · [data sources](DATA_SOURCES.md)
