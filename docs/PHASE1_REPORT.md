# Phase 1 implementation report — first increment (5 December 2026)

Reported against the Phase 1 release gate in the specification (section 14).

## Acceptance criteria

| Criterion | State | Notes |
|---|---|---|
| Verified approved anatomical assets; no restricted assets in deployed builds | **Partly** | Licence evidence recorded; restricted Dundee inner ear / Cowley kidney excluded by rule and checked by the gate. Assets are *Under review*: **a named Rad-Lad reviewer must approve them** |
| Lightweight full-body hub and reusable regional/systemic viewer; wrist prototype | **Done (preview)** | Hub: 242 skin-region patches mapped to 19 regions. Wrist/hand: 175 right-sided structures |
| Selection, labels, isolation, layers, dissection, basic clipping and presets; accurate naming and laterality | **Done, review pending** | Names are the Z-Anatomy/TA2 English terms. Laterality checked against geometry. Anatomy review still needed |
| Central data schema, education panel, Medical Imaging Relevance fields; persistent IDs and deep links tested | **Done** | 13 JSON schemas; scaphoid entry (draft, from the spec example); IDs frozen with alias/redirect support |
| Attribution panels, asset manifest and release validation operate | **Done** | Per-module attribution panel, credits page, manifest, strict gate |
| Desktop/mobile and Wix test deployment verified | **Partly** | Desktop and phone viewports pass the browser smoke test. **No deployment yet** (needs authorisation); Wix embedding untested |

## Tests performed

- `npm run validate` – all data valid (175 concepts, 175 instances, 4 presets).
- `npm test` – 18 unit tests: URL parsing/round-trip, dissection undo/redo, ID/alias resolution, laterality, bone inventory, search, restricted-structure exclusion, gate behaviour, embed origin checks.
- `tests/e2e/smoke.mjs` – 28 browser checks (Chromium, software WebGL): hub → wrist navigation and back button, deep link via alias, search, isolate, undo/redo, carpal tunnel preset with plane intersections, dissection, system links, bad-link handling, credits, phone layout, no console errors.
- `npm run gate` – fails as intended (13 blockers, listed by the script).

## Licences verified (from the licence texts, not yet signed off)

- Z-Anatomy `License.txt` (commit 4b9e36c7): CC BY-SA 4.0, with named exceptions.
- BodyParts3D: cited by Z-Anatomy as **CC BY-SA 2.1 Japan** (the spec mentions CC BY 4.0 for the current DBCLS archive; Z-Anatomy's adaptation stays under its own terms).
- three.js: MIT.

## Unresolved issues

1. **Approvals:** every asset needs a named reviewer in `data/asset-manifest.json` (`verification.status: "Approved"`, `reviewer`, `publication_status: "publishable"`).
2. **Code licence:** `LICENSE` is a placeholder until Rad-Lad chooses one (spec 7.3).
3. **ShareAlike:** the derived models must stay CC BY-SA 4.0 and be credited (already done in the app).
4. **TA2 terminology:** FIPAT reuse terms unverified; Latin terms come from Z-Anatomy's TA2.csv.
5. **Asset-level provenance:** the wrist structures look BodyParts3D-derived, but Z-Anatomy does not record this per object.
6. **Educational content:** only the scaphoid has text (from the spec's example). It has no references yet and is marked Draft.
7. **Section rendering** is approximate (back-face fill), labelled as such in the UI.
8. **Model size:** wrist GLB 4.0 MB / 177k triangles, uncompressed by design until anatomy is checked. Meshopt/Draco compression is the next performance step.
9. **Left side** not exported yet. The engine supports it; links with `side=left` fall back to the right side with a message.
10. **TotalSegmentator CT/MRI data** on the external drive was not accessible from this session and is untouched (Phase 2).

## Next steps

1. Rad-Lad review of the wrist anatomy, names and laterality; approve or reject manifest entries.
2. Choose the code licence; set allowed embed origins; authorise a Netlify preview deployment and Wix test page.
3. Author and reference educational/imaging content for the carpal bones.
4. Add the left wrist, then the next regions (shoulder, knee, spine) with new extraction configs.
5. Compress models after anatomy sign-off; measure mobile performance.
6. Phase 2: inspect and record the TotalSegmentator downloads (release, DOI, checksums, terms) before any use.
