"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";

import { headers } from "next/headers";
import { listLineEditorChapterHeadings } from "@/experts/line-editor/live-hard-cap.ts";
import { runLineEditorExecuteForManuscript } from "@/lib/line-editor-execute/run.ts";
import type { LineEditorExecuteUiResult } from "@/lib/line-editor-execute/types.ts";
import { getManuscriptReviewContext } from "@/lib/reviews.ts";

export type LineEditorChapterOption = {
  index: number;
  title: string;
};

/**
 * List CHAPTER headings for Line Editor ReviewScope chapter/scene/dialogue picks.
 */
export async function listLineEditorChaptersAction(
  manuscriptId: string,
): Promise<
  | { ok: true; chapters: LineEditorChapterOption[] }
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
  const chapters = listLineEditorChapterHeadings(ctx.extractedText).map((chapter) => ({
    index: chapter.index,
    title: chapter.title,
  }));
  return { ok: true, chapters };
}

/**
 * Production Line Editor live Execute Expert from the manuscript Expert Team UI.
 * Requires ReviewScope + spend ack. Does not start Literary Agent Publishing Workflow.
 */
export async function executeLineEditorAction(
  manuscriptId: string,
  reviewScope: string,
  ack: string,
  chapterIndices?: number[],
): Promise<LineEditorExecuteUiResult> {
  await assertManuscriptAccess(manuscriptId);
  const headerStore = await headers();
  return runLineEditorExecuteForManuscript({
    manuscriptId,
    reviewScope,
    ack,
    chapterIndices,
    secFetchSite: headerStore.get("sec-fetch-site"),
  });
}
