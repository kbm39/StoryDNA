"use client";

import { listDecisionRecords } from "@/app/actions/decisions.ts";
import { currentDecisions, type DecisionRecord } from "./decisions.ts";

/**
 * One fetch per manuscript per page view, shared by every finding card.
 * Cards update the cache after recording and broadcast a change event.
 */
export const DECISIONS_CHANGED_EVENT = "storydna:decisions-changed";

const cache = new Map<string, Promise<Map<string, DecisionRecord>>>();

export function decisionsFor(manuscriptId: string): Promise<Map<string, DecisionRecord>> {
  let p = cache.get(manuscriptId);
  if (!p) {
    p = listDecisionRecords(manuscriptId).then((res) => (res.ok ? currentDecisions(res.records) : new Map()));
    cache.set(manuscriptId, p);
  }
  return p;
}

export async function rememberDecision(manuscriptId: string, record: DecisionRecord): Promise<void> {
  const map = await decisionsFor(manuscriptId);
  if (record.decision === "reopened") map.delete(record.finding_key);
  else map.set(record.finding_key, record);
  window.dispatchEvent(new CustomEvent(DECISIONS_CHANGED_EVENT, { detail: { manuscriptId } }));
}
