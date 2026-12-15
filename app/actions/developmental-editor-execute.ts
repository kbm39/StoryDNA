"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";

import { headers } from "next/headers";
import { runDevelopmentalEditorExecuteForManuscript } from "@/lib/developmental-editor-execute/run.ts";
import type { DevelopmentalEditorExecuteUiResult } from "@/lib/developmental-editor-execute/types.ts";

/**
 * Production Developmental Editor live Execute Expert from the manuscript Expert Team UI.
 * Requires spend ack. Does not start Literary Agent Publishing Workflow.
 */
export async function executeDevelopmentalEditorAction(
  manuscriptId: string,
  ack: string,
  chapterIndices?: number[],
): Promise<DevelopmentalEditorExecuteUiResult> {
  await assertManuscriptAccess(manuscriptId);
  const headerStore = await headers();
  return runDevelopmentalEditorExecuteForManuscript({
    manuscriptId,
    ack,
    chapterIndices,
    secFetchSite: headerStore.get("sec-fetch-site"),
  });
}
