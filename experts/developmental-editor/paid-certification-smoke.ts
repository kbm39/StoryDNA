/**
 * Developmental Editor hard-capped paid certification smoke.
 *
 * Default path is unpaid preflight. Paid execution requires explicit
 * --execute-paid + ACK + STORYDNA_ALLOW_DE_PAID_CERT_SMOKE=1 and still leaves
 * post-Slice F certified/selectable; historical evidence tooling.
 */

import { getExpertCatalogEntry } from "@/lib/expert-catalog.ts";
import {
  bootstrapExpertRuntimeRegistry,
  clearExpertRuntimeRegistryForTests,
  getExpertRuntimeDefinition,
} from "@/lib/expert-review-engine/registry/in-code.ts";
import { ratesForModel } from "@/lib/editorial-generation/literary-agent-cost.ts";
import { DEVELOPMENTAL_EDITOR_CERTIFICATION_GATES } from "./fixtures.ts";
import { developmentalEditorRuntimeDefinition } from "./runtime-definition.ts";
import { developmentalEditorDefinitionV1 } from "@/lib/expert-registry/seed/developmental-editor.v1.ts";
import {
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ACK,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_CHAPTERS,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_MAX_TOKENS,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR,
} from "./paid-certification-smoke-constants.ts";

/** Harbor Signal two-chapter fixture size (chars) — unpaid estimate only. */
const CERT_SMOKE_FIXTURE_CHARS = 3_500;
const CERT_SMOKE_FIXTURE_TITLE = "Harbor Signal (synthetic audit sample)";

function estimateInputTokensForHardCap(textChars: number, promptOverhead = 2_000): number {
  return Math.ceil(Math.max(0, textChars) / 2.5) + promptOverhead;
}

function estimateWorstCaseCallUsd(args: {
  model: string;
  estimatedInputTokens: number;
  maxOutputTokens: number;
}): number {
  const rates = ratesForModel(args.model);
  const usd =
    (Math.max(0, args.estimatedInputTokens) * rates.input +
      Math.max(0, args.maxOutputTokens) * rates.output) /
    1_000_000;
  return Math.round(usd * 1_000_000) / 1_000_000;
}

export {
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ACK,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_CHAPTERS,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_MAX_TOKENS,
  DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR,
} from "./paid-certification-smoke-constants.ts";

export interface DevelopmentalEditorPaidCertSmokePreflight {
  ok: boolean;
  mode: "preflight";
  smoke_id: typeof DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID;
  hard_cap_usd: number;
  estimated_worst_case_usd: number;
  estimated_under_cap: boolean;
  fixture_chapters: number;
  fixture_title: string;
  free_cert_gates: readonly string[];
  catalog_coming_soon: boolean;
  selection_disabled: boolean;
  runtime_disabled: boolean;
  execution_wired: boolean;
  excluded_from_production_bootstrap: boolean;
  anthropic_key_present: boolean;
  allow_env_set: boolean;
  paid_execution_ready: boolean;
  paid_certification_executed: false;
  blockers: string[];
  notes: string[];
}

function catalogFencing(): {
  catalog_coming_soon: boolean;
  selection_disabled: boolean;
  blockers: string[];
} {
  // Slice F: paid smoke evidence already landed; catalog is certified/selectable.
  // Historical smoke scripts remain runnable for evidence replay, not as a re-fence.
  const blockers: string[] = [];
  const catalog = getExpertCatalogEntry("developmental_editor");
  if (!catalog) blockers.push("developmental_editor catalog entry missing");
  if (catalog && catalog.certificationStatus !== "certified") {
    blockers.push("catalog must remain certified after Slice F");
  }
  if (catalog && catalog.selectionEnabled !== true) {
    blockers.push("selectionEnabled must remain true after Slice F");
  }
  return {
    catalog_coming_soon: catalog?.availability === "coming_soon",
    selection_disabled: catalog?.selectionEnabled === false,
    blockers,
  };
}

/**
 * Unpaid readiness check. Never imports Anthropic SDKs or calls a provider.
 */
