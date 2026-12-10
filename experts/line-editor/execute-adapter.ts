/**
 * Line Editor Execute Expert adapter — dry-run harness + live gate checks.
 * Slice F: certified + selectable + bootstrapped. Live routes via live-execute (≤$2).
 * Publishes in-memory reviews with authoritative: false from the LA→Line handoff brief.
 */

import { getExpertCatalogEntry } from "@/lib/expert-catalog.ts";
import { lineEditorDefinitionV1 } from "@/lib/expert-registry/seed/line-editor.v1.ts";
import type { ExpertExecuteAdapter } from "@/lib/execute-expert/types.ts";
import {
  LINE_EDITOR_WORKFLOW_PHASES,
  LINE_EDITOR_WORKFLOW_TYPE,
} from "@/lib/execute-expert/types.ts";
import {
  LINE_EDITOR_DEFINITION_VERSION,
  LINE_EDITOR_DISPLAY_NAME,
  LINE_EDITOR_KEY,
  LINE_EDITOR_VERSION,
  type LineEditorFinding,
  type LineEditorReview,
} from "./contracts.ts";
import { briefForLineEditorDryRun } from "./dry-run-scenarios.ts";
import { publishLineEditorReviewDraft } from "./publish-draft.ts";
import { buildLineEditorReviewFromBrief } from "./review-from-brief.ts";
import { isLineEditorLiveExecutionAllowed } from "./live-flags.ts";
import { lineEditorRuntimeDefinition } from "./runtime-definition.ts";

/** Slice F: certified + selectable LE must keep catalog/runtime/registry aligned. */
export function assertLineEditorCertifiedSelectable(): void {
  const runtime = lineEditorRuntimeDefinition();
  if (!runtime.enabled) {
    throw new Error("Line Editor runtime.enabled must be true when certified");
  }
  if (runtime.publishing_policy.authoritative !== false) {
    throw new Error(
      "Line Editor publishing_policy.authoritative must remain false until live publish lands",
    );
  }
  if (!lineEditorDefinitionV1().registry_metadata?.execution_wired) {
    throw new Error("Line Editor registry execution_wired must be true when certified");
  }
  const catalog = getExpertCatalogEntry("line_editor");
  if (
    !catalog ||
    catalog.availability !== "available" ||
    !catalog.selectionEnabled ||
    catalog.certificationStatus !== "certified"
  ) {
    throw new Error("Line Editor catalog must be available / certified / selectable");
  }
  if (!isLineEditorLiveExecutionAllowed()) {
    throw new Error("Line Editor live execution gates must allow certified execution");
  }
}

/** @deprecated Use assertLineEditorCertifiedSelectable after Slice F. */
export function assertLineEditorRemainsUnwired(): void {
  assertLineEditorCertifiedSelectable();
}

function findingReadModel(finding: LineEditorFinding) {
  return {
    id: finding.finding_id,
    issue_type: finding.issue_type,
    severity: finding.severity,
    confidence: finding.confidence,
    observation: finding.observation,
    recommendation: finding.recommendation,
    suggested_alternatives: finding.suggested_alternatives ?? [],
    success_criterion: finding.success_criterion,
    priority_rank: finding.priority_rank,
    source_issue_id: finding.source_issue_id,
  };
}

function bindManuscriptIdentity(
  review: LineEditorReview,
  manuscript: {
    manuscript_id: string;
    manuscript_version_id: string;
    content_hash: string;
  },
): LineEditorReview {
  return {
    ...review,
    manuscript_id: manuscript.manuscript_id,
    manuscript_version_id: manuscript.manuscript_version_id,
    content_hash: manuscript.content_hash,
    authoritative: false,
  };
}

export function createLineEditorExecuteAdapter(): ExpertExecuteAdapter {
  assertLineEditorCertifiedSelectable();
  return {
    expert_key: LINE_EDITOR_KEY,
    supports_dry_run: true,
    supports_live: true,
    phases: LINE_EDITOR_WORKFLOW_PHASES,
    async runDryRun({ request }) {
      const brief = briefForLineEditorDryRun(request.dry_run_scenario);
      const draft = buildLineEditorReviewFromBrief({
        brief,
        manuscript_id: request.manuscript_id,
        manuscript_version_id: request.manuscript_version_id,
        content_hash: request.content_hash,
        source: "literary_agent_handoff",
      });
      const bound = bindManuscriptIdentity(draft, {
        manuscript_id: request.manuscript_id,
        manuscript_version_id: request.manuscript_version_id,
        content_hash: request.content_hash,
      });
      const published = publishLineEditorReviewDraft(bound);

      if (!published.ok) {
        return {
          expert_version: LINE_EDITOR_VERSION,
          workflow_type: LINE_EDITOR_WORKFLOW_TYPE,
          workflow_definition_version: LINE_EDITOR_DEFINITION_VERSION,
          findings: bound.findings,
          candidate_canon_delta: [],
          entity_ambiguities: [],
          validation: published.validation,
          read_model: {
            expert_display_name: LINE_EDITOR_DISPLAY_NAME,
            expert_key: LINE_EDITOR_KEY,
            execution_mode: "dry_run",
            status: "failed",
            cost_usd: 0,
            cost_status: "exact",
            authoritative: false,
            published_draft: false,
            findings: bound.findings.map(findingReadModel),
            validation_ok: false,
            intake_brief_entry_count: bound.intake_brief_entry_count,
            priority: bound.priority,
            summary: bound.summary,
          },
        };
      }

      return {
        expert_version: LINE_EDITOR_VERSION,
        workflow_type: LINE_EDITOR_WORKFLOW_TYPE,
        workflow_definition_version: LINE_EDITOR_DEFINITION_VERSION,
        findings: published.review.findings,
        candidate_canon_delta: [],
        entity_ambiguities: [],
        validation: { ok: true, errors: [] },
        read_model: {
          expert_display_name: LINE_EDITOR_DISPLAY_NAME,
          expert_key: LINE_EDITOR_KEY,
          execution_mode: "dry_run",
          status: "completed",
          cost_usd: 0,
          cost_status: "exact",
          authoritative: false,
          published_draft: true,
          findings: published.review.findings.map(findingReadModel),
          validation_ok: true,
          intake_brief_entry_count: published.review.intake_brief_entry_count,
          priority: published.review.priority,
          summary: published.review.summary,
        },
      };
    },
  };
}
