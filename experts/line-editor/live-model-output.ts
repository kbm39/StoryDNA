/**
 * Model-facing Line Editor live JSON + StoryDNA envelope.
 * Hardens extract against truncated / unterminated provider JSON (max_tokens).
 */

import { coerceReviewStatus } from "@/lib/expert-review/coerce.ts";
import { isolateFirstJsonValue } from "@/lib/ai/revision-candidate-recovery.ts";
import {
  LINE_REVIEW_STATUSES,
  LINE_EDITOR_DEFINITION_VERSION,
  LINE_EDITOR_KEY,
  LINE_EDITOR_REVIEW_SCHEMA,
  LINE_EDITOR_VERSION,
  type LineBrief,
  type LineBriefEntry,
  type LineEditorReview,
} from "./contracts.ts";
import { buildSystemPrompt, LINE_EDITOR } from "./definition.ts";
import { normalizeLinePriority } from "./normalization.ts";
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

export type LineEditorJsonExtractMethod =
  | "identity"
  | "fenced"
  | "isolated"
  | "repaired_truncated"
  | "none";

export type LineEditorJsonFailureClass =
  | "empty"
  | "truncated_json"
  | "malformed_json"
  | "valid_json_wrong_shape";

export type LineEditorJsonExtract =
  | {
      ok: true;
      jsonText: string;
      value: unknown;
      method: Exclude<LineEditorJsonExtractMethod, "none">;
      failure_class: null;
      repaired: boolean;
    }
  | {
      ok: false;
      jsonText: null;
      value: null;
      method: "none";
      failure_class: LineEditorJsonFailureClass;
      repaired: boolean;
      message: string;
    };

/** Live-safe placeholder when the model omits required strengths. */
export const LINE_EDITOR_LIVE_DEFAULT_STRENGTH =
  "Prose remains reviewable within the supplied excerpt scope.";

function tryParseObject(text: string): unknown | undefined {
  try {
    const value = JSON.parse(text);
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      return value;
    }
  } catch {
    // fall through
  }
  return undefined;
}

function unwrapFence(raw: string): string | null {
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fence ? fence[1]!.trim() : null;
}

function looksTruncatedJson(raw: string, parseError?: string | null): boolean {
  if (
    parseError &&
    /Unterminated string|Unexpected end of JSON input|Expected .* after/i.test(
      parseError,
    )
  ) {
    return true;
  }
  const open = (raw.match(/[{[]/g) ?? []).length;
  const close = (raw.match(/[}\]]/g) ?? []).length;
  return raw.includes("{") && (isolateFirstJsonValue(raw) == null || open > close);
}

function walkJsonStructure(text: string): {
  inString: boolean;
  escape: boolean;
  stack: Array<"{" | "[">;
} {
  let inString = false;
  let escape = false;
  const stack: Array<"{" | "["> = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === "\\") {
        escape = true;
        continue;
      }
      if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") stack.push("{");
    else if (ch === "[") stack.push("[");
    else if (ch === "}" || ch === "]") {
      if (stack.length > 0) stack.pop();
    }
  }
  return { inString, escape, stack };
}

