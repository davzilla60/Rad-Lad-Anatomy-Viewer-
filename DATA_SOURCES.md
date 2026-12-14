# Data sources

The asset manifest (`data/asset-manifest.json`) is the authoritative register. Summary:

| ID | Source | Licence | Status | In deployed build |
|---|---|---|---|---|
| src-zanatomy-template | Z-Anatomy Blender template, commit 4b9e36c7 | CC BY-SA 4.0 (mixed source) | Under review | via derived models |
| src-bodyparts3d | BodyParts3D (DBCLS), upstream of Z-Anatomy | CC BY-SA 2.1 JP | Under review | via derived models |
| src-bodyparts3d-4.0 | BodyParts3D 4.0 (DBCLS), original meshes | CC BY 4.0 | Under review | via the abdomen and thorax models |
| src-zanatomy-ta2 | TA2.csv terminology table | Unclear | Unverified | Latin terms / TA2 IDs |
| rl-model-wrist-hand-right | Derived right wrist/hand GLB (175 structures) | CC BY-SA 4.0 | Under review | yes (preview) |
| rl-model-body-hub | Derived full-body skin-region GLB (242 patches) | CC BY-SA 4.0 | Under review | yes (preview) |
| x-dundee-inner-ear | Dundee inner ear | CC BY-NC-SA 4.0 | Restricted | no |
| x-cowley-kidney | Cowley kidney | CC BY-NC 4.0 | Restricted | no |
| x-uw-brain | UW brain models | Unclear | Unverified | no |
| x-dundee-cranial-nerves | Dundee cranial nerves | CC BY 4.0 (reported) | Unverified | no |
| x-zanatomy-definitions | Wikipedia-derived definitions | CC BY-SA 3.0 | Rejected (policy) | no |
| p2-totalsegmentator-ct-v2.0.1 | TotalSegmentator CT v2.0.1, Zenodo doi:10.5281/zenodo.10047292 (1228 CT + 117 masks) | CC BY 4.0 | Under review | no (Phase 2 quarantine) |
| p2-totalsegmentator-mri-v3.0.0 | TotalSegmentator MRI v3.0.0, Zenodo doi:10.5281/zenodo.22688334 (1296 MRI + 50 masks; 915 usb / 381 idc) | CC BY 4.0 (record); idc subset unverified | Under review | no (Phase 2 quarantine) |
| p2-local-dicom-ct-v2.0.1 | Local DICOM conversion of part of CT v2.0.1 (Rad-Lad derivative) | CC BY 4.0 (inherited) | Unverified | no |

Large originals (`Z-Anatomy.zip`, `Startup.blend`, imaging archives) are kept **outside** this
repository. Their SHA-256 checksums are recorded in the manifest. Phase 2 imaging sources (location, release,
licence, per-case checksums and open questions) are described in `provenance/sources/README.md`.
