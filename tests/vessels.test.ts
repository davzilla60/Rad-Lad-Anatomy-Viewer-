import { describe, expect, it } from "vitest";
import { runsInSlice, trimStart, type Point3 } from "../src/imaging/vessel-overlay";

describe("artery outlines on a slice", () => {
  it("finds each stretch of a path that lies in the slice", () => {
    expect(runsInSlice([3, 1, 0, -1, -3, -1, 2], 1.2)).toEqual([[1, 3], [5, 5]]);
    expect(runsInSlice([5, 5], 1.2)).toEqual([]);
    expect(runsInSlice([0, 0], 1.2)).toEqual([[0, 1]]);
  });
  it("starts a branch once it is clear of its parent", () => {
    const parent: Point3[] = [[0, 0, 0], [1, 0, 0]];
    expect(trimStart([[1, 0, 0], [4, 0, 0], [6, 0, 0]], [parent], 4)).toEqual([[6, 0, 0]]);
    expect(trimStart([[1, 0, 0]], [parent], 4)).toEqual([[1, 0, 0]]);
  });
});
