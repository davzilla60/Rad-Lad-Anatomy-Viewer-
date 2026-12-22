// Types mirroring the JSON data model in data/ (see data/schemas/*.schema.json).

export type ReviewStatus = "draft" | "unreviewed" | "in_review" | "approved" | "rejected";
export type Level = "foundation" | "intermediate" | "advanced";
export type Side = "left" | "right" | "unsided";
export type ViewName = "anterior" | "posterior" | "left" | "right" | "superior" | "inferior";
export type PlaneName = "axial" | "coronal" | "sagittal" | "oblique";

export interface Concept {
  id: string;
  name: string;
  kind: string;
  systems: string[];
  regions: string[];
  synonyms?: string[];
  aliases?: string[];
  redirect_from?: string[];
  latin?: { value: string; source: string };
  ontology?: Record<string, { id: string; source: string }>;
  source_ids: { source: string; id: string }[];
  review: Record<"anatomy" | "education" | "imaging" | "rights" | "publication", string>;
}

export interface Instance {
  id: string;
  concept: string;
  laterality: Side;
  reference_body: string;
  asset: string;
  node: string;
  depth: number;
}

export interface Region {
  id: string;
  name: string;
  group?: string;
  /** One of several versions of a body region (male and female pelvis): see ui/variant-switch.ts. */
  variant?: { of: string; label: string };
  status: "available" | "planned";
  /** Used instead of `status` in non-release builds (see DataStore.load). */
  preview_status?: "available";
  viewer?: { asset: string; sides: ("left" | "right")[]; focus?: string[]; view?: ViewName; default_systems?: string[]; both_sides?: boolean; default_hidden?: string[]; presets_title?: string; min_radius?: number; source_note?: string };
}

export interface System {
  id: string;
  name: string;
  colour: string;
  depth: number;
  status: "available" | "planned";
}

export interface Preset {
  id: string;
  name: string;
  region: string;
  description?: string;
  visible_systems?: string[];
  isolate?: string[];
  hidden?: string[];
  opacity?: Record<string, number>;
  labels?: boolean;
  label_structures?: string[];
  /**
   * Named points on a structure (e.g. bony landmarks), on the subject's right side, in model metres. The left is the
   * mirror image unless `point_left` gives it (a model that is not symmetrical).
   */
  landmarks?: { name: string; structure: string; point: [number, number, number]; point_left?: [number, number, number] }[];
  selected?: string;
  view?: ViewName;
  focus?: string[];
  /** Smallest radius (m) to frame around `focus`; overrides the region setting. */
  min_radius?: number;
  clipping?: { plane: PlaneName; position: number; flip?: boolean; tilt?: number };
  review_status: ReviewStatus;
}

export interface TextItem {
  level: Level;
  text: string;
  references: string[];
  review_status: ReviewStatus;
  modality?: string;
}

export interface Education {
  concept: string;
  status: ReviewStatus;
  provenance?: string;
  disclaimer?: string;
  fields: Partial<Record<string, TextItem[]>>;
  imaging_relevance: {
    status: ReviewStatus;
    modalities: TextItem[];
    appearance?: TextItem[];
    projections_planes?: TextItem[];
    positioning_protocols?: TextItem[];
    clinical_imaging?: TextItem[];
    pitfalls?: TextItem[];
    related_resources?: string[];
  };
}

export interface Relationship {
  id: string;
  from: string;
  type: string;
  to: string;
  references: string[];
  review_status: ReviewStatus;
}

export interface LinkRecord {
  id: string;
  title: string;
  kind: string;
  url: string | null;
  targets: string[];
  status: "planned" | "live" | "retired";
}

export interface ManifestAsset {
  id: string;
  title: string;
  type: string;
  role: string;
  distributed: boolean;
  author: string;
  copyright_holder?: string;
  source_url?: string | null;
  repository?: string | null;
  version?: string;
  doi?: string | null;
  licence: string;
  licence_url?: string;
  copyright_notice?: string | null;
  required_attribution?: string;
  modifications?: string[];
  derived_from: string[];
  files: { path: string; sha256?: string | null }[];
  verification: { status: string; date: string; reviewer: string | null; notes?: string };
  publication_status: string;
}

export interface Reference {
  id: string;
  citation: string;
  url?: string;
  doi?: string;
}

export interface BuildInfo {
  mode: "preview" | "release";
  built: string;
  blockers: string[];
  /** Set by scripts/package-static.mjs for hosts that cannot serve .glb files. */
  model_suffix?: string;
}
