// Annotation editor panel for the CT page (spec 5.4; development only). Choose a structure, draw landmarks,
// arrows and outlines with the viewer's tools, set review status, and save to data/imaging/annotations/<case>.json
// through the dev server. The viewer draws and edits geometry; this panel owns the records.
import { clear, h } from "../ui/dom";
import {
  COORDINATE_SPACE, REVIEW_STATUSES, newAnnotationId, roundVec, withReviewStatus,
  type AnnotationFile, type ImagingAnnotation, type ReviewStatus, type Vec3,
} from "./annotation-format";
import type { AnnotationEvent, CtViewer, Plane, ViewerAnnotation } from "./ct-viewer";

interface ConceptLite { id: string; name: string }
export interface StructureChoice { concept: string; side: "left" | "right" | null }

/** Where "Your name" is kept between visits; the mask review panel reads it too. */
export const NAME_KEY = "radlad-annotator-name";
const KIND_NAMES = { landmark: "Landmark", arrow: "Arrow", outline: "Outline" } as const;
const STATUS_NAMES: Record<ReviewStatus, string> = {
  draft: "Draft", unreviewed: "Unreviewed", in_review: "In review", approved: "Approved", rejected: "Rejected",
};

export class AnnotationPanel {
  private records = new Map<string, ImagingAnnotation>(); // keyed by viewer uid (= record id for loaded ones)
  private concepts = new Map<string, ConceptLite>();
  private byName = new Map<string, string>();
  private structure: StructureChoice | null = null;
  private dirty = false;
  private selected: string | null = null;
  private els!: {
    name: HTMLInputElement; structure: HTMLInputElement; side: HTMLSelectElement; current: HTMLElement;
    list: HTMLElement; save: HTMLButtonElement; status: HTMLElement; count: HTMLElement;
  };

  constructor(
    private root: HTMLElement,
    private viewer: CtViewer,
    private caseInfo: { id: string; series: string; grid: AnnotationFile["grid"] },
    /** Called when the structure changes, so the page can enable or disable the drawing tools. */
    private onStructure: (s: StructureChoice | null) => void,
    /** Called when the user goes to an annotation from the list (the compare view follows it in the other scan). */
    private onGoTo?: (concept: string, side: "left" | "right" | null) => void,
  ) {}

  async init() {
    const res = await fetch("./data/anatomy/concepts.json", { cache: "no-cache" });
    const { concepts } = (await res.json()) as { concepts: ConceptLite[] };
    for (const c of concepts) {
      this.concepts.set(c.id, c);
      this.byName.set(this.display(c).toLowerCase(), c.id);
    }
    this.render();
    this.viewer.onAnnotation((e) => this.onViewerEvent(e));
    await this.load();
    window.addEventListener("beforeunload", (e) => { if (this.dirty) { e.preventDefault(); e.returnValue = ""; } });
    window.addEventListener("keydown", (e) => {
      if ((e.key === "Delete" || e.key === "Backspace") && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) {
        const ids = this.viewer.selectedAnnotationIds().filter((id) => this.records.has(id));
        if (ids.length) { ids.forEach((id) => this.remove(id)); e.preventDefault(); }
      }
    });
  }

  getStructure() { return this.structure; }

  /** Go to the annotation for a structure, the same side first, then midline. False when there is none. */
  async goToStructure(concept: string, side: "left" | "right" | null): Promise<boolean> {
    const rank = (s: string | null) => (side && s === side ? 0 : s === null ? 1 : 2);
    const hit = [...this.records.entries()].filter(([, r]) => r.concept === concept)
      .sort((a, b) => rank(a[1].side) - rank(b[1].side) || a[1].created.localeCompare(b[1].created))[0];
    if (!hit) return false;
    const [uid, r] = hit;
    const centre = r.points.reduce((a, p) => [a[0] + p[0] / r.points.length, a[1] + p[1] / r.points.length, a[2] + p[2] / r.points.length], [0, 0, 0] as Vec3);
    await this.viewer.goTo(centre, r.plane as Plane);
    this.viewer.selectAnnotation(uid);
    this.selected = uid;
    this.renderList();
    return true;
  }

  /** Set the structure for the next annotations (e.g. from a label row on the page). */
  setStructure(concept: string, side: "left" | "right" | null) {
    const c = this.concepts.get(concept);
    if (!c) return;
    this.structure = { concept, side };
    this.els.structure.value = this.display(c);
    this.els.side.value = side ?? "";
    this.updateCurrent();
  }

  private display(c: ConceptLite) { return `${c.name.replace(/^\((.*)\)$/, "$1")} (${c.id})`; }
  private labelFor(s: StructureChoice) {
    const c = this.concepts.get(s.concept);
    const name = c ? c.name.replace(/^\((.*)\)$/, "$1") : s.concept;
    return s.side && !/^(left|right)\b/i.test(name) ? `${name} (${s.side})` : name;
  }

