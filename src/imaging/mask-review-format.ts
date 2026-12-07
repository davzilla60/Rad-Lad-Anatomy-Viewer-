// Mask review records (spec 5.3 level 2, 5.4 "importing masks", 8.3). TotalSegmentator masks are automatic
// segmentations, so none is treated as verified until a named reviewer accepts it. One file per case:
// data/imaging/mask-reviews/<case>.json. Each review is tied to the checksum of the labels file it was made on, so a
// re-exported or different mask file shows earlier decisions as out of date instead of silently reusing them.
// Used by the CT page, the dev-server save endpoint (vite.config.ts) and the tests; the schema
// data/schemas/imaging-mask-reviews.schema.json says the same for `npm run validate`.

export const MASK_STATUSES = ["unreviewed", "in_review", "accepted", "needs_correction", "rejected"] as const;
export type MaskStatus = (typeof MASK_STATUSES)[number];
/** Decisions: these need a reviewer name and date. */
export const MASK_DECISIONS: readonly MaskStatus[] = ["accepted", "needs_correction", "rejected"];

export const MASK_ISSUES = [
  "boundary_inaccurate", "under_segmented", "over_segmented", "leaks_into_neighbour",
  "missing_slices", "wrong_side", "wrong_structure", "artefact",
] as const;
export type MaskIssue = (typeof MASK_ISSUES)[number];

export interface MaskReview {
  label_value: number;          // voxel value in labels.nii.gz
  label: string;                // source label name (e.g. TotalSegmentator "humerus_right")
  side: "left" | "right" | null;
  concepts: string[];           // Rad-Lad concept ids the label maps to
  labels_sha256: string;        // checksum of the labels file this decision was made on
  status: MaskStatus;
  issues: MaskIssue[];
  notes?: string;
  reviewer?: string;
  reviewed?: string;            // ISO date-time of the decision
  modified: string;
}

export interface MaskReviewFile {
  case: string;
  note?: string;
  reviews: MaskReview[];
}

const ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const SHA = /^[0-9a-f]{64}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/**
 * Reviewer rules:
 * - accepted, needs correction and rejected need a reviewer name, and record it with the date;
 * - needs correction and rejected need at least one issue or a note saying what is wrong;
 * - accepted cannot list issues (a mask with issues needs correction).
 * Returns the review with fields set for the new status; throws with a message for the person if a rule fails.
 */
export function withMaskStatus(r: MaskReview, status: MaskStatus, who: string, now: string): MaskReview {
  const out: MaskReview = { ...r, status, modified: now };
  if (MASK_DECISIONS.includes(status)) {
    if (!who.trim()) throw new Error("Enter your name before accepting, flagging or rejecting a mask.");
    if (status !== "accepted" && !r.issues.length && !r.notes?.trim()) throw new Error("Tick an issue or write a note saying what is wrong first.");
    if (status === "accepted" && r.issues.length) throw new Error("Untick the issues first, or choose “Needs correction”.");
    out.reviewer = who.trim();
    out.reviewed = now;
  } else {
    delete out.reviewer;
    delete out.reviewed;
  }
  return out;
}

/** A fresh, undecided review for a label. */
export function blankMaskReview(row: { value: number; label: string; side: "left" | "right" | null; concepts: string[] }, sha256: string, now: string): MaskReview {
  return { label_value: row.value, label: row.label, side: row.side, concepts: [...row.concepts], labels_sha256: sha256, status: "unreviewed", issues: [], modified: now };
}

/** True when the review was made on a different labels file than the one now loaded. */
export const isStale = (r: MaskReview, sha256: string) => r.labels_sha256 !== sha256;

/** Structural check of a whole file. Returns a list of problems (empty = valid). */
export function checkMaskReviewFile(f: unknown, caseId?: string): string[] {
  const errs: string[] = [];
  const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
  const isStr = (x: unknown, max: number) => typeof x === "string" && x.length <= max;
  if (!isObj(f)) return ["not an object"];
  if (typeof f.case !== "string" || !ID.test(f.case)) errs.push("case: invalid id");
  if (caseId && f.case !== caseId) errs.push(`case: expected ${caseId}`);
  if (f.note !== undefined && !isStr(f.note, 2000)) errs.push("note: must be text");
  if (!Array.isArray(f.reviews)) return [...errs, "reviews: must be a list"];
  if (f.reviews.length > 1000) errs.push("reviews: too many");
  const seen = new Set<number>();
  f.reviews.forEach((r: unknown, i: number) => {
    const at = `reviews[${i}]`;
    if (!isObj(r)) { errs.push(`${at}: not an object`); return; }
    const v = r.label_value;
    if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 65535) errs.push(`${at}.label_value: whole number 1–65535`);
    else if (seen.has(v as number)) errs.push(`${at}.label_value: duplicate ${v}`);
    else seen.add(v as number);
    if (!isStr(r.label, 120) || !(r.label as string).trim()) errs.push(`${at}.label: text`);
    if (!(r.side === null || r.side === "left" || r.side === "right")) errs.push(`${at}.side: left, right or null`);
    if (!Array.isArray(r.concepts) || !r.concepts.every((c) => typeof c === "string" && ID.test(c))) errs.push(`${at}.concepts: list of concept ids`);
    if (typeof r.labels_sha256 !== "string" || !SHA.test(r.labels_sha256)) errs.push(`${at}.labels_sha256: 64 hex characters`);
    if (!MASK_STATUSES.includes(r.status as MaskStatus)) errs.push(`${at}.status: invalid`);
    const issues = r.issues;
    if (!Array.isArray(issues) || !issues.every((x) => MASK_ISSUES.includes(x as MaskIssue)) || new Set(issues).size !== issues.length) {
      errs.push(`${at}.issues: list of known issues, no repeats`);
    }
    if (r.notes !== undefined && !isStr(r.notes, 2000)) errs.push(`${at}.notes: up to 2000 characters`);
    const decided = MASK_DECISIONS.includes(r.status as MaskStatus);
    if (decided && !(isStr(r.reviewer, 100) && (r.reviewer as string).trim() && typeof r.reviewed === "string" && ISO.test(r.reviewed))) {
      errs.push(`${at}: ${r.status} needs reviewer and reviewed date`);
    }
    if (!decided && (r.reviewer !== undefined || r.reviewed !== undefined)) errs.push(`${at}: reviewer and reviewed are only for decisions`);
    const hasIssues = Array.isArray(issues) && issues.length > 0;
    if ((r.status === "needs_correction" || r.status === "rejected") && !hasIssues && !(typeof r.notes === "string" && r.notes.trim())) {
      errs.push(`${at}: ${r.status} needs an issue or a note`);
    }
    if (r.status === "accepted" && hasIssues) errs.push(`${at}: accepted cannot list issues`);
    if (typeof r.modified !== "string" || !ISO.test(r.modified)) errs.push(`${at}.modified: ISO date-time (UTC)`);
  });
  return errs;
}

export function serialiseMaskReviewFile(f: MaskReviewFile): string {
  return JSON.stringify({ ...f, reviews: [...f.reviews].sort((a, b) => a.label_value - b.label_value) }, null, 2) + "\n";
}
