// Runtime access to the central JSON data (served from ./data). Content can be edited in
// data/ without touching viewer code.
import { variantFamily } from "../ui/variant-switch";
import type {
  BuildInfo, Concept, Education, Instance, LinkRecord, ManifestAsset, Preset, Reference,
  Region, Relationship, System,
} from "./types";

export interface HubNode { node: string; region: string | null; laterality: string }

/** Regions under review can be opened in previews; release builds always use the published status. */
export function effectiveRegion(r: Region, buildMode: BuildInfo["mode"]): Region {
  return buildMode !== "release" && r.preview_status ? { ...r, status: r.preview_status } : r;
}

interface ImagingRegistry {
  datasets: { id: string; modality?: string; label_map?: { labels: { label: string; side: string | null; targets?: { concept: string }[] }[] } }[];
  cases: { id: string; dataset: string; review_status: string; region?: string }[];
}

export class DataStore {
  concepts = new Map<string, Concept>();
  aliases = new Map<string, string>();
  instances: Instance[] = [];
  regions = new Map<string, Region>();
  systems = new Map<string, System>();
  presets = new Map<string, Preset>();
  relationships: Relationship[] = [];
  relationshipTypes: string[] = [];
  links = new Map<string, LinkRecord>();
  manifest = new Map<string, ManifestAsset>();
  references = new Map<string, Reference>();
  hubNodes: HubNode[] = [];
  hubAsset = "";
  build: BuildInfo = { mode: "preview", built: "", blockers: [] };
  private education = new Map<string, Education | null>();
  private educationIndex: Set<string> | null = null;

  constructor(private base = "./data/") {}

  static fromObjects(o: {
    concepts: Concept[]; instances?: Instance[]; regions?: Region[]; systems?: System[]; presets?: Preset[];
  }): DataStore {
    const s = new DataStore();
    s.ingestConcepts(o.concepts);
    s.instances = o.instances ?? [];
    (o.regions ?? []).forEach((r) => s.regions.set(r.id, r));
    (o.systems ?? []).forEach((x) => s.systems.set(x.id, x));
    (o.presets ?? []).forEach((p) => s.presets.set(p.id, p));
    return s;
  }

  private async json<T>(path: string): Promise<T> {
    const res = await fetch(this.base + path, { cache: "no-cache" });
    if (!res.ok) throw new Error(`Failed to load ${path} (${res.status})`);
    return res.json() as Promise<T>;
  }

  async load(): Promise<void> {
    const [c, i, r, s, p, rel, l, m, refs, hub, build] = await Promise.all([
      this.json<{ concepts: Concept[] }>("anatomy/concepts.json"),
      this.json<{ instances: Instance[] }>("anatomy/instances.json"),
      this.json<{ regions: Region[] }>("regions/regions.json"),
      this.json<{ systems: System[] }>("systems/systems.json"),
      this.json<{ presets: Preset[] }>("presets/presets.json"),
      this.json<{ types: string[]; relationships: Relationship[] }>("relationships/relationships.json"),
      this.json<{ links: LinkRecord[] }>("links/links.json"),
      this.json<{ assets: ManifestAsset[] }>("asset-manifest.json"),
      this.json<{ references: Reference[] }>("anatomy/references.json"),
      this.json<{ asset: string; nodes: HubNode[] }>("regions/hub-nodes.json"),
      this.json<BuildInfo>("build-info.json").catch(() => this.build),
    ]);
    const edu = await this.json<{ concepts: string[] }>("anatomy/education/index.json").catch(() => null);
    this.educationIndex = edu ? new Set(edu.concepts) : null;
    this.ingestConcepts(c.concepts);
    this.instances = i.instances;
    r.regions.forEach((x) => this.regions.set(x.id, effectiveRegion(x, build.mode)));
    s.systems.forEach((x) => this.systems.set(x.id, x));
    p.presets.forEach((x) => this.presets.set(x.id, x));
    this.relationships = rel.relationships;
    this.relationshipTypes = rel.types;
    l.links.forEach((x) => this.links.set(x.id, x));
    m.assets.forEach((x) => this.manifest.set(x.id, x));
    refs.references.forEach((x) => this.references.set(x.id, x));
    this.hubNodes = hub.nodes;
    this.hubAsset = hub.asset;
    this.build = build;
  }

  private ingestConcepts(list: Concept[]) {
    for (const c of list) {
      this.concepts.set(c.id, c);
      for (const a of [...(c.aliases ?? []), ...(c.redirect_from ?? [])]) this.aliases.set(a, c.id);
    }
  }

