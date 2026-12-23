// Phase 2 imaging viewer page (development only). Opens a registered case from data/imaging/datasets.json and
// its local export (local/imaging/<case>/, written by scripts/imaging/export_case.py and served only by the dev
// server). Production builds do not include this page or the data: the source is not cleared for publication.
//
// URL: imaging.html?dataset=<case id>&layout=three|single&plane=axial|coronal|sagittal&slice=<n>[&learner=1][&compare=1]
//   plane = the active plane (the one shown in the single layout); slice = its slice.
//   learner=1: the learner view (only reviewed annotations and accepted masks, read-only); otherwise the editor.
//   compare=1: one pane of the compare view (compare.html), see compare.ts.
import "../styles.css";
import "./imaging.css";
import registry from "../../data/imaging/datasets.json";
import manifest from "../../data/asset-manifest.json";
import { parseUrlState } from "../core/url-state";
import { clear, h } from "../ui/dom";
import type { CtViewer, Layout, Plane } from "./ct-viewer";
import { VesselOverlay, loadVessels, type VesselDoc } from "./vessel-overlay";
import { compareHref, lockBrandLink, modeSwitch, regionName, variantLinks } from "../ui/mode-switch";

interface LabelRow {
  value: number;
  label: string;
  /** Full name to show as it is (teeth: number, jaw and side). */
  name?: string;
  side: "left" | "right" | null;
  targets: { concept: string; concept_in_model: boolean }[];
  colour: [number, number, number];
  voxels: number;
}
interface CaseExport {
  case: string;
  image: { file: string; modality: "CT" | "MR"; shape: number[]; window: { width: number; centre: number }; affine?: number[][] };
  labels: { file: string; sha256: string; overlapping_voxels: number };
  table: LabelRow[];
}
const isMr = (exp: CaseExport) => exp.image.modality === "MR";
const modalityName = (exp: CaseExport) => (isMr(exp) ? "MRI" : "CT");

const CT_WINDOWS: { id: string; name: string; width: number; centre: number }[] = [
  { id: "bone", name: "Bone", width: 1800, centre: 400 },
  { id: "soft", name: "Soft tissue", width: 400, centre: 40 },
  { id: "mediastinum", name: "Mediastinum", width: 350, centre: 50 },
  { id: "lung", name: "Lung", width: 1500, centre: -600 },
];
/** Heart scans: the calcium window, the 130 HU cut-off used in calcium scoring (plain scans), and contrast arteries. */
const heartWindows = (doc: VesselDoc) => [
  ...(doc.calcium_cutoff
    ? [{ id: "calcium", name: "Calcium", width: 400, centre: 50 }, { id: "cutoff", name: "130 HU cut-off", width: 2, centre: 130 }]
    : [{ id: "arteries", name: "Contrast arteries", width: 800, centre: 250 }]),
  CT_WINDOWS[0], CT_WINDOWS[1], CT_WINDOWS[3],
];
/** Dental cone-beam CT: enamel is far brighter than bone, and there is no lung or chest to look at. */
const DENTAL_WINDOWS = [{ id: "teeth", name: "Teeth", width: 3400, centre: 1100 }, { id: "bone", name: "Bone", width: 2400, centre: 600 }, { id: "metal", name: "Fillings and crowns", width: 1600, centre: 2300 }, { id: "soft", name: "Soft tissue", width: 800, centre: 50 }];
/** Head CT: the brain window shows grey and white matter, the wider one shows blood next to the skull, and the
 *  bone window is wide enough for the thin bones of the skull base. */
const HEAD_WINDOWS = [{ id: "brain", name: "Brain", width: 80, centre: 40 }, { id: "subdural", name: "Blood next to skull", width: 200, centre: 75 }, { id: "bone", name: "Bone", width: 2800, centre: 600 }, { id: "arteries", name: "Contrast arteries", width: 500, centre: 150 }, CT_WINDOWS[1]];
/** CT has fixed Hounsfield windows. MR signal has no fixed scale: the export's window (1st to 99.5th percentile of
 *  the body) and a narrower one for soft tissue contrast; window/level drag does the rest. */
function windowsFor(exp: CaseExport, vessels: VesselDoc | null, region: string) {
  if (region === "dental") return DENTAL_WINDOWS;
  if (vessels) return heartWindows(vessels);
  if (!isMr(exp)) return region === "head" ? HEAD_WINDOWS : CT_WINDOWS;
  const w = exp.image.window;
  return [
    { id: "auto", name: "Full range", width: w.width, centre: w.centre },
    { id: "contrast", name: "More contrast", width: Math.round(w.width * 0.6), centre: Math.round(w.centre * 0.9) },
  ];
}
const PLANES: Plane[] = ["axial", "coronal", "sagittal"];
const DEFAULT_CASE = "shoulder-ct-ts-s0197";

const words = (id: string) => id.replace(/[-_]/g, " ").replace(/\b(\d)\b/, "$1").replace(/^./, (c) => c.toUpperCase());
function labelName(r: LabelRow): string {
  if (r.name) return r.name;
  if (r.targets.length === 1) {
    const base = words(r.targets[0].concept);
    return r.side && !/^(left|right)\b/i.test(base) ? `${base} (${r.side})` : base;
  }
  return words(r.label.replace(/_(left|right)$/, "")) + (r.side ? ` (${r.side})` : "");
}