  private render() {
    clear(this.root);
    const name = h("input", { type: "text", maxlength: 100, autocomplete: "name", placeholder: "Needed to approve or reject", value: localStorage.getItem(NAME_KEY) ?? "" }) as HTMLInputElement;
    name.addEventListener("change", () => localStorage.setItem(NAME_KEY, name.value.trim()));
    const datalist = h("datalist", { id: "concept-options" }, [...this.concepts.values()].map((c) => h("option", { value: this.display(c) })));
    const structure = h("input", { type: "text", list: "concept-options", placeholder: "Type to search structures", "aria-label": "Structure" }) as HTMLInputElement;
    const side = h("select", { "aria-label": "Side" },
      h("option", { value: "" }, "No side / midline"), h("option", { value: "right" }, "Right"), h("option", { value: "left" }, "Left")) as HTMLSelectElement;
    const pick = () => {
      const id = this.byName.get(structure.value.trim().toLowerCase()) ?? (this.concepts.has(structure.value.trim()) ? structure.value.trim() : null);
      this.structure = id ? { concept: id, side: (side.value || null) as StructureChoice["side"] } : null;
      this.updateCurrent();
    };
    structure.addEventListener("change", pick);
    side.addEventListener("change", pick);
    const current = h("p", { class: "small" });
    const save = h("button", { type: "button", class: "primary", onclick: () => this.save() }, "Save") as HTMLButtonElement;
    const status = h("span", { class: "small muted", role: "status" });
    const count = h("span", { class: "small muted" });
    const list = h("ul", { class: "ann-list" });
    this.root.append(
      h("h2", {}, "Annotations"),
      h("p", { class: "warn" }, "Private editor (development only). Saved to data/imaging/annotations/ as coordinates and text, no image data. Everything starts as a draft."),
      h("label", { class: "stack" }, "Your name", name),
      h("label", { class: "stack" }, "Structure", structure, datalist),
      h("label", { class: "stack" }, "Side", side),
      current,
      h("p", { class: "small muted" }, "Then choose Landmark, Arrow or Outline under “Left button” and draw on any plane. Outline: hold and drag around the structure. Drag a handle to edit; select one and press Delete to remove it."),
      h("div", { class: "btn-row" }, save, status),
      h("h3", {}, "On this case ", count),
      list,
    );
    this.els = { name, structure, side, current, list, save, status, count };
    this.updateCurrent();
    this.renderList();
  }

  private updateCurrent() {
    this.els.current.textContent = this.structure ? `Next annotation: ${this.labelFor(this.structure)}` : "Choose a structure to start annotating.";
    this.viewer.setNewAnnotationLabel(this.structure ? this.labelFor(this.structure) : "");
    this.onStructure(this.structure);
  }

  private setDirty(d: boolean, msg?: string) {
    this.dirty = d;
    this.els.status.textContent = msg ?? (d ? "Unsaved changes" : "");
    this.els.save.disabled = !d;
  }

  private onViewerEvent(e: AnnotationEvent) {
    if (e.type === "selected") { this.selected = e.uid; this.renderList(); return; }
    if (e.type === "removed") { if (this.records.delete(e.uid)) { this.setDirty(true); this.renderList(); } return; }
    const v = e.annotation!;
    const now = new Date().toISOString();
    const old = this.records.get(e.uid);
    if (e.type === "completed" && !old) {
      if (!this.structure) {
        this.viewer.removeAnnotation(e.uid);
        this.els.status.textContent = "Choose a structure first; that annotation was discarded.";
        return;
      }
      this.records.set(e.uid, this.fromViewer(v, {
        id: newAnnotationId(), concept: this.structure.concept, side: this.structure.side,
        review_status: "draft", author: this.els.name.value.trim(), created: now,
      }, now));
      this.selected = e.uid;
    } else if (old) {
      const next = this.fromViewer(v, old, now);
      // Cornerstone also reports "modified" when it first draws a restored annotation; only real moves count.
      if (JSON.stringify(next.points) === JSON.stringify(old.points)) return;
      this.records.set(e.uid, next);
    } else return;
    this.setDirty(true);
    this.renderList();
  }

  private fromViewer(v: ViewerAnnotation, base: Pick<ImagingAnnotation, "id" | "concept" | "side" | "review_status" | "author" | "created"> & Partial<ImagingAnnotation>, now: string): ImagingAnnotation {
    const rec: ImagingAnnotation = {
      ...base,
      id: base.id,
      case: this.caseInfo.id,
      series: this.caseInfo.series,
      concept: base.concept,
      side: base.side,
      kind: v.kind,
      coordinate_space: COORDINATE_SPACE,
      plane: v.plane,
      slice: v.slice,
      view: { normal: roundVec(v.normal), up: roundVec(v.up) },
      points: v.points.map(roundVec),
      voxels: v.voxels.map(roundVec),
      review_status: base.review_status,
      author: base.author,
      created: base.created,
      modified: now,
    };
    if (v.kind === "outline") rec.closed = !!v.closed; else delete rec.closed;
    if (v.kind === "arrow" && v.label) rec.text = v.label.slice(0, 200); else delete rec.text;
    return rec;
  }

