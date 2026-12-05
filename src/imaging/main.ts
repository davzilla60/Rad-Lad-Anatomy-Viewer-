// Phase 2 imaging viewer page (development only). Opens a registered case from data/imaging/datasets.json and
// its local export (local/imaging/<case>/, written by scripts/imaging/export_case.py and served only by the dev
// server). Production builds do not include this page or the data: the source is not cleared for publication.
//
// URL: imaging.html?dataset=<case id>&plane=axial|coronal|sagittal&slice=<n>
import "../styles.css";
import "./imaging.css";
import registry from "../../data/imaging/datasets.json";
import manifest from "../../data/asset-manifest.json";
import { parseUrlState } from "../core/url-state";
import { clear, h } from "../ui/dom";
import type { CtViewer, Plane } from "./ct-viewer";

interface LabelRow {
  value: number;
  label: string;
  side: "left" | "right" | null;
  targets: { concept: string; concept_in_model: boolean }[];
  colour: [number, number, number];
  voxels: number;
}
interface CaseExport { case: string; ct: { file: string }; labels: { file: string; overlapping_voxels: number }; table: LabelRow[] }

const WINDOWS: { id: string; name: string; width: number; centre: number }[] = [
  { id: "bone", name: "Bone", width: 1800, centre: 400 },
  { id: "soft", name: "Soft tissue", width: 400, centre: 40 },
  { id: "mediastinum", name: "Mediastinum", width: 350, centre: 50 },
  { id: "lung", name: "Lung", width: 1500, centre: -600 },
];
const PLANES: Plane[] = ["axial", "coronal", "sagittal"];
const DEFAULT_CASE = "shoulder-ct-ts-s0197";

const words = (id: string) => id.replace(/[-_]/g, " ").replace(/\b(\d)\b/, "$1").replace(/^./, (c) => c.toUpperCase());
function labelName(r: LabelRow): string {
  if (r.targets.length === 1) {
    const base = words(r.targets[0].concept);
    return r.side && !/^(left|right)\b/i.test(base) ? `${base} (${r.side})` : base;
  }
  return words(r.label.replace(/_(left|right)$/, "")) + (r.side ? ` (${r.side})` : "");
}

const $ = (id: string) => document.getElementById(id)!;

async function main() {
  const { state, warnings } = parseUrlState(location.search);
  const caseId = state.dataset ?? DEFAULT_CASE;
  const rec = registry.cases.find((c) => c.id === caseId);
  const status = $("status");
  if (warnings.length) console.warn(warnings);
  if (!rec) { status.textContent = `Imaging case "${caseId}" is not registered in data/imaging/datasets.json.`; return; }
  const ds = registry.datasets.find((d) => d.id === rec.dataset)!;
  const asset = manifest.assets.find((a) => a.id === ds.asset);

  const base = `./local-imaging/${rec.id}/`;
  let exp: CaseExport;
  try {
    const res = await fetch(base + "case.json");
    if (!res.ok) throw new Error(String(res.status));
    exp = await res.json();
  } catch {
    status.textContent = "";
    status.append(
      "The local copy of this case is not available. It is only served by the development server (npm run dev), after exporting it with ",
      h("code", {}, `python -I scripts/imaging/export_case.py <TotalSegmentator v2.0.1 folder> . ${rec.id}`), ".");
    return;
  }

  renderInfo(rec, ds, asset, exp);
  status.textContent = "Loading Cornerstone3D…";
  const { CtViewer } = await import("./ct-viewer");
  const colours = Object.fromEntries(exp.table.map((r) => [r.value, r.colour]));
  const segmentNames = Object.fromEntries(exp.table.map((r) => [r.value, labelName(r)]));
  let viewer: CtViewer;
  try {
    viewer = await CtViewer.create($("ct-viewport") as HTMLDivElement,
      { id: rec.id, ctUrl: base + exp.ct.file, labelsUrl: base + exp.labels.file, colours, segmentNames, plane: (state.plane as Plane) ?? "axial" },
      (s) => { status.textContent = s; });
  } catch (e) {
    console.error(e);
    status.textContent = `The viewer could not start: ${(e as Error).message}. It needs WebGL2 (an up-to-date Chrome, Edge, Firefox or Safari).`;
    return;
  }
  status.textContent = "";
  viewer.setWindow(WINDOWS[0].width, WINDOWS[0].centre);
  // Arriving from the 3D atlas ("Show on CT"): go to the label that carries that concept, preferring the same side.
  const wanted = state.structure
    ? exp.table.filter((r) => r.targets.some((t) => t.concept === state.structure))
      .sort((a, b) => Number(b.side === (state.side ?? null)) - Number(a.side === (state.side ?? null)))[0]
    : undefined;
  if (state.structure && !wanted) status.textContent = `"${state.structure}" is not labelled on this scan.`;
  if (state.slice !== undefined) await viewer.setSlice(state.slice);
  else if (!wanted) await viewer.setSlice(viewer.sliceCount() / 2);
  const ui = buildControls(viewer, exp, rec.region);
  if (wanted) { await viewer.jumpToLabel(wanted.value); ui.highlight(wanted.value); }
}

