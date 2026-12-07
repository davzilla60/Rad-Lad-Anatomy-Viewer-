// Deep-link state <-> URL query parameters (spec 4.2).
// Parsing is strict: unknown or malformed values are dropped and reported as warnings,
// never thrown, so a bad link still opens something sensible.
import type { PlaneName, ViewName } from "./types";

export const VIEWS: ViewName[] = ["anterior", "posterior", "left", "right", "superior", "inferior"];
export const PLANES: PlaneName[] = ["axial", "coronal", "sagittal", "oblique"];
export const MODES = ["explore", "dissection", "function", "imaging", "clinical", "quiz"] as const;
export const AVAILABLE_MODES: Mode[] = ["explore", "dissection"];
export const MODALITIES = ["xray", "ct", "mri", "ultrasound", "fluoroscopy", "angiography", "nuclear-medicine"] as const;
export const PAGES = ["hub", "viewer", "credits"] as const;

export type Mode = (typeof MODES)[number];
export type Page = (typeof PAGES)[number];

export interface ClipState {
  plane: PlaneName;
  position: number; // 0..1 across the model's extent along the plane normal
  flip: boolean;
  tilt: number; // degrees, oblique only
}

export interface UrlState {
  page: Page;
  region?: string;
  structure?: string;
  system?: string;
  side?: "left" | "right";
  body?: string;
  view?: ViewName;
  mode: Mode;
  preset?: string;
  labels?: boolean;
  isolate?: boolean;
  clip?: ClipState;
  // Phase 2 imaging parameters: accepted and validated now, used once imaging exists.
  modality?: (typeof MODALITIES)[number];
  dataset?: string;
  plane?: Exclude<PlaneName, "oblique">;
  sequence?: string;
  slice?: number;
  /** Embed lock (lock=1): the view stays inside `region` (one region per embedding page). */
  lock?: boolean;
}

const ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const FREE = /^[A-Za-z0-9_.-]{1,64}$/;

export interface ParseResult {
  state: UrlState;
  warnings: string[];
}

export function parseUrlState(search: string): ParseResult {
  const q = new URLSearchParams(search);
  const warnings: string[] = [];
  const state: UrlState = { page: "hub", mode: "explore" };

  const id = (key: string): string | undefined => {
    const v = q.get(key);
    if (v == null || v === "") return undefined;
    const norm = v.trim().toLowerCase().replace(/_/g, "-");
    if (ID.test(norm)) return norm;
    warnings.push(`Ignored invalid ${key} "${v}"`);
    return undefined;
  };
  const oneOf = <T extends string>(key: string, allowed: readonly T[]): T | undefined => {
    const v = q.get(key);
    if (v == null || v === "") return undefined;
    const norm = v.trim().toLowerCase() as T;
    if (allowed.includes(norm)) return norm;
    warnings.push(`Ignored unknown ${key} "${v}"`);
    return undefined;
  };
  const bool = (key: string): boolean | undefined => {
    const v = q.get(key);
    if (v == null) return undefined;
    if (["1", "true", "on", "yes", ""].includes(v.toLowerCase())) return true;
    if (["0", "false", "off", "no"].includes(v.toLowerCase())) return false;
    warnings.push(`Ignored invalid ${key} "${v}"`);
    return undefined;
  };

  state.region = id("region");
  state.structure = id("structure");
  state.system = id("system");
  state.preset = id("preset");
  state.body = id("body");
  state.dataset = id("dataset");
  const side = oneOf("side", ["left", "right"] as const);
  if (side) state.side = side;
  state.view = oneOf("view", VIEWS);
  const mode = oneOf("mode", MODES);
  if (mode) {
    if (AVAILABLE_MODES.includes(mode)) state.mode = mode;
    else warnings.push(`The ${mode} mode is not available yet; showing Explore.`);
  }
  state.labels = bool("labels");
  state.isolate = bool("isolate");
  if (bool("lock")) state.lock = true;
  state.modality = oneOf("modality", MODALITIES);
  const plane = oneOf("plane", ["axial", "coronal", "sagittal"] as const);
  if (plane) state.plane = plane;
  const seq = q.get("sequence");
  if (seq) FREE.test(seq) ? (state.sequence = seq) : warnings.push(`Ignored invalid sequence "${seq}"`);
  const slice = q.get("slice");
  if (slice != null) {
    const n = Number(slice);
    Number.isInteger(n) && n >= 0 && n < 100000 ? (state.slice = n) : warnings.push(`Ignored invalid slice "${slice}"`);
  }

  const clip = q.get("clip");
  if (clip) {
    // clip=<plane>:<position 0..1>[:flip][:tilt=<deg>]
    const [p, pos, ...rest] = clip.toLowerCase().split(":");
    const position = Number(pos);
    if (PLANES.includes(p as PlaneName) && Number.isFinite(position) && position >= 0 && position <= 1) {
      const tiltPart = rest.find((r) => r.startsWith("tilt="));
      const tilt = tiltPart ? Number(tiltPart.slice(5)) : 0;
      state.clip = {
        plane: p as PlaneName,
        position,
        flip: rest.includes("flip"),
        tilt: Number.isFinite(tilt) ? Math.max(-80, Math.min(80, tilt)) : 0,
      };
    } else warnings.push(`Ignored invalid clip "${clip}"`);
  }

  const page = oneOf("page", PAGES);
  state.page = page ?? (state.region || state.preset || state.structure ? "viewer" : "hub");
  return { state, warnings };
}

export function serializeUrlState(s: UrlState): string {
  const q = new URLSearchParams();
  if (s.page === "credits") q.set("page", "credits");
  const put = (k: string, v: string | number | undefined) => {
    if (v !== undefined && v !== "") q.set(k, String(v));
  };
  put("region", s.region);
  put("structure", s.structure);
  put("system", s.system);
  put("side", s.side);
  put("body", s.body);
  put("view", s.view);
  if (s.mode !== "explore") put("mode", s.mode);
  put("preset", s.preset);
  if (s.labels !== undefined) put("labels", s.labels ? "1" : "0");
  if (s.isolate) put("isolate", "1");
  if (s.clip) {
    const parts = [s.clip.plane, round(s.clip.position)];
    if (s.clip.flip) parts.push("flip");
    if (s.clip.plane === "oblique" && s.clip.tilt) parts.push(`tilt=${Math.round(s.clip.tilt)}`);
    put("clip", parts.join(":"));
  }
  put("modality", s.modality);
  put("dataset", s.dataset);
  put("plane", s.plane);
  put("sequence", s.sequence);
  put("slice", s.slice);
  if (s.lock) put("lock", "1");
  const str = q.toString();
  return str ? `?${str}` : "";
}

/**
 * Keep a navigation target inside the locked region (embed lock). Targets in the region pass through; structure-only
 * links (search) are placed in the region; anything else (hub, other regions, presets elsewhere) opens the region
 * itself. The credits page stays reachable, because it carries the licence notices.
 */
export function lockToRegion(s: UrlState, region: string): UrlState {
  if (s.page === "credits") return { ...s, lock: true };
  if (s.page === "viewer" && (s.region === region || (!s.region && !!s.structure))) return { ...s, region, lock: true };
  return { page: "viewer", mode: s.mode, region, ...(s.side ? { side: s.side } : {}), lock: true };
}

const round = (n: number) => String(Math.round(n * 1000) / 1000);
