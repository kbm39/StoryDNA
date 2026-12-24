/**
 * Model-facing Developmental Editor live JSON + StoryDNA envelope.
 * Hardens extract against truncated / unterminated provider JSON (max_tokens).
 */

import { coerceReviewStatus } from "@/lib/expert-review/coerce.ts";
import { isolateFirstJsonValue } from "@/lib/ai/revision-candidate-recovery.ts";
import {
  DEVELOPMENTAL_REVIEW_STATUSES,
  DEVELOPMENTAL_EDITOR_DEFINITION_VERSION,
  DEVELOPMENTAL_EDITOR_KEY,
  DEVELOPMENTAL_EDITOR_REVIEW_SCHEMA,
  DEVELOPMENTAL_EDITOR_VERSION,
  type DevelopmentalBrief,
  type DevelopmentalBriefEntry,
  type DevelopmentalEditorFinding,
  type DevelopmentalEditorReview,
} from "./contracts.ts";
import { buildSystemPrompt, DEVELOPMENTAL_EDITOR } from "./definition.ts";
import {
  coerceManuscriptEvidenceRecords,
  normalizeDevelopmentalPriority,
} from "./normalization.ts";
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

export type DevelopmentalEditorJsonExtractMethod =
  | "identity"
  | "fenced"
  | "isolated"
  | "repaired_truncated"
  | "none";

export type DevelopmentalEditorJsonFailureClass =
  | "empty"
  | "truncated_json"
  | "malformed_json"
  | "valid_json_wrong_shape";

export type DevelopmentalEditorJsonExtract =
  | {
      ok: true;
      jsonText: string;
      value: unknown;
      method: Exclude<DevelopmentalEditorJsonExtractMethod, "none">;
      failure_class: null;
      repaired: boolean;
    }
  | {
      ok: false;
      jsonText: null;
      value: null;
      method: "none";
      failure_class: DevelopmentalEditorJsonFailureClass;
      repaired: boolean;
      message: string;
    };

/** Live-safe placeholder when the model omits required strengths. */
export const DEVELOPMENTAL_EDITOR_LIVE_DEFAULT_STRENGTH =
  "Structure remains reviewable within the supplied excerpt scope.";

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
export function repairTruncatedDevelopmentalEditorJson(raw: string): string | null {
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
 * Incomplete trailing objects are dropped so complete siblings remain publishable.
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

    const severity = finding.severity.trim().toLowerCase();
    if (MATERIAL_SEVERITIES.has(severity)) {
      if (!nonEmptyString(finding.success_criterion)) return false;
      const evidence = coerceManuscriptEvidenceRecords(finding.manuscript_evidence);
      // Rewrite object/map evidence onto the finding so downstream normalize/validate
      // always see an array (models often emit a single evidence object).
      finding.manuscript_evidence = evidence;
      if (evidence.length === 0) return false;
      if (!evidence.some((item) => nonEmptyString(item.excerpt))) return false;
    } else {
      finding.manuscript_evidence = coerceManuscriptEvidenceRecords(
        finding.manuscript_evidence,
      );
    }
    return true;
  });
  return { ...record, findings };
}

function coerceFindingsForLive(rawFindings: unknown): DevelopmentalEditorFinding[] {
  if (!Array.isArray(rawFindings)) return [];
  return rawFindings
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object" && !Array.isArray(item),
    )
    .map((finding) => {
      const next = {
        ...(finding as unknown as DevelopmentalEditorFinding),
        manuscript_evidence: coerceManuscriptEvidenceRecords(
          finding.manuscript_evidence,
        ),
      };
      return next;
    });
}

function truncatedFailureMessage(finishReason?: string | null): string {
  const reason =
    finishReason === "max_tokens"
      ? "provider stop_reason=max_tokens"
      : "unterminated or incomplete JSON";
  return (
    `Developmental Editor model JSON was truncated (${reason}). ` +
    "Retry with chapter/scene scope, or wait for a shorter draft response."
  );
}

export function extractDevelopmentalEditorJson(
  raw: string,
  options?: { finishReason?: string | null },
): DevelopmentalEditorJsonExtract {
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
        message: "Developmental Editor output must be a JSON object",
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

  const repairedText = repairTruncatedDevelopmentalEditorJson(candidate);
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
      : parseError ?? "Developmental Editor output is not valid JSON",
  };
}

export function buildDevelopmentalEditorLiveSystemPrompt(): string {
  return [
    buildSystemPrompt(),
    "",
    "Return ONLY a single JSON object. No markdown fences. No commentary.",
    "Prefer compact JSON: short excerpts and limited findings so the response completes within the token budget.",
    "Do not assign commercial grades or acquisition decisions.",
    "authoritative must be false or omitted (StoryDNA forces non-authoritative).",
    'priority must be exactly one of: "Low", "Moderate", "High", "Critical" (PascalCase — not "high").',
    "Every material finding needs manuscript_evidence with a short excerpt and locator when possible.",
    "strengths must be a non-empty array of specific structural strengths.",
    `review_status must be exactly "complete", or "partial" if you could not finish.`,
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

Keep the JSON compact enough to finish (avoid long duplicated excerpts).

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
    /** True when JSON was structurally closed after a truncated provider response. */
    repaired_truncated?: boolean;
  },
): DevelopmentalEditorReview {
  const raw =
    modelValue && typeof modelValue === "object"
      ? (modelValue as Record<string, unknown>)
      : {};
  const definitionHash =
    developmentalEditorRuntimeDefinition().runtime_versions.definition_hash;

  const hadSummary = typeof raw.summary === "string" && Boolean(raw.summary.trim());
  const hadNextStep = typeof raw.next_step === "string" && Boolean(raw.next_step.trim());

  const summary = hadSummary
    ? (raw.summary as string)
    : identity.repaired_truncated
      ? "Partial Developmental Editor draft — provider output was truncated."
      : "Developmental Editor draft completed with limited summary coverage; see findings.";

  const nextStep = hadNextStep
    ? (raw.next_step as string)
    : identity.repaired_truncated
      ? "Review salvaged findings; re-run with chapter/scene scope if more coverage is needed."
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
        : [DEVELOPMENTAL_EDITOR_LIVE_DEFAULT_STRENGTH];

  const softFilledMissingFields =
    strengthsRaw.length === 0 || !hadSummary || !hadNextStep;

  return {
    schema: DEVELOPMENTAL_EDITOR_REVIEW_SCHEMA,
    expert_key: DEVELOPMENTAL_EDITOR_KEY,
    expert_version: DEVELOPMENTAL_EDITOR_VERSION,
    definition_hash: definitionHash,
    manuscript_id: identity.manuscript_id,
    manuscript_version_id: identity.manuscript_version_id,
    content_hash: identity.content_hash,
    review_status: identity.repaired_truncated || softFilledMissingFields
      ? "partial"
      : coerceReviewStatus(raw.review_status, DEVELOPMENTAL_REVIEW_STATUSES, Array.isArray(raw.findings) ? raw.findings.length : 0),
    authoritative: false,
    priority: normalizeDevelopmentalPriority(raw.priority),
    summary,
    strengths,
    findings: coerceFindingsForLive(raw.findings),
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
