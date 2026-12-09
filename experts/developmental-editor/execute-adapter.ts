/**
 * Developmental Editor Execute Expert adapter — dry-run harness + live gate checks.
 * Slice F: certified + selectable + bootstrapped. Live routes via live-execute (≤$2).
 * Publishes in-memory reviews with authoritative: false from the LA→DE handoff brief.
 */

import { getExpertCatalogEntry } from "@/lib/expert-catalog.ts";
import { developmentalEditorDefinitionV1 } from "@/lib/expert-registry/seed/developmental-editor.v1.ts";
import type { ExpertExecuteAdapter } from "@/lib/execute-expert/types.ts";
import {
  DEVELOPMENTAL_EDITOR_WORKFLOW_PHASES,
  DEVELOPMENTAL_EDITOR_WORKFLOW_TYPE,
} from "@/lib/execute-expert/types.ts";
import {
  DEVELOPMENTAL_EDITOR_DEFINITION_VERSION,
  DEVELOPMENTAL_EDITOR_DISPLAY_NAME,
  DEVELOPMENTAL_EDITOR_KEY,
  DEVELOPMENTAL_EDITOR_VERSION,
  type DevelopmentalEditorFinding,
  type DevelopmentalEditorReview,
} from "./contracts.ts";
import { briefForDevelopmentalEditorDryRun } from "./dry-run-scenarios.ts";
import { publishDevelopmentalEditorReviewDraft } from "./publish-draft.ts";
import { buildDevelopmentalEditorReviewFromBrief } from "./review-from-brief.ts";
import { isDevelopmentalEditorLiveExecutionAllowed } from "./live-flags.ts";
import { developmentalEditorRuntimeDefinition } from "./runtime-definition.ts";

/** Slice F: certified + selectable DE must keep catalog/runtime/registry aligned. */
export function assertDevelopmentalEditorCertifiedSelectable(): void {
  const runtime = developmentalEditorRuntimeDefinition();
  if (!runtime.enabled) {
    throw new Error("Developmental Editor runtime.enabled must be true when certified");
  }
  if (runtime.publishing_policy.authoritative !== false) {
    throw new Error(
      "Developmental Editor publishing_policy.authoritative must remain false until live publish lands",
    );
  }
  if (!developmentalEditorDefinitionV1().registry_metadata?.execution_wired) {
    throw new Error("Developmental Editor registry execution_wired must be true when certified");
  }
  const catalog = getExpertCatalogEntry("developmental_editor");
  if (
    !catalog ||
    catalog.availability !== "available" ||
    !catalog.selectionEnabled ||
    catalog.certificationStatus !== "certified"
  ) {
    throw new Error(
      "Developmental Editor catalog must be available / certified / selectable",
    );
  }
  if (!isDevelopmentalEditorLiveExecutionAllowed()) {
    throw new Error("Developmental Editor live execution gates must allow certified execution");
  }
}

/** @deprecated Use assertDevelopmentalEditorCertifiedSelectable after Slice F. */
export function assertDevelopmentalEditorRemainsUnwired(): void {
  assertDevelopmentalEditorCertifiedSelectable();
}

function findingReadModel(finding: DevelopmentalEditorFinding) {
  return {
    id: finding.finding_id,
    issue_type: finding.issue_type,
    severity: finding.severity,
    confidence: finding.confidence,
    observation: finding.observation,
    recommendation: finding.recommendation,
    success_criterion: finding.success_criterion,
    priority_rank: finding.priority_rank,
    source_issue_id: finding.source_issue_id,
  };
}

function bindManuscriptIdentity(
  review: DevelopmentalEditorReview,
  manuscript: {
    manuscript_id: string;
    manuscript_version_id: string;
    content_hash: string;
  },
): DevelopmentalEditorReview {
  return {
    ...review,
    manuscript_id: manuscript.manuscript_id,
    manuscript_version_id: manuscript.manuscript_version_id,
    content_hash: manuscript.content_hash,
    authoritative: false,
  };
}

export function createDevelopmentalEditorExecuteAdapter(): ExpertExecuteAdapter {
  assertDevelopmentalEditorCertifiedSelectable();
  return {
    expert_key: DEVELOPMENTAL_EDITOR_KEY,
    supports_dry_run: true,
    supports_live: true,
    phases: DEVELOPMENTAL_EDITOR_WORKFLOW_PHASES,
    async runDryRun({ request }) {
      const brief = briefForDevelopmentalEditorDryRun(request.dry_run_scenario);
      const draft = buildDevelopmentalEditorReviewFromBrief({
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
      const published = publishDevelopmentalEditorReviewDraft(bound);

      if (!published.ok) {
        return {
          expert_version: DEVELOPMENTAL_EDITOR_VERSION,
          workflow_type: DEVELOPMENTAL_EDITOR_WORKFLOW_TYPE,
          workflow_definition_version: DEVELOPMENTAL_EDITOR_DEFINITION_VERSION,
          findings: bound.findings,
          candidate_canon_delta: [],
          entity_ambiguities: [],
          validation: published.validation,
          read_model: {
            expert_display_name: DEVELOPMENTAL_EDITOR_DISPLAY_NAME,
            expert_key: DEVELOPMENTAL_EDITOR_KEY,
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
        expert_version: DEVELOPMENTAL_EDITOR_VERSION,
        workflow_type: DEVELOPMENTAL_EDITOR_WORKFLOW_TYPE,
        workflow_definition_version: DEVELOPMENTAL_EDITOR_DEFINITION_VERSION,
        findings: published.review.findings,
        candidate_canon_delta: [],
        entity_ambiguities: [],
        validation: { ok: true, errors: [] },
        read_model: {
          expert_display_name: DEVELOPMENTAL_EDITOR_DISPLAY_NAME,
          expert_key: DEVELOPMENTAL_EDITOR_KEY,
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