const $ = (id: string) => document.getElementById(id)!;
/** The structure the user is on (from the link, then the last label chosen); the mode switch carries it across. */
let current: { structure?: string; side: string | null } = { side: null };

/**
 * Inside the compare view (compare.html shows two of these pages side by side): the page chrome and the case panel
 * are hidden, and the structure the user goes to is passed to the other pane through the parent page. Messages go
 * only to and from the parent page on the same origin.
 */
const inCompare = new URLSearchParams(location.search).get("compare") === "1" && window.parent !== window;
function announce(concept: string | undefined, side: string | null) {
  if (inCompare && concept) window.parent.postMessage({ type: "radlad:compare-picked", concept, side }, location.origin);
}
/** Go to a structure on this scan (annotation first, then mask); set once the viewer is ready. */
let seek: ((concept: string, side: "left" | "right" | null) => Promise<boolean>) | null = null;
if (inCompare) {
  document.body.classList.add("compare-pane");
  window.addEventListener("message", async (e: MessageEvent) => {
    if (e.source !== window.parent || e.origin !== location.origin) return;
    const d = e.data as { type?: string; concept?: unknown; side?: unknown };
    if (!d || d.type !== "radlad:compare-goto" || typeof d.concept !== "string" || !seek) return;
    const side = d.side === "left" || d.side === "right" ? d.side : null;
    current = { structure: d.concept, side };
    const ok = await seek(d.concept, side);
    $("status").textContent = ok ? "" : `${words(d.concept)} is not labelled on this scan.`;
    if (!ok) setTimeout(() => { if ($("status").textContent?.includes(words(d.concept as string))) $("status").textContent = ""; }, 4000);
    window.parent.postMessage({ type: "radlad:compare-result", concept: d.concept, ok }, location.origin);
  });
}

