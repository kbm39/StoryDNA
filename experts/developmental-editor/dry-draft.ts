/**
 * Hard-capped Developmental Editor dry draft (structure notes from LA intake brief).
 *
 * One Anthropic call. Not Execute Expert. Not catalog-available. Not authoritative.
 * Stops before any call that would breach the hard USD ceiling.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import {
  estimateCallCostUsd,
  ratesForModel,
  usageFromAnthropicMessage,
  type ProviderTokenUsage,
} from "@/lib/editorial-generation/literary-agent-cost.ts";
import { countManuscriptWords } from "@/lib/word-count.ts";
import {
  extractFirstNChapters,
  estimateInputTokensForHardCap,
  estimateWorstCaseCallUsd,
  TWO_CHAPTER_AUDIT_FIXTURE,
} from "@/experts/literary-agent/two-chapter-paid-audit.ts";
import { buildSystemPrompt, DEVELOPMENTAL_EDITOR } from "./definition.ts";
import {
  DEVELOPMENTAL_EDITOR_KEY,
  DEVELOPMENTAL_EDITOR_VERSION,
  type DevelopmentalBrief,
  type DevelopmentalBriefEntry,
} from "./contracts.ts";
import {
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_CHAPTERS,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_HARD_CAP_USD,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_ID,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_MAX_TOKENS,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_RESULTS_DIR,
} from "./dry-draft-constants.ts";

export {
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_CHAPTERS,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_HARD_CAP_USD,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_ID,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_MAX_TOKENS,
  DEVELOPMENTAL_EDITOR_DRY_DRAFT_RESULTS_DIR,
} from "./dry-draft-constants.ts";

export class DevelopmentalEditorDryDraftHardCapError extends Error {
  readonly code = "developmental_editor_dry_draft_hard_cap" as const;
  readonly accruedUsd: number;
  readonly nextCallHighUsd: number;
  readonly hardCapUsd: number;
  constructor(args: {
    accruedUsd: number;
    nextCallHighUsd: number;
    hardCapUsd: number;
  }) {
    super(
      `Hard cap blocked developmental dry draft: accrued $${args.accruedUsd.toFixed(4)} + ` +
        `worst-case $${args.nextCallHighUsd.toFixed(4)} would exceed $${args.hardCapUsd.toFixed(2)}.`,
    );
    this.name = "DevelopmentalEditorDryDraftHardCapError";
    this.accruedUsd = args.accruedUsd;
    this.nextCallHighUsd = args.nextCallHighUsd;
    this.hardCapUsd = args.hardCapUsd;
  }
}

/** Synthetic intake brief paired with the Harbor Signal two-chapter fixture. */
export const DEVELOPMENTAL_DRY_DRAFT_FIXTURE_BRIEF: DevelopmentalBrief = {
  expert_key: DEVELOPMENTAL_EDITOR_KEY,
  expert_version: DEVELOPMENTAL_EDITOR_VERSION,
  brief_version: "developmental_brief@v1",
  status: "queued_for_coming_soon_expert",
  memo_recommendation: "REVISE & RESUBMIT",
  entry_count: 2,
  entries: [
    {
      issue_id: "fix-middle-pressure",
      text: "Middle loses causal pressure after the ferry handoff and stalls into observation.",
      area: "structure",
      severity: "high",
      source_section: "Story Assessment",
      success_criterion: "Each subsequent beat forces a worse choice for Mara.",
      issue_type: "structure",
      priority_rank: 1,
      linked_candidate_count: 0,
      routing_reason: "fixture",
    },
    {
      issue_id: "fix-opening-stakes",
      text: "Opening stakes are present but the protagonist's want is still fuzzy through chapter one.",
      area: "opening",
      severity: "medium",
      source_section: "Opening Assessment",
      success_criterion: "By the end of chapter one, Mara's immediate want is concrete and costly.",
      issue_type: "opening",
      priority_rank: 2,
      linked_candidate_count: 0,
      routing_reason: "fixture",
    },
  ],
  memo_section_excerpts: ["Story Assessment: middle pressure after ferry"],
  next_best_action: "Dry draft fixture only.",
};

