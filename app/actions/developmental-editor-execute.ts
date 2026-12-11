"use server";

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
): Promise<DevelopmentalEditorExecuteUiResult> {
  const headerStore = await headers();
  return runDevelopmentalEditorExecuteForManuscript({
    manuscriptId,
    ack,
    secFetchSite: headerStore.get("sec-fetch-site"),
  });
}
