# Rad-Lad Anatomy Engine — Master Specification v1.0

> Source: *Rad-Lad Anatomy Engine – Master Specification*, Version 1.0, 5 December 2026 (Word document supplied by Rad-Lad). This Markdown copy is kept in the repository as the project reference, as the specification requires. The Word document remains the authoritative version.

RAD-LAD / DEVELOPMENT HANDBOOK

Anatomy Engine

Master project description and implementation instructions

Version 1.0 • 5 December 2026

Build a scalable, interactive anatomy education platform that connects
the structure and function of the human body with clinical anatomy and
medical imaging. One anatomical structure. Many ways to explore it.

## Three-phase delivery plan

-   Phase 1 --- Establish the Z-Anatomy framework: full-body navigation,
    reusable regional and systemic viewers, educational data, licence
    controls and deep links.

-   Phase 2 --- Integrate commercially compatible regional imaging
    datasets and annotations; prioritise X-ray, CT and MRI.

-   Phase 3 --- Connect Rad-Lad pages, anatomical relationships,
    functional and clinical modules, quizzes and administration tools.

## Non-negotiable requirements

-   Commercial use, public redistribution and required adaptation must
    be permitted for every incorporated resource. Exclude
    non-commercial, research-only and unverified assets.

-   Use one reusable engine and persistent anatomical identifiers; avoid
    duplicating viewer code.

-   Prioritise accurate anatomy, reviewed educational content,
    accessibility, mobile performance and visible attribution.

-   Build imaging and hyperlink infrastructure in Phase 1; populate
    progressively in later phases.

## How to use this document

Copy the full specification into Codex or another development
environment. Instruct the developer to start with Phase 1 only, use a
separate repository and report implementation results against the
acceptance criteria. Keep this document as the project reference; save a
matching PROJECT_SPECIFICATION.md in the repository.

# 1 | Phase 1 --- anatomical foundation

## 1.1 Source and prepare anatomical assets

Use Z-Anatomy as the primary atlas and BodyParts3D as a supplementary
source. Download and inspect the original source files locally; do not
publish the unfiltered collection. Verify provenance and licensing at
individual asset level before exporting approved models.

-   Use Blender and Python scripts to extract named anatomical meshes by
    region and system. Preserve original identifiers, laterality,
    coordinate system, scale, orientation and relationships.

-   Assign stable Rad-Lad IDs; map to source IDs and established
    terminology where feasible. Separate reference bodies from
    anatomical concepts.

-   Export GLB/glTF with individually selectable meshes. Generate
    simplified navigation assets and detailed regional assets; compress
    only after checking anatomy.

-   Maintain reproducible processing scripts, versioned source
    manifests, source licence evidence, modification logs and checksums.
    Keep large originals outside the main code repository.

## 1.2 Full-body navigation

Develop a lightweight interactive body on the anatomy landing page.
Users can rotate, pan, zoom, select standard anatomical views, highlight
a region and click through to its dedicated Wix page or viewer route.
Provide search, system toggles, reset, fullscreen and equivalent text
navigation. On touch screens use explicit selection rather than
hover-only controls.

## 1.3 Regional and systemic coverage

Support head, brain, skull, face, eyes/orbits, ears, nose/sinuses, oral
cavity, TMJ, neck and cervical spine; thorax, ribs/sternum,
lungs/pleura, mediastinum, heart, great vessels, diaphragm, breasts and
thoracic spine; abdomen, abdominal wall, liver, biliary tract, pancreas,
spleen, gut, kidneys/adrenals, retroperitoneum, lumbar spine, sacrum,
pelvis, pelvic floor and reproductive organs; shoulder, upper arm,
elbow, forearm, wrist, hand/fingers; hip, thigh, knee, lower leg, ankle,
foot/toes.

System views: skeletal, articular, muscular, cardiovascular (arterial
and venous), central and peripheral nervous, respiratory, digestive,
urinary, endocrine, lymphatic, reproductive, integumentary and sensory.
Use the same data and meshes where appropriate. Support future
independently validated male, female, paediatric, pregnancy,
developmental and variant models without redesigning the engine.

# 2 | Viewer and learning experience

## 2.1 Universal regional/systemic viewer

