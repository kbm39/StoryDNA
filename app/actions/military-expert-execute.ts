"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";

import { headers } from "next/headers";
import { listMilitaryExpertChapterHeadings } from "@/experts/military-expert/live-hard-cap.ts";
import { runMilitaryExpertExecuteForManuscript } from "@/lib/military-expert-execute/run.ts";
import type { MilitaryExpertExecuteUiResult } from "@/lib/military-expert-execute/types.ts";
import { getManuscriptReviewContext } from "@/lib/reviews.ts";

export type MilitaryExpertChapterOption = {
  index: number;
  title: string;
};

/**
 * List CHAPTER headings for Military Expert ReviewScope chapter/scene picks.
 */
export async function listMilitaryExpertChaptersAction(
  manuscriptId: string,
): Promise<
  | { ok: true; chapters: MilitaryExpertChapterOption[] }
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
  const chapters = listMilitaryExpertChapterHeadings(ctx.extractedText).map((chapter) => ({
    index: chapter.index,
    title: chapter.title,
  }));
  return { ok: true, chapters };
}

/**
 * Production Military Expert live Execute Expert from the manuscript Expert Team UI.
 * Requires ReviewScope + spend ack. Does not start Literary Agent Publishing Workflow.
 */
export async function executeMilitaryExpertAction(
  manuscriptId: string,
  reviewScope: string,
  ack: string,
  chapterIndices?: number[],
): Promise<MilitaryExpertExecuteUiResult> {
  await assertManuscriptAccess(manuscriptId);
  const headerStore = await headers();
  return runMilitaryExpertExecuteForManuscript({
    manuscriptId,
    reviewScope,
    ack,
    chapterIndices,
    secFetchSite: headerStore.get("sec-fetch-site"),
  });
}