function stripDanglingJsonTail(text: string): string {
  let out = text.trimEnd();
  for (let guard = 0; guard < 32; guard++) {
    const trimmed = out.trimEnd();
    if (trimmed.endsWith(",")) {
      out = trimmed.slice(0, -1);
      continue;
    }

    const keyColon = trimmed.match(/"([^"\\]|\\.)*"\s*:\s*$/);
    if (keyColon) {
      out = trimmed.slice(0, trimmed.length - keyColon[0].length);
      continue;
    }

    const danglingKey = trimmed.match(/[,{\[]\s*("([^"\\]|\\.)*")\s*$/);
    if (danglingKey) {
      out = trimmed.slice(0, trimmed.length - danglingKey[1]!.length);
      continue;
    }

    break;
  }
  return out.trimEnd();
}

/**
 * Deterministically close truncated JSON objects (unterminated strings / missing braces).
 * Does not invent findings — only structural closers so complete siblings can survive.
 */
export function repairTruncatedLineEditorJson(raw: string): string | null {
  const start = raw.indexOf("{");
  if (start < 0) return null;
  let text = raw.slice(start).trimEnd();
  if (!text) return null;

  let state = walkJsonStructure(text);
  if (state.escape) {
    text = text.slice(0, -1);
    state = walkJsonStructure(text);
  }
  if (state.inString) {
    text += '"';
  }

  text = stripDanglingJsonTail(text);
  state = walkJsonStructure(text);
  if (state.inString || state.escape) return null;

  const closers = [...state.stack]
    .reverse()
    .map((open) => (open === "{" ? "}" : "]"))
    .join("");
  text += closers;

  return tryParseObject(text) !== undefined ? text : null;
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

const MATERIAL_SEVERITIES = new Set(["critical", "high", "medium"]);

/**
 * Keep only findings that can pass draft validation after truncation salvage.
 * Incomplete trailing objects (cut after recommendation but before enums /
 * material evidence) are dropped so complete siblings remain publishable.
 */
function pruneIncompleteFindings(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.findings)) return value;
  const findings = record.findings.filter((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const finding = item as Record<string, unknown>;
    if (
      !nonEmptyString(finding.title) ||
      !nonEmptyString(finding.observation) ||
      !nonEmptyString(finding.severity) ||
      !nonEmptyString(finding.recommendation) ||
      !nonEmptyString(finding.issue_type) ||
      !nonEmptyString(finding.confidence) ||
      !nonEmptyString(finding.recommendation_type)
    ) {
      return false;
    }
    const alternatives = Array.isArray(finding.suggested_alternatives)
      ? finding.suggested_alternatives.filter(
          (alt): alt is string => typeof alt === "string" && Boolean(alt.trim()),
        )
      : [];
    // Normalization can seed alternatives from recommendation; require at least one signal.
    if (alternatives.length === 0 && !nonEmptyString(finding.recommendation)) {
      return false;
    }

    const severity = finding.severity.trim().toLowerCase();
    if (MATERIAL_SEVERITIES.has(severity)) {
      if (!nonEmptyString(finding.success_criterion)) return false;
      if (!Array.isArray(finding.manuscript_evidence) || finding.manuscript_evidence.length === 0) {
        return false;
      }
      const hasExcerpt = finding.manuscript_evidence.some(
        (evidence) =>
          evidence &&
          typeof evidence === "object" &&
          !Array.isArray(evidence) &&
          nonEmptyString((evidence as { excerpt?: unknown }).excerpt),
      );
      if (!hasExcerpt) return false;
    }
    return true;
  });
  return { ...record, findings };
}

function truncatedFailureMessage(finishReason?: string | null): string {
  const reason =
    finishReason === "max_tokens"
      ? "provider stop_reason=max_tokens"
      : "unterminated or incomplete JSON";
  return (
    `Line Editor model JSON was truncated (${reason}). ` +
    "Retry with chapter/scene/dialogue scope, or wait for a shorter draft response."
  );
}

export function extractLineEditorJson(
  raw: string,
  options?: { finishReason?: string | null },
): LineEditorJsonExtract {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      jsonText: null,
      value: null,
      method: "none",
      failure_class: "empty",
      repaired: false,
      message: "empty provider response",
    };
  }

  const identity = tryParseObject(trimmed);
  if (identity !== undefined) {
    return {
      ok: true,
      jsonText: trimmed,
      value: identity,
      method: "identity",
      failure_class: null,
      repaired: false,
    };
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {
        ok: false,
        jsonText: null,
        value: null,
        method: "none",
        failure_class: "valid_json_wrong_shape",
        repaired: false,
        message: "Line Editor output must be a JSON object",
      };
    }
  } catch {
    // continue recovery
  }

  const fenced = unwrapFence(trimmed);
  if (fenced) {
    const fencedValue = tryParseObject(fenced);
    if (fencedValue !== undefined) {
      return {
        ok: true,
        jsonText: fenced,
        value: fencedValue,
        method: "fenced",
        failure_class: null,
        repaired: false,
      };
    }
  }

  const candidate = fenced ?? trimmed;
  const isolated = isolateFirstJsonValue(candidate);
  if (isolated) {
    const isolatedValue = tryParseObject(isolated);
    if (isolatedValue !== undefined) {
      return {
        ok: true,
        jsonText: isolated,
        value: isolatedValue,
        method: "isolated",
        failure_class: null,
        repaired: false,
      };
    }
  }

  let parseError: string | null = null;
  try {
    JSON.parse(candidate);
  } catch (error) {
    parseError = error instanceof Error ? error.message : "malformed JSON";
  }

  const repairedText = repairTruncatedLineEditorJson(candidate);
  if (repairedText) {
    const repairedValue = tryParseObject(repairedText);
    if (repairedValue !== undefined) {
      return {
        ok: true,
        jsonText: repairedText,
        value: pruneIncompleteFindings(repairedValue),
        method: "repaired_truncated",
        failure_class: null,
        repaired: true,
      };
    }
  }

  const truncated =
    options?.finishReason === "max_tokens" ||
    looksTruncatedJson(candidate, parseError);

  return {
    ok: false,
    jsonText: null,
    value: null,
    method: "none",
    failure_class: truncated ? "truncated_json" : "malformed_json",
    repaired: false,
    message: truncated
      ? truncatedFailureMessage(options?.finishReason)
      : parseError ?? "Line Editor output is not valid JSON",
  };
}