export function preflightDevelopmentalEditorPaidCertificationSmoke(args?: {
  hardCapUsd?: number;
  model?: string;
}): DevelopmentalEditorPaidCertSmokePreflight {
  const hardCapUsd = args?.hardCapUsd ?? DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD;
  const model = args?.model ?? "claude-opus-4-8";
  const fencing = catalogFencing();
  const blockers = [...fencing.blockers];
  const notes: string[] = [
    "Preflight only — no Anthropic spend.",
    "Paid run requires --execute-paid, exact ACK, API key, and allow-env.",
    "Slice F already certified/selectable; smoke remains evidence tooling only.",
  ];

  // Must match dry-draft engine ceiling ($2) so preflight cannot pass a cap
  // that execute_paid would reject before any provider call.
  if (
    !(hardCapUsd > 0) ||
    hardCapUsd > DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD
  ) {
    blockers.push(
      `hardCapUsd must be > 0 and ≤ ${DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD} for certification smoke`,
    );
  }

  const runtime = developmentalEditorRuntimeDefinition();
  if (!runtime.enabled) blockers.push("runtime.enabled must be true after Slice F");
  if (runtime.publishing_policy.authoritative !== false) {
    blockers.push("publishing_policy.authoritative must remain false until live publish lands");
  }
  if (!developmentalEditorDefinitionV1().registry_metadata?.execution_wired) {
    blockers.push("registry execution_wired must be true after Slice F");
  }

  clearExpertRuntimeRegistryForTests();
  bootstrapExpertRuntimeRegistry();
  const bootstrapped = getExpertRuntimeDefinition("developmental_editor");
  const excludedFromBootstrap = bootstrapped === null || !bootstrapped.definition.enabled;
  if (excludedFromBootstrap) {
    blockers.push("must be included in production bootstrap after Slice F");
  }

  // Prompt-shaped estimate using the Harbor Signal fixture length (no provider).
  const estimatedInputTokens = estimateInputTokensForHardCap(
    CERT_SMOKE_FIXTURE_CHARS + 2_500,
    2_000,
  );
  const estimatedWorstCaseUsd = estimateWorstCaseCallUsd({
    model,
    estimatedInputTokens,
    maxOutputTokens: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_MAX_TOKENS,
  });
  const estimatedUnderCap = estimatedWorstCaseUsd <= hardCapUsd;
  if (!estimatedUnderCap) {
    blockers.push(
      `estimated worst-case $${estimatedWorstCaseUsd.toFixed(4)} exceeds hard cap $${hardCapUsd}`,
    );
  }

  const anthropicKeyPresent = Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  const allowEnvSet = process.env[DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV] === "1";
  const paidExecutionReady =
    blockers.length === 0 && anthropicKeyPresent && allowEnvSet;

  if (!anthropicKeyPresent) {
    notes.push("ANTHROPIC_API_KEY not set — paid execute would fail closed.");
  }
  if (!allowEnvSet) {
    notes.push(
      `${DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV}=1 required before --execute-paid.`,
    );
  }

  return {
    ok: blockers.length === 0,
    mode: "preflight",
    smoke_id: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID,
    hard_cap_usd: hardCapUsd,
    estimated_worst_case_usd: estimatedWorstCaseUsd,
    estimated_under_cap: estimatedUnderCap,
    fixture_chapters: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_CHAPTERS,
    fixture_title: CERT_SMOKE_FIXTURE_TITLE,
    free_cert_gates: DEVELOPMENTAL_EDITOR_CERTIFICATION_GATES,
    catalog_coming_soon: fencing.catalog_coming_soon,
    selection_disabled: fencing.selection_disabled,
    runtime_disabled: runtime.enabled === false,
    execution_wired: Boolean(developmentalEditorDefinitionV1().registry_metadata?.execution_wired),
    excluded_from_production_bootstrap: excludedFromBootstrap,
    anthropic_key_present: anthropicKeyPresent,
    allow_env_set: allowEnvSet,
    paid_execution_ready: paidExecutionReady,
    paid_certification_executed: false,
    blockers,
    notes,
  };
}

export interface DevelopmentalEditorPaidCertSmokeResult {
  ok: boolean;
  mode: "execute_paid";
  smoke_id: typeof DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID;
  session_id: string;
  hard_cap_usd: number;
  accrued_usd: number | null;
  blocked_by_hard_cap: boolean;
  paid_certification_executed: boolean;
  catalog_coming_soon: boolean;
  selection_disabled: boolean;
  artifact_dir: typeof DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR;
  artifact_path?: string;
  dry_draft_artifact_path?: string;
  dry_draft_status?: string;
  error?: string;
}

/**
 * Paid path — dynamic-imports dry draft. Call only after preflight + Kevin go.
 * Still leaves Expert Team Coming Soon / not selectable.
 */
