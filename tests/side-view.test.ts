import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Preset } from "../src/core/types";
import { mirrorClip, mirrorView, otherSideId, presetForSide } from "../src/viewer/side-view";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));

describe("guided views on the left side", () => {
  it("swaps side views and leaves the others", () => {
    expect(["right", "left", "anterior", "superior"].map((v) => mirrorView(v as never))).toEqual(["left", "right", "anterior", "superior"]);
  });

  it("moves only front-to-back cuts to the other limb", () => {
    expect(mirrorClip({ plane: "sagittal", position: 0.2, flip: true })).toEqual({ plane: "sagittal", position: 0.8, flip: false });
    const axial = { plane: "axial" as const, position: 0.2, flip: true };
    expect(mirrorClip(axial)).toBe(axial);
  });

  it("swaps a structure whose side is in its name only when the shown side lacks it", () => {
    expect(otherSideId("superior-lobe-of-right-lung")).toBe("superior-lobe-of-left-lung");
    expect(otherSideId("humerus")).toBe("humerus");
    const p = { id: "x", name: "x", region: "shoulder", isolate: ["humerus", "right-subclavian-artery"], view: "right", review_status: "draft" } as Preset;
    const left = new Set(["humerus", "left-subclavian-artery"]);
    expect(presetForSide(p, "left", (id) => left.has(id))).toMatchObject({ isolate: ["humerus", "left-subclavian-artery"], view: "left" });
    expect(presetForSide(p, "right", () => true)).toBe(p);
  });

  it("changes the side in a label's text along with its structure", () => {
    const at = { point: [0, 0, 0], review_status: "draft" };
    const p = { id: "x", name: "x", region: "shoulder", landmarks: [{ name: "Right subclavian artery", structure: "right-subclavian-artery", ...at }, { name: "Right-hand rule", structure: "humerus", ...at }] } as unknown as Preset;
    const left = new Set(["humerus", "left-subclavian-artery"]);
    expect(presetForSide(p, "left", (id) => left.has(id)).landmarks!.map((m) => m.name)).toEqual(["Left subclavian artery", "Right-hand rule"]);
  });

  it("every guided view of a one-side-at-a-time region has its structures on both sides", () => {
    const presets: Preset[] = read("data/presets/presets.json").presets;
    const regions = read("data/regions/regions.json").regions as { id: string; viewer?: { asset: string; sides: string[]; both_sides?: boolean } }[];
    const instances = read("data/anatomy/instances.json").instances as { asset: string; concept: string; laterality: string }[];
    const missing: string[] = [];
    for (const r of regions) {
      if (!r.viewer || r.viewer.both_sides || r.viewer.sides.length < 2) continue;
      for (const side of ["right", "left"] as const) {
        const has = new Set(instances.filter((i) => i.asset === r.viewer!.asset && (i.laterality === side || i.laterality === "unsided")).map((i) => i.concept));
        for (const p of presets.filter((x) => x.region === r.id)) {
          for (const id of presetForSide(p, side, (c) => has.has(c)).isolate ?? []) if (!has.has(id)) missing.push(`${p.id} ${side}: ${id}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
