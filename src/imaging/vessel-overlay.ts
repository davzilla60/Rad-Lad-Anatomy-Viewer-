// Names small arteries on the CT slices they cross (heart cases). The paths are centre lines in patient space (LPS
// mm) from data/imaging/vessels/<case>.json. On each slice the part of a path inside that slice is drawn as a thin
// hollow outline around the artery, with a line to its name set to the side, so nothing covers calcium in the wall.
import type { CtViewer, Plane } from "./ct-viewer";

export type Point3 = [number, number, number];
export interface Vessel {
  id: string; name: string; short: string; kind: "artery" | "not-coronary"; concept: string | null;
  confidence: "clear" | "probable"; review_status: "unreviewed" | "reviewed"; colour: number[]; note?: string; points: Point3[];
}
export interface VesselDoc { case: string; note?: string; calcium_cutoff?: boolean; vessels: Vessel[] }

const FILES = import.meta.glob<{ default: VesselDoc }>("../../data/imaging/vessels/*.json");
export async function loadVessels(caseId: string): Promise<VesselDoc | null> {
  const load = FILES[`../../data/imaging/vessels/${caseId}.json`];
  return load ? (await load()).default : null;
}

const HALF_THICKNESS = 1.2; // mm either side of the slice: coronary arteries are about 2 to 4 mm wide
const RADIUS = 2.7; // mm, the outline's distance from the centre line

/** Splits a path into the runs lying within the slice, given each point's distance from it. Exported for tests. */
export function runsInSlice(distances: number[], half = HALF_THICKNESS): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;
  distances.forEach((d, i) => {
    const inside = Math.abs(d) <= half;
    if (inside && start < 0) start = i;
    if (!inside && start >= 0) { runs.push([start, i - 1]); start = -1; }
  });
  if (start >= 0) runs.push([start, distances.length - 1]);
  return runs;
}

/** Where a branch leaves its parent the two paths overlap; its outline starts once it is `gap` mm clear of the earlier ones. */
export function trimStart(path: Point3[], earlier: Point3[][], gap = 2.8): Point3[] {
  const clear = (q: Point3) => earlier.every((e) => e.every((r) => Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]) > gap));
  const i = path.findIndex(clear);
  return i < 0 ? path : path.slice(i);
}

const NS = "http://www.w3.org/2000/svg";
const svg = (tag: string, attrs: Record<string, string | number>, text?: string) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text) e.textContent = text;
  return e;
};

export class VesselOverlay {
  private layers = new Map<Plane, SVGElement>();
  private hidden = new Set<string>();
  private visible = true;
  private pending = 0;
  /** Centre of all the paths: names are set away from it, so they land outside the heart's middle. */
  private centre: Point3;

  private vessels: Vessel[];

  constructor(private viewer: CtViewer, vessels: Vessel[], planes: Plane[]) {
    this.vessels = vessels.map((v, i) => ({ ...v, points: trimStart(v.points, vessels.slice(0, i).map((e) => e.points)) }));
    for (const p of planes) {
      const layer = svg("svg", { class: "vessel-layer", "aria-hidden": "true" }) as SVGElement;
      document.getElementById(`vp-${p}`)!.after(layer);
      this.layers.set(p, layer);
    }
    const all = vessels.filter((v) => v.kind === "artery").flatMap((v) => v.points);
    this.centre = [0, 1, 2].map((i) => all.reduce((s, q) => s + q[i], 0) / all.length) as Point3;
    viewer.onChange(() => this.schedule());
    new ResizeObserver(() => this.schedule()).observe(document.getElementById("panes")!);
    this.draw();
  }
  setVisible(on: boolean) { this.visible = on; this.draw(); }
  setVesselVisible(id: string, on: boolean) { if (on) this.hidden.delete(id); else this.hidden.add(id); this.draw(); }

  private schedule() {
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => { this.pending = 0; this.draw(); });
  }

  private draw() { for (const [p, layer] of this.layers) this.drawPlane(p, layer); }

  private drawPlane(p: Plane, layer: SVGElement) {
    layer.replaceChildren();
    const w = layer.clientWidth, height = layer.clientHeight;
    if (!this.visible || !w || !height) return;
    const { distance, toCanvas, pxPerMm } = this.viewer.projection(p);
    const middle = toCanvas(this.centre);
    const boxes: { x: number; y: number; w: number; h: number }[] = [];
    const width = Math.max(10, 2 * RADIUS * pxPerMm);
    let n = 0;
    for (const v of this.vessels) {
      if (this.hidden.has(v.id)) continue;
      const colour = `rgb(${v.colour.join(",")})`;
      let labelled: [number, number] | null = null;
      const runs = runsInSlice(v.points.map(distance)).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
      for (const [a, b] of runs) {
        const pts = v.points.slice(a, b + 1).map(toCanvas);
        const mid = pts[Math.floor(pts.length / 2)];
        if (mid[0] < 0 || mid[1] < 0 || mid[0] > w || mid[1] > height) continue;
        // Hollow outline: a wide stroke with its inside masked out.
        const d = `M${pts.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join("L")}${pts.length === 1 ? "l0.01 0" : ""}`;
        const id = `vm-${p}-${n++}`;
        const mask = svg("mask", { id, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: w, height });
        const cap = { d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" };
        mask.append(svg("rect", { x: 0, y: 0, width: w, height, fill: "#fff" }), svg("path", { ...cap, stroke: "#000", "stroke-width": width }));
        layer.append(mask, svg("path", { ...cap, stroke: colour, "stroke-width": width + 3, mask: `url(#${id})`, ...(v.kind === "artery" ? {} : { opacity: 0.8 }) }));
        // One name per artery, unless it crosses the slice again well away from the first place.
        if (labelled && Math.hypot(labelled[0] - mid[0], labelled[1] - mid[1]) < 120) continue;
        labelled ??= mid;
        const text = v.short + (v.confidence === "probable" ? " ?" : "");
        const tw = text.length * 8 + 12, th = 20;
        let dx = mid[0] - middle[0], dy = mid[1] - middle[1];
        const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
        const reach = width / 2 + 34;
        const box = { x: mid[0] + dx * reach + (dx >= 0 ? 0 : -tw), y: mid[1] + dy * reach - th / 2, w: tw, h: th };
        const clash = () => boxes.some((o) => box.x < o.x + o.w + 4 && o.x < box.x + box.w + 4 && box.y < o.y + o.h + 4 && o.y < box.y + box.h + 4);
        for (let k = 0; k < 12 && clash(); k++) box.y += (dy >= 0 ? 1 : -1) * 8;
        box.x = Math.max(4, Math.min(w - tw - 4, box.x)); box.y = Math.max(4, Math.min(height - th - 4, box.y));
        boxes.push(box);
        // Leader: from the outline's edge to the nearest side of the name.
        const ex = Math.max(box.x, Math.min(mid[0], box.x + tw)), ey = Math.max(box.y, Math.min(mid[1], box.y + th));
        const l = Math.hypot(ex - mid[0], ey - mid[1]) || 1;
        if (l > width / 2) layer.append(svg("line", { x1: mid[0] + ((ex - mid[0]) / l) * (width / 2 + 1), y1: mid[1] + ((ey - mid[1]) / l) * (width / 2 + 1), x2: ex, y2: ey, stroke: colour, "stroke-width": 1.5 }));
        layer.append(svg("rect", { x: box.x, y: box.y, width: tw, height: th, rx: 3, fill: "rgba(0,0,0,.72)" }),
          svg("text", { x: box.x + tw / 2, y: box.y + 14.5, fill: colour, "text-anchor": "middle" }, text));
      }
    }
  }
}
