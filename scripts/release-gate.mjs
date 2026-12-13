#!/usr/bin/env node
// Licensing / publication release gate (spec 7 and 8.1).
// A public build may only contain assets whose verification status is "Approved" and
// whose publication_status is "publishable". Fails on missing records, checksum drift,
// restricted structures in derived models, or unresolved data sources.
//
//   node scripts/release-gate.mjs            -> strict (release) mode, exit 1 on any blocker
//   node scripts/release-gate.mjs --preview  -> report only; lists what would block release
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, loadAll, readJson, dataSources } from "./lib/data.mjs";

export function runGate({ preview = false } = {}) {
  const all = loadAll();
  const byId = new Map(all.manifest.map((a) => [a.id, a]));
  const blockers = [];
  const used = new Set();

  // Assets the deployed app will load.
  for (const r of all.regions) if (r.viewer) used.add(r.viewer.asset);
  used.add(all.hub.asset);
  all.instances.forEach((i) => used.add(i.asset));
  for (const s of dataSources(all)) used.add(s);
  for (const a of all.manifest) if (a.role === "bundled-software") used.add(a.id);

  const closure = new Set();
  const visit = (id) => {
    if (closure.has(id)) return;
    closure.add(id);
    const a = byId.get(id);
    if (!a) { blockers.push(`missing manifest record: ${id}`); return; }
    (a.derived_from || []).forEach(visit);
  };
  used.forEach(visit);

  for (const id of closure) {
    const a = byId.get(id);
    if (!a) continue;
    const st = a.verification.status;
    if (st === "Restricted" || st === "Rejected") blockers.push(`${id}: status ${st} cannot be used`);
    else if (st !== "Approved") blockers.push(`${id}: verification status '${st}' (needs 'Approved' by a named reviewer)`);
    if (st === "Approved" && !a.verification.reviewer) blockers.push(`${id}: approved without reviewer`);
    for (const k of ["commercial", "redistribution", "adaptation"]) if (a.permissions[k] !== "yes") blockers.push(`${id}: ${k} permission '${a.permissions[k]}'`);
    if (a.distributed && a.publication_status !== "publishable") blockers.push(`${id}: publication_status '${a.publication_status}'`);
    for (const ev of a.evidence || []) if (!ev.startsWith("node_modules") && !existsSync(join(ROOT, ev))) blockers.push(`${id}: evidence file missing: ${ev}`);
  }

  // Derived files: checksums must match the provenance sidecar; no restricted structures.
  // Kidneys taken straight from BodyParts3D 4.0 (CC BY 4.0) are allowed: only Z-Anatomy's may be the non-commercial one.
  const restricted = /inner ear|cochlea|labyrinth|semicircular|vestibul|kidney|renal/i;
  for (const id of closure) {
    const a = byId.get(id);
    if (a?.role !== "derived") continue;
    for (const f of a.files) {
      const p = join(ROOT, f.path);
      if (!existsSync(p)) { blockers.push(`${id}: file missing ${f.path}`); continue; }
      const sha = createHash("sha256").update(readFileSync(p)).digest("hex");
      const sidecarPath = (a.evidence || []).find((e) => e.startsWith("provenance/derived/"));
      const sidecar = sidecarPath ? readJson(sidecarPath) : null;
      const expected = f.sha256 === "SEE_SIDECAR" ? sidecar?.output_sha256 : f.sha256;
      if (sha !== expected) blockers.push(`${id}: checksum mismatch for ${f.path} (re-run extraction or update provenance)`);
      for (const n of sidecar?.nodes || []) if (restricted.test(n.node) && n.source !== "src-bodyparts3d-4.0") blockers.push(`${id}: restricted-source structure '${n.node}' present`);
    }
  }
  if (!existsSync(join(ROOT, "LICENSE"))) blockers.push("LICENSE missing");
  else if (readFileSync(join(ROOT, "LICENSE"), "utf8").startsWith("PLACEHOLDER")) blockers.push("LICENSE is a placeholder: Rad-Lad must choose a licence for its own code (spec 7.3)");
  for (const f of ["THIRD_PARTY_NOTICES.md", "ATTRIBUTIONS.md", "DATA_SOURCES.md"]) if (!existsSync(join(ROOT, f))) blockers.push(`${f} missing`);

  return { blockers, assets: [...closure] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const preview = process.argv.includes("--preview");
  const { blockers, assets } = runGate({ preview });
  console.log(`Release gate: ${assets.length} assets in build closure: ${assets.join(", ")}`);
  if (blockers.length) {
    blockers.forEach((b) => console.error(`${preview ? "PREVIEW-ONLY" : "BLOCKED"}  ${b}`));
    if (!preview) { console.error(`\nRelease gate FAILED with ${blockers.length} blocker(s). Use 'npm run build:preview' for a marked preview build.`); process.exit(1); }
  } else console.log("Release gate PASSED.");
}