-   Use one configurable Three.js viewer: rotate, zoom, pan, select,
    highlight, isolate, hide/show, adjust opacity, toggle labels and
    layers, search, focus camera, standard views, reset and fullscreen.

-   Load regional/system manifests on demand; render only necessary
    structures. Support touch and keyboard navigation and a responsive
    information panel.

-   Virtual dissection: remove superficial or individual structures,
    restore, undo/redo, isolate compartments and reset. Label this as a
    model visibility demonstration, not a surgical simulation.

-   Cutting planes: axial, coronal, sagittal and oblique; adjustable
    position/orientation, reset, intersected structure identification.
    Distinguish hollow clipping from true section surfaces; implement
    accurate section rendering where feasible.

-   Presets: visibility, camera, opacity, labels, selected structure and
    clipping state; assign persistent IDs. Examples: rotator cuff,
    brachial plexus, carpal tunnel, Circle of Willis, coronary arteries,
    portal system, mediastinum, knee ligaments, lumbar roots and pelvic
    floor.

## 2.2 Educational interface

For a selected structure show only relevant, reviewed fields: Overview;
Anatomy; Function; Anatomical relationships; Blood supply; Innervation;
Surface anatomy; Clinical relevance; Medical Imaging Relevance; Related
structures and resources; References and attribution. Keep the panel
usable during model manipulation; collapse on mobile.

Provide foundation (name, location, basic function), intermediate
(relationships, attachments, supply, innervation and basic imaging) and
advanced (clinical applications, variants, biomechanics, detailed
radiological anatomy and pitfalls) levels. Content is progressively
authored; never invent missing details.

## 2.3 Learning modes and future expansion

Support Explore, Dissection, Function, Imaging, Clinical and Quiz modes.
Initially populate Explore and basic Dissection; hide unavailable
content. Prepare extensible components for 3D animation, SVG, video,
sliders, diagrams and stepwise teaching of joint motion, muscle
contraction, circulation, respiration, nerves, renal filtration,
digestion, endocrine function and development.

Clinical modules will connect normal structure and function to injury,
disease, functional consequences, imaging and relevant Rad-Lad material.
Examples: scaphoid fracture, radial nerve injury, rotator cuff tear, ACL
injury, coronary occlusion and spinal nerve compression.

# 3 | Medical Imaging Relevance

Make Medical Imaging Relevance a dedicated structure-level section from
Phase 1, even before real images are added. Write original, referenced
educational explanations, review them for accuracy, and populate them
progressively.

## Required content where applicable

-   Modality relevance: explain which of X-ray, CT, MRI, ultrasound,
    fluoroscopy, angiography or nuclear medicine can demonstrate the
    structure, including strengths and limitations.

-   Appearance: radiographic density and superimposition, CT
    attenuation, MRI sequence-dependent signal, ultrasound echogenicity,
    contrast enhancement and key landmarks.

-   Projections and planes: relevant standard and specialised
    radiographic views, axial/coronal/sagittal/oblique planes,
    reconstructions and MRI sequences.

-   Positioning and protocols: anatomical influences on patient
    position, limb rotation, beam centring, coverage, MRI planning and
    transducer placement.

-   Clinical imaging relevance: fractures, dislocations, tendon/ligament
    injury, vascular or nerve conditions, organ pathology and anatomical
    variants.

-   Pitfalls: artefacts, partial volume, superimposition, normal
    variants, accessory ossicles and mimics; avoid misleading
    generalisations.

-   Related resources: links to positioning guides, protocols,
    simulators, pathology, cases and quizzes (populate in Phase 3).

## Example: scaphoid

Anatomy: radial side of the proximal carpal row; articulates with the
radius, lunate, capitate, trapezium and trapezoid. Function: contributes
to carpal stability and force transmission. Clinical relevance: proximal
pole vascular vulnerability and risk of non-union.

Medical Imaging Relevance: dedicated scaphoid radiographs can reduce
foreshortening; CT demonstrates cortical fracture lines, displacement
and alignment; MRI is useful for occult fractures and marrow changes.
Initial radiographs can miss an acute fracture. Link to wrist X-ray, CT,
MRI, scaphoid fracture and wrist simulator when available.

This is an example content entry, not patient-specific diagnostic or
protocol guidance. All published educational statements require
supporting references and clinical review.

