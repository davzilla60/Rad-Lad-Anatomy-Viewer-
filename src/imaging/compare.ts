// Compare view (development only, like the imaging page): two scans of one region side by side, usually a CT next
// to an MRI. Each side is the normal imaging page (imaging.html?compare=1) in a frame, with its own slice, window
// and plane controls. The two scans are different patients, so they are linked by structure, not by slice: going
// to a structure on one side (a label, an annotation, or a chip in the bar above) moves the other side to the same
// structure where it is labelled there.
//
// Any region with two or more registered scans in data/imaging/datasets.json gets this view; nothing is set per
// region. URL: compare.html?region=<id>&left=<case id>&right=<case id>[&structure=<concept>][&side=left|right][&learner=1][&lock=1]
import "../styles.css";
import "./compare.css";
import registry from "../../data/imaging/datasets.json";
import { clear, h } from "../ui/dom";
import regions from "../../data/regions/regions.json";
import { compareHref, comparePair, lockBrandLink, modeSwitch, regionName } from "../ui/mode-switch";
import { variantFamily, variantsOf, variantSwitch, type VariantOption, type VariantRegion } from "../ui/variant-switch";
import { loadReviewedCase } from "./reviewed";

type Case = (typeof registry.cases)[number] & { side?: string; title?: string };
type Side = "left" | "right";
interface Pick { concept: string; side: "left" | "right" | null }

