// Universal regional / systemic viewer page (spec 2.1). Configured entirely by data:
// region record -> asset -> instances -> concepts. No anatomy is hard-coded here.
import type { App } from "../app";
import type { Concept, Instance, Preset, Region, ViewName } from "../core/types";
import { AVAILABLE_MODES, type ClipState, type Mode, type UrlState } from "../core/url-state";
import { VisibilityState, type LayerItem } from "../dissection/visibility";
import { h, clear, toast } from "../ui/dom";
import { mirrorClip, mirrorView, presetForSide } from "./side-view";
import { variantsOf, variantSwitch } from "../ui/variant-switch";

const MODE_LABELS: Record<string, string> = { explore: "Explore", dissection: "Dissection" };

export class RegionPage {
  private region!: Region;
  private side: "left" | "right" = "right";
  private byNode = new Map<string, Instance>();
  private byConcept = new Map<string, Instance>();
  /** A structure opened from a link is shown solid with the rest faded (see setFaded). */
  private faded = false;
  /** both_sides regions: the other side's instance of each paired structure. */
  private mirror = new Map<string, Instance>();
  private items: LayerItem[] = [];
  private vis!: VisibilityState;
  private selected: string | null = null;
  private mode: Mode = "explore";
  private labels = false;
  private preset: string | undefined;
  private clip: ClipState | null = null;
  private sectionFill = true;
  private cleanup: (() => void)[] = [];
  private els: Record<string, HTMLElement> = {};

  constructor(private app: App) {}

