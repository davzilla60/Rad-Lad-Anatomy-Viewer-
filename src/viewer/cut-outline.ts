/**
 * The outline a cutting plane makes on a structure, for filling the cut solid.
 *
 * Many atlas structures are not closed: a muscle can have a small hole or an open end. The outline is therefore
 * traced on the plane itself, and small gaps in it are bridged. A structure whose outline is mostly gap (a thin
 * sheet such as a fascia) has no inside to fill and gives null.
 */

/** Triangles of one structure in world space, with vertices at the same place given the same id. */
export interface CutMesh { pos: Float32Array; tri: Uint32Array; part: Uint16Array }
export interface CutOutline {
  /** Directed line segments on the plane, x y z x y z each. */
  segments: Float32Array;
  /** Length of the traced part of `segments`; the bridges over gaps come after it. */
  traced: number;
  /** Which of the structure's pieces makes up most of the outline (for the fill colour). */
  part: number;
}

/** Bridges may add up to this share of the traced outline. */
const MAX_GAP = 0.3;

export function buildCutMesh(parts: { positions: ArrayLike<number>; index: ArrayLike<number> }[]): CutMesh {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { positions: p } of parts) for (let i = 0; i < p.length; i++) {
    const a = i % 3;
    if (p[i] < lo[a]) lo[a] = p[i];
    if (p[i] > hi[a]) hi[a] = p[i];
  }
  // 17 bits per axis fit exactly in one number: about 0.004 mm steps on a half-metre structure.
  const steps = 131071, size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  const ids = new Map<number, number>();
  const pos: number[] = [], tri: number[] = [], part: number[] = [];
  parts.forEach(({ positions: p, index }, k) => {
    const local = new Uint32Array(p.length / 3);
    for (let i = 0; i < local.length; i++) {
      const q = [0, 1, 2].map((a) => Math.round(((p[i * 3 + a] - lo[a]) / size) * steps));
      const key = (q[0] * 131072 + q[1]) * 131072 + q[2];
      let id = ids.get(key);
      if (id === undefined) {
        id = ids.size;
        ids.set(key, id);
        pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      }
      local[i] = id;
    }
    for (let i = 0; i + 2 < index.length; i += 3) {
      const a = local[index[i]], b = local[index[i + 1]], c = local[index[i + 2]];
      if (a === b || b === c || a === c) continue;
      tri.push(a, b, c);
      part.push(k);
    }
  });
  return { pos: new Float32Array(pos), tri: new Uint32Array(tri), part: new Uint16Array(part) };
}

/** Outline where the plane n·p + w = 0 cuts the structure, or null if there is nothing to fill. */
export function cutOutline(mesh: CutMesh, n: [number, number, number], w: number): CutOutline | null {
  const { pos, tri, part } = mesh;
  const count = pos.length / 3;
  const d = new Float32Array(count);
  for (let i = 0; i < count; i++) d[i] = n[0] * pos[i * 3] + n[1] * pos[i * 3 + 1] + n[2] * pos[i * 3 + 2] + w;

  const out: number[] = [];
  const lengths: number[] = [];
  // Every crossed edge should start one segment and end another; what is left over is an open end.
  const open = new Map<number, { point: [number, number, number]; balance: number }>();
  let total = 0;
  const cross = (a: number, b: number, step: number): [number, number, number] => {
    // Always from the lower id, so both triangles on an edge get exactly the same point.
    if (a > b) [a, b] = [b, a];
    const t = d[a] / (d[a] - d[b]);
    const p: [number, number, number] = [0, 1, 2].map((k) => pos[a * 3 + k] + (pos[b * 3 + k] - pos[a * 3 + k]) * t) as [number, number, number];
    const key = a * count + b;
    const e = open.get(key);
    if (e) { if ((e.balance += step) === 0) open.delete(key); } else open.set(key, { point: p, balance: step });
    return p;
  };
  for (let i = 0; i < part.length; i++) {
    const v = [tri[i * 3], tri[i * 3 + 1], tri[i * 3 + 2]];
    const s = v.map((x) => d[x] >= 0);
    if (s[0] === s[1] && s[1] === s[2]) continue;
    let from: [number, number, number] | null = null, to: [number, number, number] | null = null;
    for (let k = 0; k < 3; k++) {
      const a = k, b = (k + 1) % 3;
      if (s[a] === s[b]) continue;
      if (s[a]) from = cross(v[a], v[b], 1); else to = cross(v[a], v[b], -1);
    }
    if (!from || !to) continue;
    out.push(...from, ...to);
    const len = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    total += len;
    lengths[part[i]] = (lengths[part[i]] ?? 0) + len;
  }
  if (!out.length || !total) return null;

  const traced = out.length;
  const starts: [number, number, number][] = [], ends: [number, number, number][] = [];
  for (const { point, balance } of open.values()) {
    for (let k = 0; k < Math.abs(balance); k++) (balance > 0 ? starts : ends).push(point);
  }
  if (ends.length > 400) return null;
  const pairs: { e: number; s: number; len: number }[] = [];
  ends.forEach((a, e) => starts.forEach((b, s) => pairs.push({ e, s, len: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) })));
  pairs.sort((a, b) => a.len - b.len);
  const usedE = new Set<number>(), usedS = new Set<number>();
  let gap = 0;
  for (const p of pairs) {
    if (usedE.has(p.e) || usedS.has(p.s)) continue;
    usedE.add(p.e);
    usedS.add(p.s);
    gap += p.len;
    if (gap > total * MAX_GAP) return null;
    out.push(...ends[p.e], ...starts[p.s]);
  }
  let best = 0;
  lengths.forEach((l, k) => { if (l > (lengths[best] ?? 0)) best = k; });
  return { segments: new Float32Array(out), traced, part: best };
}

/** Fan of triangles from one point to each segment. Counting its front and back faces gives the inside of the outline. */
export function outlineFan(segments: Float32Array): Float32Array {
  const fan = new Float32Array((segments.length / 2) * 3);
  for (let i = 0, o = 0; i < segments.length; i += 6, o += 9) {
    fan[o] = segments[0]; fan[o + 1] = segments[1]; fan[o + 2] = segments[2];
    fan.set(segments.subarray(i, i + 6), o + 3);
  }
  return fan;
}

/** Whether a point on the plane lies inside the outline (tests; the viewer does this on the graphics card). */
export function windingAt(segments: Float32Array, p: [number, number, number], n: [number, number, number]): number {
  let angle = 0;
  for (let i = 0; i < segments.length; i += 6) {
    const a = [segments[i] - p[0], segments[i + 1] - p[1], segments[i + 2] - p[2]];
    const b = [segments[i + 3] - p[0], segments[i + 4] - p[1], segments[i + 5] - p[2]];
    const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    angle += Math.atan2(c[0] * n[0] + c[1] * n[1] + c[2] * n[2], a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
  }
  return Math.round(angle / (2 * Math.PI));
}