const words = (id: string) => id.replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase());
const modality = (c: Case) => registry.datasets.find((d) => d.id === c.dataset)?.modality ?? "Scan";
/** Short name of a scan: modality, then its title or acquisition plane and sequence. */
function scanName(c: Case): string {
  const img = c.series.find((s) => s.modality !== "SEG") as { acquisition_plane?: string };
  const seq = (c.meta as { sequence?: string }).sequence?.split(/[ ,(]/)[0];
  const side = c.side === "left" || c.side === "right" ? `${c.side} side` : null;
  const what = c.title ?? [img.acquisition_plane ?? "three planes", modality(c) === "CT" ? null : seq, side].filter(Boolean).join(", ");
  return `${modality(c)} · ${what}`;
}

const q = new URLSearchParams(location.search);
const pane = (s: Side) => document.querySelector<HTMLElement>(`.cmp-pane[data-pane="${s}"]`)!;
const frame = (s: Side) => pane(s).querySelector("iframe")!;

async function main() {
  const bar = document.getElementById("compare-bar")!;
  const asked = registry.cases.find((c) => c.id === q.get("left") || c.id === q.get("right")) as Case | undefined;
  const region = q.get("region") ?? asked?.region ?? "";
  // Scans of every version of the region (male and female pelvis) can be put next to each other.
  const family = variantFamily(regions.regions as VariantRegion[], region);
  const cases = [region, ...family.filter((r) => r !== region)].flatMap((r) => (registry.cases as Case[]).filter((c) => c.region === r));
  const pair = comparePair(region, q.get("side"));
  if (!pair) {
    bar.textContent = region
      ? `The ${regionName(region)} has ${cases.length ? "only one scan" : "no scans"} so far; the compare view needs two.`
      : "Choose a region: compare.html?region=<region id>.";
    document.getElementById("compare-main")!.hidden = true;
    return;
  }
  const valid = (id: string | null) => (id && cases.some((c) => c.id === id) ? id : null);
  const chosen: Record<Side, string> = { left: valid(q.get("left")) ?? pair[0].id, right: valid(q.get("right")) ?? pair[1].id };
  if (chosen.left === chosen.right) chosen.right = cases.find((c) => c.id !== chosen.left)!.id;
  const learner = q.get("learner") === "1";
  let picked: Pick | null = q.get("structure") ? { concept: q.get("structure")!, side: (q.get("side") as Pick["side"]) ?? null } : null;

  // Viewing-mode switch: the other modes open this region (and the structure last chosen here).
  const locked = lockBrandLink(region);
  const sw = modeSwitch("compare", () => ({ region, structure: picked?.concept, side: picked?.side ?? null, learner, lock: locked }));
  document.querySelector(".topbar .brand")?.after(sw);

  // Concept names, for the structure chips.
  const names = new Map<string, string>();
  try {
    const res = await fetch("./data/anatomy/concepts.json", { cache: "no-cache" });
    for (const c of ((await res.json()) as { concepts: { id: string; name: string }[] }).concepts) names.set(c.id, c.name.replace(/^\((.*)\)$/, "$1"));
  } catch { /* chips fall back to ids */ }
  const nameOf = (p: Pick) => {
    const n = names.get(p.concept) ?? words(p.concept);
    return p.side && !/^(left|right)\b/i.test(n) ? `${n} (${p.side})` : n;
  };

  // What each scan has a label or annotation for (learner view: reviewed items only), as "concept|side" keys.
  const structuresOf = async (caseId: string): Promise<Map<string, Pick>> => {
    const out = new Map<string, Pick>();
    const add = (concept: string, side: string | null) => {
      const p = { concept, side: side === "left" || side === "right" ? side : null } as Pick;
      out.set(`${p.concept}|${p.side ?? ""}`, p);
    };
    if (learner) {
      const rc = await loadReviewedCase(caseId);
      for (const a of rc.annotations) add(a.concept, a.side);
      for (const m of rc.masks) for (const c of m.concepts) add(c, m.side);
      return out;
    }
    const get = async <T>(url: string) => { try { const r = await fetch(url, { cache: "no-store" }); return r.ok ? ((await r.json()) as T) : null; } catch { return null; } };
    const [exp, ann] = await Promise.all([
      get<{ table: { side: string | null; targets: { concept: string }[] }[] }>(`./local-imaging/${caseId}/case.json`),
      get<{ annotations: { concept: string; side: string | null }[] }>(`./__dev/annotations/${caseId}`),
    ]);
    for (const r of exp?.table ?? []) for (const t of r.targets) add(t.concept, r.side);
    for (const a of ann?.annotations ?? []) add(a.concept, a.side);
    return out;
  };

  const ready: Record<Side, boolean> = { left: false, right: false };
  const send = (s: Side, p: Pick) => frame(s).contentWindow?.postMessage({ type: "radlad:compare-goto", concept: p.concept, side: p.side }, location.origin);
  const chips = h("div", { class: "structs" });
  const versions = h("div", { class: "versions" });
  let shared: Pick[] = [];

  /** Male, female, or one next to the other (the same kind of scan of each). */
  function renderVersions() {
    const list = variantsOf(regions.regions as VariantRegion[], region);
    clear(versions);
    if (!list.length) return;
    const shown = new Set([chosen.left, chosen.right].map((id) => cases.find((c) => c.id === id)!.region));
    const ctx = { structure: picked?.concept, side: picked?.side ?? null, learner, lock: locked };
    const options = list.map((r): VariantOption => ({ label: r.variant!.label, active: shown.size === 1 && shown.has(r.id), href: compareHref(r.id, ctx) }));
    const pairOf = list.slice(0, 2).map((r) => comparePair(r.id)?.[0]);
    if (pairOf[0] && pairOf[1]) options.push({
      label: `${list[0].variant!.label} next to ${list[1].variant!.label.toLowerCase()}`, active: shown.size > 1,
      href: compareHref(list[0].id, { ...ctx, left: pairOf[0].id, right: pairOf[1].id }), title: "Show the same kind of scan of both, side by side",
    });
    versions.append(variantSwitch(options) ?? "");
  }
  function writeUrl() {
    renderVersions();
    const u = new URLSearchParams({ region, left: chosen.left, right: chosen.right });
    if (picked) { u.set("structure", picked.concept); if (picked.side) u.set("side", picked.side); }
    if (learner) u.set("learner", "1");
    if (locked) u.set("lock", "1");
    try { history.replaceState(null, "", `?${u}`); } catch { /* sandboxed host */ }
  }
  function markChips() {
    for (const b of chips.querySelectorAll<HTMLElement>(".chip")) {
      b.classList.toggle("on", !!picked && b.dataset.key === `${picked.concept}|${picked.side ?? ""}`);
    }
  }
  /** Go to a structure on both sides, or (from one side) on the other side only. */
  function goTo(p: Pick, from?: Side) {
    picked = p;
    for (const s of ["left", "right"] as Side[]) if (s !== from && ready[s]) send(s, p);
    markChips();
    writeUrl();
    sw.refresh();
  }
  async function renderChips() {
    clear(chips);
    chips.append(h("span", { class: "lead" }, "Labelled on both:"));
    const [a, b] = await Promise.all([structuresOf(chosen.left), structuresOf(chosen.right)]);
    // Same structure and side on both; a structure labelled on both but on different sides (e.g. a right ankle CT
    // next to a left ankle MRI) gets one chip without a side, and each scan goes to the side it has.
    const exact = [...a.entries()].filter(([k]) => b.has(k)).map(([, p]) => p);
    const conceptsOf = (m: Map<string, Pick>) => new Set([...m.values()].map((p) => p.concept));
    const inB = conceptsOf(b), done = new Set(exact.map((p) => p.concept));
    const crossSide = [...conceptsOf(a)].filter((c) => inB.has(c) && !done.has(c)).map((concept) => ({ concept, side: null }) as Pick);
    shared = [...exact, ...crossSide].sort((x, y) => nameOf(x).localeCompare(nameOf(y)));
    if (!shared.length) {
      chips.append(h("span", { class: "small muted" }, learner
        ? "nothing reviewed on both scans yet. Go to a structure on either side: the other side follows where it can."
        : "no structure is labelled on both scans yet. Go to a structure on either side: the other side follows where it can."));
      return;
    }
    for (const p of shared) {
      chips.append(h("button", { type: "button", class: "chip", "data-key": `${p.concept}|${p.side ?? ""}`, onclick: () => goTo(p) }, nameOf(p)));
    }
    markChips();
  }

  // Scan pickers: any scan of the region on either side.
  const picker = (s: Side) => {
    const sel = h("select", { "aria-label": `${s === "left" ? "Left" : "Right"} scan` },
      cases.map((c) => h("option", { value: c.id, selected: c.id === chosen[s] }, scanName(c)))) as HTMLSelectElement;
    sel.addEventListener("change", () => {
      const other: Side = s === "left" ? "right" : "left";
      if (sel.value === chosen[other]) { chosen[other] = chosen[s]; pickers[other].value = chosen[other]; load(other); }
      chosen[s] = sel.value;
      load(s);
      void renderChips();
      writeUrl();
    });
    return sel;
  };
  const pickers = { left: picker("left"), right: picker("right") } as Record<Side, HTMLSelectElement>;
  const swap = h("button", { type: "button", title: "Swap the two sides", onclick: () => {
    [chosen.left, chosen.right] = [chosen.right, chosen.left];
    pickers.left.value = chosen.left; pickers.right.value = chosen.right;
    load("left"); load("right"); writeUrl();
  } }, "⇄ Swap");
  bar.append(
    versions,
    h("label", { class: "pick" }, "Left", pickers.left), swap, h("label", { class: "pick" }, "Right", pickers.right),
    h("span", { class: "small muted" }, "Each scan is a different patient: the sides are linked by structure, not by slice. Draft labels, not checked by a radiologist."),
    chips,
  );

  /** Load a scan into one side, opening at the current structure. */
  function load(s: Side) {
    ready[s] = false;
    const c = cases.find((x) => x.id === chosen[s])!;
    const u = new URLSearchParams({ dataset: c.id, compare: "1" });
    if (picked) { u.set("structure", picked.concept); if (picked.side) u.set("side", picked.side); }
    if (learner) u.set("learner", "1");
    if (window.innerWidth < 700) u.set("layout", "single"); // three planes are too small at phone width
    const head = pane(s).querySelector(".cmp-head")!;
    clear(head);
    const full = new URLSearchParams(u); full.delete("compare"); if (locked) full.set("lock", "1");
    head.append(
      h("span", { class: `badge ${modality(c) === "MRI" ? "mri" : "ct"}` }, modality(c)),
      h("span", {}, scanName(c).replace(/^\w+ · /, "")),
      h("span", { class: "note" }, ""),
      h("a", { href: `./imaging.html?${full}`, title: "Open this scan on its own page (case details, annotations and mask review)" }, "Open alone ↗"));
    frame(s).title = `${s === "left" ? "Left" : "Right"} scan: ${scanName(c)}`;
    frame(s).src = `./imaging.html?${u}`;
  }

  window.addEventListener("message", (e: MessageEvent) => {
    if (e.origin !== location.origin) return;
    const from = (["left", "right"] as Side[]).find((s) => frame(s).contentWindow === e.source);
    if (!from) return;
    const d = e.data as { type?: string; concept?: unknown; side?: unknown; ok?: unknown };
    if (d?.type === "radlad:compare-ready") ready[from] = true;
    else if (d?.type === "radlad:compare-picked" && typeof d.concept === "string") {
      goTo({ concept: d.concept, side: d.side === "left" || d.side === "right" ? d.side : null }, from);
    } else if (d?.type === "radlad:compare-result" && typeof d.concept === "string") {
      const note = pane(from).querySelector(".cmp-head .note")!;
      note.textContent = d.ok ? "" : `${nameOf({ concept: d.concept, side: null })} not labelled here`;
    }
  });

  load("left");
  load("right");
  await renderChips();
  writeUrl();
}

main().catch((e) => { console.error(e); document.getElementById("compare-bar")!.textContent = `Error: ${(e as Error).message}`; });
