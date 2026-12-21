// X-ray view (development only). Shows a registered radiograph from data/imaging/radiographs.json with its bone
// labels. The image itself lives in local/imaging/<case>/xray.jpg (git-ignored) and is served by the dev server only:
// its origin and licence are not recorded yet, so builds include neither this page nor the images.
//
// URL: xray.html?case=<id>[&structure=<concept>][&label=<label id>][&labels=names|numbers|off]
//   structure: pick the first label of that concept (used by the 3D / CT / MRI switch).
//   labels: names = every label named; numbers = numbered pins, names hidden in the list until revealed (self-test);
//           off = no labels except the one picked in the list.
import "../styles.css";
import "../imaging/imaging.css";
import "./xray.css";
import registry from "../../data/imaging/radiographs.json";
import { placeTags } from "./tags";
import { clear, h } from "../ui/dom";
import { lockBrandLink, modeSwitch, regionName, variantLinks } from "../ui/mode-switch";

// Dentist (FDI) numbers of baby teeth: 51-55, 61-65, 71-75, 81-85.
const BABY_TOOTH = /^[5-8][1-5]$/;
interface Label { id: string; name: string; tag?: string; concept: string | null; point: number[]; confidence: string; side?: "left" | "right"; region?: string; note?: string }
type XCase = (typeof registry.cases)[number] & { labels: Label[] };
type LabelMode = "names" | "numbers" | "off";

const cases = registry.cases as XCase[];
/** "shoulder" -> "Shoulder", "lower-leg" -> "Lower leg". */
const regionWord = (r: string) => regionName(r).replace(/^./, (c) => c.toUpperCase());
const params = new URLSearchParams(location.search);
const S = {
  c: cases.find((c) => c.id === params.get("case")) ?? cases[0],
  mode: (["names", "numbers", "off"].includes(params.get("labels") ?? "") ? params.get("labels") : "names") as LabelMode,
  picked: null as string | null,
  hot: null as string | null,
  revealed: new Set<string>(),
  view: { s: 1, x: 0, y: 0 },
  look: { brightness: 100, contrast: 100, invert: false, grey: false },
};

const stage = document.getElementById("xr-stage")!;
const canvas = document.getElementById("xr-canvas")!;
const img = document.getElementById("xr-img") as HTMLImageElement;
const overlay = document.getElementById("xr-overlay") as unknown as SVGSVGElement;
const status = document.getElementById("status")!;
const hover = document.getElementById("hover")!;
const controls = document.getElementById("controls")!;
const info = document.getElementById("info")!;
const NS = "http://www.w3.org/2000/svg";

const sideText = (c: XCase) => (c.side === "left" || c.side === "right" ? c.side : c.side === "both" ? "both sides (midline)" : "side not known");
const caseTitle = (c: XCase) => `${c.view}, ${sideText(c)}`;
const labelNo = (id: string) => S.c.labels.findIndex((l) => l.id === id) + 1;
const pickedLabel = () => S.c.labels.find((l) => l.id === S.picked) ?? null;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  return el;
}

// ---- URL ----
function writeUrl() {
  const q = new URLSearchParams({ case: S.c.id });
  if (S.picked) q.set("label", S.picked);
  if (S.mode !== "names") q.set("labels", S.mode);
  if (locked) q.set("lock", "1");
  history.replaceState(null, "", `?${q}`);
  sw.refresh();
}

