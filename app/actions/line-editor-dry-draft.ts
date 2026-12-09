"use server";

import { headers } from "next/headers";
import { runLineEditorDryDraftForManuscript } from "@/lib/line-editor-dry-draft/run.ts";
import type { LineEditorDryDraftUiResult } from "@/lib/line-editor-dry-draft/types.ts";

/**
 * Local/dev Line Editor dry draft only.
 * Requires explicit spend ack. Does not enable Execute Expert or catalog selection.
 */
export async function runLineEditorDryDraftAction(
  manuscriptId: string,
  ack: string,
): Promise<LineEditorDryDraftUiResult> {
  const headerStore = await headers();
  return runLineEditorDryDraftForManuscript({
    manuscriptId,
    ack,
    secFetchSite: headerStore.get("sec-fetch-site"),
  });
}