export function serializeBriefEntriesForPrompt(entries: DevelopmentalBriefEntry[]): string {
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

export function buildDevelopmentalDryDraftUserPrompt(args: {
  brief: DevelopmentalBrief;
  manuscriptExcerpt: string;
  title?: string;
}): string {
  const sections = DEVELOPMENTAL_EDITOR.outputContract.sections
    .map((s) => `## ${s.heading}\n${s.guidance}`)
    .join("\n\n");
  const intake = serializeBriefEntriesForPrompt(args.brief.entries);
  return `You are drafting a NON-AUTHORITATIVE developmental structure note from a Literary Agent intake brief.

RULES:
- Stay inside developmental scope (structure, character arcs, macro pacing, opening/middle/ending).
- Do NOT assign commercial grades or acquisition decisions.
- Do NOT do line-level copy editing.
- Prioritize the intake items below; cite the excerpt when possible.
- Output markdown with these sections in order:

${sections}

INTAKE BRIEF (${args.brief.entry_count} items)${
    args.brief.memo_recommendation
      ? ` · memo decision: ${args.brief.memo_recommendation}`
      : ""
  }:

${intake || "(no intake items)"}

MANUSCRIPT EXCERPT${args.title ? ` — ${args.title}` : ""}:

${args.manuscriptExcerpt}`;
}

function roundUsd(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export interface DevelopmentalDryDraftArgs {
  ack: string;
  hardCapUsd?: number;
  model?: string;
  manuscriptText?: string;
  brief?: DevelopmentalBrief;
  title?: string;
  chapters?: number;
  resultsDir?: string;
}

export interface DevelopmentalDryDraftResult {
  ok: boolean;
  draftId: typeof DEVELOPMENTAL_EDITOR_DRY_DRAFT_ID;
  authoritative: false;
  status: "dry_draft_non_authoritative";
  expert_key: typeof DEVELOPMENTAL_EDITOR_KEY;
  expert_version: typeof DEVELOPMENTAL_EDITOR_VERSION;
  hardCapUsd: number;
  chapters: number;
  model: string;
  wordCount: number;
  draftChars: number | null;
  accruedUsd: number;
  costUsd: number | null;
  usage: ProviderTokenUsage;
  blockedByHardCap: boolean;
  error?: string;
  artifactPath?: string;
  draftContent?: string | null;
  draftPreview?: string;
  rates: ReturnType<typeof ratesForModel>;
}

export async function runDevelopmentalEditorDryDraft(
  args: DevelopmentalDryDraftArgs,
): Promise<DevelopmentalDryDraftResult> {
  if (args.ack !== DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK) {
    throw new Error(
      `Missing spend acknowledgement. Pass --ack ${DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK}`,
    );
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is not set.");
  }

  const hardCapUsd = args.hardCapUsd ?? DEVELOPMENTAL_EDITOR_DRY_DRAFT_HARD_CAP_USD;
  if (!(hardCapUsd > 0) || hardCapUsd > DEVELOPMENTAL_EDITOR_DRY_DRAFT_HARD_CAP_USD) {
    throw new Error(
      `hardCapUsd must be > 0 and ≤ ${DEVELOPMENTAL_EDITOR_DRY_DRAFT_HARD_CAP_USD}`,
    );
  }

  const model = args.model ?? process.env.ANTHROPIC_MODEL ?? "claude-opus-4-8";
  const chapters = args.chapters ?? DEVELOPMENTAL_EDITOR_DRY_DRAFT_CHAPTERS;
  if (!(chapters >= 1) || chapters > 2) {
    throw new Error("chapters must be 1 or 2 for the dry draft excerpt gate");
  }

  const brief = args.brief ?? DEVELOPMENTAL_DRY_DRAFT_FIXTURE_BRIEF;
  const sourceText = args.manuscriptText ?? TWO_CHAPTER_AUDIT_FIXTURE.text;
  const title = args.title ?? TWO_CHAPTER_AUDIT_FIXTURE.title;

  const startedAt = Date.now();
  let accruedUsd = 0;
  let blockedByHardCap = false;
  let error: string | undefined;
  let draftContent: string | null = null;
  let usedModel = model;
  let usage: ProviderTokenUsage = {
    inputTokens: null,
    outputTokens: null,
    cachedTokens: null,
    cacheCreationTokens: null,
  };
  let wordCount = 0;

  try {
    const excerpt = extractFirstNChapters(sourceText, chapters);
    wordCount = countManuscriptWords(excerpt);
    const userPrompt = buildDevelopmentalDryDraftUserPrompt({
      brief,
      manuscriptExcerpt: excerpt,
      title,
    });
    const system = buildSystemPrompt();
    const estimatedInputTokens = estimateInputTokensForHardCap(
      system.length + userPrompt.length,
      2_000,
    );
    const nextCallHighUsd = estimateWorstCaseCallUsd({
      model,
      estimatedInputTokens,
      maxOutputTokens: DEVELOPMENTAL_EDITOR_DRY_DRAFT_MAX_TOKENS,
    });
    if (accruedUsd + nextCallHighUsd > hardCapUsd) {
      throw new DevelopmentalEditorDryDraftHardCapError({
        accruedUsd,
        nextCallHighUsd,
        hardCapUsd,
      });
    }

    const client = new Anthropic();
    const response = await client.messages.create({
      model,
      max_tokens: DEVELOPMENTAL_EDITOR_DRY_DRAFT_MAX_TOKENS,
      system,
      messages: [{ role: "user", content: userPrompt }],
    });
    usedModel = response.model || model;
    usage = usageFromAnthropicMessage(response.usage);
    const costUsd = estimateCallCostUsd(usedModel, usage);
    accruedUsd = roundUsd(accruedUsd + (costUsd ?? 0));
    draftContent = response.content
      .filter((block) => block.type === "text")
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("\n")
      .trim();
  } catch (e) {
    if (e instanceof DevelopmentalEditorDryDraftHardCapError) {
      blockedByHardCap = true;
      error = e.message;
    } else {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  const result: DevelopmentalDryDraftResult = {
    ok: error == null && Boolean(draftContent),
    draftId: DEVELOPMENTAL_EDITOR_DRY_DRAFT_ID,
    authoritative: false,
    status: "dry_draft_non_authoritative",
    expert_key: DEVELOPMENTAL_EDITOR_KEY,
    expert_version: DEVELOPMENTAL_EDITOR_VERSION,
    hardCapUsd,
    chapters,
    model: usedModel,
    wordCount,
    draftChars: draftContent?.length ?? null,
    accruedUsd,
    costUsd: estimateCallCostUsd(usedModel, usage),
    usage,
    blockedByHardCap,
    error,
    draftContent,
    draftPreview: draftContent?.slice(0, 600),
    rates: ratesForModel(usedModel),
  };

  const resultsDir = args.resultsDir ?? DEVELOPMENTAL_EDITOR_DRY_DRAFT_RESULTS_DIR;
  await mkdir(resultsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const artifactPath = join(
    resultsDir,
    `${DEVELOPMENTAL_EDITOR_DRY_DRAFT_ID}-${stamp}.json`,
  );
  await writeFile(
    artifactPath,
    JSON.stringify(
      {
        ...result,
        runtimeMs: Date.now() - startedAt,
        brief,
        draftContent,
      },
      null,
      2,
    ),
    "utf8",
  );
  result.artifactPath = artifactPath;
  return result;
}
