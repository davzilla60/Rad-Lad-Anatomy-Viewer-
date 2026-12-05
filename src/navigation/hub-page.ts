// Full-body navigation hub (spec 1.2): rotate/zoom/pan, standard views, region highlight,
// explicit selection (touch friendly) and click-through to the regional viewer.
// A text list of regions provides equivalent non-3D navigation.
import type { App } from "../app";
import type { Region } from "../core/types";
import type { UrlState } from "../core/url-state";
import { h, clear } from "../ui/dom";

const SKIN = "#dcc2b0";
const SKIN_AVAILABLE = "#a9d8ad";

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
    this.app.info.renderEmpty("Choose a body region on the model or in the list. Regions shown in green have a detailed viewer.");

    for (const n of data.hubNodes) {
      if (!n.region) continue;
      this.nodeRegion.set(n.node, n.region);
      this.regionNodes.set(n.region, [...(this.regionNodes.get(n.region) ?? []), n.node]);
    }
    const asset = data.manifest.get(data.hubAsset);
    await this.app.loadModel(asset!.files[0].path);
    for (const name of viewer.nodeNames()) {
      const region = data.regions.get(this.nodeRegion.get(name) ?? "");
      viewer.setBaseColour(name, region?.status === "available" ? SKIN_AVAILABLE : SKIN);
    }
    viewer.frame(null, state.view ?? "anterior");
    this.app.setAttribution([data.hubAsset]);

    const canvas = viewer.renderer.domElement;
    let down: { x: number; y: number } | null = null;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const node = viewer.pick(e.clientX, e.clientY);
      const region = node ? this.nodeRegion.get(node) : undefined;
      viewer.setHovered(region ? this.regionNodes.get(region) ?? [] : []);
      this.app.tooltip(region ? `${data.regions.get(region)?.name ?? region}${data.regions.get(region)?.status === "available" ? "" : " (planned)"}` : null, e);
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

  unmount() { this.cleanup.forEach((f) => f()); this.cleanup = []; }

  state(): UrlState {
    return { page: "hub", mode: "explore", view: this.app.viewer.currentView() };
  }

  private buildSidebar() {
    const groups = new Map<string, Region[]>();
    for (const r of this.app.data.regions.values()) groups.set(r.group ?? "other", [...(groups.get(r.group ?? "other") ?? []), r]);
    const names: Record<string, string> = { "head-neck": "Head and neck", thorax: "Thorax", "abdomen-pelvis": "Abdomen and pelvis", "upper-limb": "Upper limb", "lower-limb": "Lower limb" };
    const side = this.app.sidebar;
    clear(side);
    side.append(h("section", { class: "panel" },
      h("h2", {}, "Body regions"),
      h("p", { class: "muted small" }, "Text navigation: choose a region."),
      [...groups.entries()].map(([g, list]) => h("div", { class: "region-group" },
        h("h3", {}, names[g] ?? g),
        h("ul", { class: "region-list" }, list.map((r) => h("li", {},
          h("button", { type: "button", class: r.status === "available" ? "region available" : "region", "data-region": r.id,
            onclick: () => this.select(r.id, "right") },
            r.name, r.status === "available" ? "" : h("span", { class: "tag" }, "planned"))))),
      ))));
  }

  private select(regionId: string | null, side: "left" | "right" = "right") {
    const { data, viewer, info } = this.app;
    const region = regionId ? data.regions.get(regionId) : undefined;
    if (!region) {
      this.selected = null;
      viewer.setHighlighted([]);
      info.renderEmpty("Choose a body region on the model or in the list. Regions shown in green have a detailed viewer.");
      return;
    }
    this.selected = { region: region.id, side };
    const nodes = this.regionNodes.get(region.id) ?? [];
    viewer.setHighlighted(nodes.filter((n) => (side === "left" ? n.endsWith(".l") : !n.endsWith(".l"))));
    const root = this.app.infoRoot;
    clear(root);
    root.append(h("header", { class: "info-head" },
      h("h2", {}, region.name),
      h("p", { class: "meta" }, region.status === "available" ? "Detailed viewer available" : "Planned – not yet available"),
      region.status === "available"
        ? h("button", { type: "button", class: "primary", onclick: () => this.open(region, side) }, `Open ${region.name.toLowerCase()} viewer`)
        : h("p", { class: "muted" }, "This region will be added in a later release."),
    ));
  }

  private open(region: Region, side: "left" | "right") {
    this.app.navigate({ page: "viewer", mode: "explore", region: region.id, side });
  }

  selectedRegion() { return this.selected; }
}