async function main() {
  const { state, warnings } = parseUrlState(location.search);
  const caseId = state.dataset ?? DEFAULT_CASE;
  const rec = registry.cases.find((c) => c.id === caseId);
  const status = $("status");
  if (warnings.length) console.warn(warnings);
  if (!rec) { status.textContent = `Imaging case "${caseId}" is not registered in data/imaging/datasets.json.`; return; }
  const ds = registry.datasets.find((d) => d.id === rec.dataset)!;
  // Viewing-mode switch (3D / CT / MRI): keeps the region, the structure last chosen here, and the learner view.
  current = { structure: state.structure, side: state.side ?? null };
  const locked = lockBrandLink(rec.region); // embed lock: links stay inside this region
  const sw = modeSwitch(ds.modality === "MRI" ? "mri" : "ct", () => ({
    region: rec.region, structure: current.structure, side: current.side,
    learner: new URLSearchParams(location.search).get("learner") === "1", lock: locked,
  }));
  document.querySelector(".topbar .brand")?.after(sw);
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
      h("code", {}, `python -I scripts/imaging/export_case.py <${ds.title} folder> . ${rec.id}`), ".");
    return;
  }

  renderInfo(rec, ds, asset, exp);
  // The plane the series was acquired in (MRI): it opens there unless the link names another plane.
  const acquired = (rec.series.find((s) => s.modality !== "SEG") as { acquisition_plane?: Plane }).acquisition_plane;
  // A 2D MRI series (thick slices in one plane) is shown only in that plane: other planes would be reconstructions
  // it cannot support. The other plane buttons open the region's scan acquired in that plane, if there is one.
  const acquiredOnly = isMr(exp) && !!acquired;
  // How a case opens: one plane filling the stage (heart), and with the organ masks off so they do not tint the vessels.
  const opening = rec.series.find((s) => s.modality !== "SEG") as { start_layout?: Layout; start_masks?: boolean };
  const startPlane: Plane = acquiredOnly ? acquired! : (state.plane as Plane) ?? acquired ?? "axial";
  status.textContent = "Loading Cornerstone3D…";
  const { CtViewer, PLANE_COLOURS } = await import("./ct-viewer");
  const colours = Object.fromEntries(exp.table.map((r) => [r.value, r.colour]));
  const segmentNames = Object.fromEntries(exp.table.map((r) => [r.value, labelName(r)]));
  const layoutParam = new URLSearchParams(location.search).get("layout");
  const layout: Layout = acquiredOnly || layoutParam === "single" || (!layoutParam && (opening.start_layout ? opening.start_layout === "single" : isMr(exp))) ? "single" : "three";
  const elements = Object.fromEntries(PLANES.map((p) => [p, $(`vp-${p}`) as HTMLDivElement])) as Record<Plane, HTMLDivElement>;
  showLayout(layout, startPlane);
  let viewer: CtViewer;
  try {
    viewer = await CtViewer.create(
      {
        id: rec.id, ctUrl: base + exp.image.file, labelsUrl: base + exp.labels.file, colours, segmentNames, elements, layout,
        active: startPlane, gridAligned: true, /* labels are placed on the voxel grid: a CT tilted by 1 degree lost those far from the centre */ acquisitionPlane: acquired, acquiredOnly, imageName: modalityName(exp),
      },
      (s) => { status.textContent = s; });
  } catch (e) {
    console.error(e);
    status.textContent = `The viewer could not start: ${(e as Error).message}. It needs WebGL2 (an up-to-date Chrome, Edge, Firefox or Safari).`;
    return;
  }
  status.textContent = "";
  viewer.setWindow(exp.image.window.width, exp.image.window.centre);
  // Arriving from the 3D atlas ("Show on CT"): go to the label that carries that concept, preferring the same side.
  const wanted = state.structure
    ? exp.table.filter((r) => r.targets.some((t) => t.concept === state.structure))
      .sort((a, b) => Number(b.side === (state.side ?? null)) - Number(a.side === (state.side ?? null)))[0]
    : undefined;
  if (state.structure && !wanted) status.textContent = `"${state.structure}" is not labelled on this scan.`;
  // A cropped case can name a starting voxel (e.g. one ankle, not the gap between the legs).
  const startVoxel = (rec.series.find((s) => s.modality !== "SEG") as { crop?: { start_voxel?: [number, number, number] } }).crop?.start_voxel;
  if (startVoxel && state.slice === undefined && !wanted) {
    // Convert with the file's own affine when the export gives it: Cornerstone's volume can order slices the other
    // way from the file (an LAS header, e.g. VerSe verse071), so its index-to-world would land on the mirror slice.
    const A = exp.image.affine;
    if (A) {
      const ras = [0, 1, 2].map((r) => A[r][0] * startVoxel[0] + A[r][1] * startVoxel[1] + A[r][2] * startVoxel[2] + A[r][3]);
      await viewer.goTo([-ras[0], -ras[1], ras[2]]); // NIfTI RAS -> Cornerstone LPS
    } else await viewer.goToVoxel(startVoxel);
  }
  if (state.slice !== undefined) await viewer.setSlice(state.slice);
  else if (!wanted && !startVoxel) await viewer.setSlice(viewer.sliceCount() / 2);
  const hooks: Hooks = {};
  const learner = new URLSearchParams(location.search).get("learner") === "1";
  // Artery paths (heart). The learner view shows reviewed ones only, like everything else there.
  const loaded = await loadVessels(rec.id);
  const vessels = loaded && { ...loaded, vessels: loaded.vessels.filter((v) => !learner || v.review_status === "reviewed") };
  const ui = buildControls(viewer, exp, rec.region, PLANE_COLOURS, hooks, acquiredOnly ? planeLinks(rec, acquired!) : null, vessels, opening.start_masks !== false);
  // Masks: the label that carries the concept, the same side first.
  const seekMask = async (concept: string, side: string | null) => {
    const r = exp.table.filter((x) => x.targets.some((t) => t.concept === concept))
      .sort((a, b) => Number(b.side === side) - Number(a.side === side))[0];
    if (!r) return false;
    await viewer.jumpToLabel(r.value);
    ui.highlight(r.value);
    return true;
  };
  const ready = () => { if (inCompare) window.parent.postMessage({ type: "radlad:compare-ready", case: rec.id }, location.origin); };
  if (learner) {
    const lp = await startLearnerView(viewer, rec, exp, ui, state.structure, state.side ?? null);
    seek = async (c, s) => (await lp.goToStructure(c, s)) || seekMask(c, s);
    ready();
    return;
  }
  if (wanted) { await viewer.jumpToLabel(wanted.value); ui.highlight(wanted.value); }

  // Annotation editor (spec 5.4), dev only like the rest of this page.
  const ct = rec.series.find((s) => s.modality !== "SEG") as { id: string; shape: number[]; spacing_mm: number[]; crop?: { shape: number[] } };
  const { AnnotationPanel } = await import("./annotation-panel");
  const panel = new AnnotationPanel($("annotations"), viewer,
    { id: rec.id, series: ct.id, grid: { shape: (ct.crop?.shape ?? ct.shape) as [number, number, number], spacing_mm: ct.spacing_mm as [number, number, number] } },
    (s) => ui.setAnnotating(!!s), (c, s) => { current = { structure: c, side: s }; announce(c, s); });
  hooks.pickStructure = (concept, side) => panel.setStructure(concept, side);
  await panel.init();
  // Arriving from the 3D atlas: that structure is ready to annotate.
  if (state.structure) panel.setStructure(state.structure, state.side ?? null);
  // No mask for it, but a hand annotation: go there instead.
  if (state.structure && !wanted && state.slice === undefined && await panel.goToStructure(state.structure, state.side ?? null)) status.textContent = "";

  // Mask review (spec 5.4 step 3): a decision for each TotalSegmentator label.
  const { MaskReviewPanel } = await import("./mask-review-panel");
  const masks = new MaskReviewPanel($("mask-review"), viewer, rec.id,
    exp.table.map((r) => ({ value: r.value, label: r.label, side: r.side, concepts: r.targets.map((t) => t.concept), name: labelName(r), voxels: r.voxels, colour: r.colour })),
    exp.labels.sha256, ui);
  hooks.pickLabel = (value) => masks.select(value, false);
  await masks.init();
  if (wanted) await masks.select(wanted.value, false);
  seek = async (c, s) => (await panel.goToStructure(c, s)) || seekMask(c, s);
  ready();

  const preview = h("a", { href: "#" }, "Preview the learner view") as HTMLAnchorElement;
  preview.addEventListener("click", () => { const q = new URLSearchParams(location.search); q.set("learner", "1"); preview.href = `?${q}`; });
  $("annotations").querySelector("h2")?.after(h("p", { class: "small" }, preview, " (save first: it shows only approved annotations and accepted masks)."));
}

