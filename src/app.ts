// Application shell: routing between hub, regional viewer and credits; URL/history sync;
// global search; fullscreen; preview banner; Wix bridge.
import { DataStore } from "./core/data-store";
import { isEmbedded, listenForNavigation, postState } from "./core/embed";
import { lockToRegion, parseUrlState, serializeUrlState, type UrlState } from "./core/url-state";
import type { ViewName } from "./core/types";
import { InfoPanel } from "./education/info-panel";
import { HubPage } from "./navigation/hub-page";
import { attributionPanel, creditsPage } from "./ui/attribution";
import { clear, h, toast } from "./ui/dom";
import { AnatomyViewer } from "./viewer/anatomy-viewer";
import { RegionPage } from "./viewer/region-page";
import { variantFamily } from "./ui/variant-switch";

type Page = HubPage | RegionPage;

/** One registered scan or radiograph of a region (dev only: draft imaging data). */
export interface ImagingItem { kind: "xray" | "ct" | "mri"; label: string; href: string; side?: string }

export class App {
  data = new DataStore();
  viewer!: AnatomyViewer;
  info!: InfoPanel;
  sidebar = document.getElementById("sidebar")!;
  infoRoot = document.getElementById("info-body")!;
  private page: Page | null = null;
  /** Embed lock: the region this page is limited to (lock=1 with an available region), or null. */
  lock: string | null = null;
  /** Dev only: lists a region's draft X-rays, CTs and MRIs. Null in builds (the imaging data is not published). */
  imaging: ((region: string) => ImagingItem[]) | null = null;
  private navSeq = 0;
  private tip = document.getElementById("hover-tip")!;

  async start() {
    try {
      await this.data.load();
    } catch (e) {
      this.fatal(`Could not load anatomy data. ${(e as Error).message}`);
      return;
    }
    if (this.data.build.mode !== "release") {
      const b = document.getElementById("preview-banner")!;
      b.hidden = false;
      b.textContent = `Preview build – includes assets and content not yet approved for publication (${this.data.build.blockers.length} release-gate items outstanding). Not for public release.`;
    }
    try {
      this.viewer = new AnatomyViewer(document.getElementById("canvas-host")!);
    } catch {
      this.fatal("This browser could not start 3D graphics (WebGL). Try an up-to-date Chrome, Edge, Firefox or Safari, and check that hardware acceleration is switched on.");
      return;
    }
    this.info = new InfoPanel(this.infoRoot, this.data, {
      onSelectConcept: (id) => this.regionPage()?.select(id),
      onCopyLink: () => this.copyLink(),
      onIsolate: () => this.regionPage()?.isolateSelected(),
      onHide: () => this.regionPage()?.hideSelected(),
      onFocus: () => this.regionPage()?.focusSelected(),
      onOpacity: (v) => this.regionPage()?.setSelectedOpacity(v),
      getOpacity: () => this.regionPage()?.selectedOpacity() ?? 1,
    });
    this.bindChrome();
    window.addEventListener("popstate", () => this.route(parseUrlState(location.search).state));
    listenForNavigation((s) => this.navigate(s));
    const { state, warnings } = parseUrlState(location.search);
    warnings.forEach((w) => toast(w));
    if (state.lock) {
      const r = this.data.regions.get(state.region ?? "");
      if (r && r.status === "available" && r.viewer) {
        this.lock = r.id;
        document.body.classList.add("locked");
      } else toast("lock=1 needs region= set to an available region; showing the whole body instead.");
    }
    await this.route(state);
  }

  /** Dev only: register the imaging catalogue; the body page redraws to show it. */
  setImaging(fn: (region: string) => ImagingItem[]) {
    this.imaging = fn;
    if (this.page instanceof HubPage) this.page.refresh();
  }

  private regionPage(): RegionPage | null { return this.page instanceof RegionPage ? this.page : null; }

