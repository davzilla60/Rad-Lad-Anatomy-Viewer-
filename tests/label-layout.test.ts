import { describe, expect, it } from "vitest";
import { placeLabels } from "../src/ui/label-layout";

const bounds = { left: 0, top: 0, right: 600, bottom: 500 };
const size = { w: 130, h: 20 };

describe("label layout", () => {
  it("keeps a lone 3D label on its point and a lone scan label beside it", () => {
    expect(placeLabels([{ x: 300, y: 200, ...size }], bounds, { centred: true })[0]).toMatchObject({ x: 235, y: 190, line: null });
    const p = placeLabels([{ x: 300, y: 200, ...size }], bounds)[0]!;
    expect(p.x).toBeGreaterThan(300);
    expect(p.line).toBeNull();
  });

  it("separates labels whose points nearly coincide, with lines back to the points", () => {
    const items = Array.from({ length: 8 }, (_, i) => ({ x: 300 + i * 2, y: 250 + i, ...size }));
    const out = placeLabels(items, bounds, { centred: true });
    expect(out.every(Boolean)).toBe(true);
    for (let i = 0; i < 8; i++) for (let j = 0; j < i; j++) {
      const a = out[i]!, b = out[j]!;
      expect(a.x + size.w <= b.x || b.x + size.w <= a.x || a.y + size.h <= b.y || b.y + size.h <= a.y).toBe(true);
    }
    out.forEach((p, i) => { if (p!.line) expect([p!.line.x1, p!.line.y1]).toEqual([items[i].x, items[i].y]); });
    expect(out.some((p) => p!.line)).toBe(true);
  });

  it("stays inside the view and hides a label that cannot fit", () => {
    const p = placeLabels([{ x: 595, y: 495, ...size }], bounds)[0]!;
    expect(p.x + size.w).toBeLessThanOrEqual(600);
    expect(p.y + size.h).toBeLessThanOrEqual(500);
    expect(placeLabels([{ x: 10, y: 10, ...size }], { left: 0, top: 0, right: 50, bottom: 50 })).toEqual([null]);
  });
});
