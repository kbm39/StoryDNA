/**
 * Model-facing Developmental Editor live JSON + StoryDNA envelope.
 */

import { isolateFirstJsonValue } from "@/lib/ai/revision-candidate-recovery.ts";
import {
  DEVELOPMENTAL_EDITOR_DEFINITION_VERSION,
  DEVELOPMENTAL_EDITOR_KEY,
  DEVELOPMENTAL_EDITOR_REVIEW_SCHEMA,
  DEVELOPMENTAL_EDITOR_VERSION,
  type DevelopmentalBrief,
  type DevelopmentalBriefEntry,
  type DevelopmentalEditorReview,
} from "./contracts.ts";
import { buildSystemPrompt, DEVELOPMENTAL_EDITOR } from "./definition.ts";
import {
  DEVELOPMENTAL_EDITOR_NORMALIZATION_VERSION,
  DEVELOPMENTAL_EDITOR_REPAIR_VERSION,
  DEVELOPMENTAL_EDITOR_VALIDATOR_VERSION,
  developmentalEditorRuntimeDefinition,
} from "./runtime-definition.ts";

function serializeBriefEntriesForPrompt(entries: DevelopmentalBriefEntry[]): string {
  return entries
    .slice()
    .sort((a, b) => a.priority_rank - b.priority_rank)
    .map((entry) => {
      const lines = [
        `#${entry.priority_rank} [${entry.severity ?? "unspecified"} / ${entry.issue_type}] ${entry.text}`,
        entry.source_section ? `Source: ${entry.source_section}` : null,
        entry.success_criterion ? `Fixed = ${entry.success_criterion}` : null,
        entry.linked_candidate_count > 0
          ? `Linked candidates: ${entry.linked_candidate_count}`
          : null,
      ].filter(Boolean);
      return lines.join("\n");
    })
    .join("\n\n");
}

export const DEVELOPMENTAL_EDITOR_MODEL_OUTPUT_KEYS = [
  "priority",
  "summary",
  "strengths",
  "findings",
  "priority_actions",
  "deferred_to_specialists",
  "next_step",
  "review_status",
] as const;

export function extractDevelopmentalEditorJson(raw: string): {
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

export function buildDevelopmentalEditorLiveSystemPrompt(): string {
  return [
    buildSystemPrompt(),
    "",
    "Return ONLY a single JSON object. No markdown fences. No commentary.",
    "Do not assign commercial grades or acquisition decisions.",
    "authoritative must be false or omitted (StoryDNA forces non-authoritative).",
    "Every material finding needs manuscript_evidence with a short excerpt and locator when possible.",
    `Required top-level keys: ${DEVELOPMENTAL_EDITOR_MODEL_OUTPUT_KEYS.join(", ")}.`,
  ].join("\n");
}

export function buildDevelopmentalEditorLiveUserPrompt(args: {
  brief: DevelopmentalBrief;
  manuscriptExcerpt: string;
  title?: string;
}): string {
  const sections = DEVELOPMENTAL_EDITOR.outputContract.sections
    .map((section) => `## ${section.heading}\n${section.guidance}`)
    .join("\n\n");
  const intake = serializeBriefEntriesForPrompt(args.brief.entries);
  return `Produce a NON-AUTHORITATIVE Developmental Editor structured review JSON.

Editorial sections for guidance (do not emit markdown — emit JSON findings):
${sections}

INTAKE BRIEF (${args.brief.entry_count} items)${
    args.brief.memo_recommendation
      ? ` · memo decision: ${args.brief.memo_recommendation}`
      : ""
  }:

${intake || "(no intake items — assess structure from the excerpt)"}

MANUSCRIPT EXCERPT${args.title ? ` — ${args.title}` : ""}:

${args.manuscriptExcerpt}`;
}

export function applyDevelopmentalEditorSystemOwnedFields(
  modelValue: unknown,
  identity: {
    manuscript_id: string;
    manuscript_version_id: string;
    content_hash: string;
    intake_brief_entry_count: number;
    memo_recommendation: string | null;
  },
): DevelopmentalEditorReview {
  const raw =
    modelValue && typeof modelValue === "object"
      ? (modelValue as Record<string, unknown>)
      : {};
  const definitionHash =
    developmentalEditorRuntimeDefinition().runtime_versions.definition_hash;

  return {
    schema: DEVELOPMENTAL_EDITOR_REVIEW_SCHEMA,
    expert_key: DEVELOPMENTAL_EDITOR_KEY,
    expert_version: DEVELOPMENTAL_EDITOR_VERSION,
    definition_hash: definitionHash,
    manuscript_id: identity.manuscript_id,
    manuscript_version_id: identity.manuscript_version_id,
    content_hash: identity.content_hash,
    review_status:
      (raw.review_status as DevelopmentalEditorReview["review_status"]) ?? "complete",
    authoritative: false,
    priority: (raw.priority as DevelopmentalEditorReview["priority"]) ?? "Moderate",
    summary: typeof raw.summary === "string" ? raw.summary : "",
    strengths: Array.isArray(raw.strengths)
      ? raw.strengths.filter((item): item is string => typeof item === "string")
      : [],
    findings: Array.isArray(raw.findings)
      ? (raw.findings as DevelopmentalEditorReview["findings"])
      : [],
    priority_actions: Array.isArray(raw.priority_actions)
      ? raw.priority_actions.filter((item): item is string => typeof item === "string")
      : [],
    deferred_to_specialists: Array.isArray(raw.deferred_to_specialists)
      ? raw.deferred_to_specialists.filter(
          (item): item is string => typeof item === "string",
        )
      : [],
    next_step: typeof raw.next_step === "string" ? raw.next_step : "",
    intake_brief_entry_count: identity.intake_brief_entry_count,
    memo_recommendation: identity.memo_recommendation,
    author_challenge_supported: true,
    provenance: {
      validator_version: DEVELOPMENTAL_EDITOR_VALIDATOR_VERSION,
      repair_version: DEVELOPMENTAL_EDITOR_REPAIR_VERSION,
      normalization_version: DEVELOPMENTAL_EDITOR_NORMALIZATION_VERSION,
      definition_hash: definitionHash,
      source: "model_draft",
    },
  };
}

export function developmentalEditorLiveWorkflowDefinitionVersion(): string {
  return DEVELOPMENTAL_EDITOR_DEFINITION_VERSION;
}
