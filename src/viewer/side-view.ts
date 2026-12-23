// Guided views are written once, for the subject's right side. On a model that shows one side at a time, the left
// side gets the mirror image: "outer side" is seen from the left, and a front-to-back cut goes through the left limb.
import type { Preset, ViewName } from "../core/types";
import type { ClipState } from "../core/url-state";

export type Side = "left" | "right";

export const mirrorView = (v: ViewName): ViewName => (v === "right" ? "left" : v === "left" ? "right" : v);

/** The same cut on the other side of the body: positions are fractions of a model that is the same on both sides. */
export function mirrorClip<T extends Pick<ClipState, "plane" | "position" | "flip">>(c: T): T {
  return c.plane === "sagittal" ? { ...c, position: Math.round((1 - c.position) * 1e4) / 1e4, flip: !c.flip } : c;
}

/** "right-subclavian-artery" -> "left-subclavian-artery"; ids without a side word come back unchanged. */
export const otherSideId = (id: string) =>
  id.replace(/(^|-)(right|left)(?=-|$)/, (_, dash: string, s: string) => dash + (s === "right" ? "left" : "right"));

/** The same for a label's text: "Right subclavian artery" -> "Left subclavian artery". */
const otherSideText = (t: string) =>
  t.replace(/\b(right|left)\b/i, (w) => { const o = w.toLowerCase() === "right" ? "left" : "right"; return w[0] === w[0].toUpperCase() ? o[0].toUpperCase() + o.slice(1) : o; });

/**
 * A guided view as it applies to `side`. `has` tells whether a structure is in the side being shown: one whose side is
 * part of its name (the subclavian vessels) is swapped for its partner.
 */
export function presetForSide(p: Preset, side: Side, has: (id: string) => boolean): Preset {
  if (side === "right") return p;
  const own = (id: string) => (!has(id) && has(otherSideId(id)) ? otherSideId(id) : id);
  const list = (ids?: string[]) => ids?.map(own);
  return {
    ...p,
    isolate: list(p.isolate),
    hidden: list(p.hidden),
    focus: list(p.focus),
    label_structures: list(p.label_structures),
    opacity: p.opacity && Object.fromEntries(Object.entries(p.opacity).map(([id, o]) => [own(id), o])),
    landmarks: p.landmarks?.map((m) => (own(m.structure) === m.structure ? m : { ...m, structure: own(m.structure), name: otherSideText(m.name) })),
    selected: p.selected && own(p.selected),
    view: p.view && mirrorView(p.view),
    clipping: p.clipping && mirrorClip({ ...p.clipping, flip: !!p.clipping.flip }),
  };
}
