// Places short tags next to their points so that they do not cover each other or another tag's point.
export interface TagIn { x: number; y: number; w: number; h: number; /** Sits on the point itself (tooth numbers). */ centred?: boolean }
export interface TagOut { x: number; y: number; w: number; h: number }

const DIRECTIONS = [[1, 0], [1, -1], [1, 1], [-1, 0], [-1, -1], [-1, 1], [0, -1], [0, 1]];

export function placeTags(tags: TagIn[]): TagOut[] {
  const done: TagOut[] = [];
  const clash = (a: TagOut) =>
    done.filter((b) => Math.abs(a.x - b.x) * 2 < a.w + b.w + 2 && Math.abs(a.y - b.y) * 2 < a.h + b.h + 2).length * 2 +
    tags.filter((p) => !p.centred && Math.abs(a.x - p.x) * 2 < a.w + 6 && Math.abs(a.y - p.y) * 2 < a.h + 6).length;
  for (const t of tags) {
    const at = (x: number, y: number): TagOut => ({ x, y, w: t.w, h: t.h });
    let best = at(t.x, t.y);
    if (!t.centred) {
      let score = Infinity;
      for (const gap of [7, 18, 32, 50]) {
        for (const [dx, dy] of DIRECTIONS) {
          const c = at(t.x + dx * (t.w / 2 + gap), t.y + dy * (t.h / 2 + gap));
          const s = clash(c);
          if (s < score) { score = s; best = c; }
        }
        if (score === 0) break;
      }
    }
    done.push(best);
  }
  return done;
}
