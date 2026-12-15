// Places name labels next to the points they name, without overlaps. Shared by the 3D and the CT/MRI viewers.
// Pure geometry in screen pixels: no DOM and no anatomy.

export interface LabelItem { x: number; y: number; w: number; h: number; previous?: number }
export interface LabelBounds { left: number; top: number; right: number; bottom: number }
/** Top-left corner of the label. `slot` is the position tried; pass it back as `previous` to keep a label steady. */
export interface PlacedLabel { x: number; y: number; slot: number; line: { x1: number; y1: number; x2: number; y2: number } | null }
export interface LayoutOptions {
  centred?: boolean; // a label may sit on its own point (3D); otherwise the point is always left clear (CT/MRI)
  gap?: number;      // clear space between labels
  lineFrom?: number; // a label closer to its point than this needs no line
  clear?: number;    // radius kept free around every point, when possible
}

interface Rect { l: number; t: number; r: number; b: number }
type Seg = { x1: number; y1: number; x2: number; y2: number };

// Right and left first (easiest to read), then the diagonals, then above and below.
const ANGLES = [0, 180, 20, 160, -20, 200, 40, 140, -40, 220, 60, 120, -60, 240, 90, -90].map((d) => (d * Math.PI) / 180);
const RADII = [10, 18, 28, 40, 55, 72, 92, 115, 140, 170, 205, 245];

const overlap = (a: Rect, b: Rect, gap: number) => a.l < b.r + gap && a.r > b.l - gap && a.t < b.b + gap && a.b > b.t - gap;

export function segmentsCross(a: Seg, b: Seg): boolean {
  const side = (s: Seg, x: number, y: number) => Math.sign((s.x2 - s.x1) * (y - s.y1) - (s.y2 - s.y1) * (x - s.x1));
  return side(a, b.x1, b.y1) * side(a, b.x2, b.y2) < 0 && side(b, a.x1, a.y1) * side(b, a.x2, a.y2) < 0;
}

function segmentHitsRect(s: Seg, r: Rect): boolean {
  const inside = (x: number, y: number) => x > r.l && x < r.r && y > r.t && y < r.b;
  return inside(s.x1, s.y1) || inside(s.x2, s.y2)
    || segmentsCross(s, { x1: r.l, y1: r.t, x2: r.r, y2: r.b }) || segmentsCross(s, { x1: r.l, y1: r.b, x2: r.r, y2: r.t });
}

/** Greedy placement in the order given (put the most important label first). Null = no free place: hide the label. */
export function placeLabels(items: LabelItem[], bounds: LabelBounds, opts: LayoutOptions = {}): (PlacedLabel | null)[] {
  const gap = opts.gap ?? 3, clear = opts.clear ?? 6, lineFrom = opts.lineFrom ?? 16;
  const boxes: Rect[] = [], lines: Seg[] = [];
  return items.map((it, self) => {
    let best: { cost: number; rect: Rect; line: Seg | null; slot: number } | null = null;
    const consider = (slot: number): void => {
      const centred = slot === 0;
      let cx = it.x, cy = it.y, r = 0;
      if (!centred) {
        const a = ANGLES[(slot - 1) % ANGLES.length];
        r = RADII[Math.floor((slot - 1) / ANGLES.length)];
        cx += Math.cos(a) * (r + it.w / 2);
        cy += Math.sin(a) * (r + it.h / 2);
      }
      const rect = { l: cx - it.w / 2, t: cy - it.h / 2, r: cx + it.w / 2, b: cy + it.h / 2 };
      if (rect.l < bounds.left || rect.r > bounds.right || rect.t < bounds.top || rect.b > bounds.bottom) return;
      if (boxes.some((b) => overlap(rect, b, gap))) return;
      // The line runs from the point to the nearest spot on the label's edge.
      const ex = Math.max(rect.l, Math.min(it.x, rect.r)), ey = Math.max(rect.t, Math.min(it.y, rect.b));
      const dist = Math.hypot(ex - it.x, ey - it.y);
      const line = !centred && dist > lineFrom ? { x1: it.x, y1: it.y, x2: ex, y2: ey } : null;
      let cost = centred ? 0 : Math.max(dist, r) + ((slot - 1) % ANGLES.length) * 0.5;
      if (slot === it.previous) cost -= 25; // keep a label where it was unless another place is clearly better
      items.forEach((o, i) => {
        if (i !== self && overlap(rect, { l: o.x, r: o.x, t: o.y, b: o.y }, clear)) cost += 110;
      });
      for (const l of lines) {
        if (segmentHitsRect(l, rect)) cost += 120;
        if (line && segmentsCross(l, line)) cost += 60;
      }
      if (line) for (const b of boxes) if (segmentHitsRect(line, b)) cost += 120;
      if (!best || cost < best.cost) best = { cost, rect, line, slot };
    };
    const last = ANGLES.length * RADII.length;
    for (let slot = opts.centred ? 0 : 1; slot <= last; slot++) consider(slot);
    const b = best as { rect: Rect; line: Seg | null; slot: number } | null;
    if (!b) return null;
    boxes.push(b.rect);
    if (b.line) lines.push(b.line);
    return { x: b.rect.l, y: b.rect.t, slot: b.slot, line: b.line };
  });
}