// ---- View: fit, pan, zoom ----
function fit() {
  const W = stage.clientWidth, H = stage.clientHeight - 28; // 28: the hover bar
  const s = Math.min(W / S.c.image.width, H / S.c.image.height) * 0.98;
  S.view = { s, x: (W - S.c.image.width * s) / 2, y: (H - S.c.image.height * s) / 2 };
  draw();
}
function zoomAt(factor: number, cx: number, cy: number) {
  const v = S.view, s = Math.min(12, Math.max(0.05, v.s * factor));
  const k = s / v.s;
  S.view = { s, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
  draw();
}
const toScreen = (p: number[]) => [S.view.x + p[0] * S.view.s, S.view.y + p[1] * S.view.s];

function applyLook() {
  const l = S.look;
  img.style.filter = `brightness(${l.brightness}%) contrast(${l.contrast}%)${l.grey ? " grayscale(1)" : ""}${l.invert ? " invert(1)" : ""}`;
}

// ---- Overlay: pins, leader lines and name tags in screen space (so text stays the same size at any zoom) ----
function draw() {
  canvas.style.transform = `translate(${S.view.x}px, ${S.view.y}px) scale(${S.view.s})`;
  overlay.replaceChildren();
  const W = stage.clientWidth, H = stage.clientHeight - 28;
  overlay.setAttribute("viewBox", `0 0 ${W} ${H}`);
  overlay.setAttribute("width", String(W));
  overlay.setAttribute("height", String(H));
  const visible = S.c.labels.filter((l) => S.mode !== "off" || l.id === S.picked);
  if (S.mode === "numbers") {
    for (const l of visible) {
      const [x, y] = toScreen(l.point);
      const g = svg("g", { class: `xr-pin num${l.id === S.picked ? " picked" : ""}${l.id === S.hot ? " hot" : ""}`, "data-id": l.id });
      g.append(svg("circle", { cx: x, cy: y, r: 11 }), svg("text", { x, y: y + 4.5, "text-anchor": "middle" }, String(labelNo(l.id))));
      overlay.append(g);
    }
    return;
  }
  // Short tags (tooth numbers, measuring points) sit on the spot; the full name is in the list and the hover line.
  // A picked or pointed-at one is drawn last, on top.
  const short = visible.filter((l) => l.tag).sort((a, b) => Number(a.id === S.picked || a.id === S.hot) - Number(b.id === S.picked || b.id === S.hot));
  const shown = visible.filter((l) => !l.tag);
  const spots = placeTags(short.map((l) => { const [x, y] = toScreen(l.point); return { x, y, w: l.tag!.length * 7.5 + 9, h: 19, centred: /^\d+$/.test(l.tag!) }; }));
  short.forEach((l, i) => {
    const [px, py] = toScreen(l.point), t = spots[i];
    const g = svg("g", { class: `xr-pin short${BABY_TOOTH.test(l.tag!) ? " baby" : ""}${l.id === S.picked ? " picked" : ""}${l.id === S.hot ? " hot" : ""}${l.confidence === "probable" ? " probable" : ""}`, "data-id": l.id });
    if (!/^\d+$/.test(l.tag!)) g.append(svg("line", { x1: px, y1: py, x2: t.x, y2: t.y }), svg("circle", { cx: px, cy: py, r: 3.5 }));
    g.append(svg("rect", { x: t.x - t.w / 2, y: t.y - t.h / 2, width: t.w, height: t.h, rx: 4, ry: 4 }), svg("text", { x: t.x, y: t.y + 4.5, "text-anchor": "middle" }, l.tag!), svg("title", {}, l.name));
    overlay.append(g);
  });
  // Names: tags in two columns at the image's left and right edges, moved out into the empty space beside
  // the image where there is room (so they do not cover it) and kept inside the stage, spread so they never overlap.
  const imgL = Math.max(8, S.view.x + 8), imgR = Math.min(W - 8, S.view.x + S.c.image.width * S.view.s - 8);
  const mid = S.view.x + (S.c.image.width * S.view.s) / 2;
  const cols: { left: Label[]; right: Label[] } = { left: [], right: [] };
  for (const l of shown) (toScreen(l.point)[0] < mid ? cols.left : cols.right).push(l);
  const GAP = 26;
  for (const [side, list] of Object.entries(cols) as ["left" | "right", Label[]][]) {
    list.sort((a, b) => a.point[1] - b.point[1]);
    const ys = list.map((l) => toScreen(l.point)[1]);
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + GAP);
    const bottom = H - 14;
    if (ys.length && ys[ys.length - 1] > bottom) { ys[ys.length - 1] = bottom; for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - GAP); }
    const pins: { text: SVGTextElement; pill: SVGRectElement; line: SVGLineElement }[] = [];
    list.forEach((l, i) => {
      const [px, py] = toScreen(l.point);
      const ty = Math.max(14, ys[i]);
      const g = svg("g", { class: `xr-pin${l.id === S.picked ? " picked" : ""}${l.id === S.hot ? " hot" : ""}${l.confidence === "probable" ? " probable" : ""}`, "data-id": l.id });
      const text = svg("text", { x: 0, y: ty + 4.5, "text-anchor": side === "left" ? "start" : "end" }, l.name);
      const pill = svg("rect", { rx: 5, ry: 5 });
      const line = svg("line", { x1: px, y1: py, x2: 0, y2: ty });
      g.append(line, svg("circle", { cx: px, cy: py, r: 4.5 }), pill, text);
      overlay.append(g);
      pins.push({ text, pill, line });
    });
    const widest = Math.max(0, ...pins.map((q) => q.text.getBBox().width));
    const textX = side === "left" ? Math.max(16, Math.min(imgL + 8, S.view.x - widest - 16)) : Math.min(W - 16, Math.max(imgR - 8, S.view.x + S.c.image.width * S.view.s + widest + 16));
    for (const { text, pill, line } of pins) {
      text.setAttribute("x", String(textX));
      const b = text.getBBox();
      pill.setAttribute("x", String(b.x - 6)); pill.setAttribute("y", String(b.y - 3));
      pill.setAttribute("width", String(b.width + 12)); pill.setAttribute("height", String(b.height + 6));
      line.setAttribute("x2", String(side === "left" ? b.x + b.width + 6 : b.x - 6));
    }
  }
}

