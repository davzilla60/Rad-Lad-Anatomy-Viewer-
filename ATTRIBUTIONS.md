# Attributions

## 3D anatomical models

The 3D models in `assets/models/` are **derived works**. They are distributed under
**CC BY-SA 4.0** (https://creativecommons.org/licenses/by-sa/4.0/), except the petrous temporal bone model (CC BY 4.0, see below).

- **Z-Anatomy – The libre 3D atlas of anatomy – CC-BY-SA 4.0**
  https://github.com/Z-Anatomy/Models-of-human-anatomy (commit `4b9e36c7`)
  Gauthier Kervyn (design, 3D, anatomy), Marcin Zielinski (Blender add-on), Lluis Vinent (Unity
  development), Ana Teresa Bigio, Carlos Torres Villar, Paola Perin, Daniele Cossellu, Elisa Vivado,
  Jadwiga Palosz, Shariar Ahmadpour (translations).
- **BodyParts3D – The Database Center for Life Science – CC-BY-SA 2.1 Japan**
  Kousaku Okubo (original model). https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
- **BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International**
  Version 4.0, taken directly from the archive above for the kidneys, suprarenal glands, ureters, renal arteries,
  stomach, jejunum and ileum in the abdomen model, and two heart valve leaflets (anterior mitral and anterior
  tricuspid) in the thorax and heart models.
- **Cranial Nerves and Foramina – University of Dundee, CAHID – CC BY 4.0**
  Included in Z-Anatomy; used for the cranial nerves in the cranial nerve model and wherever they appear in other regions.
- **TotalSegmentator CT dataset – CC BY 4.0**
  Wasserthal J. et al., *Radiology: Artificial Intelligence* 2023, doi:10.1148/ryai.230024; dataset
  doi:10.5281/zenodo.10047292. The maxillary sinuses in the sinus model were made from the air of one
  sinus on case s1406, fitted into the Z-Anatomy maxilla and mirrored (`scripts/models/ct_maxillary_sinus.py`).

**Changes made by Rad-Lad:** structures were selected by region, modifiers evaluated (subdivision
capped, curve detail reduced), world transforms baked, materials replaced with plain tissue
colours, and the result exported to GLB. The geometry itself was not edited, except that the BodyParts3D 4.0 meshes were stretched and moved to fit the
Z-Anatomy body. Exact details for
each file are in `provenance/derived/*.json` and `data/asset-manifest.json`.

### Petrous temporal bone model (`assets/models/regions/petrous-temporal.glb`) – CC BY 4.0

This model contains nothing from Z-Anatomy. It is derived from one specimen (ZETA, a right temporal bone) of the
**OpenEar library**, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), and is itself
distributed under **CC BY 4.0**. Please cite:

> Sieber D, Erfurt P, John S, Ribeiro dos Santos G, Schurzig D, Sørensen MS, Lenarz T. The OpenEar library of
> 3D models of the human temporal bone based on computed tomography and micro-slicing. *Scientific Data* 6,
> 180297 (2019). https://doi.org/10.1038/sdata.2018.297
> Dataset: Zenodo, https://doi.org/10.5281/zenodo.1473724

**Changes made by Rad-Lad:** 13 of the specimen's surfaces were turned from the scanner frame to face like the
other models, centred and converted to metres; the bone surface (7.1 million to 250,000 triangles) and the sinus and
dura surface (101,000 to 40,000) were thinned; plain tissue colours were added. The OpenEar "Scala Vestibuli"
surface also holds the vestibule and semicircular canals and is named so. The petrous CT view uses the same
specimen's cone-beam CT and segmentation (local only, not distributed). Details: `provenance/derived/petrous-temporal.json`.

## Terminology

Latin terms and TA2 identifiers come from *Terminologia Anatomica*, 2nd edition (FIPAT), using
the `TA2.csv` table distributed with Z-Anatomy. Reuse terms are **not yet verified**.

## Not used

- University of Dundee inner ear (CC BY-NC-SA 4.0) and Lissie Cowley kidney (CC BY-NC 4.0):
  non-commercial, excluded. (Z-Anatomy's ear structures may come from the Dundee model, so the inner ear,
  ear bones and eardrum are taken from OpenEar instead.)
- University of Washington brain / white matter models: licence unverified, excluded.
- Z-Anatomy text definitions (Wikipedia-derived, CC BY-SA 3.0): not imported. Rad-Lad writes
  its own educational text.
