import { readFileSync } from "node:fs";
import Ajv from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import {
  checkAnnotationFile, newAnnotationId, planeForNormal, withReviewStatus,
  type AnnotationFile, type ImagingAnnotation,
} from "../src/imaging/annotation-format";

const T = "2026-12-06T10:00:00.000Z";
const landmark = (over: Partial<ImagingAnnotation> = {}): ImagingAnnotation => ({
  id: "a-abc123def4", case: "shoulder-ct-ts-s0197", series: "ct", concept: "humerus", side: "right",
  kind: "landmark", coordinate_space: "patient-lps-mm", plane: "axial", slice: 24,
  view: { normal: [0, 0, 1], up: [0, -1, 0] }, points: [[-122.94, -100.35, 119.83]], voxels: [[219.56, 48.58, 236]],
  review_status: "draft", author: "", created: T, modified: T, ...over,
});
const file = (anns: ImagingAnnotation[]): AnnotationFile => ({
  case: "shoulder-ct-ts-s0197", grid: { shape: [261, 162, 261], spacing_mm: [1.5, 1.5, 1.5] }, annotations: anns,
});

const ajv = new Ajv({ allErrors: true, strict: false });
const schema = ajv.compile(JSON.parse(readFileSync("data/schemas/imaging-annotations.schema.json", "utf8")));

describe("imaging annotation format (spec 5.4)", () => {
  it("accepts a valid file, in both the runtime check and the JSON schema", () => {
    const outline = landmark({
      id: "a-outline0001", kind: "outline", plane: "sagittal", closed: true,
      points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], voxels: [[1, 1, 1], [2, 1, 1], [2, 2, 1]],
    });
    const f = file([landmark(), outline]);
    expect(checkAnnotationFile(f, "shoulder-ct-ts-s0197")).toEqual([]);
    expect(schema(f)).toBe(true);
  });

  it("rejects bad geometry, ids, cases and screen-space coordinates", () => {
    const bad = file([
      landmark({ points: [[1, 2, 3], [4, 5, 6]], voxels: [[1, 1, 1], [2, 2, 2]] }), // a landmark is one point
      landmark({ id: "a-abc123def4" }), // duplicate id
      landmark({ id: "a-other00001", case: "another-case" }),
      landmark({ id: "a-other00002", coordinate_space: "screen-px" as never }),
      landmark({ id: "a-other00003", voxels: [] }),
    ]);
    const errs = checkAnnotationFile(bad, "shoulder-ct-ts-s0197");
    expect(errs.some((e) => e.includes("a landmark needs 1"))).toBe(true);
    expect(errs.some((e) => e.includes("duplicate"))).toBe(true);
    expect(errs.some((e) => e.includes("must equal the file's case"))).toBe(true);
    expect(errs.some((e) => e.includes("coordinate_space"))).toBe(true);
    expect(errs.some((e) => e.includes("voxels"))).toBe(true);
    expect(checkAnnotationFile(file([]), "a-different-case")).toContain("case: expected a-different-case");
  });

  it("requires a named reviewer and date for approved or rejected annotations", () => {
    expect(() => withReviewStatus(landmark(), "approved", "  ", T)).toThrow(/name/);
    const ok = withReviewStatus(landmark(), "approved", "A Reviewer", T);
    expect(ok).toMatchObject({ review_status: "approved", reviewer: "A Reviewer", reviewed: T });
    const back = withReviewStatus(ok, "in_review", "A Reviewer", T);
    expect(back.reviewer).toBeUndefined();
    expect(back.reviewed).toBeUndefined();
    const sneaky = landmark({ review_status: "approved" }); // approved without reviewer
    expect(checkAnnotationFile(file([sneaky]))).toContain("annotations[0]: approved needs reviewer and reviewed date");
    expect(schema(file([sneaky]))).toBe(false);
  });

  it("names planes from patient-space normals and makes valid ids", () => {
    expect(planeForNormal([0, 0, -1])).toBe("axial");
    expect(planeForNormal([0, 1, 0])).toBe("coronal");
    expect(planeForNormal([-1, 0, 0])).toBe("sagittal");
    expect(newAnnotationId()).toMatch(/^a-[a-z0-9]{10}$/);
  });
});