  async mount(state: UrlState) {
    const { data, viewer } = this.app;
    let region = data.regions.get(state.region ?? "");
    const requested = data.resolveConcept(state.structure);
    if (!region && requested) region = requested.regions.map((r) => data.regions.get(r)).find((r) => r?.status === "available");
    if (!region && state.preset) region = data.regions.get(data.presets.get(state.preset)?.region ?? "");
    if (!region || region.status !== "available" || !region.viewer) {
      toast(region ? `${region.name} is planned but not yet available.` : `Region "${state.region ?? ""}" was not found.`);
      this.app.navigate({ page: "hub", mode: "explore", region: region?.id }, true);
      return;
    }
    this.region = region;
    this.app.info.region = region.id;
    viewer.solidBones = region.group !== "head-neck";
    const sides = region.viewer.sides;
    this.side = state.side && sides.includes(state.side) ? state.side : sides[0];
    if (state.side && state.side !== this.side) toast(`The ${state.side} side is not available yet for this region; showing the ${this.side} side.`);
    this.mode = AVAILABLE_MODES.includes(state.mode) ? state.mode : "explore";

    const asset = data.manifest.get(region.viewer.asset)!;
    const instances = data.instancesFor(asset.id).filter((i) => i.laterality === this.side || i.laterality === "unsided");
    for (const i of instances) { this.byNode.set(i.node, i); this.byConcept.set(i.concept, i); }
    if (region.viewer.both_sides) for (const i of data.instancesFor(asset.id)) {
      if (i.laterality !== this.side && i.laterality !== "unsided") { this.byNode.set(i.node, i); this.mirror.set(i.concept, i); }
    }
    this.items = instances.map((i) => ({ id: i.concept, depth: i.depth, systems: data.concepts.get(i.concept)?.systems ?? [] }));
    this.vis = new VisibilityState(this.items, () => this.applyVisibility());

    this.app.setCrumbs([{ label: "Body", href: "./" }, { label: region.name }]);
    this.buildSidebar();
    this.app.info.renderEmpty(undefined, region.viewer.source_note);
    await this.app.loadModel(asset.files[0].path);
    const missing = instances.filter((i) => !viewer.hasNode(i.node));
    if (missing.length) console.warn("Instances without mesh:", missing.map((m) => m.node));
    // A model with both sides (e.g. the lumbar spine) shows one side's paired structures at a time; the other
    // side's meshes are hidden, since the layer and structure controls only act on the side being viewed.
    // Regions with both_sides show the two together instead.
    if (!region.viewer.both_sides) for (const i of data.instancesFor(asset.id)) if (i.laterality !== this.side && i.laterality !== "unsided") viewer.setVisible(i.node, false);
    this.app.setAttribution([asset.id]);
    this.bindCanvas();

    // Initial state from the URL.
    if (state.preset && data.presets.get(state.preset)?.region === region.id) this.applyPreset(state.preset, false);
    else {
      if (state.preset) toast(`Preset "${state.preset}" is not available for ${region.name}.`);
      if (state.system) {
        if (this.items.some((i) => i.systems.includes(state.system!))) {
          const others = [...new Set(this.items.flatMap((i) => i.systems))].filter((s) => s !== state.system);
          this.vis.commit(() => others.forEach((s) => this.vis.systemsOff.add(s)));
        } else toast(`System "${state.system}" has no structures in this region.`);
      } else this.applyDefaultSystems();
      viewer.frame(this.bothNodes(region.viewer.focus), state.view ?? this.ownView(region.viewer.view ?? "anterior"), false, region.viewer.min_radius ?? 0.05);
    }
    if (state.labels !== undefined) this.labels = state.labels;
    if (state.clip) this.setClip(state.clip);
    // A deep link to a structure must show it: if the default layers hide it (e.g. an artery when the region
    // opens on bones only), switch its own layer on. Links that choose layers (preset/system) are left as they are.
    if (requested && this.byConcept.has(requested.id) && !state.preset && !state.system) {
      requested.systems.forEach((s) => this.vis.systemsOff.delete(s));
    }
    this.applyVisibility();
    if (state.structure) {
      if (requested && this.byConcept.has(requested.id)) {
        // Organs lie behind one another: a link to one (e.g. the kidney, from a scan) fades the rest so it can be seen.
        if (region.viewer.both_sides && !state.preset && !state.isolate) this.setFaded(true);
        this.select(requested.id, false);
        if (state.isolate) this.vis.isolate([requested.id]);
        viewer.frame(this.focusNodes([requested.id]), state.view ?? undefined, false, region.viewer.min_radius ?? 0.045);
      } else {
        // A structure only the other version has (e.g. the pelvic muscles, from a female scan): say so.
        const other = requested && variantsOf(data.regions.values(), region.id).find((r) => r.id !== region!.id && requested.regions.includes(r.id));
        toast(other ? `${requested!.name} is not in the ${region.variant!.label.toLowerCase()} 3D model. The ${other.variant!.label.toLowerCase()} model has it.`
          : `Structure "${state.structure}" is not available in this view.`);
      }
    }
    this.renderSidebarState();
    this.app.replaceUrl();
  }

  unmount() { this.cleanup.forEach((f) => f()); this.cleanup = []; this.app.viewer.setClip(null); }

  state(): UrlState {
    return {
      page: "viewer", region: this.region?.id, side: this.side, mode: this.mode,
      structure: this.selected ?? undefined, preset: this.preset,
      labels: this.labels || undefined, view: this.app.viewer.currentView(),
      isolate: this.selected && this.vis?.isolated?.size === 1 && this.vis.isolated.has(this.selected) ? true : undefined,
      clip: this.clip ?? undefined,
    };
  }

  // ---- helpers ---------------------------------------------------------------------------

  private focusNodes(conceptIds: string[] = []) {
    return conceptIds.map((c) => this.byConcept.get(c)?.node).filter((n): n is string => !!n);
  }

  /** Left side of a model that shows one side at a time: guided views and the opening view are mirrored. */
  private mirrored() { return this.side === "left" && !this.region.viewer?.both_sides; }
  private ownView(v: ViewName) { return this.mirrored() ? mirrorView(v) : v; }
  private ownPreset(id: string): Preset | undefined {
    const p = this.app.data.presets.get(id);
    return p && this.mirrored() ? presetForSide(p, "left", (c) => this.byConcept.has(c)) : p;
  }

  /** Same page for the other side, keeping the guided view, or the cut and the direction of view. */
  private openSide(side: "left" | "right") {
    if (side === this.side) return;
    const s = this.state();
    const own = s.preset ? { view: undefined, clip: undefined } : { view: s.view && mirrorView(s.view), clip: s.clip && mirrorClip(s.clip) };
    this.app.navigate({ ...s, side, ...own });
  }

