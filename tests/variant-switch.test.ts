import { describe, expect, it } from "vitest";
import regions from "../data/regions/regions.json";
import { regionText, variantFamily, variantsOf, type VariantRegion } from "../src/ui/variant-switch";

const R = regions.regions as VariantRegion[];

describe("versions of a region (male / female)", () => {
  it("finds both pelvis versions from either one, in data order", () => {
    for (const id of ["pelvis", "pelvis-female"]) expect(variantsOf(R, id).map((r) => r.id)).toEqual(["pelvis", "pelvis-female"]);
  });
  it("gives a region without versions no switch, but keeps it as its own family", () => {
    expect(variantsOf(R, "wrist")).toEqual([]);
    expect(variantFamily(R, "wrist")).toEqual(["wrist"]);
    expect(variantFamily(R, "pelvis-female")).toContain("pelvis");
  });
  it("names versions in running text", () => {
    expect(regionText(R, "pelvis-female")).toBe("female pelvis");
    expect(regionText(R, "lumbar-spine")).toBe("lumbar spine");
  });
  it("points every version at a region that stands for them all", () => {
    for (const r of R) if (r.variant) expect(R.some((x) => x.id === r.variant!.of && x.variant?.of === x.id)).toBe(true);
  });
});