/** Learner view: reviewed items only, read-only, no editor panels (spec 5.3 levels 1 and 2). */
async function startLearnerView(
  viewer: CtViewer, rec: (typeof registry.cases)[number], exp: CaseExport, ui: ReturnType<typeof buildControls>,
  structure: string | undefined, side: string | null,
) {
  const [{ LearnerPanel }, { loadReviewedCase }] = await Promise.all([import("./learner-panel"), import("./reviewed")]);
  const rc = await loadReviewedCase(rec.id);
  ui.setLearner(new Set(rc.masks.map((m) => m.label_value)));
  $("mask-review").hidden = true;
  const editor = new URLSearchParams(location.search);
  editor.delete("learner");
  const panel = new LearnerPanel($("annotations"), viewer, rc,
    new Map(exp.table.map((r) => [r.value, labelName(r)])), `?${editor}`,
    { atlasHref: (c, s) => atlasHref(rec.region, c, s), highlight: (v) => ui.highlight(v),
      picked: (c, s) => { current = { structure: c, side: s }; announce(c, s); } });
  await panel.init();
  if (structure) {
    $("status").textContent = (await panel.goToStructure(structure, side)) ? "" : `Nothing has been reviewed for "${words(structure)}" on this scan yet.`;
  }
  return panel;
}

interface Hooks {
  pickStructure?: (concept: string, side: "left" | "right" | null) => void;
  pickLabel?: (value: number) => void;
}

/** Show the panes for a layout: all three, or only the active plane (the others stay rendered, hidden). */
function showLayout(layout: Layout, active: Plane) {
  const panes = $("panes");
  panes.className = `layout-${layout}`;
  for (const el of panes.querySelectorAll<HTMLElement>(".pane")) el.classList.toggle("active", el.dataset.plane === active);
}

/** Link into the 3D atlas viewer (index.html) for a concept. The atlas model is generic, not this patient. */
function atlasHref(region: string, concept: string, side: string | null): string {
  const q = new URLSearchParams({ page: "viewer", region, structure: concept });
  if (side) q.set("side", side);
  return `./?${q}`;
}

/**
 * For a 2D series: where each other plane button leads. The region's scan of the same modality acquired in that
 * plane (preferring the same side), keeping the structure, side and learner view; null when there is none.
 */
function planeLinks(rec: (typeof registry.cases)[number], acquired: Plane): Record<Plane, string | null> {
  const modality = registry.datasets.find((d) => d.id === rec.dataset)?.modality;
  const here = new URLSearchParams(location.search);
  const out = {} as Record<Plane, string | null>;
  // A 3D scan has no acquisition plane of its own and can stand in for any plane.
  const planeOf = (c: (typeof registry.cases)[number], any3d?: Plane) =>
    (c.series.find((s) => s.modality !== "SEG") as { acquisition_plane?: string }).acquisition_plane ?? any3d;
  for (const p of PLANES) {
    if (p === acquired) { out[p] = null; continue; }
    const match = registry.cases
      .filter((c) => c.region === rec.region && c.id !== rec.id
        && registry.datasets.find((d) => d.id === c.dataset)?.modality === modality
        && planeOf(c, p) === p)
      .sort((a, b) => Number(b.side === rec.side) - Number(a.side === rec.side) || Number(!!planeOf(b)) - Number(!!planeOf(a)))[0];
    if (!match) { out[p] = null; continue; }
    const q = new URLSearchParams({ dataset: match.id });
    if (!planeOf(match)) { q.set("layout", "single"); q.set("plane", p); } // a 3D scan: open it in the plane asked for
    for (const k of ["structure", "side", "learner"]) { const v = here.get(k); if (v) q.set(k, v); }
    out[p] = `?${q}`;
  }
  return out;
}

