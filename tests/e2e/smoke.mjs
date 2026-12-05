#!/usr/bin/env node
// Browser smoke test against a running app: node tests/e2e/smoke.mjs http://localhost:4173/ [screenshot-dir]
// Uses Playwright (`npm i -D playwright` if it is not installed globally). Exits non-zero on failure.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const base = process.argv[2] ?? "http://localhost:4173/";
const shotDir = process.argv[3];
const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); };

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

async function page(opts = { viewport: { width: 1440, height: 900 } }) {
  const ctx = await browser.newContext(opts);
  const p = await ctx.newPage();
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") p.errors.push(m.text()); });
  return p;
}
const settle = (p) => p.waitForFunction(() => document.getElementById("loading")?.hidden !== false, null, { timeout: 30000 }).then(() => p.waitForTimeout(800));
const param = (p, k) => new URL(p.url()).searchParams.get(k);

// 1. Hub -> region list -> open wrist viewer -> back
{
  const p = await page();
  await p.goto(base, { waitUntil: "networkidle" });
  await settle(p);
  check((await p.locator("[data-region]").count()) >= 18, "hub lists body regions as text navigation");
  await p.click('[data-region="wrist"]');
  const open = p.getByRole("button", { name: /Open wrist viewer/ });
  check(await open.isVisible(), "selecting a region offers to open its viewer");
  await open.click();
  await settle(p);
  check(param(p, "region") === "wrist", "URL updated to the wrist route");
  check((await p.locator("#crumbs").innerText()).includes("Wrist"), "breadcrumb shows Wrist");
  await p.goBack();
  await settle(p);
  check(await p.locator("[data-region]").first().isVisible(), "browser back returns to the hub");
  if (shotDir) await p.screenshot({ path: `${shotDir}/e2e-hub.png` });
  check(p.errors.length === 0, `no console errors on hub/viewer navigation ${p.errors.join(" | ")}`);
}

// 2. Deep link via alias, search, isolate, undo
{
  const p = await page();
  await p.goto(`${base}?region=wrist&structure=scaphoid`, { waitUntil: "networkidle" });
  await settle(p);
  check((await p.locator("#info-title").innerText()) === "Scaphoid bone", "deep link selects the scaphoid (alias resolved)");
  check((await p.locator("details.imaging summary").innerText()).includes("Medical Imaging Relevance"), "Medical Imaging Relevance section shown");
  check(await p.locator("text=Draft – not yet reviewed").first().isVisible(), "unreviewed content is marked as draft");
  await p.fill("#search", "lunate");
  await p.keyboard.press("Enter");
  await p.waitForTimeout(500);
  check((await p.locator("#info-title").innerText()) === "Lunate bone", "search selects a structure in the current view");
  check(param(p, "structure") === "lunate-bone", "URL tracks the selected structure");
  await p.getByRole("button", { name: "Isolate" }).click();
  await p.waitForTimeout(300);
  check(param(p, "isolate") === "1", "isolate is reflected in the URL");
  const undo = p.getByRole("button", { name: "Undo" });
  check(await undo.isEnabled(), "undo is available after a visibility change");
  await undo.click();
  await p.waitForTimeout(300);
  check(await p.getByRole("button", { name: "Redo" }).isEnabled(), "redo is available after undo");
  if (shotDir) await p.screenshot({ path: `${shotDir}/e2e-structure.png` });
  check(p.errors.length === 0, `no console errors on deep link ${p.errors.join(" | ")}`);
}

// 3. Preset with clipping; dissection mode; system deep link
{
  const p = await page();
  await p.goto(`${base}?preset=carpal-tunnel`, { waitUntil: "networkidle" });
  await settle(p);
  const cut = await p.locator(".intersections h3").innerText();
  const n = Number((cut.match(/\((\d+)\)/) ?? [0, 0])[1]);
  check(n > 5, `carpal tunnel preset identifies structures cut by the plane (${cut})`);
  check(param(p, "clip")?.startsWith("axial:"), "clipping state is in the URL");
  await p.getByRole("tab", { name: "Dissection" }).click();
  check(await p.locator("text=not a surgical simulation").isVisible(), "dissection mode shows the visibility-demonstration notice");
  await p.goto(`${base}?region=wrist&mode=dissection&system=muscular`, { waitUntil: "networkidle" });
  await settle(p);
  check(await p.locator('[data-system="muscular"]').isChecked() && !(await p.locator('[data-system="skeletal"]').isChecked()), "system deep link shows only that system");
  await p.goto(`${base}?region=wrist&mode=dissection`, { waitUntil: "networkidle" });
  await settle(p);
  for (const box of await p.locator("[data-system]").all()) if (!(await box.isChecked())) await box.check();
  await p.getByRole("button", { name: "Remove outer layer" }).click();
  await p.waitForTimeout(300);
  check(!(await p.locator('[data-system="integumentary"]').isChecked()) || (await p.locator(".structure-list .is-hidden").count()) > 0, "remove outer layer hides the most superficial structures");
  check(p.errors.length === 0, `no console errors on presets/dissection ${p.errors.join(" | ")}`);
}

// 4. Graceful handling of bad links
{
  const p = await page();
  await p.goto(`${base}?region=knee`, { waitUntil: "networkidle" });
  await settle(p);
  check(/planned/.test(await p.locator(".toast").first().innerText()), "planned region shows a message and stays on the hub");
  await p.goto(`${base}?region=wrist&side=left&structure=nonexistent`, { waitUntil: "networkidle" });
  await settle(p);
  const toasts = await p.locator(".toast").allInnerTexts();
  check(toasts.some((t) => /left side is not available/.test(t)), "unavailable side falls back with a message");
  check(toasts.some((t) => /not available in this view/.test(t)), "unknown structure is reported, not fatal");
}

// 5. Credits page
{
  const p = await page();
  await p.goto(`${base}?page=credits`, { waitUntil: "networkidle" });
  const txt = await p.locator("#page-credits").innerText();
  check(txt.includes("Z-Anatomy") && txt.includes("BodyParts3D") && txt.includes("CC-BY-NC-SA-4.0"), "credits list sources, licences and excluded material");
}

// 6. Mobile layout
{
  const p = await page({ ...devices["Pixel 7"] });
  await p.goto(`${base}?region=wrist&structure=scaphoid`, { waitUntil: "networkidle" });
  await settle(p);
  check(await p.locator("#btn-tools").isVisible(), "mobile shows Tools/Info toggles");
  await p.click("#btn-info");
  check(await p.locator("#info-title").isVisible(), "info panel opens on mobile");
  if (shotDir) await p.screenshot({ path: `${shotDir}/e2e-mobile.png` });
  check(p.errors.length === 0, `no console errors on mobile ${p.errors.join(" | ")}`);
}

await browser.close();
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1); }
console.log("\nAll smoke checks passed.");
