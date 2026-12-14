import { BoxGeometry } from "three";
import { describe, expect, it } from "vitest";
import { signedVolume, turnOutwards } from "../src/viewer/winding";

describe("mesh winding", () => {
  it("leaves a normal mesh alone and turns a mirrored one outwards", () => {
    const g = new BoxGeometry(1, 2, 3);
    expect(signedVolume(g)).toBeCloseTo(6);
    expect(turnOutwards([g])).toBe(false);
    const m = g.clone();
    const p = m.getAttribute("position"), n = m.getAttribute("normal");
    for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); n.setXYZ(i, n.getX(i), -n.getY(i), -n.getZ(i)); } // as the export leaves it
    expect(signedVolume(m)).toBeCloseTo(-6);
    expect(turnOutwards([m])).toBe(true);
    expect(signedVolume(m)).toBeCloseTo(6);
  });
});
