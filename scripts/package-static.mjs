#!/usr/bin/env node
// Repackage dist/ for static hosts that cannot serve .glb files (e.g. Claude artifact previews):
// each model becomes <name>.glb.b64.json = {"glb_base64": "..."} and the app is told to load those.
// Usage: npm run build:preview && node scripts/package-static.mjs
import { readFileSync, writeFileSync, readdirSync, statSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const f of walk(dist).filter((f) => f.endsWith(".glb"))) {
  writeFileSync(`${f}.b64.json`, JSON.stringify({ glb_base64: readFileSync(f).toString("base64") }));
  rmSync(f);
  console.log(`packaged ${f.replace(dist, "")}`);
}
const info = join(dist, "data/build-info.json");
writeFileSync(info, JSON.stringify({ ...JSON.parse(readFileSync(info, "utf8")), model_suffix: ".b64.json" }, null, 2));
