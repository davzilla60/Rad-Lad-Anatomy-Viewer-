# Data model

All content is JSON in `data/`, validated by `npm run validate` against `data/schemas/`.
Content editors change these files; the viewer reads them at runtime.

| File | Holds |
|---|---|
| `anatomy/concepts.json` | Anatomical **concepts** (side-independent): stable `id`, name, Latin, kind, systems, regions, aliases, source IDs, ontology mappings, review status per track |
| `anatomy/instances.json` | A concept on a **reference body** and side: `scaphoid-bone.right@za-adult` → asset + glTF node + dissection depth |
| `anatomy/reference-bodies.json` | Reference bodies (today: `za-adult` and `vh-female`, among others). Male/female/paediatric/variant bodies are added here |
| `anatomy/education/<concept>.json` | Educational fields by level (foundation / intermediate / advanced) and the **Medical Imaging Relevance** block. Every statement has `references` and `review_status` |
| `anatomy/references.json` | Bibliography cited by id |
| `regions/regions.json` | Body regions, availability, and which asset/side/focus the viewer uses. `variant` marks versions of one region (male and female pelvis), which share a switch |
| `regions/hub-nodes.json` | Generated: hub mesh → region |
| `systems/systems.json` | Systems / layers, colour and dissection depth |
| `presets/presets.json` | Saved views: visibility, isolate, opacity, labels, selection, camera, clipping |
| `relationships/relationships.json` | Typed relationships (articulates_with, innervates, supplied_by, …) |
| `links/links.json` | Rad-Lad resource registry. Only `live` links with allowed hosts are shown |
| `imaging/datasets.json` | Phase 2 imaging datasets, cases, annotations (empty) |
| `asset-manifest.json` | Licence/provenance record for every third-party and derived asset |

## Rules

- **IDs are frozen.** A concept ID never changes once published. Renames go in `name`; old IDs go in `redirect_from` so links keep working.
- **Never invent content.** Missing fields are simply not shown. Statements marked `approved` must have references (enforced).
- **Review tracks are separate:** anatomy, education, imaging, rights, publication.
- **Clip positions** (`clipping.position`, URL `clip=axial:0.215`) are fractions of the full extent of the region's model along the plane normal.

## Deep-link parameters

`region, structure, system, side, body, view, mode, preset, labels, isolate, clip, modality, dataset, plane, sequence, slice, page`

Invalid values are ignored with a visible message; unknown structures, planned regions and unavailable sides fall back gracefully.
