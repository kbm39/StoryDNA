/**
 * Model-facing Military Expert live JSON + StoryDNA envelope.
 */

import { isolateFirstJsonValue } from "@/lib/ai/revision-candidate-recovery.ts";
import {
  MILITARY_EXPERT_DEFINITION_VERSION,
  MILITARY_EXPERT_KEY,
  MILITARY_EXPERT_REVIEW_SCHEMA,
  MILITARY_EXPERT_VERSION,
  type MilitaryExpertReview,
  type MilitaryExpertReviewScope,
} from "./contracts.ts";
import {
  buildMilitaryExpertReviewPrompt,
  buildMilitaryExpertSystemPrompt,
} from "./prompts.ts";
import { MILITARY_EXPERT } from "./definition.ts";
import {
  MILITARY_EXPERT_NORMALIZATION_VERSION,
  MILITARY_EXPERT_VALIDATOR_VERSION,
  militaryExpertRuntimeDefinition,
} from "./runtime-definition.ts";

export const MILITARY_EXPERT_MODEL_OUTPUT_KEYS = [
  "summary",
  "strengths",
  "findings",
  "category_assessments",
  "overall_realism_assessment",
  "critical_issues",
  "priority_actions",
  "verification_requests",
  "escalation_recommendations",
  "uncertainty_summary",
  "next_step",
  "review_status",
] as const;

export function extractMilitaryExpertJson(raw: string): {
  ok: true;
  jsonText: string;
  value: unknown;
} | {
  ok: false;
  message: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, message: "empty provider response" };

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() || trimmed;
  const isolated = isolateFirstJsonValue(candidate) ?? candidate;

  try {
    return { ok: true, jsonText: isolated, value: JSON.parse(isolated) };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "malformed JSON",
    };
  }
}

export function buildMilitaryExpertLiveSystemPrompt(): string {
  return [
    buildMilitaryExpertSystemPrompt(MILITARY_EXPERT),
    "",
    "Return ONLY a single JSON object. No markdown fences. No commentary.",
    "Do not assign commercial grades or acquisition decisions.",
    "authoritative must be false or omitted (StoryDNA forces non-authoritative).",
    "Every material finding needs manuscript_evidence with a short excerpt and locator when possible.",
    "Every negative finding MUST include contrary_evidence (evidence objects, or [] with an explicit no-contrary uncertainty_note).",
    `Required top-level keys: ${MILITARY_EXPERT_MODEL_OUTPUT_KEYS.join(", ")}.`,
  ].join("\n");
}

export function buildMilitaryExpertLiveUserPrompt(args: {
  manuscriptExcerpt: string;
  reviewScope?: MilitaryExpertReviewScope;
  title?: string;
}): string {
  const reviewScope = args.reviewScope ?? "sample";
  return buildMilitaryExpertReviewPrompt({
    def: MILITARY_EXPERT,
    manuscriptVersionId: "live-execute",
    reviewScope,
    manuscriptText: args.manuscriptExcerpt,
    canonicalWordCount: args.manuscriptExcerpt.trim().split(/\s+/).filter(Boolean).length,
    manuscriptHash: "live",
    genreContext: null,
    countryPeriod: null,
  });
}

export function applyMilitaryExpertSystemOwnedFields(
  modelValue: unknown,
  identity: {
    manuscript_id: string;
    manuscript_version_id: string;
    content_hash: string;
    review_scope?: MilitaryExpertReviewScope;
  },
): MilitaryExpertReview {
  const raw =
    modelValue && typeof modelValue === "object"
      ? (modelValue as Record<string, unknown>)
      : {};
  const definitionHash =
    militaryExpertRuntimeDefinition().runtime_versions.definition_hash;

  const overall =
    raw.overall_realism_assessment && typeof raw.overall_realism_assessment === "object"
      ? (raw.overall_realism_assessment as MilitaryExpertReview["overall_realism_assessment"])
      : {
          conclusion: "",
          confidence: "medium" as const,
          primary_strengths: [],
          primary_concerns: [],
          preservation_priorities: [],
        };

  return {
    schema: MILITARY_EXPERT_REVIEW_SCHEMA,
    expert_key: MILITARY_EXPERT_KEY,
    expert_version: MILITARY_EXPERT_VERSION,
    definition_hash: definitionHash,
    manuscript_id: identity.manuscript_id,
    manuscript_version_id: identity.manuscript_version_id,
    content_hash: identity.content_hash,
    review_scope: identity.review_scope ?? "sample",
    review_status:
      (raw.review_status as MilitaryExpertReview["review_status"]) ?? "complete",
    authoritative: false,
    summary: typeof raw.summary === "string" ? raw.summary : "",
    strengths: Array.isArray(raw.strengths)
      ? raw.strengths.filter((item): item is string => typeof item === "string")
      : [],
    findings: Array.isArray(raw.findings)
      ? (raw.findings as MilitaryExpertReview["findings"])
      : [],
    category_assessments: Array.isArray(raw.category_assessments)
      ? (raw.category_assessments as MilitaryExpertReview["category_assessments"])
      : [],
    overall_realism_assessment: overall,
    critical_issues: Array.isArray(raw.critical_issues)
      ? raw.critical_issues.filter((item): item is string => typeof item === "string")
      : [],
    priority_actions: Array.isArray(raw.priority_actions)
      ? raw.priority_actions.filter((item): item is string => typeof item === "string")
      : [],
    verification_requests: Array.isArray(raw.verification_requests)
      ? raw.verification_requests.filter((item): item is string => typeof item === "string")
      : [],
    escalation_recommendations: Array.isArray(raw.escalation_recommendations)
      ? raw.escalation_recommendations.filter(
          (item): item is string => typeof item === "string",
        )
      : [],
    uncertainty_summary:
      typeof raw.uncertainty_summary === "string" ? raw.uncertainty_summary : "",
    next_step: typeof raw.next_step === "string" ? raw.next_step : "",
    author_challenge_supported: true,
    provenance: {
      validator_version: MILITARY_EXPERT_VALIDATOR_VERSION,
      normalization_version: MILITARY_EXPERT_NORMALIZATION_VERSION,
      definition_hash: definitionHash,
    },
  };
}

export function militaryExpertLiveWorkflowDefinitionVersion(): string {
  return MILITARY_EXPERT_DEFINITION_VERSION;
}
