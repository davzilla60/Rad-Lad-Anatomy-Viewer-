// Structure information panel (spec 2.2 and 3). Shows only fields that have content;
// every statement carries its review status. Medical Imaging Relevance is its own section.
import type { DataStore } from "../core/data-store";
import type { Concept, Education, Level, TextItem } from "../core/types";
import { h, clear } from "../ui/dom";

const FIELD_LABELS: [string, string][] = [
  ["overview", "Overview"],
  ["anatomy", "Anatomy"],
  ["function", "Function"],
  ["relationships", "Anatomical relationships"],
  ["blood_supply", "Blood supply"],
  ["innervation", "Innervation"],
  ["surface_anatomy", "Surface anatomy"],
  ["clinical_relevance", "Clinical relevance"],
  ["variants", "Variants"],
  ["biomechanics", "Biomechanics"],
];

const IMAGING_LABELS: [string, string][] = [
  ["appearance", "Appearance"],
  ["projections_planes", "Projections and planes"],
  ["positioning_protocols", "Positioning and protocols"],
  ["clinical_imaging", "Clinical imaging relevance"],
  ["pitfalls", "Pitfalls"],
];

const MODALITY_NAMES: Record<string, string> = {
  xray: "X-ray", ct: "CT", mri: "MRI", ultrasound: "Ultrasound", fluoroscopy: "Fluoroscopy",
  angiography: "Angiography", "nuclear-medicine": "Nuclear medicine",
};

const LEVEL_ORDER: Level[] = ["foundation", "intermediate", "advanced"];
const REL_LABELS: Record<string, string> = {
  articulates_with: "Articulates with", originates_from: "Originates from", inserts_onto: "Inserts onto",
  innervates: "Innervates", supplied_by: "Supplied by", drains_into: "Drains into", passes_through: "Passes through",
  branches_from: "Branches from", adjacent_to: "Adjacent to", superficial_to: "Superficial to", deep_to: "Deep to", part_of: "Part of",
};

export interface InfoPanelCallbacks {
  onSelectConcept: (id: string) => void;
  onCopyLink: () => void;
  onIsolate: () => void;
  onHide: () => void;
  onFocus: () => void;
  onOpacity: (v: number) => void;
  getOpacity: () => number;
}

export class InfoPanel {
  level: Level = "intermediate";
  private current: { concept: Concept; side: string } | null = null;

  constructor(private root: HTMLElement, private data: DataStore, private cb: InfoPanelCallbacks) {
    this.renderEmpty();
  }

  renderEmpty(message = "Select a structure on the model, or use search, to see its information.", note?: string) {
    this.current = null;
    clear(this.root);
    this.root.append(h("p", { class: "muted" }, message));
    if (note) this.root.append(h("h3", {}, "About this model"), h("p", { class: "small" }, note));
  }

  /** The region shown in 3D, so that scans of its other version (male / female) are not offered. */
  region: string | undefined;