// ---- Picking ----
function pick(id: string | null, from: "image" | "list" = "image") {
  S.picked = id === S.picked && from === "image" ? null : id;
  if (S.picked && S.mode === "numbers") S.revealed.add(S.picked);
  const hot = S.hot;
  S.hot = null;
  setHot(hot); // refresh the hover line (a revealed name replaces "click to reveal")
  renderInfo();
  writeUrl();
}
function setHot(id: string | null) {
  if (S.hot === id) return;
  S.hot = id;
  const l = S.c.labels.find((x) => x.id === id);
  hover.textContent = l ? (S.mode === "numbers" && !S.revealed.has(l.id) ? `Label ${labelNo(l.id)}: click to reveal` : `${l.name}${l.confidence === "probable" ? " (probable)" : ""}`) : "";
  draw();
  for (const li of info.querySelectorAll<HTMLElement>("li[data-id]")) li.classList.toggle("hot", li.dataset.id === id);
}

// ---- Panels ----
function renderControls() {
  clear(controls);
  controls.append(
    variantLinks("xray", S.c.region, { lock: new URLSearchParams(location.search).get("lock") === "1" }) ?? "",
    h("h3", {}, `${regionWord(S.c.region)} X-rays`),
    h("ul", { class: "xr-cases" }, cases.filter((c) => c.region === S.c.region).map((c) => h("li", {},
      h("button", { type: "button", class: c.id === S.c.id ? "active" : "", "aria-pressed": String(c.id === S.c.id), onclick: () => openCase(c, null) },
        h("strong", {}, c.view), h("span", {}, `${sideText(c)} · ${c.labels.length} labels`))))),
    h("h3", {}, "Labels"),
    h("div", { class: "btn-row", role: "radiogroup", "aria-label": "Label display" }, (["names", "numbers", "off"] as LabelMode[]).map((m) =>
      h("button", { type: "button", role: "radio", "aria-checked": String(S.mode === m), class: S.mode === m ? "primary" : "",
        onclick: () => { S.mode = m; S.revealed.clear(); renderControls(); renderInfo(); draw(); writeUrl(); } },
        m === "names" ? "Names" : m === "numbers" ? "Test me" : "Off"))),
    h("p", { class: "hint" }, S.mode === "numbers" ? "Numbered pins: name each one, then reveal it in the list." : S.mode === "off" ? "Pick a name in the list to see where it is." : "Click a label or a name for details."),
    ...(S.c.labels.some((l) => BABY_TOOTH.test(l.tag ?? "")) ? [h("p", { class: "hint tooth-key" }, h("span", { class: "baby" }, "51–85"), " baby teeth ", h("span", {}, "11–48"), " adult teeth")] : []),
    h("h3", {}, "Zoom"),
    h("div", { class: "btn-row" },
      h("button", { type: "button", "aria-label": "Zoom in", onclick: () => zoomAt(1.25, stage.clientWidth / 2, stage.clientHeight / 2) }, "+"),
      h("button", { type: "button", "aria-label": "Zoom out", onclick: () => zoomAt(0.8, stage.clientWidth / 2, stage.clientHeight / 2) }, "−"),
      h("button", { type: "button", onclick: fit }, "Fit")),
    h("p", { class: "hint" }, "Drag to pan, scroll to zoom. With the image focused: + − 0 and the arrow keys."),
    h("h3", {}, "Image"),
    slider("Brightness", "brightness", 40, 180),
    slider("Contrast", "contrast", 40, 250),
    check("Greyscale", "grey"),
    check("Invert", "invert"),
    h("button", { type: "button", onclick: () => { S.look = { brightness: 100, contrast: 100, invert: false, grey: !!S.c.image.colour_tinted }; renderControls(); applyLook(); } }, "Reset image"),
  );
}
function slider(name: string, key: "brightness" | "contrast", min: number, max: number) {
  const out = h("output", {}, `${S.look[key]}%`);
  const input = h("input", { type: "range", min, max, value: S.look[key], "aria-label": name });
  input.addEventListener("input", () => { S.look[key] = Number(input.value); out.textContent = `${input.value}%`; applyLook(); });
  return h("label", { class: "stack" }, h("span", { class: "row" }, name, out), input);
}
function check(name: string, key: "grey" | "invert") {
  const input = h("input", { type: "checkbox" });
  input.checked = S.look[key];
  input.addEventListener("change", () => { S.look[key] = input.checked; applyLook(); });
  return h("label", { class: "row" }, input, name);
}

