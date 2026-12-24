/**
 * Model-facing Military Expert live JSON + StoryDNA envelope.
 * Hardens extract against truncated / unterminated provider JSON (max_tokens).
 */

import { coerceReviewStatus } from "@/lib/expert-review/coerce.ts";
import { isolateFirstJsonValue } from "@/lib/ai/revision-candidate-recovery.ts";
import {
  MILITARY_EXPERT_ESCALATION_EXPERTS,
  MILITARY_EXPERT_REVIEW_STATUSES,
  MILITARY_EXPERT_DEFINITION_VERSION,
  MILITARY_EXPERT_KEY,
  MILITARY_EXPERT_NEGATIVE_REALISM_STATUSES,
  MILITARY_EXPERT_REVIEW_SCHEMA,
  MILITARY_EXPERT_VERSION,
  type MilitaryExpertReview,
  type MilitaryExpertReviewScope,
} from "./contracts.ts";
import { hasContraryEvidenceHandling } from "./output-schema.ts";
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

export type MilitaryExpertJsonExtractMethod =
  | "identity"
  | "fenced"
  | "isolated"
  | "repaired_truncated"
  | "none";

export type MilitaryExpertJsonFailureClass =
  | "empty"
  | "truncated_json"
  | "malformed_json"
  | "valid_json_wrong_shape";

export type MilitaryExpertJsonExtract =
  | {
      ok: true;
      jsonText: string;
      value: unknown;
      method: Exclude<MilitaryExpertJsonExtractMethod, "none">;
      failure_class: null;
      repaired: boolean;
    }
  | {
      ok: false;
      jsonText: null;
      value: null;
      method: "none";
      failure_class: MilitaryExpertJsonFailureClass;
      repaired: boolean;
      message: string;
    };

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

/**
 * Strip dangling tails that cannot form a complete JSON value after string closure:
 * trailing commas, bare keys, and unfinished `"key":` pairs.
 */
function stripDanglingJsonTail(text: string): string {
  let out = text.trimEnd();
  for (let guard = 0; guard < 32; guard++) {
    const trimmed = out.trimEnd();
    if (trimmed.endsWith(",")) {
      out = trimmed.slice(0, -1);
      continue;
    }

    // `"key":` with no value
    const keyColon = trimmed.match(/"([^"\\]|\\.)*"\s*:\s*$/);
    if (keyColon) {
      out = trimmed.slice(0, trimmed.length - keyColon[0].length);
      continue;
    }

    // dangling quoted key without colon (rare after repair)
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
export function repairTruncatedMilitaryExpertJson(raw: string): string | null {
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

/**
 * Keep only findings that can pass draft validation after truncation salvage.
 * Incomplete trailing objects (e.g. cut after realism_status) are dropped so
 * complete siblings remain publishable.
 */
function pruneIncompleteFindings(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.findings)) return value;
  const validEvidence = (list: unknown) =>
    Array.isArray(list)
      ? list.filter(
          (e) =>
            e != null &&
            typeof e === "object" &&
            !Array.isArray(e) &&
            nonEmptyString((e as Record<string, unknown>).excerpt),
        )
      : list;
  const findings = record.findings
    .map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return item;
      const f = item as Record<string, unknown>;
      // Malformed evidence entries (bare strings, missing excerpts) would fail
      // schema validation for the whole review; keep only well-formed ones.
      return {
        ...f,
        manuscript_evidence: validEvidence(f.manuscript_evidence),
        ...(f.contrary_evidence !== undefined ? { contrary_evidence: validEvidence(f.contrary_evidence) } : {}),
      };
    })
    .filter((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const finding = item as Record<string, unknown>;
    if (
      !nonEmptyString(finding.finding_id) ||
      !nonEmptyString(finding.category) ||
      !nonEmptyString(finding.title) ||
      !nonEmptyString(finding.observation) ||
      !nonEmptyString(finding.confidence) ||
      !nonEmptyString(finding.severity) ||
      !nonEmptyString(finding.realism_status) ||
      !nonEmptyString(finding.recommendation) ||
      !nonEmptyString(finding.recommendation_type) ||
      !nonEmptyString(finding.preservation_note) ||
      !nonEmptyString(finding.operational_impact) ||
      !Array.isArray(finding.manuscript_evidence)
    ) {
      return false;
    }
    const realism = finding.realism_status;
    if (realism === "outside_expertise" && !nonEmptyString(finding.escalation_expert)) return false;
    const isNegative = (MILITARY_EXPERT_NEGATIVE_REALISM_STATUSES as readonly string[]).includes(
      realism,
    );
    if (isNegative) {
      if (!Array.isArray(finding.manuscript_evidence) || finding.manuscript_evidence.length === 0) {
        return false;
      }
      if (
        !hasContraryEvidenceHandling({
          contrary_evidence: Array.isArray(finding.contrary_evidence)
            ? (finding.contrary_evidence as never)
            : undefined,
          uncertainty_note:
            typeof finding.uncertainty_note === "string"
              ? finding.uncertainty_note
              : undefined,
        })
      ) {
        return false;
      }
    }
    return true;
  });
  return { ...record, findings };
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/** Live-safe placeholders when the model omits required overall_realism fields. */
export const MILITARY_EXPERT_LIVE_DEFAULT_STRENGTH =
  "Operational depiction remains reviewable within the supplied excerpt scope.";

export const MILITARY_EXPERT_LIVE_DEFAULT_CONCLUSION =
  "Mixed operational credibility; see findings for scope-limited concerns.";

