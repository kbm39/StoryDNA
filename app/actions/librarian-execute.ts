"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";

import { headers } from "next/headers";
import { listLibrarianChapterHeadings } from "@/experts/librarian/live-hard-cap.ts";
import { runLibrarianExecuteForManuscript } from "@/lib/librarian-execute/run.ts";
import type { LibrarianExecuteUiResult } from "@/lib/librarian-execute/types.ts";
import { getManuscriptReviewContext } from "@/lib/reviews.ts";

export type LibrarianChapterOption = {
  index: number;
  title: string;
};

/**
 * List CHAPTER headings for Librarian ReviewScope chapter/scene picks.
 */
export async function listLibrarianChaptersAction(
  manuscriptId: string,
): Promise<
  | { ok: true; chapters: LibrarianChapterOption[] }
  | { ok: false; error_message: string }
> {
  await assertManuscriptAccess(manuscriptId);
  if (typeof manuscriptId !== "string" || !manuscriptId.trim()) {
    return { ok: false, error_message: "A manuscript id is required." };
  }
  const ctx = await getManuscriptReviewContext(manuscriptId.trim());
  if (!ctx?.extractedText?.trim()) {
    return {
      ok: false,
      error_message: "This manuscript has no extracted text for chapter selection.",
    };
  }
  const chapters = listLibrarianChapterHeadings(ctx.extractedText).map((chapter) => ({
    index: chapter.index,
    title: chapter.title,
  }));
  return { ok: true, chapters };
}

/**
 * Production Librarian live Execute Expert from the manuscript Expert Team UI.
 * Requires ReviewScope + spend ack. Does not start Literary Agent Publishing Workflow.
 */
export async function executeLibrarianAction(
  manuscriptId: string,
  reviewScope: string,
  ack: string,
  chapterIndices?: number[],
): Promise<LibrarianExecuteUiResult> {
  await assertManuscriptAccess(manuscriptId);
  const headerStore = await headers();
  return runLibrarianExecuteForManuscript({
    manuscriptId,
    reviewScope,
    ack,
    chapterIndices,
    secFetchSite: headerStore.get("sec-fetch-site"),
  });
}
