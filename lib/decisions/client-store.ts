"use client";

import { listDecisionRecords } from "@/app/actions/decisions.ts";
import { currentDecisions, raiseSightings, type DecisionRecord } from "./decisions.ts";

/**
 * One fetch per manuscript per page view, shared by every finding card.
 * Cards update the cache after recording and broadcast a change event.
 */
export const DECISIONS_CHANGED_EVENT = "storydna:decisions-changed";

interface DecisionState {
  current: Map<string, DecisionRecord>;
  sightings: Map<string, Set<string>>;
}

const cache = new Map<string, Promise<DecisionState>>();

export function decisionStateFor(manuscriptId: string): Promise<DecisionState> {
  let p = cache.get(manuscriptId);
  if (!p) {
    p = listDecisionRecords(manuscriptId).then((res) =>
      res.ok
        ? { current: currentDecisions(res.records), sightings: raiseSightings(res.records) }
        : { current: new Map(), sightings: new Map() },
    );
    cache.set(manuscriptId, p);
  }
  return p;
}

export async function decisionsFor(manuscriptId: string): Promise<Map<string, DecisionRecord>> {
  return (await decisionStateFor(manuscriptId)).current;
}

export async function rememberDecision(manuscriptId: string, record: DecisionRecord): Promise<void> {
  const state = await decisionStateFor(manuscriptId);
  if (record.finding_id) {
    if (!state.sightings.has(record.finding_key)) state.sightings.set(record.finding_key, new Set());
    state.sightings.get(record.finding_key)!.add(`${record.expert_key}:${record.finding_id}`);
  }
  if (record.decision === "raised_again") {
    // A sighting only; the current decision stands.
  } else if (record.decision === "reopened") state.current.delete(record.finding_key);
  else state.current.set(record.finding_key, record);
  window.dispatchEvent(new CustomEvent(DECISIONS_CHANGED_EVENT, { detail: { manuscriptId } }));
}
