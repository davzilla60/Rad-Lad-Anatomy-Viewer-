#!/usr/bin/env node
// Schema validation + referential integrity for all data. Exit 1 on any error.
import Ajv from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { readdirSync } from "node:fs";
import { DATA_FILES, annotationFiles, educationFiles, maskReviewFiles, vesselFiles, loadAll, readJson } from "./lib/data.mjs";

const errors = [];
const warn = [];
const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
for (const f of readdirSync(new URL("../data/schemas/", import.meta.url))) ajv.addSchema(readJson(`data/schemas/${f}`), f.replace(".schema.json", ""));

const check = (path, schema) => {
  const ok = ajv.validate(schema, readJson(path));
  if (!ok) for (const e of ajv.errors) errors.push(`${path}${e.instancePath}: ${e.message}`);
};
for (const [p, s] of Object.entries(DATA_FILES)) check(p, s);
for (const p of educationFiles()) check(p, "education");
for (const p of annotationFiles()) check(p, "imaging-annotations");
for (const p of maskReviewFiles()) check(p, "imaging-mask-reviews");
for (const p of vesselFiles()) check(p, "imaging-vessels");

const all = loadAll();
const dup = (arr, what) => {
  const seen = new Set();
  for (const x of arr) { if (seen.has(x)) errors.push(`duplicate ${what}: ${x}`); seen.add(x); }
};
dup(all.concepts.map((c) => c.id), "concept id");
dup(all.instances.map((i) => i.id), "instance id");
dup(all.manifest.map((a) => a.id), "asset id");
dup(all.presets.map((p) => p.id), "preset id");
dup(all.regions.map((r) => r.id), "region id");

const conceptIds = new Set(all.concepts.map((c) => c.id));
const aliasOwner = new Map();
for (const c of all.concepts) for (const a of [...(c.aliases || []), ...(c.redirect_from || [])]) {
  if (conceptIds.has(a)) errors.push(`alias '${a}' of ${c.id} collides with a concept id`);
  if (aliasOwner.has(a) && aliasOwner.get(a) !== c.id) errors.push(`alias '${a}' used by ${aliasOwner.get(a)} and ${c.id}`);
  aliasOwner.set(a, c.id);
}
const assetIds = new Set(all.manifest.map((a) => a.id));
const regionIds = new Set(all.regions.map((r) => r.id));
const systemIds = new Set(all.systems.map((s) => s.id));
const bodyIds = new Set(all.bodies.map((b) => b.id));
const refIds = new Set(all.references.map((r) => r.id));
const linkIds = new Set(all.links.links.map((l) => l.id));
const needConcept = (id, where) => { if (!conceptIds.has(id)) errors.push(`${where}: unknown concept '${id}'`); };

