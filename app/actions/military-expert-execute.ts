"use server";

import { headers } from "next/headers";
import { runMilitaryExpertExecuteForManuscript } from "@/lib/military-expert-execute/run.ts";
import type { MilitaryExpertExecuteUiResult } from "@/lib/military-expert-execute/types.ts";

/**
 * Production Military Expert live Execute Expert from the manuscript Expert Team UI.
 * Requires ReviewScope + spend ack. Does not start Literary Agent Publishing Workflow.
 */
export async function executeMilitaryExpertAction(
  manuscriptId: string,
  reviewScope: string,
  ack: string,
): Promise<MilitaryExpertExecuteUiResult> {
  const headerStore = await headers();
  return runMilitaryExpertExecuteForManuscript({
    manuscriptId,
    reviewScope,
    ack,
    secFetchSite: headerStore.get("sec-fetch-site"),
  });
}
