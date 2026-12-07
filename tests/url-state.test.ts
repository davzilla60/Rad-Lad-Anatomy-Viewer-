import { describe, expect, it } from "vitest";
import { lockToRegion, parseUrlState, serializeUrlState } from "../src/core/url-state";

describe("deep-link URL state", () => {
  it("parses the spec's example routes", () => {
    expect(parseUrlState("?region=wrist&structure=scaphoid").state).toMatchObject({ page: "viewer", region: "wrist", structure: "scaphoid" });
    expect(parseUrlState("?system=cardiovascular").state.system).toBe("cardiovascular");
    expect(parseUrlState("?preset=circle_of_willis").state).toMatchObject({ page: "viewer", preset: "circle-of-willis" });
  });

  it("defaults to the hub with no parameters", () => {
    expect(parseUrlState("").state).toEqual({ page: "hub", mode: "explore" });
  });

  it("drops invalid values with warnings instead of failing", () => {
    const { state, warnings } = parseUrlState("?region=<script>&side=middle&view=diagonal&clip=axial:7&slice=-1&mode=quiz");
    expect(state.region).toBeUndefined();
    expect(state.side).toBeUndefined();
    expect(state.view).toBeUndefined();
    expect(state.clip).toBeUndefined();
    expect(state.slice).toBeUndefined();
    expect(state.mode).toBe("explore");
    expect(warnings.length).toBe(6);
  });

  it("parses clipping including flip and oblique tilt", () => {
    expect(parseUrlState("?region=wrist&clip=oblique:0.3:flip:tilt=200").state.clip).toEqual({ plane: "oblique", position: 0.3, flip: true, tilt: 80 });
  });

  it("round-trips the full parameter set", () => {
    const q = "?region=wrist&structure=scaphoid-bone&side=right&view=posterior&mode=dissection&preset=carpal-tunnel&labels=1&isolate=1&clip=axial%3A0.215%3Aflip&modality=ct&dataset=ts-ct-1&plane=coronal&sequence=T1_FS&slice=42";
    const s = parseUrlState(q).state;
    expect(parseUrlState(serializeUrlState(s)).state).toEqual(s);
    expect(s).toMatchObject({ mode: "dissection", modality: "ct", plane: "coronal", sequence: "T1_FS", slice: 42 });
  });

  it("parses and keeps the embed lock", () => {
    expect(parseUrlState("?region=shoulder&lock=1").state).toMatchObject({ page: "viewer", region: "shoulder", lock: true });
    expect(parseUrlState("?region=shoulder&lock=0").state.lock).toBeUndefined();
    const s = parseUrlState("?region=shoulder&structure=humerus&lock=1").state;
    expect(serializeUrlState(s)).toContain("lock=1");
    expect(parseUrlState(serializeUrlState(s)).state).toEqual(s);
  });

  it("keeps navigation inside the locked region", () => {
    const hub = lockToRegion({ page: "hub", mode: "explore" }, "shoulder");
    expect(hub).toEqual({ page: "viewer", mode: "explore", region: "shoulder", lock: true });
    const other = lockToRegion({ page: "viewer", mode: "dissection", region: "wrist", structure: "scaphoid-bone", side: "left" }, "shoulder");
    expect(other).toEqual({ page: "viewer", mode: "dissection", region: "shoulder", side: "left", lock: true });
    const inside = lockToRegion({ page: "viewer", mode: "explore", region: "shoulder", structure: "humerus" }, "shoulder");
    expect(inside).toMatchObject({ region: "shoulder", structure: "humerus", lock: true });
    const search = lockToRegion({ page: "viewer", mode: "explore", structure: "scapula" }, "shoulder");
    expect(search).toMatchObject({ region: "shoulder", structure: "scapula", lock: true });
    expect(lockToRegion({ page: "credits", mode: "explore" }, "shoulder")).toEqual({ page: "credits", mode: "explore", lock: true });
  });
});
