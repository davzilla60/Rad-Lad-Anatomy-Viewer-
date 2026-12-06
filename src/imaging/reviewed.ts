// What a learner may see on a case (spec 5.3 levels 1 and 2, 8.3): only annotations a named reviewer approved, and
// only masks a named reviewer accepted on the labels file now loaded. Everything else (drafts, in review, rejected,
// needs correction, out of date) stays in the editor. Shared by the CT page's learner view and the 3D atlas.
import type { AnnotationFile, ImagingAnnotation } from "./annotation-format";
import { isStale, type MaskReview, type MaskReviewFile } from "./mask-review-format";

export interface ReviewedCase {
  annotations: ImagingAnnotation[]; // approved only
  masks: MaskReview[];              // accepted on the current labels file only
}

/** Approved annotations with a reviewer name and date (a hand-edited file without them does not count). */
export function approvedAnnotations(f: AnnotationFile | null): ImagingAnnotation[] {
  return (f?.annotations ?? []).filter((a) => a.review_status === "approved" && !!a.reviewer?.trim() && !!a.reviewed);
}

/** Accepted masks with a reviewer, made on the labels file whose checksum is `labelsSha256`. */
export function acceptedMasks(f: MaskReviewFile | null, labelsSha256: string): MaskReview[] {
  return (f?.reviews ?? []).filter((r) => r.status === "accepted" && !!r.reviewer?.trim() && !!r.reviewed && !isStale(r, labelsSha256));
}

export function reviewedCase(ann: AnnotationFile | null, masks: MaskReviewFile | null, labelsSha256: string): ReviewedCase {
  return { annotations: approvedAnnotations(ann), masks: acceptedMasks(masks, labelsSha256) };
}

/**
 * The reviewed items for one structure. With a side, items on that side and midline items come first; items on the
 * other side are kept (a learner may still want them) but listed after.
 */
export function reviewedFor(rc: ReviewedCase, concept: string, side?: string | null): ReviewedCase {
  const rank = (s: string | null) => (side && s === side ? 0 : s === null ? 1 : 2);
  return {
    annotations: rc.annotations.filter((a) => a.concept === concept).sort((a, b) => rank(a.side) - rank(b.side)),
    masks: rc.masks.filter((m) => m.concepts.includes(concept)).sort((a, b) => rank(a.side) - rank(b.side)),
  };
}

/**
 * Load a case's reviewed items through the dev server (annotation and mask review files, and the exported case's
 * labels checksum). Development only, like the case itself: builds have none of these endpoints.
 */
export async function loadReviewedCase(caseId: string, base = "./"): Promise<ReviewedCase> {
  const get = async <T>(url: string): Promise<T | null> => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      return res.ok ? ((await res.json()) as T) : null;
    } catch { return null; }
  };
  const [ann, masks, exp] = await Promise.all([
    get<AnnotationFile>(`${base}__dev/annotations/${caseId}`),
    get<MaskReviewFile>(`${base}__dev/mask-reviews/${caseId}`),
    get<{ labels?: { sha256?: string } }>(`${base}local-imaging/${caseId}/case.json`),
  ]);
  return reviewedCase(ann, masks, exp?.labels?.sha256 ?? "");
}
