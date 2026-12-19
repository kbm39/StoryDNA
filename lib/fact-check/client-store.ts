"use client";

import { listFactChecks, type FactCheckSummary } from "@/app/actions/fact-check.ts";

/**
 * One fetch per manuscript per page view, shared by every finding card and
 * the "Check facts" panel. A new run replaces the cache and broadcasts.
 */
export const FACT_CHECKS_CHANGED_EVENT = "storydna:fact-checks-changed";

const EMPTY: FactCheckSummary = { checkedAt: null, note: null, costUsd: null, stale: false, reviewReady: true, skipList: [], checks: [] };
const cache = new Map<string, Promise<FactCheckSummary>>();

export function factChecksFor(manuscriptId: string): Promise<FactCheckSummary> {
  let p = cache.get(manuscriptId);
  if (!p) {
    p = listFactChecks(manuscriptId)
      .then((res) => (res.ok ? res : EMPTY))
      .catch(() => EMPTY);
    cache.set(manuscriptId, p);
  }
  return p;
}

export function replaceFactChecks(manuscriptId: string, summary: FactCheckSummary): void {
  cache.set(manuscriptId, Promise.resolve(summary));
  window.dispatchEvent(new Event(FACT_CHECKS_CHANGED_EVENT));
}
