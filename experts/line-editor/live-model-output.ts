/**
 * Model-facing Line Editor live JSON + StoryDNA envelope.
 */

import { isolateFirstJsonValue } from "@/lib/ai/revision-candidate-recovery.ts";
import {
  LINE_EDITOR_DEFINITION_VERSION,
  LINE_EDITOR_KEY,
  LINE_EDITOR_REVIEW_SCHEMA,
  LINE_EDITOR_VERSION,
  type LineBrief,
  type LineBriefEntry,
  type LineEditorReview,
} from "./contracts.ts";
import { buildSystemPrompt, LINE_EDITOR } from "./definition.ts";
import {
  LINE_EDITOR_NORMALIZATION_VERSION,
  LINE_EDITOR_REPAIR_VERSION,
  LINE_EDITOR_VALIDATOR_VERSION,
  lineEditorRuntimeDefinition,
} from "./runtime-definition.ts";

function serializeBriefEntriesForPrompt(entries: LineBriefEntry[]): string {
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

export const LINE_EDITOR_MODEL_OUTPUT_KEYS = [
  "priority",
  "summary",
  "strengths",
  "findings",
  "priority_actions",
  "deferred_to_specialists",
  "next_step",
  "review_status",
] as const;

export function extractLineEditorJson(raw: string): {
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

export function buildLineEditorLiveSystemPrompt(): string {
  return [
    buildSystemPrompt(),
    "",
    "Return ONLY a single JSON object. No markdown fences. No commentary.",
    "Do not assign commercial grades or acquisition decisions.",
    "authoritative must be false or omitted (StoryDNA forces non-authoritative).",
    "Every material finding needs manuscript_evidence with a short excerpt and locator when possible.",
    "Every finding MUST include suggested_alternatives: a non-empty string array of concrete rewrites or fixes (actual replacement wording or precise edit steps), not diagnosis alone.",
    "Prefer 1–3 suggested_alternatives per finding. Keep each alternative short and usable.",
    `Required top-level keys: ${LINE_EDITOR_MODEL_OUTPUT_KEYS.join(", ")}.`,
  ].join("\n");
}

export function buildLineEditorLiveUserPrompt(args: {
  brief: LineBrief;
  manuscriptExcerpt: string;
  title?: string;
}): string {
  const sections = LINE_EDITOR.outputContract.sections
    .map((section) => `## ${section.heading}\n${section.guidance}`)
    .join("\n\n");
  const intake = serializeBriefEntriesForPrompt(args.brief.entries);
  return `Produce a NON-AUTHORITATIVE Line Editor structured review JSON.

Editorial sections for guidance (do not emit markdown — emit JSON findings):
${sections}

Each finding object should include:
finding_id, issue_type, title, observation, severity, confidence, manuscript_evidence[],
recommendation, recommendation_type, suggested_alternatives[] (required; concrete rewrites/fixes),
success_criterion, priority_rank, source_issue_id, author_challenge_allowed=true.

INTAKE BRIEF (${args.brief.entry_count} items)${
    args.brief.memo_recommendation
      ? ` · memo decision: ${args.brief.memo_recommendation}`
      : ""
  }:

${intake || "(no intake items — assess prose, dialogue, and clarity from the excerpt)"}

Stay inside line-editing scope. Do NOT perform developmental structural rewriting.
Do not stop at diagnosis — every finding needs usable suggested_alternatives.

MANUSCRIPT EXCERPT${args.title ? ` — ${args.title}` : ""}:

${args.manuscriptExcerpt}`;
}

export function applyLineEditorSystemOwnedFields(
  modelValue: unknown,
  identity: {
    manuscript_id: string;
    manuscript_version_id: string;
    content_hash: string;
    intake_brief_entry_count: number;
    memo_recommendation: string | null;
  },
): LineEditorReview {
  const raw =
    modelValue && typeof modelValue === "object"
      ? (modelValue as Record<string, unknown>)
      : {};
  const definitionHash =
    lineEditorRuntimeDefinition().runtime_versions.definition_hash;

  return {
    schema: LINE_EDITOR_REVIEW_SCHEMA,
    expert_key: LINE_EDITOR_KEY,
    expert_version: LINE_EDITOR_VERSION,
    definition_hash: definitionHash,
    manuscript_id: identity.manuscript_id,
    manuscript_version_id: identity.manuscript_version_id,
    content_hash: identity.content_hash,
    review_status:
      (raw.review_status as LineEditorReview["review_status"]) ?? "complete",
    authoritative: false,
    priority: (raw.priority as LineEditorReview["priority"]) ?? "Moderate",
    summary: typeof raw.summary === "string" ? raw.summary : "",
    strengths: Array.isArray(raw.strengths)
      ? raw.strengths.filter((item): item is string => typeof item === "string")
      : [],
    findings: Array.isArray(raw.findings)
      ? (raw.findings as LineEditorReview["findings"])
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
      validator_version: LINE_EDITOR_VALIDATOR_VERSION,
      repair_version: LINE_EDITOR_REPAIR_VERSION,
      normalization_version: LINE_EDITOR_NORMALIZATION_VERSION,
      definition_hash: definitionHash,
      source: "model_draft",
    },
  };
}

export function lineEditorLiveWorkflowDefinitionVersion(): string {
  return LINE_EDITOR_DEFINITION_VERSION;
}