export function buildLineEditorLiveSystemPrompt(): string {
  return [
    buildSystemPrompt(),
    "",
    "Return ONLY a single JSON object. No markdown fences. No commentary.",
    "Prefer compact JSON: short excerpts, 1–3 suggested_alternatives, and limited findings so the response completes within the token budget.",
    "Do not assign commercial grades or acquisition decisions.",
    "authoritative must be false or omitted (StoryDNA forces non-authoritative).",
    'priority must be exactly one of: "Low", "Moderate", "High", "Critical" (PascalCase — not "high").',
    "Every material finding needs manuscript_evidence with a short excerpt and locator when possible.",
    "Every finding MUST include suggested_alternatives: a non-empty string array of concrete rewrites or fixes (actual replacement wording or precise edit steps), not diagnosis alone.",
    "Prefer 1–3 suggested_alternatives per finding. Keep each alternative short and usable.",
    "Constitution Amendment 004 (BEFORE/AFTER): manuscript_evidence[0].excerpt must be copied from the manuscript word for word (a whole sentence or clause, no ellipses, no paraphrase). Each suggested_alternative that rewrites text must be the complete replacement for that exact excerpt, so the author can apply it as a tracked change. Use exactly \"[CUT]\" as the alternative to propose cutting the excerpt. An alternative that is an instruction rather than replacement wording must start with \"Note:\".",
    "Never use em dashes, en dashes or double hyphens in any field or proposed wording.",
    "strengths must be a non-empty array of specific prose strengths.",
    `review_status must be exactly "complete", or "partial" if you could not finish.`,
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
Keep the JSON compact enough to finish (avoid long duplicated excerpts).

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
    /** True when JSON was structurally closed after a truncated provider response. */
    repaired_truncated?: boolean;
  },
): LineEditorReview {
  const raw =
    modelValue && typeof modelValue === "object"
      ? (modelValue as Record<string, unknown>)
      : {};
  const definitionHash =
    lineEditorRuntimeDefinition().runtime_versions.definition_hash;

  const hadSummary = typeof raw.summary === "string" && Boolean(raw.summary.trim());
  const hadNextStep = typeof raw.next_step === "string" && Boolean(raw.next_step.trim());

  const summary = hadSummary
    ? (raw.summary as string)
    : identity.repaired_truncated
      ? "Partial Line Editor draft — provider output was truncated."
      : "Line Editor draft completed with limited summary coverage; see findings.";

  const nextStep = hadNextStep
    ? (raw.next_step as string)
    : identity.repaired_truncated
      ? "Review salvaged findings; re-run with chapter/scene/dialogue scope if more coverage is needed."
      : "Review findings and re-run with a tighter ReviewScope if needed.";

  const strengthsRaw = Array.isArray(raw.strengths)
    ? raw.strengths.filter(
        (item): item is string => typeof item === "string" && Boolean(item.trim()),
      )
    : [];
  const strengths =
    strengthsRaw.length > 0
      ? strengthsRaw
      : identity.repaired_truncated
        ? ["Partial draft recovered after truncated model output"]
        : [LINE_EDITOR_LIVE_DEFAULT_STRENGTH];

  const softFilledMissingFields =
    strengthsRaw.length === 0 || !hadSummary || !hadNextStep;

  return {
    schema: LINE_EDITOR_REVIEW_SCHEMA,
    expert_key: LINE_EDITOR_KEY,
    expert_version: LINE_EDITOR_VERSION,
    definition_hash: definitionHash,
    manuscript_id: identity.manuscript_id,
    manuscript_version_id: identity.manuscript_version_id,
    content_hash: identity.content_hash,
    review_status: identity.repaired_truncated || softFilledMissingFields
      ? "partial"
      : coerceReviewStatus(raw.review_status, LINE_REVIEW_STATUSES, Array.isArray(raw.findings) ? raw.findings.length : 0),
    authoritative: false,
    priority: normalizeLinePriority(raw.priority),
    summary,
    strengths,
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
    next_step: nextStep,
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
