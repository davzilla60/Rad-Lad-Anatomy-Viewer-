import { readFileSync } from "node:fs";
import Ajv from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import {
  blankMaskReview, checkMaskReviewFile, isStale, serialiseMaskReviewFile, withMaskStatus,
  type MaskReview, type MaskReviewFile,
} from "../src/imaging/mask-review-format";

const T = "2026-12-06T10:00:00.000Z";
const SHA = "7f9832c74b24e8be3f767e699b1f6dc084c83eda4d77431c729ec6f1a34bbdaa";
const OTHER = "0".repeat(64);
const row = { value: 2, label: "humerus_right", side: "right" as const, concepts: ["humerus"] };
const blank = (): MaskReview => blankMaskReview(row, SHA, T);
const file = (reviews: MaskReview[]): MaskReviewFile => ({ case: "shoulder-ct-ts-s0197", reviews });

const ajv = new Ajv({ allErrors: true, strict: false });
const schema = ajv.compile(JSON.parse(readFileSync("data/schemas/imaging-mask-reviews.schema.json", "utf8")));

describe("mask review format (spec 5.4 step 3, 8.3)", () => {
  it("starts unreviewed and accepts a valid file in both checks", () => {
    const accepted = withMaskStatus(blankMaskReview({ ...row, value: 1, label: "humerus_left", side: "left" }, SHA, T), "accepted", "A Reviewer", T);
    const flagged = withMaskStatus({ ...blank(), issues: ["leaks_into_neighbour"] }, "needs_correction", "A Reviewer", T);
    const f = file([accepted, flagged, blankMaskReview({ ...row, value: 3, label: "scapula_left" }, SHA, T)]);
    expect(blank().status).toBe("unreviewed");
    expect(checkMaskReviewFile(f, "shoulder-ct-ts-s0197")).toEqual([]);
    expect(schema(f)).toBe(true);
  });

  it("enforces the reviewer rules", () => {
    expect(() => withMaskStatus(blank(), "accepted", " ", T)).toThrow(/name/);
    expect(() => withMaskStatus(blank(), "rejected", "A Reviewer", T)).toThrow(/issue or write a note/);
    expect(() => withMaskStatus({ ...blank(), issues: ["artefact"] }, "accepted", "A Reviewer", T)).toThrow(/Untick/);
    const noted = withMaskStatus({ ...blank(), notes: "Includes the clavicle on slices 40-44" }, "rejected", "A Reviewer", T);
    expect(noted).toMatchObject({ status: "rejected", reviewer: "A Reviewer", reviewed: T });
    const back = withMaskStatus(noted, "in_review", "A Reviewer", T);
    expect(back.reviewer).toBeUndefined();
    expect(back.reviewed).toBeUndefined();
  });

  it("rejects hand-edited files that break the rules", () => {
    const cases: [MaskReview, string][] = [
      [{ ...blank(), status: "accepted" }, "accepted needs reviewer"],
      [{ ...blank(), status: "rejected", reviewer: "X", reviewed: T }, "rejected needs an issue or a note"],
      [{ ...blank(), status: "accepted", reviewer: "X", reviewed: T, issues: ["artefact"] }, "accepted cannot list issues"],
      [{ ...blank(), reviewer: "X" }, "only for decisions"],
      [{ ...blank(), issues: ["looks odd" as never] }, "issues"],
      [{ ...blank(), labels_sha256: "abc" }, "labels_sha256"],
    ];
    for (const [r, msg] of cases) {
      expect(checkMaskReviewFile(file([r])).join("; ")).toContain(msg);
      expect(schema(file([r]))).toBe(false);
    }
    expect(checkMaskReviewFile(file([blank(), blank()])).join("; ")).toContain("duplicate 2");
  });

  it("marks reviews made on another labels file as out of date, and saves in label order", () => {
    expect(isStale(blank(), SHA)).toBe(false);
    expect(isStale({ ...blank(), labels_sha256: OTHER }, SHA)).toBe(true);
    const out = JSON.parse(serialiseMaskReviewFile(file([blank(), blankMaskReview({ ...row, value: 1 }, SHA, T)])));
    expect(out.reviews.map((r: MaskReview) => r.label_value)).toEqual([1, 2]);
  });
});
