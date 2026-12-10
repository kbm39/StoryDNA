/**
 * Librarian certified ExpertRuntimeDefinition — Expert Team selectable.
 * Live Execute Expert is hard-capped (≤$2) and non-authoritative.
 */

import {
  EXPERT_REVIEW_ENGINE_VERSION,
  EXPERT_RUNTIME_SCHEMA_VERSION,
  REVIEW_RUNTIME_VERSION_SET_SCHEMA_VERSION,
  hashExpertRuntimeDefinition,
  type ExpertRuntimeDefinition,
} from "@/lib/expert-review-engine/types.ts";
import { reviewerDefinitionToRuntimeIdentity } from "@/lib/expert-review-engine/adapters/reviewer-definition.ts";
import {
  LIBRARIAN,
  buildLibrarianPassagePayload,
  buildReviewPrompt,
  buildRevisionCandidatesPrompt,
  buildSystemPrompt,
} from "./definition.ts";
import {
  LIBRARIAN_CONSTITUTION_DEFINITION_HASH,
} from "./librarian-constitution-hash.ts";
import {
  LIBRARIAN_DEFINITION_VERSION,
  LIBRARIAN_KEY,
  LIBRARIAN_VERSION,
} from "./contracts.ts";

export const LIBRARIAN_GENERATION_PROFILE_ID = "librarian_research_review_v1_certified" as const;
export const LIBRARIAN_PROMPT_VERSION = "librarian_prompt@v1-certified" as const;
export const LIBRARIAN_VALIDATOR_VERSION = "librarian_validators@v1-certified" as const;
export const LIBRARIAN_REPAIR_VERSION = "librarian_repair@v1-certified" as const;
export const LIBRARIAN_NORMALIZATION_VERSION = "librarian_normalization@v1-certified" as const;
export const LIBRARIAN_PASSAGE_VERIFICATION_VERSION = "librarian_passage@v1-certified" as const;
export const LIBRARIAN_PUBLISHING_VERSION = "publish_librarian_review_draft@v1-certified" as const;
export const LIBRARIAN_EXPORT_VERSION = "librarian_export@v1-certified" as const;
export const LIBRARIAN_RUBRIC_VERSION = "none" as const;
export const LIBRARIAN_CONTRARY_EVIDENCE_VERSION = "disabled" as const;