  /** `sided` is false for unpaired structures (liver, sacrum): their side is not shown. */
  async show(concept: Concept, side: string, sided = true) {
    this.current = { concept, side };
    const edu = await this.data.educationFor(concept.id);
    // Imaging cases are drafts and their images are only served by the dev server, so the link is dev-only.
    const ctCases = import.meta.env.DEV ? await this.data.imagingCasesFor(concept.id, side, this.region) : [];
    // What a reviewer has approved for this structure on each case (dev server files; spec 5.3 levels 1 and 2).
    const reviewed = new Map<string, { annotations: number; masks: number }>();
    if (import.meta.env.DEV && ctCases.length) {
      const { loadReviewedCase, reviewedFor } = await import("../imaging/reviewed");
      for (const c of ctCases) {
        const r = reviewedFor(await loadReviewedCase(c.caseId), concept.id, side);
        reviewed.set(c.caseId, { annotations: r.annotations.length, masks: r.masks.length });
      }
    }
    if (this.current?.concept.id !== concept.id) return; // a newer selection won
    clear(this.root);
    const systems = concept.systems.map((s) => this.data.systems.get(s)?.name ?? s).join(", ");
    const opacity = h("input", { type: "range", min: "0.1", max: "1", step: "0.05", value: String(this.cb.getOpacity()), "aria-label": "Opacity of selected structure" });
    opacity.addEventListener("input", () => this.cb.onOpacity(Number(opacity.value)));

    this.root.append(
      h("header", { class: "info-head" },
        h("h2", { id: "info-title" }, concept.name),
        concept.latin ? h("p", { class: "latin", lang: "la" }, concept.latin.value) : null,
        h("p", { class: "meta" }, `${sided ? `${cap(side)} · ` : ""}${cap(concept.kind.replace(/-/g, " "))} · ${systems}`),
        h("div", { class: "btn-row" },
          h("button", { type: "button", onclick: () => this.cb.onFocus() }, "Focus"),
          h("button", { type: "button", onclick: () => this.cb.onIsolate() }, "Isolate"),
          h("button", { type: "button", onclick: () => this.cb.onHide() }, "Hide"),
          h("button", { type: "button", onclick: () => this.cb.onCopyLink() }, "Copy link"),
        ),
        h("label", { class: "inline" }, "Opacity ", opacity),
      ),
      this.reviewBadges(concept, edu),
    );
    if (import.meta.env.DEV && ctCases.length) { // the DEV check lets builds drop this block entirely
      this.root.append(h("section", { class: "info-sec" },
        h("h3", {}, "On a real scan"),
        h("ul", { class: "rel-list" }, ctCases.map((c) => {
          const q = new URLSearchParams({ dataset: c.caseId, structure: concept.id });
          if (c.side) q.set("side", c.side);
          const learn = new URLSearchParams(q);
          learn.set("learner", "1");
          const r = reviewed.get(c.caseId) ?? { annotations: 0, masks: 0 };
          const what = [
            r.annotations ? `${r.annotations} approved annotation${r.annotations === 1 ? "" : "s"}` : "",
            r.masks ? `mask accepted` : "",
          ].filter(Boolean).join(", ");
          return h("li", {},
            what
              ? h("a", { href: `./imaging.html?${learn}`, target: "_blank", rel: "noopener" }, `Show on ${c.modality} ↗`)
              : h("span", { class: "muted" }, `Not reviewed on ${c.modality} yet`),
            ` ${c.caseId}${c.side && c.side !== side ? ` (${c.side} side)` : ""} `,
            status(c.reviewStatus),
            h("div", { class: "small" }, what ? `${what}. ` : "",
              h("a", { href: `./imaging.html?${q}`, target: "_blank", rel: "noopener" }, "Editor ↗")));
        })),
        h("p", { class: "muted small" }, "Development only. Each scan is a different, real patient: matched by structure name, not by position. “Show on …” shows only what a named reviewer approved."),
      ));
    }

    if (edu) {
      this.root.append(this.levelPicker(concept, side));
      for (const [key, label] of FIELD_LABELS) {
        const items = this.filter(edu.fields[key]);
        if (items.length) this.root.append(this.section(label, items));
      }
    }
    const rels = this.data.relationshipsFor(concept.id);
    if (rels.length) {
      this.root.append(h("section", { class: "info-sec" },
        h("h3", {}, "Anatomical relationships"),
        h("ul", { class: "rel-list" }, rels.map((r) => {
          const other = this.data.concepts.get(r.other);
          const label = r.direction === "out" ? REL_LABELS[r.type] ?? r.type : `${REL_LABELS[r.type] ?? r.type} (from)`;
          return h("li", {}, `${label}: `,
            other ? h("button", { type: "button", class: "link", onclick: () => this.cb.onSelectConcept(other.id) }, other.name) : r.other,
            status(r.rel.review_status));
        })),
      ));
    }
    if (edu) this.root.append(...this.imagingSection(edu));
    if (edu?.disclaimer) this.root.append(h("p", { class: "disclaimer" }, edu.disclaimer));
    this.root.append(this.sourceSection(concept, edu));
  }

