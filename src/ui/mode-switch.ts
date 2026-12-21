// Viewing-mode switch shared by the 3D atlas, the X-ray page and the imaging page: 3D, X-ray, CT and MRI Anatomy.
// Each mode is one link (icon + text, the whole tile clickable). Switching keeps the region, and the structure and
// side where the target page supports them: the atlas opens that structure, the imaging page jumps to its label.
// X-ray, CT and MRI exist only on the dev server for now (draft cases), so the atlas loads this module in DEV only.
import registry from "../../data/imaging/datasets.json";
import radiographs from "../../data/imaging/radiographs.json";
import regions from "../../data/regions/regions.json";
import { h } from "./dom";
import { regionText, variantFamily, variantsOf, variantSwitch, type VariantOption, type VariantRegion } from "./variant-switch";

export type ViewMode = "3d" | "xray" | "ct" | "mri" | "compare";
export interface ModeContext {
  region?: string;
  structure?: string;
  side?: string | null;
  /** On the imaging page: stay in the learner view when switching between CT and MRI. */
  learner?: boolean;
  /** Embed lock: every link keeps lock=1, so the other views stay inside the region too. */
  lock?: boolean;
}

const MODES: { id: ViewMode; short: string; name: string; word?: string; modality?: string }[] = [
  { id: "3d", short: "3D", name: "3D model" },
  { id: "xray", short: "X-ray", name: "X-ray" },
  { id: "ct", short: "CT", name: "CT scan", modality: "CT" },
  { id: "mri", short: "MRI", name: "MRI scan", modality: "MRI" },
  // Two scans of the region side by side (CT next to MRI where both exist). Offered for any region with two scans.
  { id: "compare", short: "Compare", name: "two scans side by side", word: " scans" },
];

// Icons: 24 x 24, drawn with the current text colour. Built with createElementNS (no innerHTML, see dom.ts).
type Shape = [string, Record<string, string | number>];
const ICONS: Record<ViewMode, Shape[]> = {
  // An isometric cube.
  "3d": [
    ["path", { d: "M12 2.6 20.6 7.4v9.2L12 21.4 3.4 16.6V7.4Z" }],
    ["path", { d: "M3.4 7.4 12 12.2l8.6-4.8M12 12.2v9.2" }],
  ],
  // An X-ray: a film with a bone on it.
  xray: [
    ["rect", { x: 3.2, y: 2.8, width: 17.6, height: 18.4, rx: 2.6 }],
    ["path", { d: "M9.6 14.4 14.4 9.6", "stroke-width": 2.6 }],
    ["circle", { cx: 8.3, cy: 14.3, r: 1.75, fill: "currentColor", stroke: "none" }],
    ["circle", { cx: 9.7, cy: 15.7, r: 1.75, fill: "currentColor", stroke: "none" }],
    ["circle", { cx: 14.3, cy: 8.3, r: 1.75, fill: "currentColor", stroke: "none" }],
    ["circle", { cx: 15.7, cy: 9.7, r: 1.75, fill: "currentColor", stroke: "none" }],
  ],
  // A CT gantry: a thick ring with the patient's cross-section inside, on a table.
  ct: [
    ["circle", { cx: 12, cy: 10.5, r: 7.6, "stroke-width": 3 }],
    ["ellipse", { cx: 12, cy: 10.5, rx: 3.1, ry: 2.3, fill: "currentColor", "fill-opacity": 0.35 }],
    ["path", { d: "M2.5 21h19M12 18.1V21" }],
  ],
  // An MRI scanner: a deep box-shaped magnet with a bore, field lines and a table.
  mri: [
    ["rect", { x: 2.6, y: 3.4, width: 18.8, height: 14.6, rx: 3.2 }],
    ["circle", { cx: 12, cy: 10.7, r: 4.3 }],
    ["path", { d: "M5.4 7.6c-1 2-1 4.2 0 6.2M18.6 7.6c1 2 1 4.2 0 6.2M6.5 21h11M12 18v3" }],
  ],
  // Compare: two scan panels side by side with a link between them.
  compare: [
    ["rect", { x: 2.4, y: 4, width: 8.2, height: 13.6, rx: 1.8 }],
    ["rect", { x: 13.4, y: 4, width: 8.2, height: 13.6, rx: 1.8 }],
    ["circle", { cx: 6.5, cy: 10.8, r: 2.2, fill: "currentColor", "fill-opacity": 0.35 }],
    ["circle", { cx: 17.5, cy: 10.8, r: 2.2, fill: "currentColor", "fill-opacity": 0.35 }],
    ["path", { d: "M6.5 20.6h11M10.6 10.8h2.8" }],
  ],
};
function icon(mode: ViewMode): SVGSVGElement {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: 24, height: 24, fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false" })) svg.setAttribute(k, String(v));
  for (const [tag, attrs] of ICONS[mode]) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
  }
  return svg;
}

