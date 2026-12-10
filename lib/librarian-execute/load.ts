import "server-only";

import { isValidContentHash } from "@/lib/execute-expert/pin.ts";
import { getManuscriptMeta, getManuscriptReviewContext } from "@/lib/reviews.ts";
import type {
  LibrarianExecuteSnapshot,
  LibrarianExecuteUiFailure,
} from "./types.ts";

function fail(
  error_code: LibrarianExecuteUiFailure["error_code"],
  error_message: string,
): LibrarianExecuteUiFailure {
  return { ok: false, error_code, error_message };
}

/**
 * Load manuscript pin + text for Librarian Execute Expert.
 * No Literary Agent handoff brief — intake_brief is always null.
 */
export async function loadLibrarianExecuteSnapshot(
  manuscriptId: string,
): Promise<LibrarianExecuteSnapshot | LibrarianExecuteUiFailure> {
  const meta = await getManuscriptMeta(manuscriptId);
  if (!meta) {
    return fail("manuscript_not_found", "Manuscript not found.");
  }

  const ctx = await getManuscriptReviewContext(manuscriptId);
  if (!ctx?.extractedText?.trim()) {
    return fail(
      "no_manuscript_text",
      "This manuscript has no extracted text for Librarian Execute Expert.",
    );
  }
  if (!ctx.manuscriptVersionId) {
    return fail(
      "version_not_found",
      "This manuscript has no current version to pin for Execute Expert.",
    );
  }
  const contentHash = (ctx.contentHash ?? "").trim();
  if (!isValidContentHash(contentHash)) {
    return fail(
      "content_hash_missing",
      "This manuscript version has no valid content hash.",
    );
  }

  return {
    title: meta.title || "Untitled manuscript",
    manuscript_id: meta.id,
    manuscript_version_id: ctx.manuscriptVersionId,
    content_hash: contentHash,
    manuscript_text: ctx.extractedText,
    series_id: meta.series_id ?? null,
    series_order: meta.series_order ?? null,
    intake_brief: null,
  };
}
