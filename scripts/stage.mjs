#!/usr/bin/env node
// Copy data and derived models into public/ for the viewer.
//   --mode=release : runs the strict release gate first (fails on unapproved assets)
//   --mode=preview : allowed with unapproved assets; the app shows a PREVIEW banner
import { cpSync, rmSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./lib/data.mjs";
import { runGate } from "./release-gate.mjs";

const mode = (process.argv.find((a) => a.startsWith("--mode=")) || "--mode=preview").split("=")[1];
const { blockers } = runGate({ preview: mode !== "release" });
if (mode === "release" && blockers.length) {
  console.error(`Refusing to stage a release build: ${blockers.length} release-gate blocker(s).`);
  process.exit(1);
}
const pub = join(ROOT, "public");
rmSync(join(pub, "data"), { recursive: true, force: true });
rmSync(join(pub, "assets"), { recursive: true, force: true });
mkdirSync(pub, { recursive: true });
cpSync(join(ROOT, "data"), join(pub, "data"), { recursive: true, filter: (s) => !/[\\/](schemas|annotations|mask-reviews)([\\/]|$)/.test(s) });
// Imaging annotations and mask reviews are left out too: they belong to draft cases that only the dev server shows.
cpSync(join(ROOT, "assets/models"), join(pub, "assets/models"), { recursive: true });
cpSync(join(ROOT, "licenses"), join(pub, "licenses"), { recursive: true });
// Index of authored education records, so the app never requests files that do not exist.
const eduDir = join(pub, "data/anatomy/education");
mkdirSync(eduDir, { recursive: true });
const eduIds = readdirSync(eduDir).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.replace(/\.json$/, ""));
writeFileSync(join(eduDir, "index.json"), JSON.stringify({ concepts: eduIds }));
writeFileSync(join(pub, "data/build-info.json"), JSON.stringify({ mode, built: new Date().toISOString(), blockers }, null, 2));
console.log(`Staged ${mode} data/assets into public/ (${blockers.length} release blocker(s) recorded).`);