  /** Like focusNodes, with the other side's meshes when both sides are shown. */
  private bothNodes(conceptIds: string[] = []) {
    return [...this.focusNodes(conceptIds), ...conceptIds.map((c) => this.mirror.get(c)?.node).filter((n): n is string => !!n)];
  }

  /** both_sides regions: make `side` the one that selection, focus and the info panel refer to. */
  private switchSide(side: "left" | "right") {
    if (side === this.side || !this.mirror.size) return;
    this.side = side;
    for (const [c, other] of [...this.mirror]) {
      const main = this.byConcept.get(c);
      this.byConcept.set(c, other);
      if (main) this.mirror.set(c, main); else this.mirror.delete(c);
    }
  }

  /** Systems shown when the region opens (data-driven); everything except skin if unspecified. */
  private defaultSystems(): string[] {
    const all = [...new Set(this.items.flatMap((i) => i.systems))];
    return this.region.viewer?.default_systems ?? all.filter((s) => s !== "integumentary");
  }

  private applyDefaultSystems() {
    const keep = this.defaultSystems();
    const all = [...new Set(this.items.flatMap((i) => i.systems))];
    this.vis.commit(() => {
      this.vis.systemsOff = new Set(all.filter((s) => !keep.includes(s)));
      this.vis.hidden = new Set(this.region.viewer?.default_hidden ?? []);
    });
  }

  private concept(id: string): Concept | undefined { return this.app.data.concepts.get(id); }

  private applyVisibility() {
    const v = this.app.viewer;
    for (const i of [...this.byConcept.values(), ...this.mirror.values()]) v.setVisible(i.node, this.vis.isVisible({ id: i.concept, depth: i.depth, systems: this.concept(i.concept)?.systems ?? [] }));
    if (this.selected && !this.vis.isVisible(this.items.find((x) => x.id === this.selected)!)) this.select(null);
    this.updateLabels();
    this.renderSidebarState();
    if (this.clip) this.renderIntersections();
  }

  private updateLabels() {
    const v = this.app.viewer;
    if (!this.labels) { v.setLabels([]); return; }
    const vis = this.vis.visibleItems();
    const p = this.preset ? this.ownPreset(this.preset) : undefined;
    let ids: string[];
    if (p?.landmarks?.length || p?.label_structures?.length || p?.focus?.length) ids = p.label_structures ?? (p.landmarks?.length ? [] : p.focus ?? []);
    else if (this.vis.isolated) ids = vis.map((i) => i.id);
    else ids = vis.filter((i) => this.concept(i.id)?.kind === "bone").map((i) => i.id);
    if (this.selected && !ids.includes(this.selected)) ids.unshift(this.selected);
    ids = ids.filter((id) => vis.some((x) => x.id === id)).slice(0, 30);
    // Landmarks are given on the right-hand bone; the left is the mirror image, unless the preset gives it.
    const marks = (p?.landmarks ?? []).filter((m) => vis.some((x) => x.id === m.structure)).map((m) => ({
      node: this.byConcept.get(m.structure)!.node, text: m.name, onClick: () => this.select(m.structure),
      at: (this.side !== "left" ? m.point : m.point_left ?? [-m.point[0], m.point[1], m.point[2]]) as [number, number, number],
    }));
    v.setLabels([...marks, ...ids.map((id) => ({ node: this.byConcept.get(id)!.node, text: this.concept(id)?.name ?? id, along: this.concept(id)?.kind === "nerve", onClick: () => this.select(id) }))]);
  }

  /** Every structure faded, until one is selected (which makes it solid) or the selection is cleared. */
  private setFaded(on: boolean) {
    this.faded = on;
    for (const i of [...this.byConcept.values(), ...this.mirror.values()]) this.app.viewer.setOpacity(i.node, on ? 0.12 : 1);
  }