for (const c of all.concepts) {
  c.systems.forEach((s) => systemIds.has(s) || errors.push(`concept ${c.id}: unknown system ${s}`));
  c.regions.forEach((r) => regionIds.has(r) || errors.push(`concept ${c.id}: unknown region ${r}`));
}
for (const i of all.instances) {
  needConcept(i.concept, `instance ${i.id}`);
  if (!assetIds.has(i.asset)) errors.push(`instance ${i.id}: unknown asset ${i.asset}`);
  if (!bodyIds.has(i.reference_body)) errors.push(`instance ${i.id}: unknown reference body`);
}
for (const r of all.regions) if (r.viewer && !assetIds.has(r.viewer.asset)) errors.push(`region ${r.id}: unknown asset`);
for (const r of all.regions) for (const f of r.viewer?.focus || []) needConcept(f, `region ${r.id} focus`);
for (const p of all.presets) {
  if (!regionIds.has(p.region)) errors.push(`preset ${p.id}: unknown region`);
  for (const id of [...(p.isolate || []), ...(p.hidden || []), ...(p.focus || []), ...(p.label_structures || []), ...(p.landmarks || []).map((m) => m.structure), ...Object.keys(p.opacity || {}), ...(p.selected ? [p.selected] : [])]) needConcept(id, `preset ${p.id}`);
  (p.visible_systems || []).forEach((s) => systemIds.has(s) || errors.push(`preset ${p.id}: unknown system ${s}`));
}
const relTypes = new Set(all.relationships.types);
for (const r of all.relationships.relationships) {
  needConcept(r.from, `relationship ${r.id}`); needConcept(r.to, `relationship ${r.id}`);
  if (!relTypes.has(r.type)) errors.push(`relationship ${r.id}: unknown type ${r.type}`);
  r.references.forEach((x) => refIds.has(x) || errors.push(`relationship ${r.id}: unknown reference ${x}`));
}
for (const l of all.links.links) {
  l.targets.forEach((t) => needConcept(t, `link ${l.id}`));
  if (l.status === "live") {
    if (!l.url) errors.push(`link ${l.id}: live link without url`);
    else if (!all.links.allowed_hosts.includes(new URL(l.url).host)) errors.push(`link ${l.id}: host not in allowed_hosts`);
  }
}
for (const { path, doc } of all.education) {
  needConcept(doc.concept, path);
  const items = [...Object.values(doc.fields).flat(), ...Object.entries(doc.imaging_relevance).filter(([k, v]) => Array.isArray(v) && k !== "related_resources").flatMap(([, v]) => v)];
  for (const it of items) {
    it.references.forEach((x) => refIds.has(x) || errors.push(`${path}: unknown reference ${x}`));
    if (it.review_status === "approved" && it.references.length === 0) errors.push(`${path}: approved statement without references: "${it.text.slice(0, 50)}"`);
  }
  (doc.imaging_relevance.related_resources || []).forEach((x) => linkIds.has(x) || errors.push(`${path}: unknown link ${x}`));
}
const caseIds = new Set(all.imaging.cases.map((c) => c.id));
// Radiographs (X-ray view): ids unique across both registries, label concepts known, points inside the image.
dup([...all.imaging.cases.map((c) => c.id), ...all.radiographs.map((c) => c.id)], "imaging case id");
for (const c of all.radiographs) {
  dup(c.labels.map((l) => `${c.id}/${l.id}`), "radiograph label id");
  for (const l of c.labels) {
    if (l.concept) needConcept(l.concept, `radiograph ${c.id} ${l.id}`);
    const region = l.region ?? (l.concept ? c.region : null);
    if (l.region && !all.concepts.find((k) => k.id === l.concept)?.regions.includes(region)) errors.push(`radiograph ${c.id} ${l.id}: ${l.concept} is not in region ${region}`);
    const [x, y] = l.point;
    if (x > c.image.width || y > c.image.height) errors.push(`radiograph ${c.id} ${l.id}: point outside the ${c.image.width} x ${c.image.height} image`);
  }
}
let annotationCount = 0;
for (const p of annotationFiles()) {
  const doc = readJson(p);
  const name = p.split("/").pop().replace(/\.json$/, "");
  if (doc.case !== name) errors.push(`${p}: file name must be the case id (${doc.case})`);
  if (!caseIds.has(doc.case)) errors.push(`${p}: unknown imaging case '${doc.case}'`);
  for (const a of doc.annotations || []) {
    annotationCount++;
    needConcept(a.concept, `${p} ${a.id}`);
    if (a.case !== doc.case) errors.push(`${p} ${a.id}: case differs from the file's case`);
    if ((a.points || []).length !== (a.voxels || []).length) errors.push(`${p} ${a.id}: points and voxels differ in length`);
  }
}
for (const p of vesselFiles()) {
  const doc = readJson(p);
  if (doc.case !== p.split("/").pop().replace(/\.json$/, "")) errors.push(`${p}: file name must be the case id (${doc.case})`);
  const rec = all.imaging.cases.find((c) => c.id === doc.case);
  if (!rec) { errors.push(`${p}: unknown imaging case '${doc.case}'`); continue; }
  const img = rec.series.find((s) => s.modality !== "SEG");
  const box = img.crop?.voxels ?? img.shape.map((n) => [0, n]);
  dup((doc.vessels || []).map((v) => v.id), `${p} vessel id`);
  for (const v of doc.vessels || []) {
    if (v.concept) {
      needConcept(v.concept, `${p} ${v.id}`);
      if (!all.concepts.find((k) => k.id === v.concept)?.regions.includes(rec.region)) errors.push(`${p} ${v.id}: ${v.concept} is not in region ${rec.region}`);
    }
    // Points are LPS mm; these scans have axis-aligned affines (RAS), so each axis can be checked on its own.
    for (const q of v.points) {
      const ijk = [-q[0], -q[1], q[2]].map((x, i) => (x - img.affine[i][3]) / img.affine[i][i]);
      if (ijk.some((x, i) => x < box[i][0] - 0.5 || x > box[i][1] - 0.5)) { errors.push(`${p} ${v.id}: a point lies outside the image`); break; }
    }
  }
}
for (const s of [...(await import("./lib/data.mjs")).dataSources(all)]) if (!assetIds.has(s)) errors.push(`data source '${s}' not in asset manifest`);
const hubRegions = all.hub.nodes.filter((n) => !n.region);
if (hubRegions.length) warn.push(`${hubRegions.length} hub nodes without region`);

warn.forEach((w) => console.warn("WARN ", w));
if (errors.length) { errors.forEach((e) => console.error("ERROR", e)); console.error(`\n${errors.length} validation error(s)`); process.exit(1); }
let maskReviewCount = 0;
for (const p of maskReviewFiles()) {
  const doc = readJson(p);
  const name = p.split("/").pop().replace(/\.json$/, "");
  if (doc.case !== name) errors.push(`${p}: file name must be the case id (${doc.case})`);
  if (!caseIds.has(doc.case)) errors.push(`${p}: unknown imaging case '${doc.case}'`);
  const seenValues = new Set();
  for (const r of doc.reviews || []) {
    maskReviewCount++;
    if (seenValues.has(r.label_value)) errors.push(`${p}: label ${r.label_value} reviewed twice`);
    seenValues.add(r.label_value);
    (r.concepts || []).forEach((c) => needConcept(c, `${p} label ${r.label_value}`));
  }
}
console.log(`Data valid: ${all.concepts.length} concepts, ${all.instances.length} instances, ${all.presets.length} presets, ${all.education.length} education records, ${all.manifest.length} manifest assets, ${annotationCount} imaging annotations, ${maskReviewCount} mask reviews.`);
