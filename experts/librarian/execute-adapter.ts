/**
 * Librarian Execute Expert adapter — dry-run harness + live gate checks.
 * Certified + selectable + bootstrapped. Live routes via live-execute (≤$2).
 * Publishes in-memory reviews with authoritative: false.
 */

import { getExpertCatalogEntry } from "@/lib/expert-catalog.ts";
import { librarianRegistryDefinitionV1 } from "@/lib/expert-registry/seed/librarian-registry.v1.ts";
import type { ExpertExecuteAdapter } from "@/lib/execute-expert/types.ts";
import {
  LIBRARIAN_WORKFLOW_PHASES,
  LIBRARIAN_WORKFLOW_TYPE,
} from "@/lib/execute-expert/types.ts";
import {
  LIBRARIAN_DEFINITION_VERSION,
  LIBRARIAN_DISPLAY_NAME,
  LIBRARIAN_KEY,
  LIBRARIAN_VERSION,
  type LibrarianFinding,
  type LibrarianReview,
} from "./contracts.ts";
import { buildValidLibrarianReview } from "./fixtures.ts";
import { publishLibrarianReviewDraft } from "./publish-draft.ts";
import { isLibrarianLiveExecutionAllowed } from "./live-flags.ts";
import { librarianRuntimeDefinition } from "./runtime-definition.ts";

/** Certified + selectable Librarian must keep catalog/runtime/registry aligned. */
export function assertLibrarianCertifiedSelectable(): void {
  const runtime = librarianRuntimeDefinition();
  if (!runtime.enabled) {
    throw new Error("Librarian runtime.enabled must be true when certified");
  }
  if (runtime.publishing_policy.authoritative !== false) {
    throw new Error(
      "Librarian publishing_policy.authoritative must remain false until live publish lands",
    );
  }
  if (!librarianRegistryDefinitionV1().registry_metadata?.execution_wired) {
    throw new Error("Librarian registry execution_wired must be true when certified");
  }
  const catalog = getExpertCatalogEntry("librarian");
  if (
    !catalog ||
    catalog.availability !== "available" ||
    !catalog.selectionEnabled ||
    catalog.certificationStatus !== "certified"
  ) {
    throw new Error("Librarian catalog must be available / certified / selectable");
  }
  if (!isLibrarianLiveExecutionAllowed()) {
    throw new Error("Librarian live execution gates must allow certified execution");
  }
}

function findingReadModel(finding: LibrarianFinding) {
  return {
    id: finding.finding_id,
    category: finding.category,
    accuracy_status: finding.accuracy_status,
    severity: finding.severity,
    confidence: finding.confidence,
    observation: finding.observation,
    recommendation: finding.recommendation,
    research_impact: finding.research_impact,
  };
}

function bindManuscriptIdentity(
  review: LibrarianReview,
  manuscript: {
    manuscript_id: string;
    manuscript_version_id: string;
    content_hash: string;
  },
): LibrarianReview {
  return {
    ...review,
    manuscript_id: manuscript.manuscript_id,
    manuscript_version_id: manuscript.manuscript_version_id,
    content_hash: manuscript.content_hash,
    definition_hash: librarianRuntimeDefinition().runtime_versions.definition_hash,
    authoritative: false,
  };
}

export function createLibrarianExecuteAdapter(): ExpertExecuteAdapter {
  assertLibrarianCertifiedSelectable();
  return {
    expert_key: LIBRARIAN_KEY,
    supports_dry_run: true,
    supports_live: true,
    phases: LIBRARIAN_WORKFLOW_PHASES,
    async runDryRun({ request }) {
      const draft = buildValidLibrarianReview({
        definition_hash: librarianRuntimeDefinition().runtime_versions.definition_hash,
      });
      const bound = bindManuscriptIdentity(draft, {
        manuscript_id: request.manuscript_id,
        manuscript_version_id: request.manuscript_version_id,
        content_hash: request.content_hash,
      });
      const published = publishLibrarianReviewDraft(bound);

      if (!published.ok) {
        return {
          expert_version: LIBRARIAN_VERSION,
          workflow_type: LIBRARIAN_WORKFLOW_TYPE,
          workflow_definition_version: LIBRARIAN_DEFINITION_VERSION,
          findings: bound.findings,
          candidate_canon_delta: [],
          entity_ambiguities: [],
          validation: published.validation,
          read_model: {
            expert_display_name: LIBRARIAN_DISPLAY_NAME,
            expert_key: LIBRARIAN_KEY,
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
        expert_version: LIBRARIAN_VERSION,
        workflow_type: LIBRARIAN_WORKFLOW_TYPE,
        workflow_definition_version: LIBRARIAN_DEFINITION_VERSION,
        findings: published.review.findings,
        candidate_canon_delta: [],
        entity_ambiguities: [],
        validation: { ok: true, errors: [] },
        read_model: {
          expert_display_name: LIBRARIAN_DISPLAY_NAME,
          expert_key: LIBRARIAN_KEY,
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