function buildLibrarianRuntimeDefinitionBase(): Omit<ExpertRuntimeDefinition, "runtime_versions"> {
  const identity = reviewerDefinitionToRuntimeIdentity(LIBRARIAN);

  return {
    schema_version: EXPERT_RUNTIME_SCHEMA_VERSION,
    expert_key: identity.expert_key,
    expert_version: LIBRARIAN_VERSION,
    display_name: identity.display_name,
    department: "Research",
    role: identity.role,
    purpose: identity.purpose,
    enabled: true,

    capabilities: ["evidence_backed", "timeline", "long_context"],

    prerequisites: identity.prerequisites,
    trigger_conditions: identity.trigger_conditions,
    priority: identity.priority,

    knowledge_domains: identity.knowledge_domains,
    personality: identity.personality,

    estimated_runtime: "long",
    estimated_cost: "high",

    failure_conditions: identity.failure_conditions,

    manuscript_scope: "full_manuscript",
    series_scope: "optional",

    generation_profile: {
      id: LIBRARIAN_GENERATION_PROFILE_ID,
      calls: [{ id: "call_a", role: "memo" }],
    },

    prompt_builder: {
      reviewerDefinitionModuleId: "@/experts/librarian/definition",
      reviewerDefinitionExport: "LIBRARIAN",
      systemPromptExport: "buildSystemPrompt",
      reviewPromptExport: "buildReviewPrompt",
      revisionCandidatesPromptExport: "buildRevisionCandidatesPrompt",
    },

    rubric_definition: {
      kind: "none",
    },

    scoring_weights: null,

    validation_plugins: [
      {
        id: "librarian_review",
        moduleId: "@/experts/librarian/validation",
        exportName: "validateLibrarianReview",
        stage: "pre_publish",
        failClosed: true,
      },
    ],

    repair_plugins: [],

    normalization_plugins: [
      {
        id: "librarian_review",
        moduleId: "@/experts/librarian/normalization",
        exportName: "normalizeLibrarianReview",
        stage: "memo_stats",
      },
    ],

    contrary_evidence_policy: {
      enabled: false,
      requiresPriorReview: false,
    },

    revision_candidate_policy: {
      minCandidates: 0,
      passageVerification: "none",
    },

    passage_verification_policy: {
      algorithm: "manuscript_passage_located",
      payloadBuilderModuleId: "@/experts/librarian/definition",
      payloadBuilderExport: "buildLibrarianPassagePayload",
      failOnUnverifiedPublish: true,
    },

    publishing_policy: {
      resultType: "librarian_review",
      perspective: "research_accuracy",
      rpcModuleId: "@/experts/librarian/runtime-definition",
      rpcName: "publish_librarian_review_draft",
      authoritative: false,
      workflowDefinitionVersion: LIBRARIAN_DEFINITION_VERSION,
    },

    export_policy: {
      reportSections: LIBRARIAN.outputContract.sections.map((section) => section.heading),
    },

    required_context: ["storydna", "author_intent"],

    output_schema: {
      reviewContentFormat: "markdown",
      issueSchemaRef: "storydna/librarian_finding@v1",
      candidateSchemaRef: "storydna/librarian_candidate@v1",
    },

    next_best_action:
      "Review Librarian draft findings for research accuracy.",

    action_item_mapping: {
      issueToActionItem: true,
      candidateToActionItem: false,
    },

    editor_in_chief_rules: {
      compatibleExperts: ["developmental_editor", "line_editor", "literary_agent"],
      escalationExperts: ["legal_expert", "military_expert", "psychologist"],
      prerequisiteExperts: [],
      duplicateReviewPolicy: "block_same_expert_same_version",
    },
  };
}

export function librarianRuntimeDefinition(): ExpertRuntimeDefinition {
  const base = buildLibrarianRuntimeDefinitionBase();
  const runtime_versionsWithoutHash = {
    schema_version: REVIEW_RUNTIME_VERSION_SET_SCHEMA_VERSION,
    engine_version: EXPERT_REVIEW_ENGINE_VERSION,
    expert_version: LIBRARIAN_VERSION,
    prompt_version: LIBRARIAN_PROMPT_VERSION,
    rubric_version: LIBRARIAN_RUBRIC_VERSION,
    validator_version: LIBRARIAN_VALIDATOR_VERSION,
    repair_version: LIBRARIAN_REPAIR_VERSION,
    normalization_version: LIBRARIAN_NORMALIZATION_VERSION,
    contrary_evidence_version: LIBRARIAN_CONTRARY_EVIDENCE_VERSION,
    passage_verification_version: LIBRARIAN_PASSAGE_VERIFICATION_VERSION,
    publishing_version: LIBRARIAN_PUBLISHING_VERSION,
    export_version: LIBRARIAN_EXPORT_VERSION,
    constitution_definition_hash: LIBRARIAN_CONSTITUTION_DEFINITION_HASH,
    workflow_definition_version: LIBRARIAN_DEFINITION_VERSION,
    definition_hash: "",
  };

  const definitionHash = hashExpertRuntimeDefinition({
    ...base,
    runtime_versions: runtime_versionsWithoutHash,
  });

  return {
    ...base,
    runtime_versions: {
      ...runtime_versionsWithoutHash,
      definition_hash: definitionHash,
    },
  };
}

// Re-export builders referenced by module verification without provider wiring.
export {
  buildLibrarianPassagePayload,
  buildReviewPrompt,
  buildRevisionCandidatesPrompt,
  buildSystemPrompt,
  LIBRARIAN,
  LIBRARIAN_KEY,
};
