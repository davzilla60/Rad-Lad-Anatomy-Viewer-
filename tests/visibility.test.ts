import { describe, expect, it } from "vitest";
import { VisibilityState } from "../src/dissection/visibility";

const items = [
  { id: "skin", depth: 0, systems: ["integumentary"] },
  { id: "fascia", depth: 1, systems: ["fascial"] },
  { id: "muscle", depth: 3, systems: ["muscular"] },
  { id: "bone-a", depth: 6, systems: ["skeletal"] },
  { id: "bone-b", depth: 6, systems: ["skeletal"] },
];
const visible = (v: VisibilityState) => v.visibleItems().map((i) => i.id);

describe("visibility / virtual dissection", () => {
  it("removes layers from superficial to deep and never removes the last layer", () => {
    const v = new VisibilityState(items);
    expect(v.removeOuterLayer()).toBe(0);
    expect(v.removeOuterLayer()).toBe(1);
    expect(v.removeOuterLayer()).toBe(3);
    expect(visible(v)).toEqual(["bone-a", "bone-b"]);
    expect(v.removeOuterLayer()).toBeNull();
  });

  it("restores the most recently removed layer first", () => {
    const v = new VisibilityState(items);
    v.removeOuterLayer(); v.removeOuterLayer();
    expect(v.restoreLayer()).toBe(1);
    expect(visible(v)).toEqual(["fascia", "muscle", "bone-a", "bone-b"]);
  });

  it("supports undo/redo across hide, isolate and system toggles", () => {
    const v = new VisibilityState(items);
    v.hide(["muscle"]);
    v.isolate(["bone-a"]);
    v.setSystem("skeletal", false);
    expect(visible(v)).toEqual([]);
    v.undo();
    expect(visible(v)).toEqual(["bone-a"]);
    v.undo();
    expect(visible(v)).toEqual(["skin", "fascia", "bone-a", "bone-b"]);
    v.redo();
    expect(visible(v)).toEqual(["bone-a"]);
    expect(v.canRedo()).toBe(true);
    v.reset();
    expect(visible(v).length).toBe(5);
    expect(v.canRedo()).toBe(false);
  });

  it("does not record no-op steps", () => {
    const v = new VisibilityState(items);
    v.show(["skin"]);
    expect(v.canUndo()).toBe(false);
  });
});
