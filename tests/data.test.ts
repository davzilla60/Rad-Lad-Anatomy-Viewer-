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
    const scaphoids = instances.filter((i) => i.concept === "scaphoid-bone");
    expect(new Set(scaphoids.map((i) => i.laterality))).toEqual(new Set(["left", "right"]));
    for (const inst of scaphoids)
      expect(inst).toMatchObject({ node: `Scaphoid bone.${inst.laterality === "left" ? "l" : "r"}`, reference_body: "za-adult" });
    expect(concepts.every((c) => !/\.(l|r)$/.test(c.name))).toBe(true);
  });

  it("includes all 8 carpal bones, radius, ulna, 5 metacarpals and 14 phalanges", () => {
    const bones = concepts.filter((c) => c.kind === "bone").map((c) => c.id);
    for (const b of ["scaphoid", "lunate", "triquetrum", "pisiform", "trapezium", "trapezoid", "capitate", "hamate"]) expect(bones).toContain(`${b}-bone`);
    expect(bones).toContain("radius");
    expect(bones).toContain("ulna");
    expect(bones.filter((b) => b.includes("metacarpal")).length).toBe(5);
    expect(bones.filter((b) => b.includes("phalanx") && b.endsWith("-of-hand")).length).toBe(14);
  });

  it("includes the 7 tarsal bones, tibia, fibula, 5 metatarsals and 14 foot phalanges", () => {
    const bones = concepts.filter((c) => c.kind === "bone").map((c) => c.id);
    for (const b of ["talus", "calcaneus", "navicular-bone", "cuboid-bone", "medial-cuneiform-bone", "intermediate-cuneiform-bone", "lateral-cuneiform-bone", "tibia", "fibula"]) expect(bones).toContain(b);
    expect(bones.filter((b) => b.includes("metatarsal-bone")).length).toBe(5);
    expect(bones.filter((b) => b.includes("phalanx") && b.endsWith("-of-foot")).length).toBe(14);
  });

  it("searches names, Latin terms and aliases", () => {
    expect(store.search("scaph")[0].id).toBe("scaphoid-bone");
    expect(store.search("os scaphoideum")[0].id).toBe("scaphoid-bone");
    expect(store.search("median nerve")[0].id).toBe("median-nerve");
  });

  it("excludes licence-restricted structures from derived assets", () => {
    // Same rule as the extraction configs: the vestibulocochlear nerve (a cranial nerve) is allowed, the inner ear is not.
    const restricted = /inner ear|cochlea\b|labyrinth|semicircular|^vestibul(e|ar)|kidney|renal|^white matter of telencephalon/i;
    // Z-Anatomy's kidney may be the non-commercial one, so any kidney or renal structure must come from BodyParts3D 4.0.
    const fromZAnatomy = (i: { concept: string }) => concepts.find((c) => c.id === i.concept)!.source_ids.some((s) => s.source === "z-anatomy");
    expect(instances.filter((i) => restricted.test(i.node) && fromZAnatomy(i))).toEqual([]);
    expect(instances.filter((i) => i.concept === "kidney").length).toBe(2);
  });
});

describe("regions under review (preview_status)", () => {
  const shoulder = regions.find((r) => r.id === "shoulder")!;
  it("opens the shoulder in preview builds only", async () => {
    const { effectiveRegion } = await import("../src/core/data-store");
    expect(effectiveRegion(shoulder, "preview").status).toBe("available");
    expect(effectiveRegion(shoulder, "release").status).toBe("planned");
    const wrist = regions.find((r) => r.id === "wrist")!;
    expect(effectiveRegion(wrist, "release").status).toBe("available");
  });

  it("every label-map concept marked in the model resolves to an instance in a region model", () => {
    const reg = load<{ datasets: { label_map?: { labels: { targets: { concept: string; concept_in_model: boolean }[] }[] } }[] }>("imaging/datasets.json");
    const regionAssets = new Set(regions.flatMap((r) => (r.viewer ? [r.viewer.asset] : [])));
    const modelConcepts = new Set(instances.filter((i) => regionAssets.has(i.asset)).map((i) => i.concept));
    const missing = reg.datasets.flatMap((d) => (d.label_map?.labels ?? []).flatMap((l) => l.targets))
      .filter((t) => t.concept_in_model && !modelConcepts.has(t.concept)).map((t) => t.concept);
    expect(missing).toEqual([]);
  });
});
