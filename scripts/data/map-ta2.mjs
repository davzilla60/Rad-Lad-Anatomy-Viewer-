#!/usr/bin/env node
// Map concept names to Terminologia Anatomica 2 IDs and Latin terms using the TA2.csv
// table shipped with Z-Anatomy. The CSV stays outside the repo (rights unverified);
// only matched IDs/terms are written, each tagged with source "src-zanatomy-ta2".
// Usage: node scripts/data/map-ta2.mjs /path/to/TA2.csv
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const [csvPath] = process.argv.slice(2);
if (!csvPath) { console.error("usage: map-ta2.mjs TA2.csv"); process.exit(2); }
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const lines = readFileSync(csvPath, "utf8").replace(/^﻿/, "").split(/\r?\n/).filter(Boolean);
const table = new Map();
for (const line of lines.slice(1)) {
  const cols = line.replace(/^"|"$/g, "").split(";");
  const [id, english, latin] = cols;
  if (english && !table.has(english.trim().toLowerCase())) table.set(english.trim().toLowerCase(), { id, latin: latin?.trim() });
}
const variants = (n) => {
  const l = n.toLowerCase().replace(/^\(|\)$/g, "");
  return [l, l.replace(/ of hand$/, ""), l.replace(/ bone$/, ""), l.replace(/ muscle$/, ""), l.replace(/s$/, "")];
};
const path = `${ROOT}data/anatomy/concepts.json`;
const doc = JSON.parse(readFileSync(path, "utf8"));
let hits = 0;
for (const c of doc.concepts) {
  const m = variants(c.name).map((v) => table.get(v)).find(Boolean);
  if (!m) continue;
  hits++;
  c.ontology ??= {};
  c.ontology.ta2 ??= { id: m.id, source: "src-zanatomy-ta2" };
  if (m.latin && !c.latin) c.latin = { value: m.latin, source: "src-zanatomy-ta2" };
}
writeFileSync(path, JSON.stringify(doc, null, 2) + "\n");
console.log(`TA2 matched ${hits}/${doc.concepts.length}`);
