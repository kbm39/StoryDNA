/**
 * $0 replay of saved da1cb4fb observations.
 * Does not call a provider. Does not rewrite official reports.
 */

import { countRepeatedObjectContinuityChains } from "../object-continuity.ts";
import { diagnoseAllV2Pairs } from "../opus-v2-full-manuscript-eval/runner.ts";
import { collectPhase1ReviewCandidates } from "./cluster.ts";
import { presentReviewRecommendedModel } from "./present.ts";
import {
  loadSavedDa1cb4fbObservations,
  officialDa1cb4fbReportUnchanged,
} from "./saved-da1cb4fb.ts";
import type { ArchivistReviewDecisionStore } from "./types.ts";

export {
  DA1CB4FB_OFFICIAL_REPORT_RELATIVE,
  DA1CB4FB_RUN_STATE_RELATIVE,
  DA1CB4FB_WORKFLOW_ID,
  loadSavedDa1cb4fbObservations,
  officialDa1cb4fbReportUnchanged,
} from "./saved-da1cb4fb.ts";

export function replaySavedDa1cb4fbReviewRecommended(args?: {
  root?: string;
  decisions?: ArchivistReviewDecisionStore;
}) {
  const loaded = loadSavedDa1cb4fbObservations(args?.root);
  if (!loaded.ok) return { ok: false as const, reason: loaded.reason };
  const diagnoses = diagnoseAllV2Pairs(loaded.observations);
  const candidates = collectPhase1ReviewCandidates({
    observations: loaded.observations,
    manuscriptId: loaded.manuscript_id,
    manuscriptVersionId: loaded.manuscript_version_id,
    sourceWorkflowId: loaded.workflow_id,
    decisions: args?.decisions,
  });
  return {
    ok: true as const,
    workflow_id: loaded.workflow_id,
    observation_count: loaded.observations.length,
    as_comparable: diagnoses.filter((row) => row.eligibility === "comparable").length,
    am_object_chains: countRepeatedObjectContinuityChains(loaded.observations),
    review_recommended_cards: candidates.length,
    candidates,
    model: presentReviewRecommendedModel({
      manuscriptId: loaded.manuscript_id,
      manuscriptVersionId: loaded.manuscript_version_id,
      sourceWorkflowId: loaded.workflow_id,
      candidates,
    }),
    official_report: officialDa1cb4fbReportUnchanged(args?.root),
  };
}