  select(conceptId: string | null, push = true) {
    const { viewer, info } = this.app;
    if (this.faded) {
      if (conceptId && this.byConcept.has(conceptId)) for (const n of this.bothNodes([conceptId])) viewer.setOpacity(n, 1);
      else this.setFaded(false);
    }
    if (!conceptId || !this.byConcept.has(conceptId)) {
      this.selected = null;
      viewer.setHighlighted([]);
      info.renderEmpty(undefined, this.region.viewer?.source_note);
      this.app.setCrumbs([{ label: "Body", href: "./" }, { label: this.region.name }]);
    } else {
      this.selected = conceptId;
      const inst = this.byConcept.get(conceptId)!;
      if (!viewer.isVisible(inst.node)) this.vis.show([conceptId]);
      viewer.setHighlighted([inst.node]);
      info.show(this.concept(conceptId)!, this.side, inst.laterality !== "unsided");
      this.app.setCrumbs([{ label: "Body", href: "./" }, { label: this.region.name, onClick: () => this.select(null) }, { label: this.concept(conceptId)!.name }]);
    }
    this.updateLabels();
    this.renderStructureList();
    if (push) this.app.pushUrl();
  }

  focusSelected() {
    if (this.selected) this.app.viewer.frame(this.focusNodes([this.selected]), undefined, true, this.region.viewer?.min_radius ?? 0.045);
  }
  isolateSelected() { if (this.selected) { this.vis.isolate([this.selected]); this.focusSelected(); this.app.replaceUrl(); } }
  hideSelected() { if (this.selected) { const id = this.selected; this.select(null); this.vis.hide([id]); } }
  setSelectedOpacity(v: number) { if (this.selected) this.app.viewer.setOpacity(this.byConcept.get(this.selected)!.node, v); }
  selectedOpacity() { return this.selected ? this.app.viewer.getOpacity(this.byConcept.get(this.selected)!.node) : 1; }

  /** Search is limited to structures present in this view. */
  searchScope() { return new Set(this.byConcept.keys()); }

  applyPreset(id: string, push = true) {
    const p = this.ownPreset(id);
    if (!p) return;
    const v = this.app.viewer;
    this.preset = p.id;
    this.setFaded(false);
    const allSystems = [...new Set(this.items.flatMap((i) => i.systems))];
    this.vis.commit(() => {
      this.vis.hidden = new Set(p.hidden ?? []);
      this.vis.isolated = p.isolate ? new Set(p.isolate) : null;
      // An isolate list fully defines what is shown; otherwise use the preset's (or region's default) systems.
      const shown = p.visible_systems ?? (p.isolate ? allSystems : this.defaultSystems());
      this.vis.systemsOff = new Set(allSystems.filter((s) => !shown.includes(s)));
    });
    for (const [cid, op] of Object.entries(p.opacity ?? {})) for (const n of this.bothNodes([cid])) v.setOpacity(n, op);
    this.labels = p.labels ?? this.labels;
    this.setClip(p.clipping ? { plane: p.clipping.plane, position: p.clipping.position, flip: !!p.clipping.flip, tilt: p.clipping.tilt ?? 0 } : null);
    v.frame(this.bothNodes(p.focus ?? p.isolate ?? []), p.view ?? "anterior", push, p.min_radius ?? this.region.viewer?.min_radius ?? 0.05);
    if (p.selected) this.select(p.selected, false); else this.select(null, false);
    this.applyVisibility();
    if (push) this.app.pushUrl();
  }

  private setClip(c: ClipState | null) {
    this.clip = c;
    this.app.viewer.setClip(c, this.sectionFill);
    this.renderSidebarState();
    this.renderIntersections();
  }

  // ---- canvas interaction ----------------------------------------------------------------

