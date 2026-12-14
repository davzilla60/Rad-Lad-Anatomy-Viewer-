import { describe, expect, it } from "vitest";
import { placeTags } from "../src/xray/tags";

describe("short X-ray tags", () => {
  it("keeps tooth numbers on the tooth", () => {
    expect(placeTags([{ x: 50, y: 60, w: 24, h: 19, centred: true }])[0]).toMatchObject({ x: 50, y: 60 });
  });
  it("keeps crowded measuring points readable: no tag covers another", () => {
    const out = placeTags([[100, 100], [112, 104], [106, 108], [120, 99]].map(([x, y]) => ({ x, y, w: 32, h: 19 })));
    out.forEach((a, i) => out.slice(i + 1).forEach((b) => {
      expect(Math.abs(a.x - b.x) * 2 >= a.w + b.w || Math.abs(a.y - b.y) * 2 >= a.h + b.h).toBe(true);
    }));
  });
});
