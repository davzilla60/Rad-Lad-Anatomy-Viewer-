#!/usr/bin/env node
// Generate / merge anatomical concept and instance records from extraction sidecars
// (provenance/derived/*.json written by scripts/blender/extract_region.py).
//
// Rules:
//  - Concept IDs are assigned once and then frozen: an existing concept is matched by its
//    Z-Anatomy source name, never re-slugged. Renames go into `aliases`.
//  - Curated fields in existing records are never overwritten; only missing fields are filled.
//  - Generated records start with every review status set to "unreviewed".
//
// Usage: node scripts/data/generate-region-records.mjs
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const write = (p, v) => writeFileSync(join(ROOT, p), JSON.stringify(v, null, 2) + "\n");

const SIDE = { left: "left", right: "right" };
export const baseName = (sourceName) => sourceName.replace(/\.(l|r)$/, "");
export const slug = (s) =>
  s.toLowerCase().replace(/\(|\)/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function classify(node) {
  if (node.kind && node.system) return { kind: node.kind, system: node.system }; // set in the config (BodyParts3D meshes)
  const cols = node.source_collections.join("|");
  const name = baseName(node.source_object).toLowerCase();
  const t = node.tissues;
  // Brain, eye and air sinuses: by the tissue the config gives them (the atlas files the right half of the brain incompletely).
  if (t.includes("AirCell")) return { kind: "air-sinus", system: "respiratory" };
  if (t.some((x) => /^Eye/.test(x))) return { kind: "eye-part", system: "sensory" };
  if (t.includes("Ventricle")) return { kind: "ventricle", system: "nervous-central" };
  if (t.includes("Dura")) return { kind: "membrane", system: "nervous-central" };
  if (t.some((x) => /^(Brain|Cerebellum$|ChoroidPlexus$)/.test(x))) {
    const kind = t.includes("Cerebellum") ? "brain-part" : /sulc/.test((node.concept_name ?? name).toLowerCase()) ? "brain-sulcus" : /gyr|lobul|insula|planum|pole/.test((node.concept_name ?? name).toLowerCase()) ? "brain-gyrus" : "brain-part";
    return { kind, system: "nervous-central" };
  }
  if (cols.includes("9: Regions of human body")) return { kind: "surface-region", system: "integumentary" };
  if (node.source_collections.includes("Teeth")) return { kind: "tooth", system: "dental" };
  if (name === "gingiva") return { kind: "gum", system: "dental" };
  if (cols.includes("1: Skeletal system")) return { kind: "bone", system: "skeletal" };
  if (cols.includes("3: Joints")) {
    if (/membrane/.test(name)) return { kind: "membrane", system: "articular" };
    if (/capsule/.test(name)) return { kind: "joint-capsule", system: "articular" };
    if (/disc/.test(name)) return { kind: "articular-disc", system: "articular" };
    return { kind: "ligament", system: "articular" };
  }
  if (cols.includes("5: Cardiovascular system")) {
    if (/^(left|right) (atrium|ventricle)$/.test(name)) return { kind: "heart-chamber", system: "heart" };
    if (/leaflet/.test(name)) return { kind: "valve-leaflet", system: "heart" };
    if (/papillary muscle/.test(name)) return { kind: "papillary-muscle", system: "heart" };
    if (t.includes("Vein") || /vein|venous/.test(name)) return { kind: "vein", system: "cardiovascular-venous" };
    return { kind: "artery", system: "cardiovascular-arterial" };
  }
  if (/^(lacrimal (sac|canaliculus)|nasolacrimal duct|ampulla of lacrimal canaliculus)$/.test(name)) return { kind: "duct", system: "sensory" };
  if (name === "suspensory ligament of eyeball") return { kind: "ligament", system: "sensory" };
  if (name === "lacrimal gland") return { kind: "organ", system: "sensory" };
  if (cols.includes("7: Nervous system")) return { kind: "nerve", system: "nervous-peripheral" };
  if (cols.includes("4: Muscular system")) {
    if (/fascia(?!e latae)|aponeurosis/.test(name)) return { kind: "fascia", system: "fascial" }; // not tensor fasciae latae, a muscle
    if (/intermuscular septum/.test(name)) return { kind: "fascia", system: "fascial" };
    if (/retinaculum/.test(name)) return { kind: "retinaculum", system: "fascial" };
    if (/sheath/.test(name)) return { kind: "tendon-sheath", system: "fascial" };
    if (/ligament/.test(name)) return { kind: "ligament", system: "fascial" };
    return { kind: "muscle", system: "muscular" };
  }
  if (cols.includes("8: Visceral systems") || cols.includes("6: Lymphoid organs")) {
    const kind = /segment of liver/.test(name) ? "organ-segment" : /duct|ureter/.test(name) ? "duct"
      : /omentum|mesocolon|meso-appendix/.test(name) ? "peritoneum" : /taenia/.test(name) ? "muscle-band" : "organ";
    if (/pharynx$/.test(name)) return { kind: "organ", system: "respiratory" };
    if (/^soft palate$/.test(name)) return { kind: "organ", system: "digestive" };
    if (/tonsil/.test(name)) return { kind: "organ", system: "lymphatic" };
    if (/parathyroid gland/.test(name)) return { kind: "organ", system: "endocrine" };
    if (/segment of (left|right) lung/.test(name)) return { kind: "organ-segment", system: "respiratory" };
    if (/bronchus|^trachea$/.test(name)) return { kind: "airway", system: "respiratory" };
    if (/pleura/.test(name)) return { kind: "membrane", system: "respiratory" };
    if (/\bnodes?\b/.test(name)) return { kind: "lymph-node", system: "lymphatic" };
    if (cols.includes("Respiratory system")) return { kind: "organ", system: "respiratory" };
    if (cols.includes("Genital systems'")) return { kind: /duct/.test(name) ? "duct" : "organ", system: "reproductive" };
    if (cols.includes("Urinary system")) return { kind, system: "urinary" };
    if (cols.includes("Endocrine glands")) return { kind, system: "endocrine" };
    if (cols.includes("Digestive system") || kind === "peritoneum") return { kind, system: "digestive" };
    if (/spleen|thymus/.test(name)) return { kind, system: "lymphatic" };
  }
  return { kind: "other", system: "other" };
}

export function aliasesFor(name) {
  const a = new Set();
  const lower = name.toLowerCase();
  if (/ bone$/.test(lower)) a.add(slug(lower.replace(/ bone$/, "")));
  if (/ muscle$/.test(lower)) a.add(slug(lower.replace(/ muscle$/, "")));
  return [...a];
}

const REVIEW_DEFAULT = { anatomy: "unreviewed", education: "unreviewed", imaging: "unreviewed", rights: "unreviewed", publication: "unpublished" };

function main() {
  const assets = read("data/asset-manifest.json").assets;
  const conceptsDoc = existsSync(join(ROOT, "data/anatomy/concepts.json"))
    ? read("data/anatomy/concepts.json")
    : { $schema: "../schemas/concepts.schema.json", concepts: [] };
  const instancesDoc = existsSync(join(ROOT, "data/anatomy/instances.json"))
    ? read("data/anatomy/instances.json")
    : { $schema: "../schemas/instances.schema.json", instances: [] };
  const systems = Object.fromEntries(read("data/systems/systems.json").systems.map((s) => [s.id, s]));
  const regions = read("data/regions/regions.json").regions;

  const bySource = new Map(conceptsDoc.concepts.map((c) => [c.source_ids?.find((s) => s.source === "z-anatomy")?.id, c]));
  // Structures taken straight from BodyParts3D are matched by their FMA ids (left and right are separate ids there).
  const byFma = new Map(conceptsDoc.concepts.flatMap((c) => (c.source_ids ?? []).filter((s) => s.source !== "z-anatomy").map((s) => [`${s.source}:${s.id}`, c])));
  const usedIds = new Set(conceptsDoc.concepts.map((c) => c.id));
  const instById = new Map(instancesDoc.instances.map((i) => [i.id, i]));
  const hubMap = [];

  for (const file of readdirSync(join(ROOT, "provenance/derived")).filter((f) => f.endsWith(".json"))) {
    const sidecar = read(`provenance/derived/${file}`);
    const asset = assets.find((a) => a.files?.some((f) => f.path === sidecar.asset_output));
    if (!asset) throw new Error(`No asset-manifest entry for ${sidecar.asset_output}`);

    if (sidecar.config_id === "body-hub") {
      for (const n of sidecar.nodes) {
        const region = regions.find((r) =>
          (r.hub_node_regex && new RegExp(r.hub_node_regex).test(n.node)) ||
          (r.hub_collections || []).some((c) => n.source_collections.includes(c)));
        hubMap.push({ node: n.node, region: region ? region.id : null, laterality: n.laterality });
      }
      continue;
    }

    for (const n of sidecar.nodes) {
      const sourceName = baseName(n.source_object);
      const name = n.concept_name ?? sourceName; // concept_name: the atlas's own name is wrong for this mesh
      const direct = n.source && n.source !== "z-anatomy";
      const ids = direct ? n.source_ids.map((id) => ({ source: n.source, id })) : [{ source: "z-anatomy", id: sourceName }];
      let concept = direct
        ? byFma.get(`${ids[0].source}:${ids[0].id}`) ?? conceptsDoc.concepts.find((c) => c.name === name && c.source_ids.some((s) => s.source === n.source))
          ?? (n.concept_id ? conceptsDoc.concepts.find((c) => c.id === n.concept_id) : undefined) // the same structure already in the atlas
        : bySource.get(sourceName);
      const { kind, system } = classify(n);
      if (!concept) {
        let id = slug(name);
        if (usedIds.has(id)) id = `${id}-${kind}`;
        usedIds.add(id);
        concept = { id, name, source_ids: ids };
        conceptsDoc.concepts.push(concept);
        if (!direct) bySource.set(sourceName, concept);
      }
      if (direct) for (const s of ids) {
        if (!concept.source_ids.some((x) => x.source === s.source && x.id === s.id)) concept.source_ids.push(s);
        byFma.set(`${s.source}:${s.id}`, concept);
      }
      concept.kind ??= kind;
      concept.systems ??= [system];
      concept.regions ??= [];
      concept.synonyms ??= [];
      concept.aliases ??= aliasesFor(name);
      concept.review ??= { ...REVIEW_DEFAULT };
      for (const r of regions.filter((r) => r.viewer?.asset === asset.id)) {
        if (!concept.regions.includes(r.id)) concept.regions.push(r.id);
      }
      const side = SIDE[n.laterality] ?? "unsided";
      // One instance per concept, side and model. The plain id stays with the model that first had it; a structure
      // that is also in another regional model (e.g. psoas major in both the lumbar spine and hip models) gets a
      // second instance whose id names that model, so neither model loses it.
      // A model from another body (the OpenEar temporal bone) names that body; the rest are the Z-Anatomy adult.
      const body = sidecar.reference_body ?? "za-adult";
      let instId = `${concept.id}.${side}@${body}`;
      let prev = instById.get(instId);
      if (prev && prev.asset !== asset.id) {
        instId = `${concept.id}.${side}@${body}-${asset.id.replace(/^rl-model-/, "")}`;
        prev = instById.get(instId);
      }
      const inst = {
        id: instId,
        concept: concept.id,
        laterality: side,
        reference_body: body,
        asset: asset.id,
        node: n.node,
        depth: systems[concept.systems[0]]?.depth ?? 6,
        triangles: n.triangles,
      };
      if (prev) Object.assign(prev, { ...inst, ...Object.fromEntries(Object.entries(prev).filter(([k]) => !["node", "asset", "triangles"].includes(k))) });
      else { instancesDoc.instances.push(inst); instById.set(instId, inst); }
    }
  }

  conceptsDoc.concepts.sort((a, b) => a.id.localeCompare(b.id));
  instancesDoc.instances.sort((a, b) => a.id.localeCompare(b.id));
  write("data/anatomy/concepts.json", conceptsDoc);
  write("data/anatomy/instances.json", instancesDoc);
  write("data/regions/hub-nodes.json", { $schema: "../schemas/hub-nodes.schema.json", asset: "rl-model-body-hub", nodes: hubMap });
  const unmapped = hubMap.filter((h) => !h.region).map((h) => h.node);
  console.log(`concepts: ${conceptsDoc.concepts.length}, instances: ${instancesDoc.instances.length}, hub nodes: ${hubMap.length} (unmapped ${unmapped.length})`);
  if (unmapped.length) console.log("  unmapped hub nodes:", unmapped.join(", "));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
