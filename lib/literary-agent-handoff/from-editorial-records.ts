/**
 * Map persisted Call C editorial rows into Literary Agent handoff inputs.
 */

import type { EditorialIssue, RevisionCandidate } from "@/lib/types.ts";
import { routeLiteraryAgentIssuesToEditors } from "./route-issues.ts";
import type {
  HandoffCandidateInput,
  HandoffIssueInput,
  LiteraryAgentHandoffPlan,
} from "./types.ts";

export function toHandoffIssueInput(issue: EditorialIssue): HandoffIssueInput {
  return {
    id: issue.id,
    text: issue.text,
    area: issue.area,
    severity: issue.severity,
    source_section: issue.source_section,
    success_criterion: issue.success_criterion,
  };
}

export function toHandoffCandidateInput(
  candidate: RevisionCandidate,
): HandoffCandidateInput {
  return {
    id: candidate.id,
    issue_id: candidate.issue_id,
    type: candidate.type,
    original: candidate.original,
    revised: candidate.revised,
    locator: candidate.locator,
    reason: candidate.reason,
  };
}

export function buildLiteraryAgentHandoffPlanFromRecords(args: {
  issues: EditorialIssue[];
  candidates: RevisionCandidate[];
  memoContent?: string | null;
}): LiteraryAgentHandoffPlan {
  return routeLiteraryAgentIssuesToEditors({
    issues: args.issues.map(toHandoffIssueInput),
    candidates: args.candidates.map(toHandoffCandidateInput),
    memoContent: args.memoContent,
  });
}