  private bindCanvas() {
    const { viewer, data } = this.app;
    const canvas = viewer.renderer.domElement;
    let down: { x: number; y: number } | null = null;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons) return;
      const node = viewer.pick(e.clientX, e.clientY);
      const inst = node ? this.byNode.get(node) : undefined;
      viewer.setHovered(node ? [node] : []);
      this.app.tooltip(inst ? data.concepts.get(inst.concept)?.name ?? null : null, e);
    };
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      const node = viewer.pick(e.clientX, e.clientY);
      const inst = node ? this.byNode.get(node) : undefined;
      if (inst && inst.laterality !== "unsided") this.switchSide(inst.laterality);
      this.select(inst?.concept ?? null);
    };
    const onDbl = () => this.focusSelected();
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, select, textarea")) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); e.shiftKey ? this.vis.redo() : this.vis.undo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); this.vis.redo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === "escape") this.select(null);
      else if (k === "f") this.focusSelected();
      else if (k === "i") this.isolateSelected();
      else if (k === "h") this.hideSelected();
      else if (k === "l") { this.labels = !this.labels; this.updateLabels(); this.renderSidebarState(); this.app.replaceUrl(); }
      else if ("123456".includes(k)) this.app.setView((["anterior", "posterior", "left", "right", "superior", "inferior"] as ViewName[])[Number(k) - 1]);
    };
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("dblclick", onDbl);
    window.addEventListener("keydown", onKey);
    this.cleanup.push(() => {
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("dblclick", onDbl);
      window.removeEventListener("keydown", onKey);
    });
  }

  // ---- sidebar ---------------------------------------------------------------------------

  private buildSidebar() {
    const { data } = this.app;
    const side = this.app.sidebar;
    clear(side);
    const systemsPresent = [...new Set(this.items.flatMap((i) => i.systems))]
      .map((s) => data.systems.get(s)!).filter(Boolean).sort((a, b) => a.depth - b.depth);

    const modeTabs = h("div", { class: "tabs", role: "tablist", "aria-label": "Learning mode" },
      AVAILABLE_MODES.map((m) => h("button", { type: "button", role: "tab", "data-mode": m, onclick: () => { this.mode = m; this.renderSidebarState(); this.app.replaceUrl(); } }, MODE_LABELS[m])));

    const layers = h("section", { class: "panel" }, h("h2", {}, "Layers"),
      h("ul", { class: "checks" }, systemsPresent.map((s) => {
        const cb = h("input", { type: "checkbox", "data-system": s.id });
        cb.addEventListener("change", () => this.vis.setSystem(s.id, cb.checked));
        const count = this.items.filter((i) => i.systems.includes(s.id)).length;
        return h("li", {}, h("label", {}, cb, h("span", { class: "swatch", style: `background:${s.colour}` }), `${s.name} (${count})`));
      })));

    const presets = [...data.presets.values()].filter((p) => p.region === this.region.id);
    const presetsTitle = this.region.viewer?.presets_title;
    const presetPanel = presets.length ? h("section", { class: "panel" }, h("h2", {}, presetsTitle ?? "Presets"),
      h("div", { class: "chip-row" },
        presetsTitle ? h("button", { type: "button", class: "chip", "data-preset": "", onclick: () => this.resetAll() }, `Whole ${this.region.name.split(" ").map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(" ")}`) : "",
        presets.map((p) => h("button", { type: "button", class: "chip", "data-preset": p.id, title: p.description ?? p.name, onclick: () => this.applyPreset(p.id) }, p.name)))) : null;

    this.els.dissection = h("section", { class: "panel", id: "dissection-panel" }, h("h2", {}, "Virtual dissection"),
      h("p", { class: "note" }, "Model visibility demonstration – not a surgical simulation."),
      h("div", { class: "btn-row" },
        h("button", { type: "button", onclick: () => { const d = this.vis.removeOuterLayer(); if (d === null) toast("Nothing more to remove."); } }, "Remove outer layer"),
        h("button", { type: "button", onclick: () => { if (this.vis.restoreLayer() === null) toast("Nothing hidden."); } }, "Restore layer")));

    const planeSel = h("select", { id: "clip-plane", "aria-label": "Cutting plane" },
      ["off", "axial", "coronal", "sagittal", "oblique"].map((p) => h("option", { value: p }, p === "off" ? "Off" : p[0].toUpperCase() + p.slice(1))));
    const pos = h("input", { type: "range", id: "clip-pos", min: "0", max: "1", step: "0.005", value: "0.5", "aria-label": "Plane position" });
    const tilt = h("input", { type: "range", id: "clip-tilt", min: "-80", max: "80", step: "1", value: "30", "aria-label": "Oblique tilt (degrees)" });
    const flip = h("input", { type: "checkbox", id: "clip-flip" });
    const fill = h("input", { type: "checkbox", id: "clip-fill", checked: true });
    const readClip = () => planeSel.value === "off" ? null
      : { plane: planeSel.value as ClipState["plane"], position: Number(pos.value), flip: flip.checked, tilt: Number(tilt.value) };
    planeSel.addEventListener("change", () => { this.setClip(readClip()); this.app.replaceUrl(); });
    pos.addEventListener("input", () => this.setClip(readClip()));
    pos.addEventListener("change", () => this.app.replaceUrl());
    tilt.addEventListener("input", () => this.setClip(readClip()));
    flip.addEventListener("change", () => { this.setClip(readClip()); this.app.replaceUrl(); });
    fill.addEventListener("change", () => { this.sectionFill = fill.checked; this.setClip(readClip()); });
    this.els.intersections = h("div", { class: "intersections" });
    const clipPanel = h("section", { class: "panel" }, h("h2", {}, "Cutting plane"),
      h("label", { class: "inline" }, "Plane ", planeSel),
      h("label", { class: "inline", id: "clip-pos-row" }, "Position ", pos),
      h("label", { class: "inline", id: "clip-tilt-row" }, "Tilt ", tilt),
      h("label", { class: "inline" }, flip, " Flip side"),
      h("label", { class: "inline" }, fill, " Section fill"),
      h("p", { class: "note" }, "Section fill shades the inside of cut surfaces. It is an approximate display, not a true section surface; hollow clipping is shown when fill is off."),
      this.els.intersections);

    const labelsCb = h("input", { type: "checkbox", id: "labels-toggle" });
    labelsCb.addEventListener("change", () => { this.labels = labelsCb.checked; this.updateLabels(); this.app.replaceUrl(); });
    this.els.undo = h("button", { type: "button", onclick: () => this.vis.undo(), title: "Undo (Ctrl+Z)" }, "Undo");
    this.els.redo = h("button", { type: "button", onclick: () => this.vis.redo(), title: "Redo (Ctrl+Shift+Z)" }, "Redo");
    const display = h("section", { class: "panel" }, h("h2", {}, "Display"),
      h("label", { class: "inline" }, labelsCb, " Labels"),
      h("div", { class: "btn-row" },
        this.els.undo, this.els.redo,
        h("button", { type: "button", onclick: () => this.vis.clearIsolation() }, "Show all"),
        h("button", { type: "button", onclick: () => this.resetAll() }, "Reset")));

    this.els.list = h("div", { class: "structure-list" });
    const listPanel = h("details", { class: "panel" }, h("summary", {}, h("h2", {}, "Structures")), this.els.list);

    // Male / female: the same page for the other version, keeping the selected structure where it has one.
    const variants = variantSwitch(variantsOf(data.regions.values(), this.region.id).filter((r) => r.status === "available").map((r) => ({
      label: r.variant!.label, active: r.id === this.region.id, href: `?region=${r.id}`,
      title: `Open the ${r.variant!.label.toLowerCase()} 3D model and its views`,
      onclick: () => {
        const keep = this.selected && this.concept(this.selected)?.regions.includes(r.id) ? this.selected : undefined;
        this.app.navigate({ page: "viewer", mode: this.mode, region: r.id, structure: keep, labels: this.labels || undefined });
      },
    })));

    // Right / left, for models that show one side at a time.
    const { sides, both_sides } = this.region.viewer!;
    const sideTabs = sides.length > 1 && !both_sides ? h("div", { class: "tabs", role: "group", "aria-label": "Side of the body" },
      (["right", "left"] as const).map((s) => h("button", { type: "button", "data-side": s, "aria-pressed": String(s === this.side), onclick: () => this.openSide(s) }, s === "right" ? "Right side" : "Left side"))) : "";

    side.append(variants ?? "", sideTabs, modeTabs, ...(presetsTitle ? [presetPanel ?? "", layers] : [layers, presetPanel ?? ""]), this.els.dissection, clipPanel, display, listPanel);
    this.renderStructureList();
  }

  private resetAll() {
    const v = this.app.viewer;
    this.preset = undefined;
    this.setFaded(false);
    this.vis.reset();
    this.applyDefaultSystems();
    this.setClip(null);
    this.select(null, false);
    v.frame(this.bothNodes(this.region.viewer!.focus), this.region.viewer!.view ?? "anterior", true, this.region.viewer!.min_radius ?? 0.05);
    this.app.pushUrl();
  }

  private renderSidebarState() {
    const side = this.app.sidebar;
    if (!this.vis) return;
    side.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.mode === this.mode)));
    if (this.els.dissection) this.els.dissection.hidden = this.mode !== "dissection";
    side.querySelectorAll<HTMLInputElement>("[data-system]").forEach((cb) => { cb.checked = !this.vis.systemsOff.has(cb.dataset.system!); });
    side.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((b) => b.classList.toggle("active", (b.dataset.preset || undefined) === this.preset));
    const lt = side.querySelector<HTMLInputElement>("#labels-toggle");
    if (lt) lt.checked = this.labels;
    const ps = side.querySelector<HTMLSelectElement>("#clip-plane");
    if (ps) {
      ps.value = this.clip?.plane ?? "off";
      (side.querySelector("#clip-pos") as HTMLInputElement).value = String(this.clip?.position ?? 0.5);
      (side.querySelector("#clip-flip") as HTMLInputElement).checked = !!this.clip?.flip;
      (side.querySelector("#clip-pos-row") as HTMLElement).hidden = !this.clip;
      (side.querySelector("#clip-tilt-row") as HTMLElement).hidden = this.clip?.plane !== "oblique";
      if (this.clip?.plane === "oblique") (side.querySelector("#clip-tilt") as HTMLInputElement).value = String(this.clip.tilt);
    }
    if (this.els.undo) (this.els.undo as HTMLButtonElement).disabled = !this.vis.canUndo();
    if (this.els.redo) (this.els.redo as HTMLButtonElement).disabled = !this.vis.canRedo();
    this.renderStructureList();
  }

  private renderIntersections() {
    const el = this.els.intersections;
    if (!el) return;
    clear(el);
    if (!this.clip) return;
    const nodes = this.app.viewer.intersectedNodes();
    const ids = nodes.map((n) => this.byNode.get(n)?.concept).filter((c): c is string => !!c);
    el.append(h("h3", {}, `Structures cut by the plane (${ids.length})`),
      h("ul", { class: "mini-list" }, ids.slice(0, 60).map((id) => h("li", {},
        h("button", { type: "button", class: "link", onclick: () => this.select(id) }, this.concept(id)?.name ?? id)))));
  }

  private renderStructureList() {
    const el = this.els.list;
    if (!el || !this.vis) return;
    clear(el);
    const { data } = this.app;
    const bySystem = new Map<string, LayerItem[]>();
    for (const it of this.items) bySystem.set(it.systems[0], [...(bySystem.get(it.systems[0]) ?? []), it]);
    for (const [sys, list] of [...bySystem.entries()].sort((a, b) => (data.systems.get(a[0])?.depth ?? 9) - (data.systems.get(b[0])?.depth ?? 9))) {
      el.append(h("h3", {}, data.systems.get(sys)?.name ?? sys),
        h("ul", { class: "mini-list" }, list.sort((a, b) => (this.concept(a.id)?.name ?? "").localeCompare(this.concept(b.id)?.name ?? "")).map((it) => {
          const visible = this.vis.isVisible(it);
          return h("li", { class: visible ? "" : "is-hidden" },
            h("button", { type: "button", class: it.id === this.selected ? "link current" : "link", "aria-current": it.id === this.selected ? "true" : undefined, onclick: () => this.select(it.id) },
              this.concept(it.id)?.name ?? it.id),
            visible ? "" : h("span", { class: "tag" }, "hidden"));
        })));
    }
  }
}