function buildControls(viewer: CtViewer, exp: CaseExport, region: string, planeColours: Record<Plane, string>, hooks: Hooks,
  links: Record<Plane, string | null> | null, vessels: VesselDoc | null, masksOn: boolean) {
  const side = $("controls");
  clear(side);
  const byValue = new Map(exp.table.map((r) => [r.value, r]));

  // Layout, active plane and what the left button does
  const layoutBtns = (["three", "single"] as Layout[]).map((l) => h("button", {
    type: "button", "data-layout": l, onclick: () => { showLayout(l, viewer.getActive()); viewer.setLayout(l); sync(); },
  }, l === "three" ? "Three planes" : "Single plane"));
  const acquiredPlane = links ? viewer.getActive() : undefined; // a 2D series is held on its acquired plane
  const planeBtns = PLANES.map((p) => {
    if (!links || p === acquiredPlane) {
      return h("button", {
        type: "button", "data-plane": p, onclick: () => { viewer.setActive(p); showLayout(viewer.getLayout(), p); sync(); },
      }, words(p));
    }
    // 2D series: another plane is a different scan, not a reconstruction.
    const href = links[p];
    return h("button", {
      type: "button", "data-plane": p, disabled: !href,
      title: href ? `Open the ${p} scan of this region (a different patient)` : `No ${p} scan of this region yet`,
      onclick: () => { if (href) location.href = href; },
    }, words(p), href ? " ↗" : "");
  });
  const TOOL_NAMES = [["crosshairs", "Crosshair"], ["window", "Window/level"], ["landmark", "Landmark"], ["arrow", "Arrow"], ["outline", "Outline"]] as const;
  const toolBtns = TOOL_NAMES.map(([t, name]) => h("button", {
    type: "button", "data-tool": t, onclick: () => viewer.setPrimaryTool(t),
  }, name));
  const drawBtns = toolBtns.filter((b) => ["landmark", "arrow", "outline"].includes(b.getAttribute("data-tool")!));
  const crossBtn = toolBtns[0];
  const toolSection = h("section", {}, h("h3", {}, "Left button"), h("div", { class: "btn-row" }, toolBtns),
    h("p", { class: "small muted" }, "Crosshair: click or drag in any plane to move the other two to that point. Each line has the colour of the plane it shows. Landmark, Arrow and Outline draw annotations (choose a structure in the Annotations panel first)."));
  for (const p of PLANES) document.querySelector<HTMLElement>(`.pane[data-plane="${p}"]`)!.style.setProperty("--plane-colour", planeColours[p]);
  // Slice
  const slider = h("input", { type: "range", min: 0, max: viewer.sliceCount() - 1, step: 1, "aria-label": "Slice" }) as HTMLInputElement;
  const sliceOut = h("output", {});
  slider.addEventListener("input", () => { cine.stop(); viewer.setSlice(Number(slider.value)); });
  // Cine: steps the active plane through its slices.
  const playBtn = h("button", { type: "button", "aria-pressed": "false", onclick: () => cine.toggle() }, "▶ Play");
  const fps = h("input", { type: "range", min: 2, max: 30, value: 10, step: 1, "aria-label": "Cine speed, slices per second" }) as HTMLInputElement;
  const fpsOut = h("output", {}, "10 / s");
  const bounce = h("input", { type: "checkbox", checked: true }) as HTMLInputElement;
  fps.addEventListener("input", () => { fpsOut.textContent = `${fps.value} / s`; if (cine.playing) cine.start(); });
  const cine = makeCine(viewer, () => Number(fps.value), () => bounce.checked, (on) => {
    playBtn.textContent = on ? "❚❚ Pause" : "▶ Play";
    playBtn.setAttribute("aria-pressed", String(on));
    playBtn.classList.toggle("primary", on);
  });
  // Window
  const winOut = h("output", {});
  const winBtns = windowsFor(exp, vessels, region).map((w) => h("button", { type: "button", onclick: () => viewer.setWindow(w.width, w.centre) }, w.name));
  // Overlay
  const show = h("input", { type: "checkbox", checked: masksOn }) as HTMLInputElement;
  if (!masksOn) viewer.setOverlay({ visible: false });
  const outline = h("input", { type: "checkbox", checked: true }) as HTMLInputElement;
  const fill = h("input", { type: "range", min: 0, max: 100, value: 45, "aria-label": "Label fill opacity" }) as HTMLInputElement;
  show.addEventListener("change", () => viewer.setOverlay({ visible: show.checked }));
  outline.addEventListener("change", () => viewer.setOverlay({ outline: outline.checked }));
  fill.addEventListener("input", () => viewer.setOverlay({ fill: Number(fill.value) / 100 }));

  const boxes = new Map<number, HTMLInputElement>();
  const marks = new Map<number, HTMLElement>();
  const list = h("ul", { class: "labels" }, exp.table.map((r) => {
    const cb = h("input", { type: "checkbox", checked: true, "aria-label": `Show ${labelName(r)}` }) as HTMLInputElement;
    boxes.set(r.value, cb);
    const mark = h("span", { class: "mask-mark small" });
    marks.set(r.value, mark);
    cb.addEventListener("change", () => viewer.setLabelVisible(r.value, cb.checked));
    const concepts = r.targets.filter((t) => t.concept_in_model).map((t) => t.concept);
    return h("li", { "data-value": r.value },
      cb,
      h("span", { class: "swatch", style: `background: rgb(${r.colour.join(",")})` }),
      h("button", { type: "button", class: "link", title: "Go to this structure", onclick: async () => {
        current = { structure: concepts[0] ?? r.targets[0]?.concept, side: r.side };
        announce(current.structure, r.side);
        if (concepts[0]) hooks.pickStructure?.(concepts[0], r.side);
        hooks.pickLabel?.(r.value);
        await viewer.jumpToLabel(r.value);
      } }, labelName(r)),
      mark,
      concepts.length
        ? h("a", {
          class: "atlas-link small", href: atlasHref(region, concepts[0], r.side), target: "_blank", rel: "noopener",
          title: `Open ${words(concepts[0])} in the 3D atlas (generic model, right side only; not this patient)` +
            (concepts.length > 1 ? `. This label also covers: ${concepts.slice(1).map(words).join(", ")}` : ""),
        }, "3D ↗")
        : h("span", { class: "muted small", title: "No matching structure in the 3D atlas model (other side, or no model of this region)" }, "○"));
  }));

  side.append(
    (inCompare ? null : variantLinks(isMr(exp) ? "MRI" : "CT", region, { plane: acquiredPlane, learner: new URLSearchParams(location.search).get("learner") === "1", lock: new URLSearchParams(location.search).get("lock") === "1" })) ?? "",
    vessels?.vessels.length ? vesselSection(viewer, vessels, region) : "",
    ...(links ? [] : [h("section", {}, h("h3", {}, "Layout"), h("div", { class: "btn-row" }, layoutBtns))]),
    h("section", {}, h("h3", {}, "Plane"), h("div", { class: "btn-row" }, planeBtns),
      h("div", { class: "small muted" }, links
        ? "This scan was acquired as thick 2D slices in one plane, so it is shown only in that plane. The other buttons open the scan acquired in that plane (a different patient)."
        : "The slider, arrow keys and link follow this plane. In three planes, clicking a plane also selects it.")),
    toolSection,
    h("section", {}, h("h3", {}, "Slice"), slider, h("div", { class: "small muted" }, sliceOut, " · mouse wheel scrolls")),
    h("section", {}, h("h3", {}, "Cine"),
      h("div", { class: "btn-row" }, playBtn),
      h("label", { class: "row" }, "Speed ", fps, fpsOut),
      h("label", { class: "row" }, bounce, " Back and forth (off: loop to the start)"),
      h("div", { class: "small muted" }, "Plays the active plane. Space: play/pause.")),
    h("section", {}, h("h3", {}, "Window"), h("div", { class: "btn-row" }, winBtns), h("div", { class: "small muted" }, winOut, " · applies to all planes")),
    h("section", {}, h("h3", {}, vessels ? "Organ labels" : "Labels"),
      h("label", { class: "row" }, show, " Show labels"),
      h("label", { class: "row" }, outline, " Outline"),
      h("label", { class: "row" }, "Fill ", fill),
      list,
      h("p", { class: "small muted" }, "Click a name to go to it. “3D ↗” opens the same structure in the 3D atlas (a generic body, right side only, not registered to this patient); ○ means the atlas model has no matching structure.")),
    h("section", {}, h("h3", {}, "Mouse"), h("p", { class: "small muted" }, "Left: crosshair or window/level (see above; always window/level in a single plane) · Middle-drag: pan · Right-drag: zoom · Wheel: slices · Space: cine · R: reset view")),
  );

  const hover = $("hover");
  for (const p of PLANES) {
    const vpEl = $(`vp-${p}`);
    vpEl.addEventListener("mousemove", (e) => {
      const rect = vpEl.getBoundingClientRect();
      const s = viewer.sample(p, e.clientX - rect.left, e.clientY - rect.top);
      if (!s) { hover.textContent = ""; return; }
      const r = byValue.get(s.label);
      const value = isMr(exp) ? `signal ${s.hu ?? "?"}` : `${s.hu ?? "?"} HU`;
      hover.textContent = `${words(p)}: ${r ? labelName(r) : "—"} · ${value} · voxel ${s.ijk.map(Math.round).join(", ")}`;
      for (const li of list.querySelectorAll("li")) li.classList.toggle("hot", Number(li.getAttribute("data-value")) === s.label);
    });
    vpEl.addEventListener("mouseleave", () => { hover.textContent = ""; });
  }
  window.addEventListener("keydown", (e) => {
    if (["INPUT", "BUTTON", "SELECT", "A", "TEXTAREA"].includes((e.target as HTMLElement).tagName)) return;
    if (e.key === " ") { cine.toggle(); e.preventDefault(); }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { cine.stop(); viewer.setSlice(viewer.sliceIndex() + (e.key === "ArrowUp" ? 1 : -1)); e.preventDefault(); }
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
    const active = viewer.getActive(), layout = viewer.getLayout();
    for (const b of planeBtns) b.classList.toggle("primary", b.getAttribute("data-plane") === active);
    for (const b of layoutBtns) b.classList.toggle("primary", b.getAttribute("data-layout") === layout);
    for (const b of toolBtns) b.classList.toggle("primary", b.getAttribute("data-tool") === viewer.getPrimaryTool());
    crossBtn.hidden = layout !== "three"; // single plane: nothing for the crosshair to drive
    for (const pane of document.querySelectorAll<HTMLElement>(".pane")) {
      const p = pane.dataset.plane as Plane;
      pane.classList.toggle("active", p === active);
      const o = viewer.orientationLabels(p);
      for (const k of ["left", "right", "top", "bottom"] as const) pane.querySelector(`.ori-${k}`)!.textContent = o[k];
    }
    clearTimeout(urlTimer);
    urlTimer = window.setTimeout(() => {
      const q = new URLSearchParams(location.search);
      q.set("layout", layout); q.set("plane", active); q.set("slice", String(i));
      try { history.replaceState(null, "", `?${q}`); } catch { /* sandboxed host */ }
    }, 250);
  }
  viewer.onChange(sync);
  sync();
  const setAnnotating = (on: boolean) => {
    for (const b of drawBtns) { b.disabled = !on; b.title = on ? "" : "Choose a structure in the Annotations panel first"; }
    if (!on && drawBtns.some((b) => b.getAttribute("data-tool") === viewer.getPrimaryTool())) viewer.setPrimaryTool(viewer.getLayout() === "three" ? "crosshairs" : "window");
  };
  setAnnotating(false);
  return {
    setAnnotating,
    /**
     * Learner view: no drawing tools, and only the given (accepted) labels are listed and drawn. The others stay in
     * the editor until a reviewer accepts them.
     */
    setLearner(accepted: Set<number>) {
      for (const b of drawBtns) b.hidden = true;
      toolSection.querySelector("p")!.textContent = "Crosshair: click or drag in any plane to move the other two to that point. Each line has the colour of the plane it shows. Annotations are read-only here.";
      for (const [v, cb] of boxes) {
        const ok = accepted.has(v);
        cb.checked = ok;
        viewer.setLabelVisible(v, ok);
        (cb.closest("li") as HTMLElement).hidden = !ok;
      }
      if (!accepted.size) list.before(h("p", { class: "small muted" }, "No mask on this scan has been accepted by a reviewer yet."));
    },
    /** Show only one label (null: all). Keeps the checkboxes in step. */
    showOnly(value: number | null) {
      for (const [v, cb] of boxes) { cb.checked = value === null || v === value; viewer.setLabelVisible(v, cb.checked); }
      if (!show.checked) { show.checked = true; viewer.setOverlay({ visible: true }); }
    },
    /** Mask review state beside a label name. */
    markLabel(value: number, status: string, stale: boolean) {
      const m = marks.get(value);
      if (!m) return;
      const sym = stale ? "?" : status === "accepted" ? "✓" : status === "needs_correction" ? "!" : status === "rejected" ? "✗" : "";
      m.textContent = sym;
      m.className = `mask-mark small ${stale ? "stale" : status}`;
      m.title = stale ? "Mask review out of date" : sym ? `Mask ${status.replace("_", " ")}` : "";
    },
    highlight(value: number) {
      for (const li of list.querySelectorAll("li")) li.classList.toggle("picked", Number(li.getAttribute("data-value")) === value);
      list.querySelector("li.picked")?.scrollIntoView({ block: "nearest" });
    },
  };
}

/** The artery list: names on or off, one by one or together, and a jump to each. */
function vesselSection(viewer: CtViewer, doc: VesselDoc, region: string) {
  const overlay = new VesselOverlay(viewer, doc.vessels, PLANES);
  const all = h("input", { type: "checkbox", checked: true }) as HTMLInputElement;
  all.addEventListener("change", () => overlay.setVisible(all.checked));
  const row = (v: VesselDoc["vessels"][number]) => {
    const cb = h("input", { type: "checkbox", checked: true, "aria-label": `Show ${v.name}` }) as HTMLInputElement;
    cb.addEventListener("change", () => overlay.setVesselVisible(v.id, cb.checked));
    return h("li", {}, cb, h("span", { class: "swatch", style: `background: rgb(${v.colour.join(",")})` }),
      h("button", { type: "button", class: "link", title: v.note ?? "Go to this artery", onclick: () => {
        if (v.concept) current = { structure: v.concept, side: null };
        void viewer.goTo(v.points[Math.floor(v.points.length / 3)]);
      } }, v.name, v.confidence === "probable" ? h("span", { class: "muted small" }, " (probable)") : ""),
      v.concept ? h("a", { class: "atlas-link small", href: atlasHref(region, v.concept, null), target: "_blank", rel: "noopener", title: `Open ${v.name} in the 3D atlas (generic model, not this patient)` }, "3D ↗") : "");
  };
  const others = doc.vessels.filter((v) => v.kind !== "artery");
  return h("section", { id: "vessels" }, h("h3", {}, "Coronary arteries"),
    h("label", { class: "row" }, all, " Show artery names"),
    h("ul", { class: "labels" }, doc.vessels.filter((v) => v.kind === "artery").map(row)),
    others.length ? [h("p", { class: "small muted" }, "Calcium that is not in a coronary artery:"), h("ul", { class: "labels" }, others.map(row))] : "",
    h("p", { class: "small muted" }, `Draft labels placed by AI, not checked by a radiologist. “?” on the image means probable. ${doc.note ?? ""}`));
}

/** Cine loop for the active plane. One slice per tick; a tick is skipped while the previous move is still running. */
function makeCine(viewer: CtViewer, fps: () => number, bounce: () => boolean, onState: (playing: boolean) => void) {
  let timer = 0, dir = 1, busy = false;
  const c = {
    get playing() { return timer !== 0; },
    start() {
      clearInterval(timer);
      timer = window.setInterval(async () => {
        if (busy) return;
        busy = true;
        try {
          const n = viewer.sliceCount(), i = viewer.sliceIndex();
          let next = i + dir;
          if (next < 0 || next >= n) {
            if (bounce()) { dir = -dir; next = i + dir; } else next = dir > 0 ? 0 : n - 1;
          }
          await viewer.setSlice(next);
        } finally { busy = false; }
      }, 1000 / fps());
      onState(true);
    },
    stop() { if (!timer) return; clearInterval(timer); timer = 0; onState(false); },
    toggle() { c.playing ? c.stop() : c.start(); },
  };
  document.addEventListener("visibilitychange", () => { if (document.hidden) c.stop(); });
  return c;
}

function renderInfo(rec: (typeof registry.cases)[number], ds: (typeof registry.datasets)[number], asset: (typeof manifest.assets)[number] | undefined, exp: CaseExport) {
  const info = $("info-body");
  clear(info);
  const m = rec.meta as Record<string, string | number | undefined>;
  const ct = rec.series.find((s) => s.modality !== "SEG")!;
  const checks = rec.checks as Record<string, string | undefined>;
  // Fields a source does not give (e.g. VerSe has no study type) are left out rather than shown as "undefined".
  const study = [m.study_type, [m.manufacturer, m.scanner_model].filter(Boolean).join(" "),
    ...(isMr(exp)
      ? [m.field_strength_t != null ? `${m.field_strength_t} T` : undefined, m.repetition_time_ms != null ? `TR ${m.repetition_time_ms} / TE ${m.echo_time_ms} ms` : undefined]
      : [m.kvp == null ? undefined : typeof m.kvp === "number" ? `${m.kvp} kVp` : m.kvp]),
  ].filter((x) => x != null && x !== "").join(", ");
  const labelOrigin = (ds as { label_origin?: string }).label_origin ?? "model-generated (TotalSegmentator)";
  info.append(
    h("h2", {}, `${words(regionName(rec.region))} ${modalityName(exp)} (draft)`),
    h("p", { class: "warn" }, `Draft, unreviewed. Local development only: the source data is not cleared for publication. ${exp.table.length
      ? `Labels are ${labelOrigin} and have not been checked by a radiologist.`
      : "There are no model labels for this region: structures are shown only as hand annotations."}`),
    h("dl", {},
      h("dt", {}, "Case"), h("dd", {}, `${rec.id} (source ${rec.source_case})`),
      h("dt", {}, "Study"), h("dd", {}, study),
      m.sequence ? h("dt", {}, "Sequence") : null, m.sequence ? h("dd", {}, String(m.sequence)) : null,
      h("dt", {}, "Patient"), h("dd", {}, m.age == null && m.sex == null ? "Age and sex not recorded in the source" : `${m.age}-year-old ${m.sex === "f" ? "female" : m.sex === "m" ? "male" : m.sex}`),
      h("dt", {}, "Grid"), h("dd", {}, `${exp.image.shape.join(" × ")} voxels, ${(ct as { spacing_mm: number[] }).spacing_mm.join(" × ")} mm`,
        (ct as { crop?: { note: string } }).crop ? h("div", { class: "small muted" }, (ct as { crop: { note: string } }).crop.note) : null),
      h("dt", {}, "Labels"), h("dd", {}, `${exp.table.length} structures${exp.labels.overlapping_voxels ? ` (${exp.labels.overlapping_voxels} voxels where masks overlap)` : ""}`),
    ),
    h("h3", {}, "Read this first"),
    h("ul", { class: "small" },
      checks.arm_position ? h("li", {}, checks.arm_position) : null,
      checks.field_of_view ? h("li", {}, checks.field_of_view) : null,
      checks.side ? h("li", {}, checks.side) : null,
      checks.pathology ? h("li", {}, checks.pathology) : null,
      checks.contrast ? h("li", {}, checks.contrast) : null,
      isMr(exp) ? h("li", {}, `${(rec.series.find((s) => s.modality !== "SEG") as { acquisition_plane?: Plane }).acquisition_plane
        ? "One MRI series, acquired as thick slices tilted to the anatomy. It is shown only in the plane it was acquired in: the other planes cannot be rebuilt from thick 2D slices."
        : "One 3D MRI series with thin slices, so all three planes can be shown."} ${exp.table.length
        ? rec.region === "neck" || rec.region === "head" ? "Only a few structures have masks: the rest are draft hand labels." : "Only the bones have masks: muscles, tendons and ligaments need hand annotations."
        : "The MRI model has no masks for this region, so every structure needs a hand annotation."}`) : null,
      h("li", {}, "The 3D atlas model is a different (generic) body. Matching names link the two; the shapes and positions are not registered to this patient (spec 5.3)."),
    ),
    otherScans(rec),
    h("h3", {}, "Source and licence"),
    h("p", { class: "small" }, asset?.required_attribution ?? ds.title,
      asset?.source_url ? [" ", h("a", { href: asset.source_url, target: "_blank", rel: "noopener" }, "Source record ↗")] : null),
    h("p", { class: "small muted" }, `${ds.title}. Licence: ${asset?.licence ?? "see manifest"}. Viewer: Cornerstone3D (MIT).`),
  );
}

/** Links to the other registered scans of the same region (CT, and each MRI plane), keeping the structure. */
function otherScans(rec: (typeof registry.cases)[number]) {
  const others = registry.cases.filter((c) => c.region === rec.region && c.id !== rec.id);
  if (!others.length) return null;
  const here = new URLSearchParams(location.search);
  // Compare: this scan on the left, and the region's other modality (or its next scan) on the right.
  const modality = (c: typeof rec) => registry.datasets.find((d) => d.id === c.dataset)?.modality;
  const partner = others.find((c) => modality(c) !== modality(rec)) ?? others[0];
  const cmp = compareHref(rec.region, {
    left: rec.id, right: partner.id, structure: current.structure, side: current.side, learner: here.get("learner") === "1",
  });
  return h("div", {},
    h("h3", {}, "Other scans of this region"),
    cmp ? h("p", { class: "small" }, h("a", { class: "compare-link", href: cmp }, "Compare side by side ↗"), " · this scan next to another, linked by structure") : null,
    h("ul", { class: "small" }, others.map((c) => {
      const ds = registry.datasets.find((d) => d.id === c.dataset);
      const img = c.series.find((s) => s.modality !== "SEG") as { acquisition_plane?: string };
      const q = new URLSearchParams({ dataset: c.id });
      for (const k of ["structure", "side", "learner"]) { const v = here.get(k); if (v) q.set(k, v); }
      const seq = (c.meta as { sequence?: string }).sequence?.split(" ")[0];
      const what = [ds?.modality ?? "Scan", (c as { title?: string }).title?.toLowerCase(), img.acquisition_plane, seq].filter(Boolean).join(", ");
      return h("li", {}, h("a", { href: `?${q}` }, what), ` · ${c.source_case}, ${c.review_status}`);
    })),
    h("p", { class: "small muted" }, "Each scan is a different patient. The structure you arrived with is kept."));
}

main().catch((e) => { console.error(e); $("status").textContent = `Error: ${(e as Error).message}`; });