const REGIONS = regions.regions as VariantRegion[];
/** A region's name in running text ("female pelvis"). */
export const regionName = (id: string) => regionText(REGIONS, id);

type Case = (typeof registry.cases)[number] & { side?: string };
/** The registered case to open for a modality and region: same side (or both sides) first, then registry order. */
export function caseFor(modality: string, region: string | undefined, side?: string | null): Case | undefined {
  if (!region) return undefined;
  const cases = (registry.cases as Case[]).filter((c) => c.region === region &&
    registry.datasets.find((d) => d.id === c.dataset)?.modality === modality);
  const fits = (c: Case) => !side || c.side === side || c.side === "both";
  return cases.find(fits) ?? cases[0];
}

/** The radiograph to open for a region: same side first, then registry order. */
export function xrayFor(region: string | undefined, side?: string | null) {
  if (!region) return undefined;
  const cases = radiographs.cases.filter((c) => c.region === region);
  return cases.find((c) => !side || c.side === side || c.side === "both") ?? cases[0];
}

/**
 * Everything registered for a region and its other versions (male / female): X-rays, CTs and MRIs, with a link to
 * each (for the body page).
 * Links carry lock=1 when `lock` is set.
 */
export function regionImaging(region: string, lock = false): { kind: "xray" | "ct" | "mri"; label: string; href: string; side?: string }[] {
  const tail = lock ? "&lock=1" : "";
  const family = variantFamily(REGIONS, region);
  const inFamily = <T extends { region: string }>(cases: T[]) => family.flatMap((id) => cases.filter((c) => c.region === id));
  const xr = inFamily(radiographs.cases)
    .map((c) => ({ kind: "xray" as const, label: c.view, href: `./xray.html?case=${encodeURIComponent(c.id)}${tail}`, side: c.side }));
  const scans = inFamily(registry.cases as Case[]).map((c) => {
    const modality = registry.datasets.find((d) => d.id === c.dataset)?.modality;
    const img = c.series.find((s) => s.modality !== "SEG") as { acquisition_plane?: string };
    const seq = (c.meta as { sequence?: string }).sequence?.split(/[ ,(]/)[0];
    const plane = img.acquisition_plane ? img.acquisition_plane[0].toUpperCase() + img.acquisition_plane.slice(1) : "Three planes";
    return {
      kind: (modality === "CT" ? "ct" : "mri") as "ct" | "mri",
      label: (c as { title?: string }).title ?? [plane, modality === "CT" ? null : seq].filter(Boolean).join(", "),
      href: `./imaging.html?dataset=${encodeURIComponent(c.id)}${tail}`, side: c.side,
    };
  });
  return [...xr, ...scans.filter((s) => s.kind === "ct"), ...scans.filter((s) => s.kind === "mri")];
}


/**
 * The two scans a region opens with in the compare view: a CT next to an MRI where the region has both (same side
 * first), otherwise its first two scans. Null when the region has fewer than two scans.
 */
export function comparePair(region: string | undefined, side?: string | null): [Case, Case] | null {
  if (!region) return null;
  const cases = (registry.cases as Case[]).filter((c) => c.region === region);
  if (cases.length < 2) return null;
  const ct = caseFor("CT", region, side), mri = caseFor("MRI", region, side);
  if (ct && mri) return [ct, mri];
  const fits = (c: Case) => !side || c.side === side || c.side === "both";
  const sorted = [...cases.filter(fits), ...cases.filter((c) => !fits(c))];
  return [sorted[0], sorted[1]];
}

/** Link to the compare view of a region, keeping the structure, side and learner view. */
export function compareHref(region: string | undefined, ctx: { structure?: string; side?: string | null; learner?: boolean; lock?: boolean; left?: string; right?: string } = {}): string | null {
  const pair = comparePair(region, ctx.side);
  if (!pair || !region) return null;
  const q = new URLSearchParams({ region, left: ctx.left ?? pair[0].id, right: ctx.right ?? pair[1].id });
  if (ctx.structure) q.set("structure", ctx.structure);
  if (ctx.structure && ctx.side) q.set("side", ctx.side);
  if (ctx.learner) q.set("learner", "1");
  if (ctx.lock) q.set("lock", "1");
  return `./compare.html?${q}`;
}

/** A region the 3D atlas can open (available, or available in preview builds, which is what the dev server runs). */
function has3d(region: string | undefined) {
  const r = (regions.regions as { id: string; status: string; preview_status?: string; viewer?: unknown }[]).find((x) => x.id === region);
  return !!r?.viewer && (r.status === "available" || r.preview_status === "available");
}

function hrefFor(mode: (typeof MODES)[number], ctx: ModeContext): string | null {
  if (mode.id === "3d") {
    if (ctx.region && !has3d(ctx.region)) return null; // e.g. the ankle: scans exist, the 3D model does not yet
    const q = new URLSearchParams();
    if (ctx.region) { q.set("page", "viewer"); q.set("region", ctx.region); }
    if (ctx.region && ctx.structure) q.set("structure", ctx.structure);
    if (ctx.region && ctx.structure && ctx.side) q.set("side", ctx.side);
    if (ctx.region && ctx.lock) q.set("lock", "1");
    return `./${q.size ? `?${q}` : ""}`;
  }
  if (mode.id === "compare") return compareHref(ctx.region, ctx);
  if (mode.id === "xray") {
    const x = xrayFor(ctx.region, ctx.side);
    if (!x) return null;
    const q = new URLSearchParams({ case: x.id });
    if (ctx.structure) q.set("structure", ctx.structure);
    if (ctx.lock) q.set("lock", "1");
    return `./xray.html?${q}`;
  }
  const c = caseFor(mode.modality!, ctx.region, ctx.side);
  if (!c) return null;
  const q = new URLSearchParams({ dataset: c.id });
  if (ctx.structure) q.set("structure", ctx.structure);
  if (ctx.structure && ctx.side) q.set("side", ctx.side);
  if (ctx.learner) q.set("learner", "1");
  if (ctx.lock) q.set("lock", "1");
  return `./imaging.html?${q}`;
}

/**
 * Male / female switch for the X-ray and scan pages: opens the other version's page of the same kind (an MRI in the
 * same plane where there is one). Null for a region with one version.
 */
export function variantLinks(kind: "xray" | "CT" | "MRI", region: string, opts: { plane?: string; learner?: boolean; lock?: boolean } = {}): HTMLElement | null {
  const planeOf = (c: Case) => (c.series.find((s) => s.modality !== "SEG") as { acquisition_plane?: string }).acquisition_plane;
  const options = variantsOf(REGIONS, region).map((r): VariantOption => {
    const samePlane = kind === "MRI" && opts.plane ? (registry.cases as Case[]).find((c) => c.region === r.id && planeOf(c) === opts.plane) : undefined;
    const c = kind === "xray" ? xrayFor(r.id) : samePlane ?? caseFor(kind, r.id);
    const q = new URLSearchParams(c ? { [kind === "xray" ? "case" : "dataset"]: c.id } : {});
    if (opts.learner) q.set("learner", "1");
    if (opts.lock) q.set("lock", "1");
    return {
      label: r.variant!.label, active: r.id === region, href: c ? `./${kind === "xray" ? "xray" : "imaging"}.html?${q}` : null,
      title: c ? `Open the ${r.variant!.label.toLowerCase()} ${kind === "xray" ? "X-ray" : kind} (a different patient)` : undefined,
    };
  });
  return variantSwitch(options);
}

const words = (s: string) => s.replace(/-/g, " ");

/**
 * The switch. `getContext` is read whenever the links may be used (hover, focus, click) and on `refresh()`, so it
 * follows the page's current region and structure without reloading.
 */
/** On the X-ray and imaging pages: when locked, the brand link goes back to the region in 3D, not the whole body. */
export function lockBrandLink(region: string | undefined) {
  if (!region || new URLSearchParams(location.search).get("lock") !== "1") return false;
  document.querySelector<HTMLAnchorElement>(".topbar .brand")?.setAttribute("href", `./?${new URLSearchParams({ page: "viewer", region, lock: "1" })}`);
  return true;
}

export function modeSwitch(active: ViewMode, getContext: () => ModeContext): HTMLElement & { refresh(): void } {
  const links = MODES.map((m) => {
    const a = h("a", { class: "mode-tile", "data-mode": m.id },
      h("span", { class: "mode-icon" }), h("span", { class: "mode-text" }, h("span", { class: "mode-short" }, m.short), h("span", { class: "mode-word" }, m.word ?? " Anatomy")));
    a.querySelector(".mode-icon")!.append(icon(m.id));
    return { m, a };
  });
  const nav = h("nav", { class: "mode-switch", "aria-label": "Viewing mode" }, links.map((l) => l.a)) as HTMLElement & { refresh(): void };

  nav.refresh = () => {
    const ctx = getContext();
    for (const { m, a } of links) {
      const isActive = m.id === active;
      const href = hrefFor(m, ctx);
      a.classList.toggle("active", isActive);
      if (isActive) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
      if (href && !isActive) {
        a.setAttribute("href", href);
        a.removeAttribute("aria-disabled");
      } else if (isActive) {
        a.setAttribute("href", location.href); // focusable; a click does nothing (see below)
        a.removeAttribute("aria-disabled");
      } else {
        a.removeAttribute("href");
        a.setAttribute("aria-disabled", "true");
        a.tabIndex = 0; // still reachable, so keyboard users hear why it is unavailable
      }
      const what = ctx.structure ? ` (${words(ctx.structure)}${ctx.side ? `, ${ctx.side}` : ""})` : ctx.region ? ` (${regionName(ctx.region)})` : "";
      const why = isActive ? "You are here"
        : href ? `Open the ${m.name}${what}`
          : ctx.region ? (m.id === "3d" ? `No 3D model of the ${regionName(ctx.region)} yet` : m.id === "compare" ? `The ${regionName(ctx.region)} needs two scans to compare` : `No ${m.short} ${m.id === "xray" ? "image" : "scan"} of the ${regionName(ctx.region)} yet`) : `Choose a region first`;
      a.title = why;
      a.setAttribute("aria-label", `${m.short}${m.word ?? " Anatomy"}${isActive ? " (current)" : href ? "" : ` – unavailable: ${why}`}`);
    }
  };
  // Keep the links current right before they are used; the page may have changed region or structure since.
  for (const ev of ["pointerenter", "focusin"]) nav.addEventListener(ev, () => nav.refresh());
  nav.addEventListener("click", (e) => {
    const a = (e.target as Element).closest("a.mode-tile");
    if (!a) return;
    if (a.classList.contains("active") || a.getAttribute("aria-disabled") === "true") { e.preventDefault(); return; }
    nav.refresh(); // in case the context changed between hover and click
  });
  // Left/Right (and Home/End) move between the tiles; Tab still moves through them in order.
  nav.addEventListener("keydown", (e) => {
    const i = links.findIndex((l) => l.a === document.activeElement);
    if (i < 0) return;
    const next = e.key === "ArrowRight" ? (i + 1) % links.length : e.key === "ArrowLeft" ? (i - 1 + links.length) % links.length
      : e.key === "Home" ? 0 : e.key === "End" ? links.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    links[next].a.focus();
  });
  nav.refresh();
  return nav;
}
