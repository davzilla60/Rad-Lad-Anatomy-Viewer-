// Versions of one body region (data/regions/regions.json, "variant"), e.g. the male and the female pelvis.
// Each version is a region of its own, with its own 3D model, views and scans. Every page of such a region starts
// with this switch, which opens the same kind of page for the other version. Regions without versions get none.
import { h } from "./dom";

export interface VariantRegion { id: string; name?: string; status?: string; preview_status?: string; variant?: { of: string; label: string } }

/** All versions of a region, itself included, in data order. Empty when it has only one. */
export function variantsOf<T extends VariantRegion>(regions: Iterable<T>, id: string | undefined): T[] {
  const all = [...regions];
  const of = all.find((r) => r.id === id)?.variant?.of;
  const list = of ? all.filter((r) => r.variant?.of === of) : [];
  return list.length > 1 ? list : [];
}

/** Region ids that belong together: the versions of a region, or just the region itself. */
export function variantFamily(regions: Iterable<VariantRegion>, id: string): string[] {
  const list = variantsOf(regions, id).map((r) => r.id);
  return list.length ? list : [id];
}

/** Region name in running text: "female pelvis", "wrist hand". */
export function regionText(regions: Iterable<VariantRegion>, id: string): string {
  const v = [...regions].find((r) => r.id === id)?.variant;
  return (v ? `${v.label.toLowerCase()} ${v.of}` : id).replace(/-/g, " ");
}

export interface VariantOption { label: string; href: string | null; active: boolean; title?: string; onclick?: (e: Event) => void }

/** A click handled here only: the app also routes every "?..." link, which would open the page a second time. */
const own = (then?: (e: Event) => void) => (e: Event) => { e.preventDefault(); e.stopPropagation(); then?.(e); };

/** The switch itself: one link per version. Null when there is nothing to switch between. */
export function variantSwitch(options: VariantOption[]): HTMLElement | null {
  if (options.length < 2) return null;
  return h("nav", { class: "variant-switch", "aria-label": "Male or female" }, options.map((o) => {
    if (o.active) return h("a", { class: "active", "aria-current": "true", href: o.href ?? undefined, onclick: own() }, o.label);
    return h("a", {
      href: o.href ?? undefined, "aria-disabled": o.href ? undefined : "true",
      title: o.title ?? (o.href ? `Show the ${o.label.toLowerCase()} version` : `Nothing here for ${o.label.toLowerCase()} yet`),
      onclick: o.onclick && own(o.onclick),
    }, o.label);
  }));
}
