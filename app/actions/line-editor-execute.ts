"use server";

import { headers } from "next/headers";
import { runLineEditorExecuteForManuscript } from "@/lib/line-editor-execute/run.ts";
import type { LineEditorExecuteUiResult } from "@/lib/line-editor-execute/types.ts";

/**
 * Production Line Editor live Execute Expert from the manuscript Expert Team UI.
 * Requires ReviewScope + spend ack. Does not start Literary Agent Publishing Workflow.
 */
export async function executeLineEditorAction(
  manuscriptId: string,
  reviewScope: string,
  ack: string,
): Promise<LineEditorExecuteUiResult> {
  const headerStore = await headers();
  return runLineEditorExecuteForManuscript({
    manuscriptId,
    reviewScope,
    ack,
    secFetchSite: headerStore.get("sec-fetch-site"),
  });
}
