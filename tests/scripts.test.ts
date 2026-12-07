import { execFileSync, spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { classify, slug } from "../scripts/data/generate-region-records.mjs";
import { isAllowedOrigin } from "../src/core/embed";

const run = (script: string, args: string[] = []) => spawnSync("node", [script, ...args], { encoding: "utf8" });

describe("pipeline and release controls", () => {
  it("data validation passes", () => {
    expect(() => execFileSync("node", ["scripts/validate.mjs"], { encoding: "utf8" })).not.toThrow();
  });

  it("release gate blocks unapproved assets (strict mode exits non-zero)", () => {
    const r = run("scripts/release-gate.mjs");
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/rl-model-wrist-hand-right: verification status 'Under review'/);
    expect(run("scripts/release-gate.mjs", ["--preview"]).status).toBe(0);
  });

  it("slugs and classifies source objects deterministically", () => {
    expect(slug("(Communicating branch of median nerve with ulnar nerve)")).toBe("communicating-branch-of-median-nerve-with-ulnar-nerve");
    const node = (name: string, cols: string[], tissues: string[]) => ({ source_object: name, source_collections: cols, tissues });
    expect(classify(node("Scaphoid bone.r", ["1: Skeletal system"], ["Bone"]))).toEqual({ kind: "bone", system: "skeletal" });
    expect(classify(node("Flexor retinaculum of wrist.r", ["4: Muscular system"], ["Ligament"]))).toEqual({ kind: "retinaculum", system: "fascial" });
    expect(classify(node("Cephalic vein.r", ["5: Cardiovascular system"], ["Vein"]))).toEqual({ kind: "vein", system: "cardiovascular-venous" });
    expect(classify(node("Superior lobe of right lung", ["8: Visceral systems", "Lungs", "Respiratory system"], ["Other"]))).toEqual({ kind: "organ", system: "respiratory" });
  });

  it("only exchanges embed messages with allowed origins", () => {
    expect(isAllowedOrigin("https://evil.example", ["https://www.rad-lad.com"])).toBe(false);
    expect(isAllowedOrigin("https://www.rad-lad.com", ["https://www.rad-lad.com"])).toBe(true);
    expect(isAllowedOrigin("https://www.rad-lad.com", [])).toBe(false);
  });
});