function coerceOverallRealismAssessment(
  raw: unknown,
  repairedTruncated: boolean,
): MilitaryExpertReview["overall_realism_assessment"] {
  const defaults: MilitaryExpertReview["overall_realism_assessment"] = {
    conclusion: repairedTruncated
      ? "Partial assessment — model output was truncated mid-response."
      : MILITARY_EXPERT_LIVE_DEFAULT_CONCLUSION,
    confidence: "medium",
    primary_strengths: repairedTruncated
      ? []
      : [MILITARY_EXPERT_LIVE_DEFAULT_STRENGTH],
    primary_concerns: repairedTruncated
      ? ["Response truncated before full assessment completed"]
      : [],
    preservation_priorities: [],
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return defaults;
  }
  const record = raw as Record<string, unknown>;
  const confidence =
    record.confidence === "high" ||
    record.confidence === "medium" ||
    record.confidence === "low"
      ? record.confidence
      : defaults.confidence;
  const primaryConcerns = asStringArray(record.primary_concerns);
  const primaryStrengths = asStringArray(record.primary_strengths);
  return {
    conclusion: nonEmptyString(record.conclusion)
      ? record.conclusion
      : defaults.conclusion,
    confidence,
    primary_strengths:
      primaryStrengths.length > 0 ? primaryStrengths : defaults.primary_strengths,
    primary_concerns:
      primaryConcerns.length > 0 ? primaryConcerns : defaults.primary_concerns,
    preservation_priorities: asStringArray(record.preservation_priorities),
  };
}

function truncatedFailureMessage(finishReason?: string | null): string {
  const reason =
    finishReason === "max_tokens"
      ? "provider stop_reason=max_tokens"
      : "unterminated or incomplete JSON";
  return (
    `Military Expert model JSON was truncated (${reason}). ` +
    "Retry with chapter/scene scope, or wait for a shorter draft response."
  );
}

export function extractMilitaryExpertJson(
  raw: string,
  options?: { finishReason?: string | null },
): MilitaryExpertJsonExtract {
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
      value: pruneIncompleteFindings(identity),
      method: "identity",
      failure_class: null,
      repaired: false,
    };
  }

  // Wrong-shape complete JSON (array / primitive)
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
        message: "Military Expert output must be a JSON object",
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
        value: pruneIncompleteFindings(fencedValue),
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
        value: pruneIncompleteFindings(isolatedValue),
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

  const repairedText = repairTruncatedMilitaryExpertJson(candidate);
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
      : parseError ?? "Military Expert output is not valid JSON",
  };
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
    "strengths must be a non-empty string array naming specific credible military depictions.",
    "overall_realism_assessment.conclusion must be a non-empty string; include primary_strengths/primary_concerns arrays.",
    "Keep the JSON compact: prefer 3–8 high-signal findings, short excerpts (≤40 words), and concise summaries so the response finishes inside the token budget.",
    `review_status must be exactly "complete", or "partial" if you could not finish.`,
    `escalation_expert, when used, must be exactly one of: ${MILITARY_EXPERT_ESCALATION_EXPERTS.join(", ")}. Leave it out if none fits.`,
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
    /** True when JSON was structurally closed after a truncated provider response. */
    repaired_truncated?: boolean;
  },
): MilitaryExpertReview {
  const raw =
    modelValue && typeof modelValue === "object"
      ? (modelValue as Record<string, unknown>)
      : {};
  const definitionHash =
    militaryExpertRuntimeDefinition().runtime_versions.definition_hash;

  const overallRaw =
    raw.overall_realism_assessment &&
    typeof raw.overall_realism_assessment === "object" &&
    !Array.isArray(raw.overall_realism_assessment)
      ? (raw.overall_realism_assessment as Record<string, unknown>)
      : null;
  const overall = coerceOverallRealismAssessment(
    raw.overall_realism_assessment,
    Boolean(identity.repaired_truncated),
  );

  const hadSummary = typeof raw.summary === "string" && Boolean(raw.summary.trim());
  const hadNextStep = typeof raw.next_step === "string" && Boolean(raw.next_step.trim());
  const hadConclusion = Boolean(overallRaw && nonEmptyString(overallRaw.conclusion));

  const summary = hadSummary
    ? (raw.summary as string)
    : identity.repaired_truncated
      ? "Partial Military Expert draft — provider output was truncated."
      : "Military Expert draft completed with limited summary coverage; see findings.";

  const nextStep = hadNextStep
    ? (raw.next_step as string)
    : identity.repaired_truncated
      ? "Review salvaged findings; re-run with chapter/scene scope if more coverage is needed."
      : "Review findings and re-run with a tighter chapter/scene scope if needed.";

  const uncertainty =
    typeof raw.uncertainty_summary === "string" && raw.uncertainty_summary.trim()
      ? raw.uncertainty_summary
      : identity.repaired_truncated
        ? "Model JSON was truncated (likely max_tokens); findings may be incomplete."
        : "Model omitted uncertainty_summary; residual scope uncertainty may remain.";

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
        : [MILITARY_EXPERT_LIVE_DEFAULT_STRENGTH];

  const softFilledMissingFields =
    strengthsRaw.length === 0 || !hadSummary || !hadNextStep || !hadConclusion;

  return {
    schema: MILITARY_EXPERT_REVIEW_SCHEMA,
    expert_key: MILITARY_EXPERT_KEY,
    expert_version: MILITARY_EXPERT_VERSION,
    definition_hash: definitionHash,
    manuscript_id: identity.manuscript_id,
    manuscript_version_id: identity.manuscript_version_id,
    content_hash: identity.content_hash,
    review_scope: identity.review_scope ?? "sample",
    review_status: identity.repaired_truncated || softFilledMissingFields
      ? "partial"
      : coerceReviewStatus(raw.review_status, MILITARY_EXPERT_REVIEW_STATUSES, Array.isArray(raw.findings) ? raw.findings.length : 0),
    authoritative: false,
    summary,
    strengths,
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
    uncertainty_summary: uncertainty,
    next_step: nextStep,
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
