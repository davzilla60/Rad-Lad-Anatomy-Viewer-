// Imaging annotation records (spec 5.3 level 1, 5.4). One file per case: data/imaging/annotations/<case>.json.
// Positions are stored in patient space (LPS, millimetres) and as voxel indices on the case's CT grid, never in
// screen pixels, so they stay put under zoom, pan, resize and layout changes. The file holds coordinates and text
// only, never image data. Used by the CT page, the dev-server save endpoint (vite.config.ts) and the tests; the
// schema data/schemas/imaging-annotations.schema.json says the same for `npm run validate`.

export const ANNOTATION_KINDS = ["landmark", "arrow", "outline"] as const;
export type AnnotationKind = (typeof ANNOTATION_KINDS)[number];
export const REVIEW_STATUSES = ["draft", "unreviewed", "in_review", "approved", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export const PLANE_NAMES = ["axial", "coronal", "sagittal"] as const;
export type PlaneName = (typeof PLANE_NAMES)[number];
export type Vec3 = [number, number, number];

/** How points are expressed. Recorded per annotation so a later change of convention cannot be misread. */
export const COORDINATE_SPACE = "patient-lps-mm" as const;

export interface ImagingAnnotation {
  id: string;
  case: string;
  series: string;               // series id within the case (e.g. "ct")
  concept: string;              // Rad-Lad concept id
  side: "left" | "right" | null;
  kind: AnnotationKind;
  coordinate_space: typeof COORDINATE_SPACE;
  plane: PlaneName;             // the plane it was drawn on
  slice: number;                // slice index in that plane, as the viewer counts (0-based)
  view: { normal: Vec3; up: Vec3 }; // camera direction when drawn (patient space)
  points: Vec3[];               // patient space, mm
  voxels: Vec3[];               // the same points as (fractional) voxel indices i, j, k
  closed?: boolean;             // outlines only
  text?: string;                // optional label shown with arrows
  review_status: ReviewStatus;
  author: string;
  reviewer?: string;
  reviewed?: string;            // ISO date-time of the last review decision
  notes?: string;
  created: string;
  modified: string;
}

export interface AnnotationFile {
  case: string;
  note?: string;
  grid: { shape: Vec3; spacing_mm: Vec3 };
  annotations: ImagingAnnotation[];
}

export const MAX_POINTS = 2000;
const ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const ANN_ID = /^a-[a-z0-9]{6,32}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

export function newAnnotationId(rand: () => number = Math.random): string {
  let s = "";
  for (let i = 0; i < 10; i++) s += Math.floor(rand() * 36).toString(36);
  return `a-${s}`;
}

/** Round for storage: 0.01 mm / 0.01 voxel is far below the 1.5 mm grid and keeps files diff-friendly. */
export const round2 = (v: number) => Math.round(v * 100) / 100;
export const roundVec = (v: ArrayLike<number>): Vec3 => [round2(v[0]), round2(v[1]), round2(v[2])];

/** The plane whose normal a camera direction is closest to (LPS: x = left, y = posterior, z = superior). */
export function planeForNormal(n: ArrayLike<number>): PlaneName {
  const a = [Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])];
  return a[2] >= a[0] && a[2] >= a[1] ? "axial" : a[1] >= a[0] ? "coronal" : "sagittal";
}

/**
 * Reviewer rules: a decision (approved, rejected) needs a reviewer name and date; draft annotations carry none.
 * Returns the annotation with review fields set for the new status.
 */
export function withReviewStatus(a: ImagingAnnotation, status: ReviewStatus, who: string, now: string): ImagingAnnotation {
  const out: ImagingAnnotation = { ...a, review_status: status, modified: now };
  if (status === "approved" || status === "rejected") {
    if (!who.trim()) throw new Error("Enter your name before approving or rejecting an annotation.");
    out.reviewer = who.trim();
    out.reviewed = now;
  } else {
    delete out.reviewer;
    delete out.reviewed;
  }
  return out;
}