  private levelPicker(concept: Concept, side: string) {
    const sel = h("select", { "aria-label": "Detail level" },
      LEVEL_ORDER.map((l) => h("option", { value: l, selected: l === this.level }, cap(l))));
    sel.addEventListener("change", () => { this.level = sel.value as Level; this.show(concept, side); });
    return h("label", { class: "inline level" }, "Detail level ", sel);
  }

  private filter(items: TextItem[] | undefined): TextItem[] {
    const max = LEVEL_ORDER.indexOf(this.level);
    return (items ?? []).filter((i) => LEVEL_ORDER.indexOf(i.level) <= max && i.review_status !== "rejected");
  }

  private section(title: string, items: TextItem[], prefix?: (i: TextItem) => string) {
    return h("section", { class: "info-sec" }, h("h3", {}, title),
      items.map((i) => h("p", {}, prefix ? h("strong", {}, prefix(i) + ": ") : null, i.text, " ", status(i.review_status), this.refs(i))));
  }

  private refs(i: TextItem) {
    if (!i.references.length) return null;
    return h("span", { class: "refs" }, i.references.map((id) => {
      const r = this.data.references.get(id);
      return h("sup", { title: r?.citation ?? id }, `[${id}]`);
    }));
  }

  private imagingSection(edu: Education): HTMLElement[] {
    const ir = edu.imaging_relevance;
    const parts: HTMLElement[] = [];
    const mods = this.filter(ir.modalities);
    if (mods.length) parts.push(this.section("Modality relevance", mods, (i) => MODALITY_NAMES[i.modality ?? ""] ?? i.modality ?? ""));
    for (const [key, label] of IMAGING_LABELS) {
      const items = this.filter(ir[key as keyof typeof ir] as TextItem[] | undefined);
      if (items.length) parts.push(this.section(label, items));
    }
    const links = this.data.liveLinks(ir.related_resources);
    if (links.length) parts.push(h("section", { class: "info-sec" }, h("h3", {}, "Related Rad-Lad resources"),
      h("ul", {}, links.map((l) => h("li", {}, h("a", { href: l.url!, target: "_top", rel: "noopener" }, l.title))))));
    if (!parts.length) return [];
    return [h("details", { class: "imaging", open: true },
      h("summary", {}, h("span", {}, "Medical Imaging Relevance"), " ", status(ir.status)), ...parts)];
  }

  private reviewBadges(concept: Concept, edu: Education | null) {
    const r = concept.review;
    const unreviewed = Object.entries(r).filter(([k, v]) => k !== "publication" && v !== "approved");
    return h("p", { class: "review-note" },
      unreviewed.length
        ? `Review pending: ${unreviewed.map(([k]) => k).join(", ")}.`
        : "Reviewed.",
      edu ? null : " No educational content has been authored for this structure yet.");
  }

  private sourceSection(concept: Concept, edu: Education | null) {
    const src = concept.source_ids.map((s) => `${s.source}: “${s.id}”`).join("; ");
    const geometry = concept.source_ids.some((s) => s.source === "z-anatomy")
      ? "Z-Anatomy (CC BY-SA 4.0) and BodyParts3D (DBCLS, CC BY-SA 2.1 JP)"
      : "BodyParts3D 4.0 (© The Database Center for Life Science, CC BY 4.0)";
    return h("details", { class: "info-sec sources" },
      h("summary", {}, "References and attribution"),
      h("p", {}, `Model source: ${src}. 3D geometry derived from ${geometry}, modified by Rad-Lad.`),
      concept.latin ? h("p", {}, `Latin term and TA2 ID ${concept.ontology?.ta2?.id ?? ""} from Terminologia Anatomica 2 (via Z-Anatomy TA2.csv; reuse terms under review).`) : null,
      edu?.provenance ? h("p", {}, `Text: ${edu.provenance}`) : null,
    );
  }
}

function status(s: string) {
  if (s === "approved") return null;
  return h("span", { class: `badge badge-${s}`, title: "Review status" }, s === "draft" ? "Draft – not yet reviewed" : cap(s));
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