/** Link into the 3D atlas viewer (index.html) for a concept. The atlas model is generic, not this patient. */
function atlasHref(region: string, concept: string, side: string | null): string {
  const q = new URLSearchParams({ page: "viewer", region, structure: concept });
  if (side) q.set("side", side);
  return `./?${q}`;
}

function buildControls(viewer: CtViewer, exp: CaseExport, region: string) {
  const side = $("controls");
  clear(side);
  const byValue = new Map(exp.table.map((r) => [r.value, r]));

  // Planes
  const planeBtns = PLANES.map((p) => h("button", { type: "button", "data-plane": p, onclick: () => { viewer.setPlane(p); sync(); } }, words(p)));
  // Slice
  const slider = h("input", { type: "range", min: 0, max: viewer.sliceCount() - 1, step: 1, "aria-label": "Slice" }) as HTMLInputElement;
  const sliceOut = h("output", {});
  slider.addEventListener("input", () => viewer.setSlice(Number(slider.value)));
  // Window
  const winOut = h("output", {});
  const winBtns = WINDOWS.map((w) => h("button", { type: "button", onclick: () => viewer.setWindow(w.width, w.centre) }, w.name));
  // Overlay
  const show = h("input", { type: "checkbox", checked: true }) as HTMLInputElement;
  const outline = h("input", { type: "checkbox", checked: true }) as HTMLInputElement;
  const fill = h("input", { type: "range", min: 0, max: 100, value: 45, "aria-label": "Label fill opacity" }) as HTMLInputElement;
  show.addEventListener("change", () => viewer.setOverlay({ visible: show.checked }));
  outline.addEventListener("change", () => viewer.setOverlay({ outline: outline.checked }));
  fill.addEventListener("input", () => viewer.setOverlay({ fill: Number(fill.value) / 100 }));

  const list = h("ul", { class: "labels" }, exp.table.map((r) => {
    const cb = h("input", { type: "checkbox", checked: true, "aria-label": `Show ${labelName(r)}` }) as HTMLInputElement;
    cb.addEventListener("change", () => viewer.setLabelVisible(r.value, cb.checked));
    const concepts = r.targets.filter((t) => t.concept_in_model).map((t) => t.concept);
    return h("li", { "data-value": r.value },
      cb,
      h("span", { class: "swatch", style: `background: rgb(${r.colour.join(",")})` }),
      h("button", { type: "button", class: "link", title: "Go to this structure", onclick: async () => { await viewer.jumpToLabel(r.value); } }, labelName(r)),
      concepts.length
        ? h("a", {
          class: "atlas-link small", href: atlasHref(region, concepts[0], r.side), target: "_blank", rel: "noopener",
          title: `Open ${words(concepts[0])} in the 3D atlas (generic model, right side only; not this patient)` +
            (concepts.length > 1 ? `. This label also covers: ${concepts.slice(1).map(words).join(", ")}` : ""),
        }, "3D ↗")
        : h("span", { class: "muted small", title: "No matching structure in the right-shoulder atlas model (left side or outside the region)" }, "○"));
  }));

  side.append(
    h("section", {}, h("h3", {}, "Plane"), h("div", { class: "btn-row" }, planeBtns)),
    h("section", {}, h("h3", {}, "Slice"), slider, h("div", { class: "small muted" }, sliceOut, " · mouse wheel scrolls")),
    h("section", {}, h("h3", {}, "Window"), h("div", { class: "btn-row" }, winBtns), h("div", { class: "small muted" }, winOut, " · left-drag adjusts")),
    h("section", {}, h("h3", {}, "Labels"),
      h("label", { class: "row" }, show, " Show labels"),
      h("label", { class: "row" }, outline, " Outline"),
      h("label", { class: "row" }, "Fill ", fill),
      list,
      h("p", { class: "small muted" }, "Click a name to go to it. “3D ↗” opens the same structure in the 3D atlas (a generic body, right side only, not registered to this patient); ○ means the atlas model has no matching structure.")),
    h("section", {}, h("h3", {}, "Mouse"), h("p", { class: "small muted" }, "Left-drag: window/level · Middle-drag: pan · Right-drag: zoom · Wheel: slices · R: reset view")),
  );

  const hover = $("hover");
  const vpEl = $("ct-viewport");
  vpEl.addEventListener("mousemove", (e) => {
    const rect = vpEl.getBoundingClientRect();
    const s = viewer.sample(e.clientX - rect.left, e.clientY - rect.top);
    if (!s) { hover.textContent = ""; return; }
    const r = byValue.get(s.label);
    hover.textContent = `${r ? labelName(r) : "—"} · ${s.hu ?? "?"} HU · voxel ${s.ijk.map(Math.round).join(", ")}`;
    for (const li of list.querySelectorAll("li")) li.classList.toggle("hot", Number(li.getAttribute("data-value")) === s.label);
  });
  vpEl.addEventListener("mouseleave", () => { hover.textContent = ""; });
  window.addEventListener("keydown", (e) => {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { viewer.setSlice(viewer.sliceIndex() + (e.key === "ArrowUp" ? 1 : -1)); e.preventDefault(); }
    if (e.key === "r" || e.key === "R") viewer.resetView();
  });

  let urlTimer = 0;
  function sync() {
    const n = viewer.sliceCount(), i = viewer.sliceIndex();
    slider.max = String(n - 1);
    slider.value = String(i);
    sliceOut.textContent = `${i + 1} / ${n}`;
    const w = viewer.getWindow();
    winOut.textContent = `W ${Math.round(w.width)} / L ${Math.round(w.centre)}`;
    for (const b of planeBtns) b.classList.toggle("primary", b.getAttribute("data-plane") === viewer.getPlane());
    const o = viewer.orientationLabels();
    $("ori-left").textContent = o.left; $("ori-right").textContent = o.right;
    $("ori-top").textContent = o.top; $("ori-bottom").textContent = o.bottom;
    clearTimeout(urlTimer);
    urlTimer = window.setTimeout(() => {
      const q = new URLSearchParams(location.search);
      q.set("plane", viewer.getPlane()); q.set("slice", String(i));
      try { history.replaceState(null, "", `?${q}`); } catch { /* sandboxed host */ }
    }, 250);
  }
  viewer.onChange(sync);
  sync();
  return {
    highlight(value: number) {
      for (const li of list.querySelectorAll("li")) li.classList.toggle("picked", Number(li.getAttribute("data-value")) === value);
      list.querySelector("li.picked")?.scrollIntoView({ block: "nearest" });
    },
  };
}

