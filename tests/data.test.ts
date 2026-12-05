import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DataStore } from "../src/core/data-store";
import type { Concept, Instance, Preset, Region } from "../src/core/types";

const load = <T>(p: string): T => JSON.parse(readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
const concepts = load<{ concepts: Concept[] }>("anatomy/concepts.json").concepts;
const instances = load<{ instances: Instance[] }>("anatomy/instances.json").instances;
const regions = load<{ regions: Region[] }>("regions/regions.json").regions;
const presets = load<{ presets: Preset[] }>("presets/presets.json").presets;
const store = DataStore.fromObjects({ concepts, instances, regions, presets });

describe("central data model", () => {
  it("resolves stable IDs and aliases", () => {
    expect(store.resolveConcept("scaphoid-bone")?.name).toBe("Scaphoid bone");
    expect(store.resolveConcept("scaphoid")?.id).toBe("scaphoid-bone");
    expect(store.resolveConcept("not-a-structure")).toBeUndefined();
  });

  it("keeps laterality on instances, not concepts", () => {
    const inst = instances.find((i) => i.concept === "scaphoid-bone")!;
    expect(inst).toMatchObject({ laterality: "right", node: "Scaphoid bone.r", reference_body: "za-adult" });
    expect(concepts.every((c) => !/\.(l|r)$/.test(c.name))).toBe(true);
  });

  it("includes all 8 carpal bones, radius, ulna, 5 metacarpals and 14 phalanges", () => {
    const bones = concepts.filter((c) => c.kind === "bone").map((c) => c.id);
    for (const b of ["scaphoid", "lunate", "triquetrum", "pisiform", "trapezium", "trapezoid", "capitate", "hamate"]) expect(bones).toContain(`${b}-bone`);
    expect(bones).toContain("radius");
    expect(bones).toContain("ulna");
    expect(bones.filter((b) => b.includes("metacarpal")).length).toBe(5);
    expect(bones.filter((b) => b.includes("phalanx")).length).toBe(14);
  });

  it("searches names, Latin terms and aliases", () => {
    expect(store.search("scaph")[0].id).toBe("scaphoid-bone");
    expect(store.search("os scaphoideum")[0].id).toBe("scaphoid-bone");
    expect(store.search("median nerve")[0].id).toBe("median-nerve");
  });

  it("excludes licence-restricted structures from derived assets", () => {
    const restricted = /inner ear|cochlea|labyrinth|semicircular|vestibul|kidney|renal/i;
    expect(instances.filter((i) => restricted.test(i.node))).toEqual([]);
  });
});
