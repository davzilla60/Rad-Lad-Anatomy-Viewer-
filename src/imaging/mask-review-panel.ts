// Mask review panel for the CT page (spec 5.4 step 3; development only). Steps through the case's TotalSegmentator
// labels one at a time: show the mask alone, check its first, middle and last slices in any plane, then record a
// decision (accepted, needs correction, rejected) with issues, notes, reviewer name and date. Saved to
// data/imaging/mask-reviews/<case>.json through the dev server. Each decision is tied to the labels file's checksum.
import { clear, h } from "../ui/dom";
import { NAME_KEY } from "./annotation-panel";
import {
  MASK_DECISIONS, MASK_ISSUES, MASK_STATUSES, blankMaskReview, isStale, withMaskStatus,
  type MaskIssue, type MaskReview, type MaskReviewFile, type MaskStatus,
} from "./mask-review-format";
import type { CtViewer } from "./ct-viewer";

export interface MaskRow { value: number; label: string; side: "left" | "right" | null; concepts: string[]; name: string; voxels: number; colour: [number, number, number] }
export interface MaskHooks {
  /** Show only this label value (null: show all). */
  showOnly(value: number | null): void;
  /** Mark a label row on the page with its review state. */
  markLabel(value: number, status: MaskStatus, stale: boolean): void;
  /** Highlight a label row on the page. */
  highlight(value: number): void;
}

export const MASK_STATUS_NAMES: Record<MaskStatus, string> = {
  unreviewed: "Not reviewed", in_review: "In review", accepted: "Accepted", needs_correction: "Needs correction", rejected: "Rejected",
};
const ISSUE_NAMES: Record<MaskIssue, string> = {
  boundary_inaccurate: "Boundary inaccurate", under_segmented: "Misses part of the structure", over_segmented: "Includes too much",
  leaks_into_neighbour: "Leaks into a neighbour", missing_slices: "Missing slices", wrong_side: "Wrong side",
  wrong_structure: "Wrong structure", artefact: "Image artefact",
};

export class MaskReviewPanel {
  private reviews = new Map<number, MaskReview>();
  private current: number;
  private dirty = false;
  private els!: {
    pick: HTMLSelectElement; summary: HTMLElement; details: HTMLElement; range: HTMLElement; only: HTMLInputElement;
    status: HTMLSelectElement; issues: Map<MaskIssue, HTMLInputElement>; notes: HTMLTextAreaElement; reviewer: HTMLElement;
    stale: HTMLElement; save: HTMLButtonElement; msg: HTMLElement;
  };

  constructor(
    private root: HTMLElement,
    private viewer: CtViewer,
    private caseId: string,
    private rows: MaskRow[],
    private labelsSha256: string,
    private hooks: MaskHooks,
  ) {
    this.current = rows[0]?.value ?? 0;
  }