# 4 | Data, links and architecture

## 4.1 Central anatomical data model

Use schema-validated JSON initially. Separate anatomical concepts,
laterality/reference-body instances, mesh assets, region/system
membership, education, typed relationships, presets, imaging cases and
annotations, links, citations and licence records. Keep stable IDs
independent of names, filenames or URLs. Maintain aliases, source IDs
and optional ontology mappings.

Structure records should include name, synonyms, Latin term,
region/system, laterality, location, shape, composition, relationships,
articulations, compartments, surface landmarks, variants, function,
actions, origins/insertions, innervation, arterial supply,
venous/lymphatic drainage, clinical conditions, imaging relevance,
educational levels, resource links, references, provenance and review
status. Display applicable fields only.

## 4.2 Deep links from day one

Implement URL routing and Copy Link to Structure. Example routes
(illustrative, not live): /explore?region=wrist&structure=scaphoid;
/explore?system=cardiovascular; /explore?preset=circle_of_willis.
Support region, structure, system, side, reference body, view, mode,
preset, labels, isolate, clipping state, modality, dataset, plane,
sequence and slice. Validate parameters and handle missing content
gracefully. Links should load the appropriate model, highlight the
structure, focus the camera and display its information.

## 4.3 Technology and storage

Blender/Python for processing; GLB/glTF for models; Three.js with
TypeScript or JavaScript, HTML and CSS for browser viewer; JSON for
initial content; Cornerstone3D for future imaging; GitHub for version
control; Netlify for deployment; Wix for embedding. Use external object
storage for large approved imaging and model assets when required; do
not commit bulk source archives.

Repository: Rad-Lad-Anatomy-Engine. Keep
src/{core,viewer,navigation,dissection,cross-section,imaging,education,clinical,quizzes,admin};
data/{anatomy,regions,systems,presets,relationships,imaging,links,licensing};
assets/{models,animations,imaging}; scripts; tests; docs; licenses;
provenance. Add a README and setup instructions. Keep code, source
assets and derived assets distinct.

## 4.4 Wix and performance

Use a shared HTTPS-hosted application embedded into Wix. Configure
regional routes, parameter forwarding, responsive iframe sizing,
fullscreen and approved cross-origin messaging; validate message origin
and URLs. Test navigation in both directions. Lazy-load assets, cache
appropriately, handle network errors and use accessible controls and
text alternatives.

# 5 | Phase 2 --- medical imaging integration

## 5.1 Dataset acquisition and preparation

The TotalSegmentator CT and MRI downloads are planned Phase 2 inputs.
Record the exact downloaded release, original URL/DOI, checksum, licence
and terms; keep archives local and quarantined until reviewed. Inspect
whether the files are image datasets, segmentation masks, model weights
or software. Their permissions are separate. Do not upload bulk archives
to GitHub or Netlify.

-   Select a small representative, de-identified case per region;
    inspect orientation, laterality, voxel spacing, image affine,
    sequence and image/mask alignment. Prefer reviewed normal anatomy;
    identify pathology and cadaveric specimens.

-   Map source segmentation labels to stable Rad-Lad structure IDs.
    Retain original image geometry and transformation records when
    converting formats, reconstructing or exporting. Preserve label
    alignment; use suitable interpolation for masks.

-   Verify licence, patient privacy, image rights, annotation rights and
    any data-use terms independently. Reject unapproved assets.

-   Start with wrist/hand (existing KU Leuven resource), then shoulder,
    knee, lumbar/cervical spine, thorax, abdomen/pelvis, brain and
    cardiovascular anatomy; adjust according to available approved data.

## 5.2 Reusable medical imaging viewer

Use Cornerstone3D where appropriate; support DICOM, NIfTI or prepared
web formats, image scrolling, zoom/pan, window/level, planes, sequences,
annotations, segmentation overlays, opacity, labels, cine loops,
side-by-side comparison and metadata. Prioritise X-ray, CT and MRI;
extend later to ultrasound, fluoroscopy, angiography, nuclear medicine,
PET/CT, SPECT/CT and dental imaging.

## 5.3 Three levels of linking

