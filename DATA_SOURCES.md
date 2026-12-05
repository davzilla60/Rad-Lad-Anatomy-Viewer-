# Data sources

The asset manifest (`data/asset-manifest.json`) is the authoritative register. Summary:

| ID | Source | Licence | Status | In deployed build |
|---|---|---|---|---|
| src-zanatomy-template | Z-Anatomy Blender template, commit 4b9e36c7 | CC BY-SA 4.0 (mixed source) | Under review | via derived models |
| src-bodyparts3d | BodyParts3D (DBCLS), upstream of Z-Anatomy | CC BY-SA 2.1 JP | Under review | via derived models |
| src-zanatomy-ta2 | TA2.csv terminology table | Unclear | Unverified | Latin terms / TA2 IDs |
| rl-model-wrist-hand-right | Derived right wrist/hand GLB (175 structures) | CC BY-SA 4.0 | Under review | yes (preview) |
| rl-model-body-hub | Derived full-body skin-region GLB (242 patches) | CC BY-SA 4.0 | Under review | yes (preview) |
| x-dundee-inner-ear | Dundee inner ear | CC BY-NC-SA 4.0 | Restricted | no |
| x-cowley-kidney | Cowley kidney | CC BY-NC 4.0 | Restricted | no |
| x-uw-brain | UW brain models | Unclear | Unverified | no |
| x-dundee-cranial-nerves | Dundee cranial nerves | CC BY 4.0 (reported) | Unverified | no |
| x-zanatomy-definitions | Wikipedia-derived definitions | CC BY-SA 3.0 | Rejected (policy) | no |
| p2-totalsegmentator-ct-mri | TotalSegmentator CT/MRI (owner's external drive) | Unverified | Unverified | no (Phase 2) |

Large originals (`Z-Anatomy.zip`, `Startup.blend`, imaging archives) are kept **outside** this
repository. Their SHA-256 checksums are recorded in the manifest.
