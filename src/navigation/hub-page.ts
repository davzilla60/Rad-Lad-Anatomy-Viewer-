// Full-body navigation hub (spec 1.2): rotate/zoom/pan, standard views, region highlight,
// explicit selection (touch friendly) and click-through to the regional viewer.
// A text list of regions provides equivalent non-3D navigation.
import type { App } from "../app";
import type { Region } from "../core/types";
import type { UrlState } from "../core/url-state";
import { h, clear } from "../ui/dom";
import { variantsOf } from "../ui/variant-switch";

const SKIN = "#dcc2b0";
const SKIN_AVAILABLE = "#a9d8ad";
const SKIN_SCANS = "#a9c8e6"; // scans only (no 3D model yet); dev only
const EMPTY_TEXT = "Choose a body region on the model or in the list to see what is available. Green: detailed 3D viewer.";
const KIND_NAMES = { xray: "X-ray", ct: "CT", mri: "MRI" } as const;

export class HubPage {
  private nodeRegion = new Map<string, string>();
  private regionNodes = new Map<string, string[]>();
  private selected: { region: string; side: "left" | "right" } | null = null;
  private cleanup: (() => void)[] = [];

  constructor(private app: App) {}

  async mount(state: UrlState) {
    const { data, viewer } = this.app;
    this.app.setCrumbs([{ label: "Body" }]);
    this.buildSidebar();
    this.app.info.renderEmpty(this.emptyText());

    for (const n of data.hubNodes) {
      if (!n.region) continue;
      this.nodeRegion.set(n.node, n.region);
      this.regionNodes.set(n.region, [...(this.regionNodes.get(n.region) ?? []), n.node]);
    }
    const asset = data.manifest.get(data.hubAsset);
    await this.app.loadModel(asset!.files[0].path);
    this.colour();
    viewer.frame(null, state.view ?? "anterior");
    this.app.setAttribution([data.hubAsset]);

    const canvas = viewer.renderer.domElement;
    let down: { x: number; y: number } | null = null;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const node = viewer.pick(e.clientX, e.clientY);
      const region = node ? this.nodeRegion.get(node) : undefined;
      viewer.setHovered(region ? this.regionNodes.get(region) ?? [] : []);
      this.app.tooltip(region ? `${data.regions.get(region)?.name ?? region}${this.tagFor(region) ? ` (${this.tagFor(region)})` : ""}` : null, e);
      canvas.style.cursor = region ? "pointer" : "";
    };
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      const node = viewer.pick(e.clientX, e.clientY);
      const region = node ? this.nodeRegion.get(node) : undefined;
      if (!region) { this.select(null); return; }
      const side = node!.endsWith(".l") ? "left" : "right";
      this.select(region, side);
    };
    const onDbl = (e: MouseEvent) => {
      const node = viewer.pick(e.clientX, e.clientY);
      const region = node ? data.regions.get(this.nodeRegion.get(node) ?? "") : undefined;
      if (region?.status === "available") this.open(region, node!.endsWith(".l") ? "left" : "right");
    };
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("dblclick", onDbl);
    this.cleanup.push(() => {
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("dblclick", onDbl);
      canvas.style.cursor = "";
    });
    if (state.region) this.select(state.region, state.side ?? "right");
  }

  /** Redraw after the dev imaging catalogue arrives: colours, list and the open summary. */
  refresh() {
    if (!this.nodeRegion.size) return; // not mounted yet; mount reads the catalogue itself
    this.colour();
    this.buildSidebar();
    if (this.selected) this.select(this.selected.region, this.selected.side);
    else this.app.info.renderEmpty(this.emptyText());
  }

  /** From the list: the right side, unless the region has only scans and they are all of the left. */
  private defaultSide(regionId: string): "left" | "right" {
    const sides = this.has3d(regionId) ? [] : this.scans(regionId).map((x) => x.side);
    return sides.length && sides.every((x) => x === "left") ? "left" : "right";
  }
  /** Regions listed on the body page: versions of one region (male / female) share the entry of the first. */
  private listed() { return [...this.app.data.regions.values()].filter((r) => !r.variant || r.variant.of === r.id); }
  private scans(regionId: string) { return this.app.imaging?.(regionId) ?? []; }
  private has3d(regionId: string) { return this.app.data.regions.get(regionId)?.status === "available"; }
  /** "" for a 3D region, "scans" for scans only, "planned" otherwise. */
  private tagFor(regionId: string) { return this.has3d(regionId) ? "" : this.scans(regionId).length ? "scans only" : "planned"; }
  private emptyText() { return this.app.imaging ? `${EMPTY_TEXT} Blue: scans only (no 3D model yet).` : EMPTY_TEXT; }

  private colour() {
    const { data, viewer } = this.app;
    for (const name of viewer.nodeNames()) {
      const id = this.nodeRegion.get(name) ?? "";
      const region = data.regions.get(id);
      viewer.setBaseColour(name, region?.status === "available" ? SKIN_AVAILABLE : region && this.scans(id).length ? SKIN_SCANS : SKIN);
    }
    viewer.invalidate();
  }

  unmount() { this.cleanup.forEach((f) => f()); this.cleanup = []; }

  state(): UrlState {
    return { page: "hub", mode: "explore", view: this.app.viewer.currentView() };
  }

  private buildSidebar() {
    const groups = new Map<string, Region[]>();
    for (const r of this.listed()) groups.set(r.group ?? "other", [...(groups.get(r.group ?? "other") ?? []), r]);
    const names: Record<string, string> = { "head-neck": "Head and neck", thorax: "Thorax", "abdomen-pelvis": "Abdomen and pelvis", "upper-limb": "Upper limb", "lower-limb": "Lower limb" };
    const side = this.app.sidebar;
    clear(side);
    side.append(h("section", { class: "panel" },
      h("h2", {}, "Body regions"),
      h("p", { class: "muted small" }, "Text navigation: choose a region."),
      [...groups.entries()].map(([g, list]) => h("div", { class: "region-group" },
        h("h3", {}, names[g] ?? g),
        h("ul", { class: "region-list" }, list.map((r) => {
          const tag = this.tagFor(r.id);
          return h("li", {},
            h("button", { type: "button", class: `region${tag ? "" : " available"}${tag === "scans only" ? " scans" : ""}`, "data-region": r.id,
              onclick: () => this.select(r.id, this.defaultSide(r.id)) },
              r.name, tag ? h("span", { class: "tag" }, tag) : ""));
        })),
      ))));
  }

  private select(regionId: string | null, side: "left" | "right" = "right") {
    const { data, viewer, info } = this.app;
    const asked = regionId ? data.regions.get(regionId) : undefined;
    const region = asked?.variant ? data.regions.get(asked.variant.of) ?? asked : asked;
    if (!region) {
      this.selected = null;
      viewer.setHighlighted([]);
      info.renderEmpty(this.emptyText());
      return;
    }
    this.selected = { region: region.id, side };
    const nodes = this.regionNodes.get(region.id) ?? [];
    viewer.setHighlighted(nodes.filter((n) => (side === "left" ? n.endsWith(".l") : !n.endsWith(".l"))));
    const root = this.app.infoRoot;
    clear(root);
    const has3d = region.status === "available";
    const versions = variantsOf(data.regions.values(), region.id).filter((r) => r.status === "available");
    const scans = this.scans(region.id);
    const kinds = (["xray", "ct", "mri"] as const).map((k) => ({ k, items: scans.filter((s) => s.kind === k) })).filter((g) => g.items.length);
    const summary = [versions.length > 1 ? `${versions.length} 3D models (${versions.map((r) => r.variant!.label.toLowerCase()).join(" and ")})` : has3d ? "3D model" : null, ...kinds.map((g) => `${g.items.length} ${KIND_NAMES[g.k]}${g.items.length > 1 ? "s" : ""}`)].filter(Boolean);
    root.append(h("header", { class: "info-head" },
      h("h2", {}, region.name),
      h("p", { class: "meta" }, summary.length ? `Available: ${summary.join(", ")}` : "Planned – not yet available"),
      versions.length > 1
        ? h("div", { class: "btn-row" }, versions.map((r) => h("button", { type: "button", class: "primary", onclick: () => this.open(r, side) }, `Open ${r.variant!.label.toLowerCase()} 3D viewer`)))
        : has3d
        ? h("button", { type: "button", class: "primary", onclick: () => this.open(region, side) }, `Open ${region.name.toLowerCase()} 3D viewer`)
        : h("p", { class: "muted small" }, scans.length ? "No 3D model of this region yet." : "This region will be added in a later release."),
    ));
    if (kinds.length) {
      root.append(h("section", { class: "hub-scans" },
        h("h3", {}, "Imaging"),
        h("p", { class: "muted small" }, "Draft cases, development only: not reviewed and not for publication."),
        kinds.map((g) => h("div", {},
          h("h4", {}, KIND_NAMES[g.k]),
          h("ul", { class: "hub-scan-list" }, g.items.map((s) => h("li", {},
            h("a", { href: s.href }, s.label),
            s.side && s.side !== "unknown" ? h("span", { class: "muted small" }, ` · ${s.side === "both" ? "both sides" : `${s.side} side`}`) : "",
          ))),
        )),
        // Two or more CT/MRI scans: the compare view (any region, nothing set per region).
        scans.filter((s) => s.kind !== "xray").length > 1
          ? h("p", { class: "small" }, h("a", { href: `./compare.html?region=${encodeURIComponent(region.id)}` }, "Compare two scans side by side ↗"))
          : "",
      ));
    }
    // Other regions with something to see, so the summary leads on around the body.
    const others = this.listed().filter((r) => r.id !== region.id && this.tagFor(r.id) !== "planned");
    if (others.length) {
      root.append(h("section", { class: "hub-scans" },
        h("h3", {}, "Other regions"),
        h("ul", { class: "hub-scan-list" }, others.map((r) => h("li", {},
          h("a", { href: `?region=${encodeURIComponent(r.id)}`, onclick: (e: Event) => { e.preventDefault(); this.select(r.id, this.defaultSide(r.id)); } }, r.name),
          this.tagFor(r.id) ? h("span", { class: "muted small" }, ` · ${this.tagFor(r.id)}`) : "",
        ))),
      ));
    }
  }

  private open(region: Region, side: "left" | "right") {
    this.app.navigate({ page: "viewer", mode: "explore", region: region.id, side });
  }

  selectedRegion() { return this.selected; }
}