function renderInfo(rec: (typeof registry.cases)[number], ds: (typeof registry.datasets)[number], asset: (typeof manifest.assets)[number] | undefined, exp: CaseExport) {
  const info = $("info-body");
  clear(info);
  const m = rec.meta;
  const ct = rec.series.find((s) => s.id === "ct")!;
  const checks = rec.checks as Record<string, string>;
  info.append(
    h("h2", {}, "Shoulder CT (draft)"),
    h("p", { class: "warn" }, "Draft, unreviewed. Local development only: the source data is not cleared for publication. Labels are model-generated (TotalSegmentator) and have not been checked by a radiologist."),
    h("dl", {},
      h("dt", {}, "Case"), h("dd", {}, `${rec.id} (source ${rec.source_case})`),
      h("dt", {}, "Study"), h("dd", {}, `${m.study_type}, ${m.manufacturer} ${m.scanner_model}, ${m.kvp} kVp`),
      h("dt", {}, "Patient"), h("dd", {}, `${m.age}-year-old ${m.sex === "f" ? "female" : m.sex === "m" ? "male" : m.sex}`),
      h("dt", {}, "Grid"), h("dd", {}, `${(ct as { shape: number[] }).shape.join(" × ")} voxels, ${(ct as { spacing_mm: number[] }).spacing_mm.join(" × ")} mm`),
      h("dt", {}, "Labels"), h("dd", {}, `${exp.table.length} structures${exp.labels.overlapping_voxels ? ` (${exp.labels.overlapping_voxels} voxels where masks overlap)` : ""}`),
    ),
    h("h3", {}, "Read this first"),
    h("ul", { class: "small" },
      h("li", {}, checks.arm_position),
      h("li", {}, checks.field_of_view),
      h("li", {}, "The 3D atlas model is a different (generic) body. Matching names link the two; the shapes and positions are not registered to this patient (spec 5.3)."),
    ),
    h("h3", {}, "Source and licence"),
    h("p", { class: "small" }, asset?.required_attribution ?? ds.title),
    h("p", { class: "small muted" }, `${ds.title}. Licence: ${asset?.licence ?? "see manifest"}. Viewer: Cornerstone3D (MIT).`),
  );
}

main().catch((e) => { console.error(e); $("status").textContent = `Error: ${(e as Error).message}`; });
