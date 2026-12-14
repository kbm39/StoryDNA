"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";

import { headers } from "next/headers";
import { runDevelopmentalEditorDryDraftForManuscript } from "@/lib/developmental-editor-dry-draft/run.ts";
import type { DevelopmentalEditorDryDraftUiResult } from "@/lib/developmental-editor-dry-draft/types.ts";

/**
 * Local/dev Developmental Editor dry draft only.
 * Requires explicit spend ack. Does not enable Execute Expert or catalog selection.
 */
export async function runDevelopmentalEditorDryDraftAction(
  manuscriptId: string,
  ack: string,
): Promise<DevelopmentalEditorDryDraftUiResult> {
  await assertManuscriptAccess(manuscriptId);
  const headerStore = await headers();
  return runDevelopmentalEditorDryDraftForManuscript({
    manuscriptId,
    ack,
    secFetchSite: headerStore.get("sec-fetch-site"),
  });
}