  async init() {
    const now = new Date().toISOString();
    for (const r of this.rows) this.reviews.set(r.value, blankMaskReview(r, this.labelsSha256, now));
    this.render();
    await this.load();
    // Viewer events can arrive before the new slice is current; read it on the next frame.
    let queued = false;
    this.viewer.onChange(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; this.updateRange(); }); } });
    window.addEventListener("beforeunload", (e) => { if (this.dirty) { e.preventDefault(); e.returnValue = ""; } });
  }

  /** Make a label the one under review (e.g. from a click on its name in the label list). */
  async select(value: number, jump = true) {
    if (!this.reviews.has(value)) return;
    this.current = value;
    this.els.pick.value = String(value);
    if (this.els.only.checked) this.hooks.showOnly(value);
    this.hooks.highlight(value);
    this.renderCurrent();
    if (jump) await this.viewer.jumpToLabel(value);
  }

  private row(v = this.current) { return this.rows.find((r) => r.value === v)!; }
  private who() { return localStorage.getItem(NAME_KEY) ?? ""; }

  private render() {
    clear(this.root);
    const pick = h("select", { "aria-label": "Mask under review" }) as HTMLSelectElement;
    pick.addEventListener("change", () => this.select(Number(pick.value)));
    const step = (d: number) => {
      const i = this.rows.findIndex((r) => r.value === this.current);
      const next = this.rows[(i + d + this.rows.length) % this.rows.length];
      if (next) void this.select(next.value);
    };
    const nextOpen = () => {
      const i = this.rows.findIndex((r) => r.value === this.current);
      const order = [...this.rows.slice(i + 1), ...this.rows.slice(0, i + 1)];
      const r = order.find((x) => { const rv = this.reviews.get(x.value)!; return !MASK_DECISIONS.includes(rv.status) || isStale(rv, this.labelsSha256); });
      if (r) void this.select(r.value); else this.els.msg.textContent = "Every mask has a current decision.";
    };
    const only = h("input", { type: "checkbox" }) as HTMLInputElement;
    only.addEventListener("change", () => this.hooks.showOnly(only.checked ? this.current : null));
    const go = (where: "first" | "centre" | "last") => async () => {
      if (where === "centre") { await this.viewer.jumpToLabel(this.current); return; }
      const r = this.viewer.labelSliceRange(this.current);
      if (r) await this.viewer.setSlice(where === "first" ? r[0] : r[1]);
    };
    const status = h("select", { "aria-label": "Decision" },
      MASK_STATUSES.map((s) => h("option", { value: s }, MASK_STATUS_NAMES[s]))) as HTMLSelectElement;
    status.addEventListener("change", () => this.edit((r) => withMaskStatus(r, status.value as MaskStatus, this.who(), new Date().toISOString())));
    const issues = new Map<MaskIssue, HTMLInputElement>();
    const issueBoxes = MASK_ISSUES.map((k) => {
      const cb = h("input", { type: "checkbox" }) as HTMLInputElement;
      cb.addEventListener("change", () => this.edit((r) => {
        const set = new Set(r.issues);
        if (cb.checked) set.add(k); else set.delete(k);
        return { ...r, issues: MASK_ISSUES.filter((x) => set.has(x)), modified: new Date().toISOString() };
      }));
      issues.set(k, cb);
      return h("label", { class: "row small" }, cb, ` ${ISSUE_NAMES[k]}`);
    });
    const notes = h("textarea", { rows: 3, maxlength: 2000, "aria-label": "Review notes", placeholder: "What is wrong, and on which slices" }) as HTMLTextAreaElement;
    notes.addEventListener("change", () => this.edit((r) => {
      const n = { ...r, modified: new Date().toISOString() };
      if (notes.value.trim()) n.notes = notes.value.trim(); else delete n.notes;
      return n;
    }));
    const save = h("button", { type: "button", class: "primary", onclick: () => this.save() }, "Save reviews") as HTMLButtonElement;
    const msg = h("span", { class: "small muted", role: "status" });
    const summary = h("p", { class: "small" });
    const details = h("p", { class: "small muted" });
    const range = h("p", { class: "small" });
    const reviewer = h("p", { class: "small muted" });
    const stale = h("p", { class: "warn small", hidden: true });
    this.root.append(
      h("h2", {}, "Mask review"),
      h("p", { class: "warn" }, "These outlines were made by software, not by a person. None counts as checked until a named reviewer accepts it. Decisions are saved to data/imaging/mask-reviews/ and tied to this labels file's checksum."),
      summary,
      h("label", { class: "stack" }, "Mask", pick),
      h("div", { class: "btn-row" },
        h("button", { type: "button", onclick: () => step(-1) }, "◀ Previous"),
        h("button", { type: "button", onclick: () => step(1) }, "Next ▶"),
        h("button", { type: "button", onclick: nextOpen }, "Next without a decision")),
      details,
      h("label", { class: "row" }, only, " Show only this mask"),
      range,
      h("div", { class: "btn-row" },
        h("button", { type: "button", onclick: go("first") }, "First slice"),
        h("button", { type: "button", onclick: go("centre") }, "Centre"),
        h("button", { type: "button", onclick: go("last") }, "Last slice")),
      h("p", { class: "small muted" }, "Check each plane: choose it under “Plane”, then use these buttons, the slider or cine. Fill opacity and outline are under “Labels”."),
      stale,
      h("label", { class: "stack" }, "Decision", status),
      h("fieldset", { class: "issues" }, h("legend", { class: "small" }, "Issues"), issueBoxes),
      h("label", { class: "stack" }, "Notes", notes),
      reviewer,
      h("div", { class: "btn-row" }, save, msg),
    );
    this.els = { pick, summary, details, range, only, status, issues, notes, reviewer, stale, save, msg };
    this.setDirty(false);
    this.renderOptions();
    this.renderCurrent();
  }

  /** Apply a change to the current review. A review made on an older labels file starts again from blank. */
  private edit(change: (r: MaskReview) => MaskReview) {
    let r = this.reviews.get(this.current)!;
    if (isStale(r, this.labelsSha256)) {
      const fresh = blankMaskReview(this.row(), this.labelsSha256, new Date().toISOString());
      r = { ...fresh, issues: r.issues, ...(r.notes ? { notes: r.notes } : {}) };
    }
    try {
      const next = change(r);
      // Issues and notes may change after a decision; keep the decision valid.
      if (next.status === "accepted" && next.issues.length) throw new Error("An accepted mask cannot list issues: choose “Needs correction” first.");
      if ((next.status === "needs_correction" || next.status === "rejected") && !next.issues.length && !next.notes?.trim()) {
        throw new Error(`Keep at least one issue or a note while the decision is “${MASK_STATUS_NAMES[next.status]}”.`);
      }
      this.reviews.set(this.current, next);
      this.setDirty(true);
    } catch (err) {
      this.els.msg.textContent = (err as Error).message;
    }
    this.renderOptions();
    this.renderCurrent();
  }

  private renderOptions() {
    const counts = Object.fromEntries(MASK_STATUSES.map((s) => [s, 0])) as Record<MaskStatus, number>;
    let stale = 0;
    clear(this.els.pick);
    for (const row of this.rows) {
      const r = this.reviews.get(row.value)!;
      const old = isStale(r, this.labelsSha256);
      if (old) stale++; else counts[r.status]++;
      const mark = old ? "? " : r.status === "accepted" ? "✓ " : r.status === "needs_correction" ? "! " : r.status === "rejected" ? "✗ " : "· ";
      this.els.pick.append(h("option", { value: row.value, selected: row.value === this.current },
        `${mark}${row.name} — ${old ? "out of date" : MASK_STATUS_NAMES[r.status]}`));
      this.hooks.markLabel(row.value, r.status, old);
    }
    const done = counts.accepted + counts.needs_correction + counts.rejected;
    this.els.summary.textContent = `${done} of ${this.rows.length} masks decided: ${counts.accepted} accepted, ${counts.needs_correction} need correction, ${counts.rejected} rejected.` +
      (stale ? ` ${stale} out of date (made on a different labels file).` : "");
  }

  private renderCurrent() {
    const row = this.row();
    const r = this.reviews.get(this.current)!;
    if (!row) return;
    this.els.details.textContent = `Source label “${row.label}” (value ${row.value}) · ${row.voxels.toLocaleString()} voxels · concept${row.concepts.length === 1 ? "" : "s"}: ${row.concepts.join(", ") || "none mapped"}`;
    const old = isStale(r, this.labelsSha256);
    this.els.stale.hidden = !old;
    this.els.stale.textContent = old ? `The saved decision (${MASK_STATUS_NAMES[r.status]}${r.reviewer ? ` by ${r.reviewer}` : ""}) was made on a different labels file, so it no longer counts. Any change starts a new review; issues and notes are kept.` : "";
    this.els.status.value = old ? "unreviewed" : r.status;
    for (const [k, cb] of this.els.issues) cb.checked = r.issues.includes(k);
    this.els.notes.value = r.notes ?? "";
    this.els.reviewer.textContent = !old && r.reviewer ? `${MASK_STATUS_NAMES[r.status]} by ${r.reviewer}, ${r.reviewed?.slice(0, 10)}` : "";
    this.updateRange();
  }

  private updateRange() {
    const rng = this.viewer.labelSliceRange(this.current);
    const plane = this.viewer.getActive();
    this.els.range.textContent = rng
      ? `${plane[0].toUpperCase() + plane.slice(1)}: slices ${rng[0] + 1}–${rng[1] + 1} of ${this.viewer.sliceCount()} (now ${this.viewer.sliceIndex() + 1})`
      : "This mask is empty on this scan.";
  }

  private setDirty(d: boolean, msg?: string) {
    this.dirty = d;
    this.els.msg.textContent = msg ?? (d ? "Unsaved changes" : "");
    this.els.save.disabled = !d;
  }

  private url() { return `./__dev/mask-reviews/${this.caseId}`; }

  private async load() {
    const res = await fetch(this.url(), { cache: "no-store" });
    if (res.status === 404) { this.setDirty(false, "No reviews saved for this case yet."); return; }
    if (!res.ok) { this.setDirty(false, `Could not load reviews (${res.status}).`); return; }
    const file = (await res.json()) as MaskReviewFile;
    let unknown = 0;
    for (const r of file.reviews) {
      if (this.reviews.has(r.label_value)) this.reviews.set(r.label_value, r); else unknown++;
    }
    this.renderOptions();
    this.renderCurrent();
    this.setDirty(false, `Loaded ${file.reviews.length - unknown} review${file.reviews.length - unknown === 1 ? "" : "s"}.` +
      (unknown ? ` ${unknown} for labels not in this export were ignored.` : ""));
  }

  private async save() {
    const file: MaskReviewFile = {
      case: this.caseId,
      note: "Segmentation mask reviews (spec 5.3 level 2, 8.3). One decision per label value, tied to the labels file checksum. Written by the CT page's mask review panel.",
      reviews: [...this.reviews.values()],
    };
    this.els.save.disabled = true;
    this.els.msg.textContent = "Saving…";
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