  async route(state: UrlState) {
    if (this.lock) state = this.locked(state);
    else delete state.lock;
    const seq = ++this.navSeq;
    this.page?.unmount();
    this.page = null;
    const credits = document.getElementById("page-credits")!;
    const main = document.getElementById("app")!;
    if (state.page === "credits") {
      main.hidden = true;
      credits.hidden = false;
      clear(credits);
      credits.append(creditsPage(this.data));
      this.setCrumbs([{ label: "Body", href: "./" }, { label: "Credits" }]);
      return;
    }
    main.hidden = false;
    credits.hidden = true;
    const page = state.page === "viewer" ? new RegionPage(this) : new HubPage(this);
    this.page = page;
    try {
      await page.mount(state);
    } catch (e) {
      if (seq === this.navSeq) { console.error(e); toast(`Something went wrong: ${(e as Error).message}`); }
    }
    if (seq === this.navSeq) postState(this.currentState());
  }

  currentState(): UrlState {
    const s = this.page?.state() ?? { page: "hub", mode: "explore" };
    return this.lock ? { ...s, lock: true } : s;
  }

  /** Keep a target inside the locked region. Its other version (male / female) is still the same body region. */
  private locked(state: UrlState): UrlState {
    if (!this.lock) return state;
    if (state.region && variantFamily(this.data.regions.values(), this.lock).includes(state.region)) this.lock = state.region;
    return lockToRegion(state, this.lock);
  }

  navigate(state: UrlState, replace = false) {
    if (this.lock) state = this.locked(state);
    this.setHistory(serializeUrlState(state), replace);
    this.route(state);
  }

  pushUrl() { this.setHistory(serializeUrlState(this.currentState()), false); postState(this.currentState()); }
  replaceUrl() { this.setHistory(serializeUrlState(this.currentState()), true); postState(this.currentState()); }

  /** Some hosts (sandboxed frames) refuse history changes; the app keeps working without them. */
  private setHistory(query: string, replace: boolean) {
    const url = query || location.pathname;
    try {
      replace ? history.replaceState(null, "", url) : history.pushState(null, "", url);
    } catch {
      /* URL sync unavailable here; Copy link still reports the current state. */
    }
    window.dispatchEvent(new Event("radlad:url")); // lets page-level widgets (the dev viewing-mode switch) follow the view
  }