// A label's own side (a paired structure on a film of both sides) wins over the case's side, and its own region
// (a structure in another region's model, e.g. the stomach on a chest film) over the case's region.
function atlasHref(l: Label) {
  const q = new URLSearchParams({ page: "viewer", region: l.region ?? S.c.region, structure: l.concept! });
  const side = l.side ?? (S.c.side === "left" || S.c.side === "right" ? S.c.side : undefined);
  if (side) q.set("side", side);
  return `./?${q}`;
}

function renderInfo() {
  clear(info);
  const c = S.c;
  const hidden = (l: Label) => S.mode === "numbers" && !S.revealed.has(l.id);
  const list = h("ol", { class: "labels xr-labels" }, c.labels.map((l, i) => {
    const li = h("li", { "data-id": l.id, class: l.id === S.picked ? "picked" : "" },
      h("span", { class: "xr-no" }, String(i + 1)),
      h("button", { type: "button", class: `xr-name${hidden(l) ? " masked" : ""}`, "aria-label": hidden(l) ? `Reveal label ${i + 1}` : `Show ${l.name} on the image`,
        onclick: () => pick(l.id, "list") }, hidden(l) ? "Reveal" : l.name),
      l.concept && !hidden(l) ? h("a", { class: "atlas-link", href: atlasHref(l), title: `Open the ${l.concept.replace(/-/g, " ")} in the 3D atlas` }, "3D ↗") : null);
    li.addEventListener("pointerenter", () => setHot(l.id));
    li.addEventListener("pointerleave", () => setHot(null));
    return li;
  }));
  const p = pickedLabel();
  info.append(h("div", {},
    h("h2", { class: "xr-title" }, `${regionWord(S.c.region)} X-ray (draft)`),
    h("p", { class: "xr-sub" }, caseTitle(c)),
    S.mode === "numbers" ? h("div", { class: "btn-row" },
      h("button", { type: "button", onclick: () => { c.labels.forEach((l) => S.revealed.add(l.id)); renderInfo(); } }, "Reveal all"),
      h("button", { type: "button", onclick: () => { S.revealed.clear(); renderInfo(); } }, "Hide all")) : null,
    list,
    p && !hidden(p) ? h("div", { class: "xr-detail" },
      h("strong", {}, p.name),
      h("p", {}, p.confidence === "probable" ? "Probable position: the outline is not clear on this image." : "Clearly seen on this image."),
      p.note ? h("p", {}, p.note) : null,
      p.concept ? h("p", {}, "Part of the ", h("a", { href: atlasHref(p) }, `${p.concept.replace(/-/g, " ")} in 3D ↗`)) : h("p", {}, "No 3D model link for this label yet.")) : null,
    h("div", { class: "warn" }, `${/placed by Claude/.test(S.c.labels_note ?? "") ? "Draft labels placed by AI from the image." : "Draft. The points come from the image's source, not from AI."} Not checked by a radiologist. ${/^cleared/.test(S.c.provenance.rights_status ?? "") ? "The image is public domain (CC0)." : "The image's rights are not yet cleared."}`),
    h("h3", {}, "About this image"),
    h("dl", {},
      h("dt", {}, "View"), h("dd", {}, c.view),
      h("dt", {}, "Side"), h("dd", {}, sideText(c)),
      h("dt", {}, "Size"), h("dd", {}, `${c.image.width} × ${c.image.height} px`),
      h("dt", {}, "Source"), h("dd", {}, (c.provenance as { url?: string }).url
        ? h("a", { href: (c.provenance as { url?: string }).url!, target: "_blank", rel: "noopener" }, `${c.provenance.origin} ↗`) : c.provenance.origin),
      (c.provenance as { author?: string }).author ? h("dt", {}, "Author") : null,
      (c.provenance as { author?: string }).author ? h("dd", {}, (c.provenance as { author?: string }).author!) : null,
      h("dt", {}, "Licence"), h("dd", {}, c.provenance.licence)),
    c.view_note ? h("p", { class: "hint" }, c.view_note) : null,
    c.side_basis ? h("p", { class: "hint" }, c.side_basis) : null,
    h("h3", {}, "Still to do"),
    h("ul", { class: "hint" }, (c.outstanding ?? []).map((o) => h("li", {}, o))),
  )); // wrapped in h() so null children are skipped
}