  /** Resolve a concept by id, alias or retired id (redirect). */
  resolveConcept(idOrAlias: string | undefined): Concept | undefined {
    if (!idOrAlias) return undefined;
    return this.concepts.get(idOrAlias) ?? this.concepts.get(this.aliases.get(idOrAlias) ?? "");
  }

  instancesFor(asset: string): Instance[] {
    return this.instances.filter((i) => i.asset === asset);
  }

  async educationFor(conceptId: string): Promise<Education | null> {
    if (this.educationIndex && !this.educationIndex.has(conceptId)) return null;
    if (!this.education.has(conceptId)) {
      const e = await this.json<Education>(`anatomy/education/${conceptId}.json`).catch(() => null);
      this.education.set(conceptId, e);
    }
    return this.education.get(conceptId) ?? null;
  }

  relationshipsFor(conceptId: string): { type: string; other: string; direction: "out" | "in"; rel: Relationship }[] {
    return this.relationships
      .filter((r) => r.from === conceptId || r.to === conceptId)
      .map((r) => ({ type: r.type, other: r.from === conceptId ? r.to : r.from, direction: r.from === conceptId ? "out" : "in", rel: r }));
  }

  private imaging: Promise<ImagingRegistry | null> | null = null;
  /**
   * Imaging cases whose label map includes this concept (data/imaging/datasets.json), best side match first.
   * With `region`, cases of its other version are left out (no male scans beside the female pelvis).
   * Draft cases are included: callers decide where they may be shown (currently the dev server only).
   */
  async imagingCasesFor(conceptId: string, side?: string, region?: string): Promise<{ caseId: string; label: string; side: string | null; reviewStatus: string; modality: string }[]> {
    this.imaging ??= this.json<ImagingRegistry>("imaging/datasets.json").catch(() => null);
    const reg = await this.imaging;
    if (!reg) return [];
    const out: { caseId: string; label: string; side: string | null; reviewStatus: string; modality: string }[] = [];
    const otherVersion = new Set(region ? variantFamily(this.regions.values(), region).filter((r) => r !== region) : []);
    for (const ds of reg.datasets) {
      const labels = (ds.label_map?.labels ?? []).filter((l) => l.targets?.some((t) => t.concept === conceptId));
      if (!labels.length) continue;
      const best = [...labels].sort((a, b) => Number(b.side === side) - Number(a.side === side))[0];
      // A dataset's label map serves several regions (one TotalSegmentator map for shoulder, lumbar and hip scans), so
      // list only the cases from regions whose model holds this structure: no femur on a shoulder CT.
      const regions = this.concepts.get(conceptId)?.regions ?? [];
      for (const c of reg.cases.filter((c) => c.dataset === ds.id && (!c.region || !regions.length || regions.includes(c.region)) && !otherVersion.has(c.region ?? ""))) {
        out.push({ caseId: c.id, label: best.label, side: best.side, reviewStatus: c.review_status, modality: ds.modality ?? "CT" });
      }
    }
    return out;
  }

  /** Only live links are shown; planned/retired links stay hidden (spec 6.5). */
  liveLinks(ids: string[] = []): LinkRecord[] {
    return ids.map((id) => this.links.get(id)).filter((l): l is LinkRecord => !!l && l.status === "live" && !!l.url);
  }

  /** The asset plus everything it is derived from. */
  assetClosure(ids: string[]): ManifestAsset[] {
    const out = new Map<string, ManifestAsset>();
    const visit = (id: string) => {
      const a = this.manifest.get(id);
      if (!a || out.has(id)) return;
      out.set(id, a);
      a.derived_from.forEach(visit);
    };
    ids.forEach(visit);
    return [...out.values()];
  }

  search(query: string, limit = 12, within?: Set<string>): Concept[] {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const scored: [number, Concept][] = [];
    for (const c of this.concepts.values()) {
      if (within && !within.has(c.id)) continue;
      const hay = [c.name, ...(c.synonyms ?? []), c.latin?.value ?? "", ...(c.aliases ?? [])].map((s) => s.toLowerCase());
      let score = -1;
      for (const h of hay) {
        if (h === q) score = Math.max(score, 100);
        else if (h.startsWith(q)) score = Math.max(score, 60);
        else if (h.split(/[\s-]+/).some((w) => w.startsWith(q))) score = Math.max(score, 40);
        else if (h.includes(q)) score = Math.max(score, 20);
      }
      if (score >= 0) scored.push([score - c.name.length / 100, c]);
    }
    return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, c]) => c);
  }
}