/** Structural check of a whole file. Returns a list of problems (empty = valid). */
export function checkAnnotationFile(f: unknown, caseId?: string): string[] {
  const errs: string[] = [];
  const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
  const isVec = (x: unknown) => Array.isArray(x) && x.length === 3 && x.every((n) => typeof n === "number" && Number.isFinite(n));
  const isStr = (x: unknown, max = 200) => typeof x === "string" && x.length <= max;
  if (!isObj(f)) return ["not an object"];
  if (typeof f.case !== "string" || !ID.test(f.case)) errs.push("case: invalid id");
  if (caseId && f.case !== caseId) errs.push(`case: expected ${caseId}`);
  if (!isObj(f.grid) || !isVec(f.grid.shape) || !isVec(f.grid.spacing_mm)) errs.push("grid: needs shape and spacing_mm");
  if (f.note !== undefined && !isStr(f.note, 2000)) errs.push("note: must be text");
  if (!Array.isArray(f.annotations)) return [...errs, "annotations: must be a list"];
  if (f.annotations.length > 5000) errs.push("annotations: too many");
  const seen = new Set<string>();
  f.annotations.forEach((a: unknown, i: number) => {
    const at = `annotations[${i}]`;
    if (!isObj(a)) { errs.push(`${at}: not an object`); return; }
    if (typeof a.id !== "string" || !ANN_ID.test(a.id)) errs.push(`${at}.id: invalid`);
    else if (seen.has(a.id)) errs.push(`${at}.id: duplicate ${a.id}`);
    else seen.add(a.id);
    if (a.case !== f.case) errs.push(`${at}.case: must equal the file's case`);
    for (const k of ["series", "concept"] as const) if (typeof a[k] !== "string" || !ID.test(a[k] as string)) errs.push(`${at}.${k}: invalid id`);
    if (!(a.side === null || a.side === "left" || a.side === "right")) errs.push(`${at}.side: left, right or null`);
    if (!ANNOTATION_KINDS.includes(a.kind as AnnotationKind)) errs.push(`${at}.kind: invalid`);
    if (a.coordinate_space !== COORDINATE_SPACE) errs.push(`${at}.coordinate_space: must be ${COORDINATE_SPACE}`);
    if (!PLANE_NAMES.includes(a.plane as PlaneName)) errs.push(`${at}.plane: invalid`);
    if (!Number.isInteger(a.slice) || (a.slice as number) < 0) errs.push(`${at}.slice: must be a whole number ≥ 0`);
    if (!isObj(a.view) || !isVec(a.view.normal) || !isVec(a.view.up)) errs.push(`${at}.view: needs normal and up`);
    const pts = a.points, vox = a.voxels;
    if (!Array.isArray(pts) || !pts.length || pts.length > MAX_POINTS || !pts.every(isVec)) errs.push(`${at}.points: 1–${MAX_POINTS} [x, y, z] points`);
    if (!Array.isArray(vox) || !Array.isArray(pts) || vox.length !== pts.length || !vox.every(isVec)) errs.push(`${at}.voxels: one [i, j, k] per point`);
    const need = a.kind === "landmark" ? 1 : a.kind === "arrow" ? 2 : 3;
    if (Array.isArray(pts) && (a.kind === "outline" ? pts.length < need : pts.length !== need)) errs.push(`${at}.points: a ${a.kind} needs ${a.kind === "outline" ? "at least " : ""}${need}`);
    if (a.closed !== undefined && (typeof a.closed !== "boolean" || a.kind !== "outline")) errs.push(`${at}.closed: outlines only, true/false`);
    if (a.text !== undefined && !isStr(a.text)) errs.push(`${at}.text: up to 200 characters`);
    if (!REVIEW_STATUSES.includes(a.review_status as ReviewStatus)) errs.push(`${at}.review_status: invalid`);
    if (!isStr(a.author, 100)) errs.push(`${at}.author: text`);
    const decided = a.review_status === "approved" || a.review_status === "rejected";
    if (decided && !(isStr(a.reviewer, 100) && (a.reviewer as string).trim() && typeof a.reviewed === "string" && ISO.test(a.reviewed))) {
      errs.push(`${at}: ${a.review_status} needs reviewer and reviewed date`);
    }
    if (a.notes !== undefined && !isStr(a.notes, 2000)) errs.push(`${at}.notes: up to 2000 characters`);
    for (const k of ["created", "modified"] as const) if (typeof a[k] !== "string" || !ISO.test(a[k] as string)) errs.push(`${at}.${k}: ISO date-time (UTC)`);
  });
  return errs;
}

/** Serialise for disk: stable key order, one annotation per block, two-space indent. */
export function serialiseAnnotationFile(f: AnnotationFile): string {
  return JSON.stringify(f, null, 2) + "\n";
}
