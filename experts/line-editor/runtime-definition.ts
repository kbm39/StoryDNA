/**
 * Line Editor draft ExpertRuntimeDefinition — not production-wired.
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
  LINE_EDITOR,
  buildLineEditorPassagePayload,
  buildReviewPrompt,
  buildRevisionCandidatesPrompt,
  buildSystemPrompt,
} from "./definition.ts";
import { LINE_EDITOR_CONSTITUTION_DEFINITION_HASH } from "./constitution-hash.ts";
import {
  LINE_EDITOR_DEFINITION_VERSION,
  LINE_EDITOR_KEY,
  LINE_EDITOR_OUTPUT_SCHEMA_REF,
  LINE_EDITOR_VERSION,
} from "./contracts.ts";

export const LINE_EDITOR_GENERATION_PROFILE_ID = "line_review_v1_certified" as const;
export const LINE_EDITOR_PROMPT_VERSION = "line_editor_prompt@v1.1-certified" as const;
export const LINE_EDITOR_VALIDATOR_VERSION = "line_editor_validators@v1.1-certified" as const;
export const LINE_EDITOR_REPAIR_VERSION = "line_editor_repair@v1.1-certified" as const;
export const LINE_EDITOR_NORMALIZATION_VERSION = "line_editor_normalization@v1.1-certified" as const;
export const LINE_EDITOR_PASSAGE_VERIFICATION_VERSION = "line_editor_passage@v1-certified" as const;
export const LINE_EDITOR_PUBLISHING_VERSION = "publish_line_editor_review_draft@v1-certified" as const;
export const LINE_EDITOR_EXPORT_VERSION = "line_editor_export@v1-certified" as const;
export const LINE_EDITOR_RUBRIC_VERSION = "none" as const;
export const LINE_EDITOR_CONTRARY_EVIDENCE_VERSION = "disabled" as const;

function buildLineEditorRuntimeDefinitionBase(): Omit<ExpertRuntimeDefinition, "runtime_versions"> {
  const identity = reviewerDefinitionToRuntimeIdentity(LINE_EDITOR);

  return {
    schema_version: EXPERT_RUNTIME_SCHEMA_VERSION,
    expert_key: identity.expert_key,
    expert_version: LINE_EDITOR_VERSION,
    display_name: identity.display_name,
    department: "Editorial",
    role: identity.role,
    purpose: identity.purpose,
    enabled: true,

    capabilities: [
      "line_editing",
      "dialogue_analysis",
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
      id: LINE_EDITOR_GENERATION_PROFILE_ID,
      calls: [{ id: "call_a", role: "memo" }],
    },

    prompt_builder: {
      reviewerDefinitionModuleId: "@/experts/line-editor/definition",
      reviewerDefinitionExport: "LINE_EDITOR",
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
        id: "line_editor_review",
        moduleId: "@/experts/line-editor/validation",
        exportName: "validateLineEditorReview",
        stage: "pre_publish",
        failClosed: true,
      },
    ],

    repair_plugins: [
      {
        id: "line_editor_review",
        moduleId: "@/experts/line-editor/repair",
        exportName: "repairLineEditorReview",
        stage: "memo",
      },
    ],

    normalization_plugins: [
      {
        id: "line_editor_review",
        moduleId: "@/experts/line-editor/normalization",
        exportName: "normalizeLineEditorReview",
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
      payloadBuilderModuleId: "@/experts/line-editor/definition",
      payloadBuilderExport: "buildLineEditorPassagePayload",
      failOnUnverifiedPublish: true,
    },

    publishing_policy: {
      resultType: "line_review",
      perspective: "prose_craft",
      rpcModuleId: "@/experts/line-editor/runtime-definition",
      rpcName: "publish_line_editor_review_draft",
      authoritative: false,
      workflowDefinitionVersion: LINE_EDITOR_DEFINITION_VERSION,
    },

    export_policy: {
      reportSections: LINE_EDITOR.outputContract.sections.map((section) => section.heading),
    },

    required_context: ["storydna", "prior_review", "author_intent"],

    output_schema: {
      reviewContentFormat: "markdown",
      issueSchemaRef: LINE_EDITOR_OUTPUT_SCHEMA_REF,
      candidateSchemaRef: "storydna/line_revision_candidate@v1",
    },

    next_best_action:
      "Include Line Editor in Expert Team selection; live Execute Expert is hard-capped and non-authoritative.",

    action_item_mapping: {
      issueToActionItem: true,
      candidateToActionItem: true,
    },

    editor_in_chief_rules: {
      compatibleExperts: ["developmental_editor", "literary_agent"],
      escalationExperts: ["developmental_editor"],
      prerequisiteExperts: [],
      duplicateReviewPolicy: "block_same_expert_same_version",
    },
  };
}

export function lineEditorRuntimeDefinition(): ExpertRuntimeDefinition {
  const base = buildLineEditorRuntimeDefinitionBase();
  const runtime_versionsWithoutHash = {
    schema_version: REVIEW_RUNTIME_VERSION_SET_SCHEMA_VERSION,
    engine_version: EXPERT_REVIEW_ENGINE_VERSION,
    expert_version: LINE_EDITOR_VERSION,
    prompt_version: LINE_EDITOR_PROMPT_VERSION,
    rubric_version: LINE_EDITOR_RUBRIC_VERSION,
    validator_version: LINE_EDITOR_VALIDATOR_VERSION,
    repair_version: LINE_EDITOR_REPAIR_VERSION,
    normalization_version: LINE_EDITOR_NORMALIZATION_VERSION,
    contrary_evidence_version: LINE_EDITOR_CONTRARY_EVIDENCE_VERSION,
    passage_verification_version: LINE_EDITOR_PASSAGE_VERIFICATION_VERSION,
    publishing_version: LINE_EDITOR_PUBLISHING_VERSION,
    export_version: LINE_EDITOR_EXPORT_VERSION,
    constitution_definition_hash: LINE_EDITOR_CONSTITUTION_DEFINITION_HASH,
    workflow_definition_version: LINE_EDITOR_DEFINITION_VERSION,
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
  LINE_EDITOR,
  LINE_EDITOR_KEY,
  buildLineEditorPassagePayload,
  buildReviewPrompt,
  buildRevisionCandidatesPrompt,
  buildSystemPrompt,
};