-   Level 1: manually reviewed landmarks, arrows and outlines linked to
    anatomical IDs. Bidirectional selection between image markers and
    atlas.

-   Level 2: reviewed patient-specific segmentation overlays across
    slices, with opacity controls.

-   Level 3: patient-specific 3D reconstruction or validated spatial
    registration. Never imply precise geometric synchronisation between
    generic Z-Anatomy and unrelated patient scans.

## 5.4 Annotation editor

Create a private editor for selecting structures, placing/editing
landmarks and outlines, assigning slices, importing masks and saving
reviewed annotations. Use image or physical coordinates, not screen
coordinates; maintain correct position during zoom, pan and resize.
Store dataset ID, series/slice identifiers, orientation and review
status.

# 6 | Phase 3 --- interconnectivity

## 6.1 Website links and relationships

Populate the link registry progressively. Link existing Rad-Lad X-ray
positioning, CT/MRI protocols, ultrasound, pathology, clinical cases,
simulators, animations and games directly to anatomical structures or
presets. Provide reverse links and easy return navigation. Do not
hard-code individual relationships in viewer logic.

Implement typed relationships: articulates with, originates from,
inserts onto, innervates, supplied by, drains into, passes through,
branches from, adjacent to, superficial/deep to and part of. Selecting a
relationship updates the viewer or opens a different region. Add a
visual relationship explorer when useful.

## 6.2 Administration

Develop a private Rad-Lad Anatomy Manager with authentication,
role-based permissions, drafts, previews, persistent storage, change
history and controlled publication. Manage descriptions, Medical Imaging
Relevance, clinical/functional content, models, images, annotations,
presets, hyperlinks, quizzes, citations and licences. In Phase 1 provide
schema documentation and validation scripts so content can already be
edited without touching the viewer.

## 6.3 Functional and clinical expansion

Add interactive demonstrations of joint motion, muscle actions, heart
and pulmonary circulation, neural pathways, respiration, renal
filtration and other physiology. Use diagrams when clearer than 3D
animation. Develop clinical cases that connect anatomy, function,
pathology, imaging and Rad-Lad resources. All content requires review.

## 6.4 Gamification

Add 3D and imaging identification, muscle action and attachment
matching, nerve and vascular pathway tracing, anatomical reconstruction,
missing-structure puzzles, timed challenges and multimodality
comparisons. Introduce regional, systemic, clinical and imaging mastery
achievements; integrate existing Rad-Lad progression where appropriate.
Defer complex account infrastructure until justified.

## 6.5 Link and content maintenance

Validate IDs, aliases, relationship targets and URLs. Retain redirects
for renamed structures. Keep missing resources hidden or marked
unavailable; avoid broken navigation. Track anatomy review, educational
review, imaging review, licensing approval and publication
independently.

# 7 | Commercial licensing policy

Mandatory release gate: every incorporated third-party asset must permit
commercial use, public web redistribution and the modifications actually
required. Public access, GitHub availability or educational intent is
not permission. Do not import restricted material into the distributable
asset collection.

## 7.1 Licence decision rules

-   Generally suitable after verification: public domain, CC0, CC BY, CC
    BY-SA, MIT, BSD, Apache 2.0. Preserve notices, citations, changes
    and any applicable ShareAlike conditions.

-   Exclude CC BY-NC, CC BY-NC-SA, CC BY-NC-ND, research-only,
    academic-only, personal-only, unlicensed, ambiguous or
    redistribution-prohibited assets. Exclude no-derivatives material
    from adaptation unless separately authorised.

-   GPL/AGPL and similar software can allow commercial use but require
    review of source distribution/network obligations. Distinguish
    offline tools such as Blender from bundled software and hosted
    services.

-   Check exact release, every incorporated asset, dependencies, fonts,
    icons, audio, illustrations, text, ontology data, AI code and model
    weights separately. Do not assume a repository-level licence covers
    third-party components.

## 7.2 Z-Anatomy mixed-source restrictions

Review the original License.txt and provenance before model extraction.
General Z-Anatomy assets have been described as CC BY-SA 4.0, with
exceptions. Exclude the identified University of Dundee inner ear (CC
BY-NC-SA 4.0) and Lissie Cowley kidney (CC BY-NC 4.0) models unless
separate commercial permission is obtained. Verify University of
Washington brain/white matter models; Dundee cranial nerves/foramina are
reported CC BY 4.0 but still require asset-level confirmation.
Investigate original BodyParts3D replacements. A newer BodyParts3D
licence does not automatically relicense Z-Anatomy adaptations.

