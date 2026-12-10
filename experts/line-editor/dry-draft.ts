/**
 * Hard-capped Line Editor dry draft (prose notes from LA intake brief).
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
import { buildSystemPrompt, LINE_EDITOR } from "./definition.ts";
import {
  LINE_EDITOR_KEY,
  LINE_EDITOR_VERSION,
  type LineBrief,
  type LineBriefEntry,
} from "./contracts.ts";
import { FIXTURE_HANDOFF_BRIEF } from "./fixtures.ts";
import {
  LINE_EDITOR_DRY_DRAFT_ACK,
  LINE_EDITOR_DRY_DRAFT_CHAPTERS,
  LINE_EDITOR_DRY_DRAFT_HARD_CAP_USD,
  LINE_EDITOR_DRY_DRAFT_ID,
  LINE_EDITOR_DRY_DRAFT_MAX_TOKENS,
  LINE_EDITOR_DRY_DRAFT_RESULTS_DIR,
} from "./dry-draft-constants.ts";

export {
  LINE_EDITOR_DRY_DRAFT_ACK,
  LINE_EDITOR_DRY_DRAFT_CHAPTERS,
  LINE_EDITOR_DRY_DRAFT_HARD_CAP_USD,
  LINE_EDITOR_DRY_DRAFT_ID,
  LINE_EDITOR_DRY_DRAFT_MAX_TOKENS,
  LINE_EDITOR_DRY_DRAFT_RESULTS_DIR,
} from "./dry-draft-constants.ts";

export class LineEditorDryDraftHardCapError extends Error {
  readonly code = "line_editor_dry_draft_hard_cap" as const;
  readonly accruedUsd: number;
  readonly nextCallHighUsd: number;
  readonly hardCapUsd: number;
  constructor(args: {
    accruedUsd: number;
    nextCallHighUsd: number;
    hardCapUsd: number;
  }) {
    super(
      `Hard cap blocked line-editor dry draft: accrued $${args.accruedUsd.toFixed(4)} + ` +
        `worst-case $${args.nextCallHighUsd.toFixed(4)} would exceed $${args.hardCapUsd.toFixed(2)}.`,
    );
    this.name = "LineEditorDryDraftHardCapError";
    this.accruedUsd = args.accruedUsd;
    this.nextCallHighUsd = args.nextCallHighUsd;
    this.hardCapUsd = args.hardCapUsd;
  }
}

/** Synthetic intake brief paired with the Harbor Signal two-chapter fixture. */
export const LINE_DRY_DRAFT_FIXTURE_BRIEF: LineBrief = {
  ...FIXTURE_HANDOFF_BRIEF,
  next_best_action: "Dry draft fixture only.",
};

export function serializeBriefEntriesForPrompt(entries: LineBriefEntry[]): string {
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

export function buildLineDryDraftUserPrompt(args: {
  brief: LineBrief;
  manuscriptExcerpt: string;
  title?: string;
}): string {
  const sections = LINE_EDITOR.outputContract.sections
    .map((s) => `## ${s.heading}\n${s.guidance}`)
    .join("\n\n");
  const intake = serializeBriefEntriesForPrompt(args.brief.entries);
  return `You are drafting a NON-AUTHORITATIVE line-level prose note from a Literary Agent intake brief.

RULES:
- Stay inside line-editing scope (clarity, rhythm, dialogue, voice, word economy, show-versus-tell).
- Do NOT assign commercial grades or acquisition decisions.
- Do NOT perform developmental structural rewriting.
- For every issue you identify, include one or more concrete suggested alternatives (rewrites or fixes), not diagnosis alone.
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

export interface LineDryDraftArgs {
  ack: string;
  hardCapUsd?: number;
  model?: string;
  manuscriptText?: string;
  brief?: LineBrief;
  title?: string;
  chapters?: number;
  resultsDir?: string;
}

export interface LineDryDraftResult {
  ok: boolean;
  draftId: typeof LINE_EDITOR_DRY_DRAFT_ID;
  authoritative: false;
  status: "dry_draft_non_authoritative";
  expert_key: typeof LINE_EDITOR_KEY;
  expert_version: typeof LINE_EDITOR_VERSION;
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

export async function runLineEditorDryDraft(
  args: LineDryDraftArgs,
): Promise<LineDryDraftResult> {
  if (args.ack !== LINE_EDITOR_DRY_DRAFT_ACK) {
    throw new Error(
      `Missing spend acknowledgement. Pass --ack ${LINE_EDITOR_DRY_DRAFT_ACK}`,
    );
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is not set.");
  }

  const hardCapUsd = args.hardCapUsd ?? LINE_EDITOR_DRY_DRAFT_HARD_CAP_USD;
  if (!(hardCapUsd > 0) || hardCapUsd > LINE_EDITOR_DRY_DRAFT_HARD_CAP_USD) {
    throw new Error(
      `hardCapUsd must be > 0 and ≤ ${LINE_EDITOR_DRY_DRAFT_HARD_CAP_USD}`,
    );
  }

  const model = args.model ?? process.env.ANTHROPIC_MODEL ?? "claude-opus-4-8";
  const chapters = args.chapters ?? LINE_EDITOR_DRY_DRAFT_CHAPTERS;
  if (!(chapters >= 1) || chapters > 2) {
    throw new Error("chapters must be 1 or 2 for the dry draft excerpt gate");
  }

  const brief = args.brief ?? LINE_DRY_DRAFT_FIXTURE_BRIEF;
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
    const userPrompt = buildLineDryDraftUserPrompt({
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
      maxOutputTokens: LINE_EDITOR_DRY_DRAFT_MAX_TOKENS,
    });
    if (accruedUsd + nextCallHighUsd > hardCapUsd) {
      throw new LineEditorDryDraftHardCapError({
        accruedUsd,
        nextCallHighUsd,
        hardCapUsd,
      });
    }

    const client = new Anthropic();
    const response = await client.messages.create({
      model,
      max_tokens: LINE_EDITOR_DRY_DRAFT_MAX_TOKENS,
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
    if (e instanceof LineEditorDryDraftHardCapError) {
      blockedByHardCap = true;
      error = e.message;
    } else {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  const result: LineDryDraftResult = {
    ok: error == null && Boolean(draftContent),
    draftId: LINE_EDITOR_DRY_DRAFT_ID,
    authoritative: false,
    status: "dry_draft_non_authoritative",
    expert_key: LINE_EDITOR_KEY,
    expert_version: LINE_EDITOR_VERSION,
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

  const resultsDir = args.resultsDir ?? LINE_EDITOR_DRY_DRAFT_RESULTS_DIR;
  await mkdir(resultsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const artifactPath = join(
    resultsDir,
    `${LINE_EDITOR_DRY_DRAFT_ID}-${stamp}.json`,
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