  /** Deep link for the current view, built from state rather than location (works in sandboxed hosts). */
  currentLink(): string {
    const base = location.href.split(/[?#]/)[0];
    return base + serializeUrlState(this.currentState());
  }

  async loadModel(path: string) {
    const loading = document.getElementById("loading")!;
    const bar = loading.querySelector<HTMLElement>(".bar")!;
    loading.hidden = false;
    bar.style.width = "0%";
    try {
      const suffix = this.data.build.model_suffix ?? "";
      await this.viewer.load(`./${path}${suffix}`, (f) => { bar.style.width = `${Math.round(f * 100)}%`; });
    } catch (e) {
      throw new Error(`The 3D model could not be loaded (${(e as Error).message}). Check your connection and try again.`);
    } finally {
      loading.hidden = true;
    }
  }

  setView(v: ViewName) { this.viewer.setView(v); this.replaceUrl(); }

  setAttribution(assetIds: string[]) {
    const host = document.getElementById("attribution-host")!;
    clear(host);
    host.append(attributionPanel(this.data, [...assetIds, "lib-threejs"]));
  }

  setCrumbs(items: { label: string; href?: string; onClick?: () => void }[]) {
    const nav = document.getElementById("crumbs")!;
    clear(nav);
    if (this.lock) items = items.filter((it) => it.href !== "./"); // no way out to the whole body when locked
    nav.append(h("ol", {}, items.map((it, i) => h("li", {},
      it.href ? h("a", { href: it.href, onclick: (e: Event) => { e.preventDefault(); this.navigate({ page: "hub", mode: "explore" }); } }, it.label)
        : it.onClick ? h("button", { type: "button", class: "link", onclick: it.onClick }, it.label)
          : h("span", { "aria-current": i === items.length - 1 ? "page" : undefined }, it.label)))));
  }

  tooltip(text: string | null, e?: PointerEvent) {
    if (!text || !e) { this.tip.hidden = true; return; }
    const host = document.getElementById("stage")!.getBoundingClientRect();
    this.tip.hidden = false;
    this.tip.textContent = text;
    this.tip.style.left = `${e.clientX - host.left + 14}px`;
    this.tip.style.top = `${e.clientY - host.top + 14}px`;
  }

  async copyLink() {
    const url = this.currentLink();
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied to clipboard.");
    } catch {
      window.prompt("Copy this link:", url);
    }
  }

  private bindChrome() {
    document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach((b) =>
      b.addEventListener("click", () => this.setView(b.dataset.view as ViewName)));
    document.getElementById("btn-reset-view")!.addEventListener("click", () => {
      this.viewer.frame(null, "anterior", true);
      this.replaceUrl();
    });
    document.getElementById("btn-fullscreen")!.addEventListener("click", () => {
      const el = document.documentElement;
      if (document.fullscreenElement) document.exitFullscreen();
      else el.requestFullscreen?.().catch(() => toast("Fullscreen is not available here."));
    });
    document.getElementById("btn-copy-link")!.addEventListener("click", () => this.copyLink());
    document.getElementById("btn-tools")!.addEventListener("click", () => document.body.classList.toggle("show-tools"));
    document.getElementById("btn-info")!.addEventListener("click", () => document.body.classList.toggle("show-info"));
    if (isEmbedded()) document.body.classList.add("embedded");
    // Internal "?..." links (e.g. credits) are routed in-app instead of reloading the page.
    document.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest("a");
      const href = a?.getAttribute("href");
      if (!a || !href || !(href.startsWith("?") || href === "./")) return;
      e.preventDefault();
      this.navigate(parseUrlState(href === "./" ? "" : href).state);
    });
    this.bindSearch();
  }

  private bindSearch() {
    const input = document.getElementById("search") as HTMLInputElement;
    const list = document.getElementById("search-results") as HTMLUListElement;
    let active = -1;
    const results = () => [...list.querySelectorAll<HTMLLIElement>("li")];
    const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
    const inModel = (conceptId: string) => this.data.instances.some((i) => i.concept === conceptId);
    const choose = (conceptId: string) => {
      close();
      input.value = "";
      const rp = this.regionPage();
      // A structure with no 3D piece (the source bodies are male: uterus, cervix, vagina) is only labelled on scans.
      if (!inModel(conceptId)) { toast(`${this.data.concepts.get(conceptId)?.name ?? "This structure"} is not in the 3D model. It is labelled on the scans of its region.`); return; }
      if (rp && rp.searchScope().has(conceptId)) rp.select(conceptId);
      else if (this.lock) toast("That structure is not part of this region.");
      else this.navigate({ page: "viewer", mode: "explore", structure: conceptId });
    };
    input.addEventListener("input", () => {
      clear(list);
      const rp = this.regionPage();
      // Locked to a region: search only what this region shows.
      const found = this.data.search(input.value, 12, this.lock && rp ? rp.searchScope() : undefined);
      if (!found.length) { close(); return; }
      found.forEach((c, i) => {
        const inView = rp?.searchScope().has(c.id);
        list.append(h("li", { role: "option", id: `sr-${i}`, "data-id": c.id, onmousedown: (e: Event) => { e.preventDefault(); choose(c.id); } },
          c.name, c.latin ? h("small", { lang: "la" }, ` ${c.latin.value}`) : null, !inModel(c.id) ? h("small", {}, " (scans only)") : rp && !inView ? h("small", {}, " (other view)") : null));
      });
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
    });
    input.addEventListener("keydown", (e) => {
      const items = results();
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!items.length) return;
        active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        items.forEach((li, i) => li.setAttribute("aria-selected", String(i === active)));
        input.setAttribute("aria-activedescendant", items[active].id);
      } else if (e.key === "Enter") {
        const li = items[Math.max(active, 0)];
        if (li) choose(li.dataset.id!);
      } else if (e.key === "Escape") close();
    });
    input.addEventListener("blur", () => setTimeout(close, 150));
  }

  private fatal(msg: string) {
    const main = document.getElementById("app")!;
    clear(main);
    main.append(h("div", { class: "fatal", role: "alert" }, h("h1", {}, "Unable to start the anatomy viewer"), h("p", {}, msg),
      h("button", { type: "button", onclick: () => location.reload() }, "Try again")));
  }
}