**Z-Anatomy licence ---**
[https://github.com/Z-Anatomy/Models-of-human-anatomy/blob/master/License.txt](https://github.com/Z-Anatomy/Models-of-human-anatomy/blob/master/License.txt)  
Retain required original contributor acknowledgements and evidence.

**BodyParts3D archive ---**
[https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html)  
CC BY 4.0 reported for current downloadable data; verify the precise
source files and archive notice.

## 7.3 Original Rad-Lad code

Rad-Lad must explicitly choose its own code licence. Do not
automatically open-source original code or apply the atlas licence to
independently developed code. Assess combined-work obligations and keep
code/assets identifiable. ShareAlike does permit commercial use but
adapted covered material must satisfy its licence conditions.

# 8 | Attribution, privacy and release controls

## 8.1 Asset manifest

For every third-party asset record: unique asset ID, title, type,
author/organisation, copyright holder, source URL, DOI, repository,
version/commit, licence and URL, copyright notice, required
wording/citation, commercial/redistribution/adaptation permissions,
ShareAlike/copyleft obligations, additional terms, source evidence,
verification date/reviewer, modifications, verification and publication
status. Record source and derivative relationships and applicable
licences.

Use statuses Unverified, Under review, Approved, Restricted and
Rejected. Only approved assets may enter a public build. Automated
checks must fail publication for missing records or unresolved
permissions; manual review remains mandatory for unclear terms.

## 8.2 Website and repository attribution

Automatically generate an expandable "Sources, Attribution and
Licensing" panel in each module, with title, author, original
repository/DOI, copyright, citation, licence link, notices and Rad-Lad
modifications. Provide a global credits page and more prominent notices
where required. Preserve original contributor acknowledgements,
including Z-Anatomy, BodyParts3D and all applicable third-party authors.

Maintain LICENSE (chosen by Rad-Lad), THIRD_PARTY_NOTICES.md,
ATTRIBUTIONS.md, DATA_SOURCES.md, CITATION.cff, licenses/, provenance/
and data/asset-manifest.json. Preserve required licence texts and
versioned dependency inventory. Do not apply a blanket licence to
differently licensed materials.

## 8.3 Privacy and educational accuracy

Verify consent and data-use agreements independently of copyright.
Review DICOM metadata, burned-in identifiers, private tags, derived
assets and facial identifiability; do not publish identifiable or
prohibited data. Record de-identification procedures. Write original
referenced educational text rather than copying textbooks. Do not treat
AI-generated text or segmentation as verified.

## 8.4 Testing and quality assurance

Review geometry, laterality, orientation, terminology, relationships,
functions, clinical/imaging explanations and source references. Test
desktop/mobile browsers, accessibility, model picking, camera, layers,
clipping, presets, deep links, Wix embed, performance, error recovery,
image/mask alignment and attribution display. Maintain automated tests
and separate review statuses for anatomy, education, imaging, rights and
publication.

# 9 | Repository register --- primary sources

Research shortlist, not an asset-level licensing audit. Confirm the
exact release and intended commercial use, adaptation and redistribution
before incorporation. The links below are retained for future
development.

**Z-Anatomy models ---**
[https://github.com/Z-Anatomy/Models-of-human-anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy)  
Primary atlas; mixed-source licences, generally CC BY-SA 4.0 with
exceptions.

**Z-Anatomy Unity ---**
[https://github.com/Z-Anatomy/Unity-app_Z-Anatomy](https://github.com/Z-Anatomy/Unity-app_Z-Anatomy)  
Development reference; verify individual components.

**Z-Anatomy website ---**
[https://www.z-anatomy.com/](https://www.z-anatomy.com/)  
Project information.

**BodyParts3D ---**
[https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html)  
Supplementary meshes; CC BY 4.0 reported for current archive.

**Human Reference Atlas ---**
[https://humanatlas.io/](https://humanatlas.io/)  
Reference organs; check specific objects.

**Open Anatomy Project ---**
[https://www.openanatomy.org/atlas-pages/](https://www.openanatomy.org/atlas-pages/)  
Brain, knee, head/neck, ear, liver and thorax atlases; atlas-specific
terms.

**Visible Human Project ---**
[https://www.nlm.nih.gov/research/visible/index.html](https://www.nlm.nih.gov/research/visible/index.html)  
CT, MRI and anatomical photography; NLM describes data as public domain;
verify intended use.

**TotalSegmentator CT v2 ---**
[https://zenodo.org/records/10047292](https://zenodo.org/records/10047292)  
Original CT and segmentation masks; CC BY 4.0 reported.

**TotalSegmentator CT v3 ---**
[https://zenodo.org/records/22688904](https://zenodo.org/records/22688904)  
Expanded CT dataset; verify exact release and terms.

**TotalSegmentator MRI v3 ---**
[https://zenodo.org/records/22688334](https://zenodo.org/records/22688334)  
MRI and masks; verify release, underlying images and terms. Do not use
non-commercial earlier releases.

**TotalSegmentator software ---**
[https://github.com/wasserth/TotalSegmentator](https://github.com/wasserth/TotalSegmentator)  
Apache 2.0 code reported; weights and tasks can have different terms.

# 10 | Repository register --- regional imaging

## Musculoskeletal and spine

**KU Leuven wrist CT ---**
[https://doi.org/10.48804/DWF4RG](https://doi.org/10.48804/DWF4RG)  
Cadaveric wrist CT; CC BY-SA 4.0 previously identified.

**FracAtlas ---**
[https://figshare.com/articles/dataset/FracAtlas/22363012](https://figshare.com/articles/dataset/FracAtlas/22363012)  
Musculoskeletal radiographs; CC BY 4.0 previously identified.

**SPIDER ---**
[https://zenodo.org/records/10159290](https://zenodo.org/records/10159290)  
Lumbar MRI segmentation; CC BY 4.0 reported.

**VerSe ---**
[https://github.com/anjany/verse](https://github.com/anjany/verse)  
Vertebral CT segmentation; verify scan-level terms.

**LumASe ---**
[https://zenodo.org/records/7181338](https://zenodo.org/records/7181338)  
Lumbar vertebral landmarks; verify licence.

**Spine Generic ---**
[https://github.com/spine-generic/data-multi-subject](https://github.com/spine-generic/data-multi-subject)  
Spinal cord MRI; verify data terms.

**SKM-TEA ---**
[https://aimi.stanford.edu/datasets/skm-tea-knee-mri](https://aimi.stanford.edu/datasets/skm-tea-knee-mri)  
Knee MRI; data-use agreement must permit public commercial reuse.

**SPL Knee Atlas ---**
[https://www.openanatomy.org/atlas-pages/](https://www.openanatomy.org/atlas-pages/)  
MRI, label maps and models; verify atlas-specific terms.

## Brain and chest

**IXI ---**
[https://brain-development.org/ixi-dataset/](https://brain-development.org/ixi-dataset/)  
Brain MRI; verify dataset licence.

**OpenNeuro ---**
[https://openneuro.org/](https://openneuro.org/)  
Brain imaging; verify individual collection.

**UCSF-PDGM ---**
[https://www.cancerimagingarchive.net/collection/ucsf-pdgm/](https://www.cancerimagingarchive.net/collection/ucsf-pdgm/)  
Brain MRI/pathology; collection-specific terms.

**CheXmask ---**
[https://physionet.org/content/chexmask-cxr-segmentation-data/1.0.0/](https://physionet.org/content/chexmask-cxr-segmentation-data/1.0.0/)  
Chest X-ray masks; source radiographs require separate permissions.

# 11 | Repository register --- further imaging

**CheXmask-U ---**
[https://physionet.org/content/chexmask-u/1.0.0/](https://physionet.org/content/chexmask-u/1.0.0/)  
Chest landmarks; confirm source image rights independently.

**NIH ChestX-ray14 ---**
[https://nihcc.app.box.com/v/ChestXray-NIHCC](https://nihcc.app.box.com/v/ChestXray-NIHCC)  
Chest radiographs; verify original terms.

**LIDC-IDRI ---**
[https://www.cancerimagingarchive.net/collection/lidc-idri/](https://www.cancerimagingarchive.net/collection/lidc-idri/)  
Thoracic CT; collection-specific terms.

## Abdomen, pelvis and cardiovascular

**AMOS22 ---**
[https://zenodo.org/records/7262581](https://zenodo.org/records/7262581)  
Abdominal CT/MRI masks; CC BY 4.0 reported.

**C4KC-KiTS ---**
[https://www.cancerimagingarchive.net/collection/c4kc-kits/](https://www.cancerimagingarchive.net/collection/c4kc-kits/)  
Renal CT; CC BY 3.0 previously identified.

**Medical Segmentation Decathlon ---**
[http://medicaldecathlon.com/](http://medicaldecathlon.com/)  
Multi-organ segmentation; verify each task.

**ACDC ---**
[https://www.creatis.insa-lyon.fr/Challenge/acdc/databases.html](https://www.creatis.insa-lyon.fr/Challenge/acdc/databases.html)  
Cardiac MRI; verify challenge terms before considering use.

**ASOCA ---**
[https://asoca.grand-challenge.org/](https://asoca.grand-challenge.org/)  
Coronary CTA; verify challenge terms.

## Ultrasound

**FETAL_PLANES_DB ---**
[https://zenodo.org/records/3904280](https://zenodo.org/records/3904280)  
Obstetric ultrasound; resolve licence ambiguity before use.

**Optic nerve sheath ultrasound ---**
[https://doi.org/10.17632/kw8gvp8m8x.1](https://doi.org/10.17632/kw8gvp8m8x.1)  
Orbital ultrasound; CC BY 4.0 reported.

Do not use known non-commercial candidates such as CAMUS, HaN-Seg or
CTSpine1K unless the rights holder separately grants the required
commercial and redistribution permissions. Challenge datasets such as
MRNet, EchoNet-Dynamic and M&Ms are not approved by default.

# 12 | Reference and software register

## Educational references and terminology

**Oregon State Anatomy & Physiology ---**
[https://open.oregonstate.education/anatomy/](https://open.oregonstate.education/anatomy/)  
2019 edition: CC BY-SA 4.0 reported, except where noted. Check
individual assets.

**OpenStax Anatomy and Physiology 2e ---**
[https://openstax.org/details/books/anatomy-and-physiology-2e](https://openstax.org/details/books/anatomy-and-physiology-2e)  
Reference only; non-commercial terms reported for current edition. Do
not reproduce or adapt without permission.

**Wikimedia Commons ---**
[https://commons.wikimedia.org/](https://commons.wikimedia.org/)  
Check each file, author and licence.

**UBERON ---**
[https://github.com/obophenotype/uberon](https://github.com/obophenotype/uberon)  
Anatomical ontology; verify release terms.

**Terminologia Anatomica ---**
[https://fipat.library.dal.ca/](https://fipat.library.dal.ca/)  
Naming reference; check reuse terms.

**Foundational Model of Anatomy ---**
[https://si.washington.edu/projects/fma](https://si.washington.edu/projects/fma)  
Relationships and identifiers; verify terms.

## Development libraries

**Three.js ---**
[https://github.com/mrdoob/three.js](https://github.com/mrdoob/three.js)  
3D viewer; MIT. Verify exact version and dependencies.

**Cornerstone3D ---**
[https://github.com/cornerstonejs/cornerstone3D](https://github.com/cornerstonejs/cornerstone3D)  
Medical imaging viewer; MIT. Verify exact version and dependencies.

**OHIF ---**
[https://github.com/OHIF/Viewers](https://github.com/OHIF/Viewers)  
Imaging viewer reference; MIT. Verify exact version and dependencies.

**Blender ---**
[https://www.blender.org/](https://www.blender.org/)  
Offline model preparation; GPL. Verify exact version and dependencies.

**3D Slicer ---**
[https://github.com/Slicer/Slicer](https://github.com/Slicer/Slicer)  
Segmentation/reconstruction; Slicer licence. Verify exact version and
dependencies.

**ITK-SNAP ---**
[https://github.com/pyushkevich/itksnap](https://github.com/pyushkevich/itksnap)  
Segmentation; GPL. Verify exact version and dependencies.

# 13 | Software and dataset discovery

**pydicom ---**
[https://github.com/pydicom/pydicom](https://github.com/pydicom/pydicom)  
DICOM processing; MIT. Verify exact version.

**NiBabel ---**
[https://github.com/nipy/nibabel](https://github.com/nipy/nibabel)  
NIfTI processing; MIT. Verify exact version.

**glTF Transform ---**
[https://github.com/donmccurdy/glTF-Transform](https://github.com/donmccurdy/glTF-Transform)  
Asset optimisation; MIT. Verify exact version.

**Meshoptimizer ---**
[https://github.com/zeux/meshoptimizer](https://github.com/zeux/meshoptimizer)  
Mesh optimisation; MIT. Verify exact version.

**vtk.js ---**
[https://github.com/Kitware/vtk-js](https://github.com/Kitware/vtk-js)  
Volume rendering; BSD 3-Clause. Verify exact version.

## Dataset discovery platforms

**Radiology Dataset Hub ---**
[https://jungohlee.github.io/radiology-dataset-hub/](https://jungohlee.github.io/radiology-dataset-hub/)

**TCIA ---**
[https://www.cancerimagingarchive.net/](https://www.cancerimagingarchive.net/)

**Imaging Data Commons ---**
[https://imaging.datacommons.cancer.gov/](https://imaging.datacommons.cancer.gov/)

**Zenodo ---** [https://zenodo.org/](https://zenodo.org/)

**Figshare ---**
[https://figshare.com/](https://figshare.com/)

**PhysioNet ---**
[https://physionet.org/](https://physionet.org/)

**Mendeley Data ---**
[https://data.mendeley.com/](https://data.mendeley.com/)

**Harvard Dataverse ---**
[https://dataverse.harvard.edu/](https://dataverse.harvard.edu/)

**Stanford AIMI ---**
[https://aimi.stanford.edu/datasets](https://aimi.stanford.edu/datasets)

**Grand Challenge ---**
[https://grand-challenge.org/](https://grand-challenge.org/)

**NLM Dataset Catalog ---**
[https://datasetcatalog.nlm.nih.gov/](https://datasetcatalog.nlm.nih.gov/)

# 14 | Acceptance criteria and start instructions

## Phase 1 --- release gate

-   Verified approved anatomical assets; no restricted assets in
    deployed builds.

-   Working lightweight full-body hub and reusable regional/systemic
    viewer; demonstrate with a wrist prototype.

-   Selection, labels, isolation, layers, dissection, basic clipping and
    presets work; accurate naming and laterality.

-   Central data schema, education panel and Medical Imaging Relevance
    fields work; persistent IDs and deep links tested.

-   Attribution panels, asset manifest and release validation operate;
    desktop/mobile and Wix test deployment verified.

## Phase 2 --- release gate

-   At least one approved representative imaging case linked
    bidirectionally to anatomy; reviewed image and overlay alignment.

-   Reusable imaging viewer and annotation workflow; segmentation
    overlays where available; documented limitations and privacy checks.

-   Medical Imaging Relevance populated for selected modules; all
    published imaging has approved rights and reviewed attribution.

## Phase 3 --- release gate

-   Working two-way links to existing Rad-Lad pages and typed anatomical
    relationships; link validation and aliases.

-   Reviewed functional, clinical and quiz content; admin editing and
    publication controls as implemented.

-   No broken links, unapproved assets or misleading unavailable
    features; ongoing incremental expansion supported.

## Copyable instruction to begin development

Use this document as the master specification. Start with Phase 1 only.
Create a separate Rad-Lad-Anatomy-Engine project without changing
existing Rad-Lad repositories. Inspect the local Z-Anatomy source and
establish the asset manifest and licensing gate before creating public
assets. Implement a small wrist proof of concept and then the full-body
navigation and reusable regional/systemic framework. Build the Medical
Imaging Relevance data fields and deep-link infrastructure now, but
defer bulk imaging imports and Rad-Lad hyperlink population. Keep the
downloaded CT/MRI archives locally for Phase 2. Report actual files
created, tests performed, licences verified, unresolved issues and next
steps. Do not deploy or publish unapproved resources. Save this
specification in the project repository and obtain authorisation for
account or deployment actions.
