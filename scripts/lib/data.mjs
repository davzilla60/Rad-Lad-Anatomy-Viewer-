// Shared loader for the central data files.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));

export const DATA_FILES = {
  "data/asset-manifest.json": "asset-manifest",
  "data/anatomy/concepts.json": "concepts",
  "data/anatomy/instances.json": "instances",
  "data/anatomy/reference-bodies.json": "reference-bodies",
  "data/anatomy/references.json": "references",
  "data/regions/regions.json": "regions",
  "data/regions/hub-nodes.json": "hub-nodes",
  "data/systems/systems.json": "systems",
  "data/presets/presets.json": "presets",
  "data/relationships/relationships.json": "relationships",
  "data/links/links.json": "links",
  "data/imaging/datasets.json": "imaging",
  "data/imaging/radiographs.json": "imaging-radiographs",
};

export function educationFiles() {
  const dir = join(ROOT, "data/anatomy/education");
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => `data/anatomy/education/${f}`) : [];
}

/** Per-case imaging annotation files written by the CT page's editor (data/imaging/annotations/<case>.json). */
export function annotationFiles(kind = "annotations") {
  const dir = join(ROOT, "data/imaging", kind);
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => `data/imaging/${kind}/${f}`) : [];
}

/** Per-case segmentation mask review files written by the CT page (data/imaging/mask-reviews/<case>.json). */
export const maskReviewFiles = () => annotationFiles("mask-reviews");

/** Per-case artery centre lines (data/imaging/vessels/<case>.json). */
export const vesselFiles = () => annotationFiles("vessels");

export function loadAll() {
  const d = Object.fromEntries(Object.keys(DATA_FILES).map((p) => [p, readJson(p)]));
  return {
    manifest: d["data/asset-manifest.json"].assets,
    concepts: d["data/anatomy/concepts.json"].concepts,
    instances: d["data/anatomy/instances.json"].instances,
    bodies: d["data/anatomy/reference-bodies.json"].reference_bodies,
    references: d["data/anatomy/references.json"].references,
    regions: d["data/regions/regions.json"].regions,
    hub: d["data/regions/hub-nodes.json"],
    systems: d["data/systems/systems.json"].systems,
    presets: d["data/presets/presets.json"].presets,
    relationships: d["data/relationships/relationships.json"],
    links: d["data/links/links.json"],
    imaging: d["data/imaging/datasets.json"],
    radiographs: d["data/imaging/radiographs.json"].cases,
    education: educationFiles().map((p) => ({ path: p, doc: readJson(p) })),
  };
}

/** Every `source` value used inside data records (e.g. latin/ontology provenance). */
export function dataSources(all) {
  const out = new Set();
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      if (typeof v.source === "string" && v.source !== "z-anatomy") out.add(v.source);
      Object.values(v).forEach(walk);
    }
  };
  walk(all.concepts);
  return out;
}
