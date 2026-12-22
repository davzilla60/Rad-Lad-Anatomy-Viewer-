import { describe, expect, it } from "vitest";
import { buildCutMesh, cutOutline, windingAt } from "../src/viewer/cut-outline";

/** Closed square tube along y (x and z from -1 to 1), its faces pointing outwards. `skip` leaves out triangles. */
function box(skip: number[] = []) {
  const p = [-1,-1,-1, 1,-1,-1, 1,-1,1, -1,-1,1, -1,1,-1, 1,1,-1, 1,1,1, -1,1,1];
  const t = [[0,1,2],[0,2,3],[4,6,5],[4,7,6],[0,4,5],[0,5,1],[1,5,6],[1,6,2],[2,6,7],[2,7,3],[3,7,4],[3,4,0]];
  return { positions: p, index: t.filter((_, i) => !skip.includes(i)).flat() };
}
const up: [number, number, number] = [0, 1, 0];

describe("cut outline", () => {
  it("encloses the inside of a closed shape and nothing else", () => {
    const o = cutOutline(buildCutMesh([box()]), up, 0)!;
    expect(Math.abs(windingAt(o.segments, [0.3, 0, 0.2], up))).toBe(1);
    expect(windingAt(o.segments, [1.5, 0, 0], up)).toBe(0);
  });

  it("joins pieces that only share vertex positions, and reports the main one", () => {
    const a = box([8, 9]), b = { positions: box().positions, index: [2, 6, 7, 2, 7, 3] };
    const o = cutOutline(buildCutMesh([b, a]), up, 0)!;
    expect(o.part).toBe(1);
    expect(Math.abs(windingAt(o.segments, [0, 0, 0], up))).toBe(1);
  });

  it("bridges a small gap", () => {
    const o = cutOutline(buildCutMesh([box([8])]), up, 0.1)!;
    expect(Math.abs(windingAt(o.segments, [0, -0.1, 0], up))).toBe(1);
  });

  it("does not fill a thin sheet", () => {
    expect(cutOutline(buildCutMesh([{ positions: [-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], index: [0,1,2,0,2,3] }]), up, 0)).toBeNull();
  });

  it("gives nothing where the plane misses", () => {
    expect(cutOutline(buildCutMesh([box()]), up, 5)).toBeNull();
  });
});
