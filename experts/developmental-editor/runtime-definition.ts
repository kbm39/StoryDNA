/**
 * Developmental Editor draft ExpertRuntimeDefinition — not production-wired.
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
  DEVELOPMENTAL_EDITOR,
  buildDevelopmentalEditorPassagePayload,
  buildReviewPrompt,
  buildRevisionCandidatesPrompt,
  buildSystemPrompt,
} from "./definition.ts";
import { DEVELOPMENTAL_EDITOR_CONSTITUTION_DEFINITION_HASH } from "./constitution-hash.ts";
import {
  DEVELOPMENTAL_EDITOR_DEFINITION_VERSION,
  DEVELOPMENTAL_EDITOR_KEY,
  DEVELOPMENTAL_EDITOR_OUTPUT_SCHEMA_REF,
  DEVELOPMENTAL_EDITOR_VERSION,
} from "./contracts.ts";

export const DEVELOPMENTAL_EDITOR_GENERATION_PROFILE_ID =
  "developmental_review_v1_certified" as const;
export const DEVELOPMENTAL_EDITOR_PROMPT_VERSION =
  "developmental_editor_prompt@v1-certified" as const;
export const DEVELOPMENTAL_EDITOR_VALIDATOR_VERSION =
  "developmental_editor_validators@v1-certified" as const;
export const DEVELOPMENTAL_EDITOR_REPAIR_VERSION =
  "developmental_editor_repair@v1-certified" as const;
export const DEVELOPMENTAL_EDITOR_NORMALIZATION_VERSION =
  "developmental_editor_normalization@v1-certified" as const;
export const DEVELOPMENTAL_EDITOR_PASSAGE_VERIFICATION_VERSION =
  "developmental_editor_passage@v1-certified" as const;
export const DEVELOPMENTAL_EDITOR_PUBLISHING_VERSION =
  "publish_developmental_editor_review_draft@v1-certified" as const;
export const DEVELOPMENTAL_EDITOR_EXPORT_VERSION =
  "developmental_editor_export@v1-certified" as const;
export const DEVELOPMENTAL_EDITOR_RUBRIC_VERSION = "none" as const;
export const DEVELOPMENTAL_EDITOR_CONTRARY_EVIDENCE_VERSION = "disabled" as const;

function buildDevelopmentalEditorRuntimeDefinitionBase(): Omit<
  ExpertRuntimeDefinition,
  "runtime_versions"
> {
  const identity = reviewerDefinitionToRuntimeIdentity(DEVELOPMENTAL_EDITOR);

  return {
    schema_version: EXPERT_RUNTIME_SCHEMA_VERSION,
    expert_key: identity.expert_key,
    expert_version: DEVELOPMENTAL_EDITOR_VERSION,
    display_name: identity.display_name,
    department: "Editorial",
    role: identity.role,
    purpose: identity.purpose,
    enabled: true,

    capabilities: [
      "developmental_editing",
      "plot_analysis",
      "pacing_analysis",
      "character_analysis",
      "long_context",
      "evidence_backed",
    ],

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
      id: DEVELOPMENTAL_EDITOR_GENERATION_PROFILE_ID,
      calls: [{ id: "call_a", role: "memo" }],
    },

    prompt_builder: {
      reviewerDefinitionModuleId: "@/experts/developmental-editor/definition",
      reviewerDefinitionExport: "DEVELOPMENTAL_EDITOR",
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
        id: "developmental_editor_review",
        moduleId: "@/experts/developmental-editor/validation",
        exportName: "validateDevelopmentalEditorReview",
        stage: "pre_publish",
        failClosed: true,
      },
    ],

    repair_plugins: [
      {
        id: "developmental_editor_review",
        moduleId: "@/experts/developmental-editor/repair",
        exportName: "repairDevelopmentalEditorReview",
        stage: "memo",
      },
    ],

    normalization_plugins: [
      {
        id: "developmental_editor_review",
        moduleId: "@/experts/developmental-editor/normalization",
        exportName: "normalizeDevelopmentalEditorReview",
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
      payloadBuilderModuleId: "@/experts/developmental-editor/definition",
      payloadBuilderExport: "buildDevelopmentalEditorPassagePayload",
      failOnUnverifiedPublish: true,
    },

    publishing_policy: {
      resultType: "developmental_review",
      perspective: "story_architecture",
      rpcModuleId: "@/experts/developmental-editor/runtime-definition",
      rpcName: "publish_developmental_editor_review_draft",
      authoritative: false,
      workflowDefinitionVersion: DEVELOPMENTAL_EDITOR_DEFINITION_VERSION,
    },

    export_policy: {
      reportSections: DEVELOPMENTAL_EDITOR.outputContract.sections.map((section) => section.heading),
    },

    required_context: ["storydna", "prior_review", "author_intent"],

    output_schema: {
      reviewContentFormat: "markdown",
      issueSchemaRef: DEVELOPMENTAL_EDITOR_OUTPUT_SCHEMA_REF,
      candidateSchemaRef: "storydna/developmental_revision_candidate@v1",
    },

    next_best_action:
      "Include Developmental Editor in Expert Team selection; live Execute Expert is hard-capped and non-authoritative.",

    action_item_mapping: {
      issueToActionItem: true,
      candidateToActionItem: true,
    },

    editor_in_chief_rules: {
      compatibleExperts: ["line_editor", "literary_agent"],
      escalationExperts: ["literary_agent"],
      prerequisiteExperts: [],
      duplicateReviewPolicy: "block_same_expert_same_version",
    },
  };
}

export function developmentalEditorRuntimeDefinition(): ExpertRuntimeDefinition {
  const base = buildDevelopmentalEditorRuntimeDefinitionBase();
  const runtime_versionsWithoutHash = {
    schema_version: REVIEW_RUNTIME_VERSION_SET_SCHEMA_VERSION,
    engine_version: EXPERT_REVIEW_ENGINE_VERSION,
    expert_version: DEVELOPMENTAL_EDITOR_VERSION,
    prompt_version: DEVELOPMENTAL_EDITOR_PROMPT_VERSION,
    rubric_version: DEVELOPMENTAL_EDITOR_RUBRIC_VERSION,
    validator_version: DEVELOPMENTAL_EDITOR_VALIDATOR_VERSION,
    repair_version: DEVELOPMENTAL_EDITOR_REPAIR_VERSION,
    normalization_version: DEVELOPMENTAL_EDITOR_NORMALIZATION_VERSION,
    contrary_evidence_version: DEVELOPMENTAL_EDITOR_CONTRARY_EVIDENCE_VERSION,
    passage_verification_version: DEVELOPMENTAL_EDITOR_PASSAGE_VERIFICATION_VERSION,
    publishing_version: DEVELOPMENTAL_EDITOR_PUBLISHING_VERSION,
    export_version: DEVELOPMENTAL_EDITOR_EXPORT_VERSION,
    constitution_definition_hash: DEVELOPMENTAL_EDITOR_CONSTITUTION_DEFINITION_HASH,
    workflow_definition_version: DEVELOPMENTAL_EDITOR_DEFINITION_VERSION,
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

export {
  DEVELOPMENTAL_EDITOR,
  DEVELOPMENTAL_EDITOR_KEY,
  buildDevelopmentalEditorPassagePayload,
  buildReviewPrompt,
  buildRevisionCandidatesPrompt,
  buildSystemPrompt,
};