// ---- Loading a case ----
function openCase(c: XCase, structure: string | null, label: string | null = null) {
  S.c = c;
  S.picked = label && c.labels.some((l) => l.id === label) ? label : (structure ? c.labels.find((l) => l.concept === structure)?.id ?? null : null);
  S.revealed.clear();
  S.look = { brightness: 100, contrast: 100, invert: false, grey: !!c.image.colour_tinted };
  applyLook();
  renderControls();
  renderInfo();
  overlay.replaceChildren();
  status.hidden = false;
  status.textContent = "Loading X-ray…";
  img.style.width = `${c.image.width}px`;
  img.style.height = `${c.image.height}px`;
  img.alt = `${regionWord(c.region)} X-ray, ${caseTitle(c)}`;
  img.onload = () => { status.hidden = true; fit(); };
  img.onerror = () => {
    status.hidden = false;
    clear(status);
    status.append("X-ray image not found. Put it at ", h("code", {}, `local/imaging/${c.id}/xray.jpg`), " (outside Git) and reload.");
  };
  img.src = `/local-imaging/${c.id}/${c.image.file}`;
  document.title = `${caseTitle(c)} – Rad-Lad X-ray (development)`;
  writeUrl();
}

// ---- Events ----
overlay.addEventListener("pointerover", (e) => setHot((e.target as Element).closest<SVGGElement>("g[data-id]")?.dataset.id ?? null));
overlay.addEventListener("pointerout", (e) => { if (!(e.relatedTarget as Element | null)?.closest?.("g[data-id]")) setHot(null); });
let drag: { x: number; y: number; vx: number; vy: number; moved: boolean } | null = null;
stage.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  drag = { x: e.clientX, y: e.clientY, vx: S.view.x, vy: S.view.y, moved: false };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
  if (drag.moved) { S.view.x = drag.vx + dx; S.view.y = drag.vy + dy; stage.classList.add("panning"); draw(); }
});
stage.addEventListener("pointerup", (e) => {
  const d = drag;
  drag = null;
  stage.classList.remove("panning");
  if (d && !d.moved) {
    const hit = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.closest?.("#xr-overlay g[data-id]"));
    const id = (hit?.closest("g[data-id]") as SVGGElement | null)?.dataset.id ?? null;
    if (id) pick(id);
  }
});
stage.addEventListener("wheel", (e) => {
  e.preventDefault();
  const r = stage.getBoundingClientRect();
  zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
stage.addEventListener("keydown", (e) => {
  const cx = stage.clientWidth / 2, cy = stage.clientHeight / 2, step = 40;
  const k = e.key;
  if (k === "+" || k === "=") zoomAt(1.25, cx, cy);
  else if (k === "-") zoomAt(0.8, cx, cy);
  else if (k === "0") fit();
  else if (k.startsWith("Arrow")) {
    S.view.x += k === "ArrowLeft" ? step : k === "ArrowRight" ? -step : 0;
    S.view.y += k === "ArrowUp" ? step : k === "ArrowDown" ? -step : 0;
    draw();
  } else return;
  e.preventDefault();
});
new ResizeObserver(() => { if (img.complete && img.naturalWidth) fit(); }).observe(stage);

// ---- Start ----
const locked = lockBrandLink(S.c.region); // embed lock: links stay inside this region
const sw = modeSwitch("xray", () => {
  const l = pickedLabel();
  return { region: S.c.region, structure: l?.concept ?? undefined, side: S.c.side === "left" || S.c.side === "right" ? S.c.side : null, lock: locked };
});
document.querySelector(".topbar .brand")?.after(sw);
openCase(S.c, params.get("structure"), params.get("label"));