export async function executeDevelopmentalEditorPaidCertificationSmoke(args: {
  ack: string;
  sessionId: string;
  hardCapUsd?: number;
  model?: string;
  allowEnvConfirmed?: boolean;
}): Promise<DevelopmentalEditorPaidCertSmokeResult> {
  const fencing = catalogFencing();
  if (fencing.blockers.length > 0) {
    return {
      ok: false,
      mode: "execute_paid",
      smoke_id: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID,
      session_id: args.sessionId,
      hard_cap_usd: args.hardCapUsd ?? DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD,
      accrued_usd: null,
      blocked_by_hard_cap: false,
      paid_certification_executed: false,
      catalog_coming_soon: true,
      selection_disabled: true,
      artifact_dir: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR,
      error: fencing.blockers.join("; ") || "catalog fencing failed",
    };
  }

  if (args.ack !== DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ACK) {
    return {
      ok: false,
      mode: "execute_paid",
      smoke_id: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID,
      session_id: args.sessionId,
      hard_cap_usd: args.hardCapUsd ?? DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD,
      accrued_usd: null,
      blocked_by_hard_cap: false,
      paid_certification_executed: false,
      catalog_coming_soon: true,
      selection_disabled: true,
      artifact_dir: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR,
      error: `Missing spend acknowledgement. Required: ${DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ACK}`,
    };
  }

  if (!args.sessionId?.trim()) {
    return {
      ok: false,
      mode: "execute_paid",
      smoke_id: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID,
      session_id: args.sessionId,
      hard_cap_usd: args.hardCapUsd ?? DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD,
      accrued_usd: null,
      blocked_by_hard_cap: false,
      paid_certification_executed: false,
      catalog_coming_soon: true,
      selection_disabled: true,
      artifact_dir: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR,
      error: "sessionId is required for paid certification smoke evidence",
    };
  }

  const allowEnv =
    args.allowEnvConfirmed === true ||
    process.env[DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV] === "1";
  if (!allowEnv) {
    return {
      ok: false,
      mode: "execute_paid",
      smoke_id: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID,
      session_id: args.sessionId,
      hard_cap_usd: args.hardCapUsd ?? DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD,
      accrued_usd: null,
      blocked_by_hard_cap: false,
      paid_certification_executed: false,
      catalog_coming_soon: true,
      selection_disabled: true,
      artifact_dir: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR,
      error: `${DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ALLOW_ENV}=1 required before paid spend`,
    };
  }

  if (!process.env.ANTHROPIC_API_KEY?.trim()) {
    return {
      ok: false,
      mode: "execute_paid",
      smoke_id: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID,
      session_id: args.sessionId,
      hard_cap_usd: args.hardCapUsd ?? DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD,
      accrued_usd: null,
      blocked_by_hard_cap: false,
      paid_certification_executed: false,
      catalog_coming_soon: true,
      selection_disabled: true,
      artifact_dir: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR,
      error: "ANTHROPIC_API_KEY missing",
    };
  }

  const [{ runDevelopmentalEditorDryDraft, DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK }, { TWO_CHAPTER_AUDIT_FIXTURE }] =
    await Promise.all([
      import("./dry-draft.ts"),
      import("@/experts/literary-agent/two-chapter-paid-audit.ts"),
    ]);

  const hardCapUsd =
    args.hardCapUsd ?? DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD;
  if (!(hardCapUsd > 0) || hardCapUsd > DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD) {
    return {
      ok: false,
      mode: "execute_paid",
      smoke_id: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID,
      session_id: args.sessionId,
      hard_cap_usd: hardCapUsd,
      accrued_usd: null,
      blocked_by_hard_cap: false,
      paid_certification_executed: false,
      catalog_coming_soon: true,
      selection_disabled: true,
      artifact_dir: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR,
      error: `hardCapUsd must be > 0 and ≤ ${DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_HARD_CAP_USD}`,
    };
  }

  // Reuse the hard-capped one-call dry draft engine under the dry-draft ACK bridge
  // so cost accounting stays identical; certification identity is this smoke's session.
  const result = await runDevelopmentalEditorDryDraft({
    ack: DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK,
    hardCapUsd,
    model: args.model,
    manuscriptText: TWO_CHAPTER_AUDIT_FIXTURE.text,
    title: TWO_CHAPTER_AUDIT_FIXTURE.title,
    resultsDir: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR,
  });

  const { mkdir, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  await mkdir(DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const safeSession = args.sessionId.replace(/[^a-zA-Z0-9._-]+/g, "_");
  const artifactPath = join(
    DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR,
    `${DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID}-${safeSession}-${stamp}.json`,
  );
  const evidence = {
    smoke_id: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID,
    session_id: args.sessionId,
    catalog_coming_soon: fencing.catalog_coming_soon,
    selection_disabled: fencing.selection_disabled,
    paid_certification_executed: result.ok && !result.blockedByHardCap,
    hard_cap_usd: result.hardCapUsd,
    accrued_usd: result.accruedUsd,
    blocked_by_hard_cap: result.blockedByHardCap,
    dry_draft_status: result.status,
    dry_draft_artifact_path: result.artifactPath ?? null,
    dry_draft: {
      ok: result.ok,
      model: result.model,
      wordCount: result.wordCount,
      draftChars: result.draftChars,
      usage: result.usage,
      error: result.error ?? null,
    },
  };
  await writeFile(artifactPath, JSON.stringify(evidence, null, 2), "utf8");

  return {
    ok: result.ok && !result.blockedByHardCap,
    mode: "execute_paid",
    smoke_id: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_ID,
    session_id: args.sessionId,
    hard_cap_usd: result.hardCapUsd,
    accrued_usd: result.accruedUsd,
    blocked_by_hard_cap: result.blockedByHardCap,
    paid_certification_executed: result.ok && !result.blockedByHardCap,
    catalog_coming_soon: true,
    selection_disabled: true,
    artifact_dir: DEVELOPMENTAL_EDITOR_PAID_CERT_SMOKE_RESULTS_DIR,
    artifact_path: artifactPath,
    dry_draft_artifact_path: result.artifactPath,
    dry_draft_status: result.status,
    error: result.ok ? undefined : "dry draft smoke did not complete under hard cap",
  };
}
