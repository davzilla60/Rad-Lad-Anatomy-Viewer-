import { describe, expect, it } from "vitest";
import type { AnnotationFile, ImagingAnnotation } from "../src/imaging/annotation-format";
import { blankMaskReview, type MaskReview, type MaskReviewFile } from "../src/imaging/mask-review-format";
import { acceptedMasks, approvedAnnotations, reviewedCase, reviewedFor } from "../src/imaging/reviewed";

const T = "2026-12-06T10:00:00.000Z";
const SHA = "a".repeat(64);
const ann = (id: string, over: Partial<ImagingAnnotation>): ImagingAnnotation => ({
  id, case: "c", series: "ct", concept: "humerus", side: "right", kind: "landmark", coordinate_space: "patient-lps-mm",
  plane: "axial", slice: 1, view: { normal: [0, 0, 1], up: [0, -1, 0] }, points: [[0, 0, 0]], voxels: [[0, 0, 0]],
  review_status: "draft", author: "", created: T, modified: T, ...over,
});
const approved = { review_status: "approved" as const, reviewer: "R", reviewed: T };
const annFile = (a: ImagingAnnotation[]): AnnotationFile => ({ case: "c", grid: { shape: [1, 1, 1], spacing_mm: [1, 1, 1] }, annotations: a });
const mask = (value: number, side: "left" | "right" | null, over: Partial<MaskReview>): MaskReview =>
  ({ ...blankMaskReview({ value, label: `l${value}`, side, concepts: ["humerus"] }, SHA, T), ...over });
const maskFile = (r: MaskReview[]): MaskReviewFile => ({ case: "c", reviews: r });

describe("what learners may see (spec 5.3, 8.3)", () => {
  it("keeps only approved annotations that carry a reviewer", () => {
    const f = annFile([
      ann("a-000001", approved),
      ann("a-000002", { review_status: "in_review" }),
      ann("a-000003", { review_status: "rejected", reviewer: "R", reviewed: T }),
      ann("a-000004", { review_status: "approved" }), // hand-edited, no reviewer
    ]);
    expect(approvedAnnotations(f).map((a) => a.id)).toEqual(["a-000001"]);
    expect(approvedAnnotations(null)).toEqual([]);
  });

  it("keeps only masks accepted on the current labels file", () => {
    const f = maskFile([
      mask(1, "left", { status: "accepted", reviewer: "R", reviewed: T }),
      mask(2, "right", { status: "accepted", reviewer: "R", reviewed: T, labels_sha256: "b".repeat(64) }), // out of date
      mask(3, null, { status: "needs_correction", reviewer: "R", reviewed: T, issues: ["artefact"] }),
      mask(4, null, {}),
    ]);
    expect(acceptedMasks(f, SHA).map((m) => m.label_value)).toEqual([1]);
    expect(acceptedMasks(f, "")).toEqual([]); // no checksum known: nothing counts
  });

  it("picks a structure's items, same side first", () => {
    const rc = reviewedCase(
      annFile([ann("a-left01", { ...approved, side: "left" }), ann("a-right1", { ...approved, side: "right" }), ann("a-other1", { ...approved, concept: "scapula" })]),
      maskFile([mask(1, "left", { status: "accepted", reviewer: "R", reviewed: T }), mask(2, "right", { status: "accepted", reviewer: "R", reviewed: T })]),
      SHA);
    const r = reviewedFor(rc, "humerus", "right");
    expect(r.annotations.map((a) => a.id)).toEqual(["a-right1", "a-left01"]);
    expect(r.masks.map((m) => m.label_value)).toEqual([2, 1]);
    expect(reviewedFor(rc, "clavicle").annotations).toEqual([]);
  });
});