  private toViewer(r: ImagingAnnotation): ViewerAnnotation {
    return {
      uid: r.id, kind: r.kind, plane: r.plane as Plane, slice: r.slice,
      normal: r.view.normal, up: r.view.up, points: r.points, voxels: r.voxels, closed: r.closed,
      label: r.text ?? this.labelFor({ concept: r.concept, side: r.side }),
    };
  }

  private renderList() {
    const list = this.els.list;
    clear(list);
    const recs = [...this.records.entries()].sort((a, b) => a[1].created.localeCompare(b[1].created));
    this.els.count.textContent = `(${recs.length})`;
    if (!recs.length) { list.append(h("li", { class: "muted small" }, "None yet.")); return; }
    for (const [uid, r] of recs) {
      const sel = h("select", { "aria-label": "Review status" },
        REVIEW_STATUSES.map((s) => h("option", { value: s, selected: s === r.review_status }, STATUS_NAMES[s]))) as HTMLSelectElement;
      sel.addEventListener("change", () => {
        try {
          this.records.set(uid, withReviewStatus(r, sel.value as ReviewStatus, this.els.name.value, new Date().toISOString()));
          this.setDirty(true);
        } catch (err) {
          sel.value = r.review_status;
          this.els.status.textContent = (err as Error).message;
        }
        this.renderList();
      });
      const centre = r.points.reduce((a, p) => [a[0] + p[0] / r.points.length, a[1] + p[1] / r.points.length, a[2] + p[2] / r.points.length], [0, 0, 0] as Vec3);
      list.append(h("li", { class: uid === this.selected ? "picked" : undefined },
        h("div", { class: "ann-head" },
          h("strong", {}, this.labelFor({ concept: r.concept, side: r.side })),
          h("span", { class: "small muted" }, ` ${KIND_NAMES[r.kind]} · ${r.plane} ${r.slice + 1}`)),
        h("div", { class: "btn-row" },
          sel,
          h("button", { type: "button", onclick: async () => { await this.viewer.goTo(centre, r.plane as Plane); this.viewer.selectAnnotation(uid); this.selected = uid; this.renderList(); this.onGoTo?.(r.concept, r.side); } }, "Go to"),
          h("button", { type: "button", onclick: () => this.remove(uid) }, "Delete")),
        r.reviewer ? h("div", { class: "small muted" }, `${STATUS_NAMES[r.review_status]} by ${r.reviewer}, ${r.reviewed?.slice(0, 10)}`) : null,
      ));
    }
  }

  private remove(uid: string) {
    if (!this.records.has(uid)) return;
    this.records.delete(uid);
    this.viewer.removeAnnotation(uid);
    if (this.selected === uid) this.selected = null;
    this.setDirty(true);
    this.renderList();
  }

  private url() { return `./__dev/annotations/${this.caseInfo.id}`; }

  private async load() {
    const res = await fetch(this.url(), { cache: "no-store" });
    if (res.status === 404) { this.setDirty(false, "Nothing saved for this case yet."); return; }
    if (!res.ok) { this.setDirty(false, `Could not load annotations (${res.status}).`); return; }
    const file = (await res.json()) as AnnotationFile;
    this.viewer.addAnnotations(file.annotations.map((r) => this.toViewer(r)));
    for (const r of file.annotations) this.records.set(r.id, r);
    this.setDirty(false, `Loaded ${file.annotations.length} annotation${file.annotations.length === 1 ? "" : "s"}.`);
    this.renderList();
  }

  private async save() {
    const file: AnnotationFile = {
      case: this.caseInfo.id,
      note: "Imaging annotations (spec 5.3 level 1). Patient-space LPS millimetres and CT voxel indices; no image data. Written by the CT page's editor.",
      grid: this.caseInfo.grid,
      annotations: [...this.records.values()].sort((a, b) => a.created.localeCompare(b.created)),
    };
    this.els.save.disabled = true;
    this.els.status.textContent = "Saving…";
    try {
      const res = await fetch(this.url(), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(file) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error([body.error ?? res.status, ...(body.problems ?? [])].join("; "));
      this.setDirty(false, `Saved ${body.saved} at ${new Date().toLocaleTimeString()}.`);
    } catch (err) {
      this.setDirty(true, `Not saved: ${(err as Error).message}`);
    }
  }
}
