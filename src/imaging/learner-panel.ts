// Learner view of a CT case (spec 5.3 levels 1 and 2, step 4 of the annotation editor). Shows only what named
// reviewers approved: approved annotations (read-only on the image) and accepted masks. Each item links to the same
// structure in the 3D atlas, and the atlas links back here. The case is still a draft, so this view is development
// only for now: it previews what learners will see once the case itself is approved for publication.
import { clear, h } from "../ui/dom";
import type { ImagingAnnotation, Vec3 } from "./annotation-format";
import type { CtViewer, Plane } from "./ct-viewer";
import type { ReviewedCase } from "./reviewed";

interface ConceptLite { id: string; name: string }
export interface LearnerHooks {
  /** Atlas URL for a concept and side. */
  atlasHref(concept: string, side: string | null): string;
  /** Highlight a label row on the page. */
  highlight(value: number): void;
  /** The user went to a structure from the list (the compare view follows it in the other scan). */
  picked?(concept: string, side: string | null): void;
}

const KIND_NAMES = { landmark: "Landmark", arrow: "Arrow", outline: "Outline" } as const;

export class LearnerPanel {
  private concepts = new Map<string, ConceptLite>();
  private items = new Map<string, HTMLElement>(); // annotation id → list item

  constructor(
    private root: HTMLElement,
    private viewer: CtViewer,
    private rc: ReviewedCase,
    private maskNames: Map<number, string>,
    private editorHref: string,
    private hooks: LearnerHooks,
  ) {}

  async init() {
    try {
      const res = await fetch("./data/anatomy/concepts.json", { cache: "no-cache" });
      for (const c of ((await res.json()) as { concepts: ConceptLite[] }).concepts) this.concepts.set(c.id, c);
    } catch { /* names fall back to ids */ }
    this.viewer.setReadOnly(true);
    this.viewer.addAnnotations(this.rc.annotations.map((a) => ({
      uid: a.id, kind: a.kind, plane: a.plane as Plane, slice: a.slice, normal: a.view.normal, up: a.view.up,
      points: a.points, voxels: a.voxels, closed: a.closed, label: a.text ?? this.name(a.concept, a.side),
    })));
    // Clicking a marker on the image highlights it in the list.
    this.viewer.onAnnotation((e) => { if (e.type === "selected") this.pick(e.uid); });
    this.render();
  }

  /** Go to the best reviewed item for a structure (arriving from the atlas). Returns false if there is none. */
  async goToStructure(concept: string, side: string | null): Promise<boolean> {
    const rank = (s: string | null) => (side && s === side ? 0 : s === null ? 1 : 2);
    const ann = this.rc.annotations.filter((a) => a.concept === concept).sort((a, b) => rank(a.side) - rank(b.side))[0];
    if (ann) { await this.goToAnnotation(ann); return true; }
    const mask = this.rc.masks.filter((m) => m.concepts.includes(concept)).sort((a, b) => rank(a.side) - rank(b.side))[0];
    if (mask) { await this.viewer.jumpToLabel(mask.label_value); this.hooks.highlight(mask.label_value); return true; }
    return false;
  }

  private name(concept: string, side: string | null) {
    const n = (this.concepts.get(concept)?.name ?? concept).replace(/^\((.*)\)$/, "$1");
    return side && !/^(left|right)\b/i.test(n) ? `${n} (${side})` : n;
  }

  private async goToAnnotation(a: ImagingAnnotation) {
    const c = a.points.reduce((s, p) => [s[0] + p[0] / a.points.length, s[1] + p[1] / a.points.length, s[2] + p[2] / a.points.length], [0, 0, 0] as Vec3);
    await this.viewer.goTo(c, a.plane as Plane);
    this.viewer.selectAnnotation(a.id);
    this.pick(a.id);
  }

  private pick(id: string) {
    for (const [k, li] of this.items) li.classList.toggle("picked", k === id);
    this.items.get(id)?.scrollIntoView({ block: "nearest" });
  }

  private render() {
    clear(this.root);
    const { annotations, masks } = this.rc;
    const atlas = (concept: string, side: string | null) => h("a", {
      class: "atlas-link small", href: this.hooks.atlasHref(concept, side), target: "_blank", rel: "noopener",
      title: "Open this structure in the 3D atlas (a generic model, not this patient)",
    }, "3D ↗");
    const byWho = (who?: string, when?: string) => h("div", { class: "small muted" }, `Reviewed by ${who}, ${when?.slice(0, 10)}`);

    const annList = h("ul", { class: "ann-list" });
    for (const a of [...annotations].sort((x, y) => this.name(x.concept, x.side).localeCompare(this.name(y.concept, y.side)))) {
      const li = h("li", {},
        h("div", { class: "ann-head" },
          h("strong", {}, this.name(a.concept, a.side)),
          h("span", { class: "small muted" }, ` ${KIND_NAMES[a.kind]} · ${a.plane} ${a.slice + 1}`)),
        a.notes ? h("div", { class: "small" }, a.notes) : null,
        h("div", { class: "btn-row" },
          h("button", { type: "button", onclick: async () => { await this.goToAnnotation(a); this.hooks.picked?.(a.concept, a.side); } }, "Go to"),
          atlas(a.concept, a.side)),
        byWho(a.reviewer, a.reviewed));
      this.items.set(a.id, li);
      annList.append(li);
    }
    const maskList = h("ul", { class: "ann-list" }, masks.map((m) => h("li", {},
      h("strong", {}, this.maskNames.get(m.label_value) ?? m.label),
      h("div", { class: "btn-row" },
        h("button", { type: "button", onclick: async () => { await this.viewer.jumpToLabel(m.label_value); this.hooks.highlight(m.label_value); if (m.concepts[0]) this.hooks.picked?.(m.concepts[0], m.side); } }, "Go to"),
        m.concepts[0] ? atlas(m.concepts[0], m.side) : null),
      byWho(m.reviewer, m.reviewed))));

    this.root.append(
      h("h2", {}, "Reviewed on this scan"),
      h("p", { class: "warn" }, "Learner view (preview). Only annotations approved by a named reviewer, and masks accepted on this labels file, are shown. This case is still a draft, so the view is development only."),
      h("p", { class: "small" }, h("a", { href: this.editorHref }, "Open the editor"), " to annotate and review."),
      h("h3", {}, `Annotations (${annotations.length})`),
      annotations.length ? annList : h("p", { class: "small muted" }, "No approved annotations yet."),
      h("h3", {}, `Segmentation masks (${masks.length})`),
      masks.length
        ? h("div", {}, h("p", { class: "small muted" }, "Only accepted masks are drawn. They are automatic segmentations checked by a reviewer, not hand-drawn outlines."), maskList)
        : h("p", { class: "small muted" }, "No accepted masks yet, so no mask is drawn."),
    );
  }
}
