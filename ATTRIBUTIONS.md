# Attributions

## 3D anatomical models

The 3D models in `assets/models/` are **derived works**. They are distributed under
**CC BY-SA 4.0** (https://creativecommons.org/licenses/by-sa/4.0/).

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

**Changes made by Rad-Lad:** structures were selected by region, modifiers evaluated (subdivision
capped, curve detail reduced), world transforms baked, materials replaced with plain tissue
colours, and the result exported to GLB. The geometry itself was not edited, except that the BodyParts3D 4.0 meshes were stretched and moved to fit the
Z-Anatomy body. Exact details for
each file are in `provenance/derived/*.json` and `data/asset-manifest.json`.

## Terminology

Latin terms and TA2 identifiers come from *Terminologia Anatomica*, 2nd edition (FIPAT), using
the `TA2.csv` table distributed with Z-Anatomy. Reuse terms are **not yet verified**.

## Not used

- University of Dundee inner ear (CC BY-NC-SA 4.0) and Lissie Cowley kidney (CC BY-NC 4.0):
  non-commercial, excluded.
- University of Washington brain / white matter models: licence unverified, excluded.
- Z-Anatomy text definitions (Wikipedia-derived, CC BY-SA 3.0): not imported. Rad-Lad writes
  its own educational text.
