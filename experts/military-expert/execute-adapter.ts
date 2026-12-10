/**
 * Military Expert Execute Expert adapter — dry-run harness + live gate checks.
 * Certified + selectable + bootstrapped. Live routes via live-execute (≤$2).
 * Publishes in-memory reviews with authoritative: false.
 */

import { getExpertCatalogEntry } from "@/lib/expert-catalog.ts";
import { militaryExpertRegistryDefinitionV1 } from "@/lib/expert-registry/seed/military-expert-registry.v1.ts";
import type { ExpertExecuteAdapter } from "@/lib/execute-expert/types.ts";
import {
  MILITARY_EXPERT_WORKFLOW_PHASES,
  MILITARY_EXPERT_WORKFLOW_TYPE,
} from "@/lib/execute-expert/types.ts";
import {
  MILITARY_EXPERT_DEFINITION_VERSION,
  MILITARY_EXPERT_DISPLAY_NAME,
  MILITARY_EXPERT_KEY,
  MILITARY_EXPERT_VERSION,
  type MilitaryExpertFinding,
  type MilitaryExpertReview,
} from "./contracts.ts";
import { buildValidMilitaryExpertReview } from "./fixtures.ts";
import { publishMilitaryExpertReviewDraft } from "./publish-draft.ts";
import { isMilitaryExpertLiveExecutionAllowed } from "./live-flags.ts";
import { militaryExpertRuntimeDefinition } from "./runtime-definition.ts";

/** Certified + selectable Military Expert must keep catalog/runtime/registry aligned. */
export function assertMilitaryExpertCertifiedSelectable(): void {
  const runtime = militaryExpertRuntimeDefinition();
  if (!runtime.enabled) {
    throw new Error("Military Expert runtime.enabled must be true when certified");
  }
  if (runtime.publishing_policy.authoritative !== false) {
    throw new Error(
      "Military Expert publishing_policy.authoritative must remain false until live publish lands",
    );
  }
  if (!militaryExpertRegistryDefinitionV1().registry_metadata?.execution_wired) {
    throw new Error("Military Expert registry execution_wired must be true when certified");
  }
  const catalog = getExpertCatalogEntry("military_expert");
  if (
    !catalog ||
    catalog.availability !== "available" ||
    !catalog.selectionEnabled ||
    catalog.certificationStatus !== "certified"
  ) {
    throw new Error("Military Expert catalog must be available / certified / selectable");
  }
  if (!isMilitaryExpertLiveExecutionAllowed()) {
    throw new Error("Military Expert live execution gates must allow certified execution");
  }
}

function findingReadModel(finding: MilitaryExpertFinding) {
  return {
    id: finding.finding_id,
    category: finding.category,
    realism_status: finding.realism_status,
    severity: finding.severity,
    confidence: finding.confidence,
    observation: finding.observation,
    recommendation: finding.recommendation,
    operational_impact: finding.operational_impact,
  };
}

function bindManuscriptIdentity(
  review: MilitaryExpertReview,
  manuscript: {
    manuscript_id: string;
    manuscript_version_id: string;
    content_hash: string;
  },
): MilitaryExpertReview {
  return {
    ...review,
    manuscript_id: manuscript.manuscript_id,
    manuscript_version_id: manuscript.manuscript_version_id,
    content_hash: manuscript.content_hash,
    definition_hash: militaryExpertRuntimeDefinition().runtime_versions.definition_hash,
    authoritative: false,
  };
}

export function createMilitaryExpertExecuteAdapter(): ExpertExecuteAdapter {
  assertMilitaryExpertCertifiedSelectable();
  return {
    expert_key: MILITARY_EXPERT_KEY,
    supports_dry_run: true,
    supports_live: true,
    phases: MILITARY_EXPERT_WORKFLOW_PHASES,
    async runDryRun({ request }) {
      const draft = buildValidMilitaryExpertReview({
        definition_hash: militaryExpertRuntimeDefinition().runtime_versions.definition_hash,
      });
      const bound = bindManuscriptIdentity(draft, {
        manuscript_id: request.manuscript_id,
        manuscript_version_id: request.manuscript_version_id,
        content_hash: request.content_hash,
      });
      const published = publishMilitaryExpertReviewDraft(bound);

      if (!published.ok) {
        return {
          expert_version: MILITARY_EXPERT_VERSION,
          workflow_type: MILITARY_EXPERT_WORKFLOW_TYPE,
          workflow_definition_version: MILITARY_EXPERT_DEFINITION_VERSION,
          findings: bound.findings,
          candidate_canon_delta: [],
          entity_ambiguities: [],
          validation: published.validation,
          read_model: {
            expert_display_name: MILITARY_EXPERT_DISPLAY_NAME,
            expert_key: MILITARY_EXPERT_KEY,
            execution_mode: "dry_run",
            status: "failed",
            cost_usd: 0,
            cost_status: "exact",
            authoritative: false,
            published_draft: false,
            findings: bound.findings.map(findingReadModel),
            validation_ok: false,
            summary: bound.summary,
          },
        };
      }

      return {
        expert_version: MILITARY_EXPERT_VERSION,
        workflow_type: MILITARY_EXPERT_WORKFLOW_TYPE,
        workflow_definition_version: MILITARY_EXPERT_DEFINITION_VERSION,
        findings: published.review.findings,
        candidate_canon_delta: [],
        entity_ambiguities: [],
        validation: { ok: true, errors: [] },
        read_model: {
          expert_display_name: MILITARY_EXPERT_DISPLAY_NAME,
          expert_key: MILITARY_EXPERT_KEY,
          execution_mode: "dry_run",
          status: "completed",
          cost_usd: 0,
          cost_status: "exact",
          authoritative: false,
          published_draft: true,
          findings: published.review.findings.map(findingReadModel),
          validation_ok: true,
          summary: published.review.summary,
        },
      };
    },
  };
}
