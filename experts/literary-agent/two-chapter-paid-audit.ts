/**
 * Paid Literary Agent two-chapter audit (memo + rubric) with a hard USD ceiling.
 *
 * Synthetic commercial-fiction sample only. No Supabase, no Hold Fast upload,
 * no publish RPC. Stops before any Anthropic call that would breach the cap.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  generateAgentReview,
  generateAgentRubric,
} from "@/lib/ai/anthropic.ts";
import type { GenerationMeta, ReviewResult } from "@/lib/ai/shared.ts";
import {
  ANTHROPIC_RATES_USD_PER_MTOK,
  createLiteraryAgentCostLedger,
  ratesForModel,
  type LiteraryAgentCallRole,
  type LiteraryAgentCostRecord,
  type ProviderTokenUsage,
} from "@/lib/editorial-generation/literary-agent-cost.ts";
import {
  COMMERCIAL_MEMO_MAX_TOKENS,
  COMMERCIAL_RUBRIC_MAX_TOKENS,
} from "@/lib/commercial-fiction-rubric.ts";
import { buildReviewStatistics } from "@/lib/review-statistics.ts";
import { countManuscriptWords } from "@/lib/word-count.ts";

export const LITERARY_AGENT_TWO_CHAPTER_PAID_ACK =
  "I-ACKNOWLEDGE-LITERARY-AGENT-TWO-CHAPTER-PAID-AUDIT-SPEND" as const;

export const LITERARY_AGENT_TWO_CHAPTER_HARD_CAP_USD = 5 as const;
export const LITERARY_AGENT_TWO_CHAPTER_AUDIT_ID =
  "literary-agent-two-chapter-audit-memo-v1" as const;
export const LITERARY_AGENT_TWO_CHAPTER_RESULTS_DIR =
  ".literary-agent-audit-results" as const;

/** Original synthetic sample — not Hold Fast / not customer manuscript. */
export const TWO_CHAPTER_AUDIT_FIXTURE = {
  id: "synthetic-harbor-signal-ch1-2",
  title: "Harbor Signal (synthetic audit sample)",
  chapters: 2 as const,
  text: [
    "CHAPTER ONE",
    "",
    "Rain stitched the harbor into gray thread. Mara Voss checked the ferry",
    "schedule twice, then a third time, as if the printed times might suddenly",
    "confess a different truth. The envelope in her coat was thin enough to",
    "forget and heavy enough to ruin a career.",
    "",
    "She had come for a simple handoff: a drive with no label, a contact with no",
    "name, and a promise that the photos inside would stay unpublished if she",
    "walked away. The city did not do simple. A fishing boat knocked against the",
    "pier. Somewhere behind the fish market, a radio coughed out a weather alert",
    "in a language she almost understood.",
    "",
    "\"You're early,\" said the man in the green slicker. He did not offer a hand.",
    "\"And you're late,\" Mara said. \"Which means someone else is watching the",
    "clock.\"",
    "",
    "He slid a second envelope across the wet railing. \"Open it after you leave.",
    "If you open it here, we both drown.\"",
    "",
    "Mara did not open it. She pocketed both envelopes, turned toward the neon",
    "of the all-night diner, and counted the reflections in the puddles until she",
    "was sure only one figure followed her. The figure stopped when she stopped.",
    "That was worse than being followed.",
    "",
    "Inside the diner she ordered coffee she would not drink and mapped exits:",
    "kitchen door, restroom window, the alley that smelled like bleach and old",
    "oil. Her phone buzzed once. Unknown number. One word: RUN.",
    "",
    "She left through the kitchen. The cook did not look up. Outside, the rain",
    "had thickened into a curtain. Mara chose the long way home because the short",
    "way had too many windows, and windows were how careers ended in this town.",
    "",
    "CHAPTER TWO",
    "",
    "By morning the envelopes were gone from her coat, and a business card for a",
    "literary agency she had never queried sat on her kitchen table. No note. No",
    "fingerprint she could see. Only a coffee ring that was not hers.",
    "",
    "Mara called the number. A receptionist answered with a smile that belonged",
    "to a different century. \"Ms. Voss? Your sample pages arrived overnight. The",
    "partner wants fifteen minutes this afternoon. Bring nothing digital.\"",
    "",
    "She almost laughed. Sample pages. As if the photographs were fiction. As if",
    "the ferry, the slicker, the word RUN were a first chapter instead of a",
    "warning. She went anyway, because refusing would confirm she understood.",
    "",
    "The agency occupied two rooms above a used bookstore. The partner, a woman",
    "with silver nails and a voice like soft sandpaper, did not mention photos.",
    "She talked about voice, stakes, and commercial heat. She asked where Mara",
    "had trained, and Mara lied with the ease of practice.",
    "",
    "\"Your opening is a promise,\" the partner said. \"Chapter two is the bill.\"",
    "She tapped the business card. \"Someone wants you to think this is about",
    "publishing. Decide which story you're actually in before Thursday.\"",
    "",
    "On the stairwell down, Mara found the missing envelopes taped under the",
    "handrail, dry and deliberate. She did not open them. She walked into the",
    "bookstore, bought a novel she would never finish, and used its pages to",
    "hide the envelopes until she could choose a safer room than her own.",
    "",
    "Outside, the man in the green slicker crossed the street without looking",
    "at her. He looked at the agency window instead, as if timing a different",
    "handoff. Mara kept walking. For the first time since the ferry, she felt",
    "the story tighten around her throat — not metaphor, not craft lecture,",
    "just the physical fact of being written into someone else's plot.",
  ].join("\n"),
} as const;

export class LiteraryAgentTwoChapterHardCapError extends Error {
  readonly code = "literary_agent_two_chapter_hard_cap" as const;
  readonly accruedUsd: number;
  readonly nextCallHighUsd: number;
  readonly hardCapUsd: number;
  constructor(args: {
    accruedUsd: number;
    nextCallHighUsd: number;
    hardCapUsd: number;
    role: string;
  }) {
    super(
      `Hard cap blocked ${args.role}: accrued $${args.accruedUsd.toFixed(4)} + ` +
        `worst-case $${args.nextCallHighUsd.toFixed(4)} would exceed $${args.hardCapUsd.toFixed(2)}.`,
    );
    this.name = "LiteraryAgentTwoChapterHardCapError";
    this.accruedUsd = args.accruedUsd;
    this.nextCallHighUsd = args.nextCallHighUsd;
    this.hardCapUsd = args.hardCapUsd;
  }
}

export class LiteraryAgentChapterExtractionError extends Error {
  readonly code = "literary_agent_chapter_extraction" as const;
  constructor(message: string) {
    super(message);
    this.name = "LiteraryAgentChapterExtractionError";
  }
}

/**
 * Slice through the first `n` CHAPTER headings.
 * Requires at least one `CHAPTER …` heading so we never silently send a full book.
 */
export function extractFirstNChapters(text: string, n: number): string {
  if (n < 1) return "";
  const re = /(?:^|\n)(CHAPTER\s+[A-Z0-9][A-Z0-9 -]*(?:\s*[:.]\s*[^\n]{1,80})?|PROLOGUE|EPILOGUE)\s*(?:\n|$)/gi;
  const matches: Array<{ index: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) != null) {
    matches.push({ index: m.index === 0 ? 0 : m.index + 1 });
  }
  if (matches.length === 0) {
    throw new LiteraryAgentChapterExtractionError(
      "No CHAPTER headings found. Refusing to send the full manuscript; use CHAPTER ONE / CHAPTER TWO style headings.",
    );
  }
  if (matches.length <= n) return text.trim();
  const end = matches[n].index;
  return text.slice(0, end).trim();
}

/** Conservative input-token estimate for pre-call hard-cap checks (chars/2.5 + prompt overhead). */
export function estimateInputTokensForHardCap(textChars: number, promptOverhead = 8_000): number {
  return Math.ceil(Math.max(0, textChars) / 2.5) + promptOverhead;
}

export function estimateWorstCaseCallUsd(args: {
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

function usageFromMeta(meta?: GenerationMeta | null): ProviderTokenUsage {
  return {
    inputTokens: meta?.inputTokens ?? null,
    outputTokens: meta?.outputTokens ?? null,
    cachedTokens: meta?.cachedTokens ?? null,
    cacheCreationTokens: meta?.cacheCreationTokens ?? null,
  };
}

function assertHardCap(args: {
  accruedUsd: number;
  nextCallHighUsd: number;
  hardCapUsd: number;
  role: LiteraryAgentCallRole;
}): void {
  if (args.accruedUsd + args.nextCallHighUsd > args.hardCapUsd) {
    throw new LiteraryAgentTwoChapterHardCapError({
      accruedUsd: args.accruedUsd,
      nextCallHighUsd: args.nextCallHighUsd,
      hardCapUsd: args.hardCapUsd,
      role: args.role,
    });
  }
}

export interface TwoChapterPaidAuditArgs {
  ack: string;
  hardCapUsd?: number;
  model?: string;
  manuscriptText?: string;
  resultsDir?: string;
  /** When false, skip Call B rubric generation. Default true. */
  includeRubric?: boolean;
}

export interface TwoChapterPaidAuditResult {
  ok: boolean;
  auditId: typeof LITERARY_AGENT_TWO_CHAPTER_AUDIT_ID;
  hardCapUsd: number;
  chapters: 2;
  model: string;
  wordCount: number;
  memoChars: number | null;
  rubricChars: number | null;
  accruedUsd: number;
  costAccounting: LiteraryAgentCostRecord;
  blockedByHardCap: boolean;
  error?: string;
  artifactPath?: string;
  memoPreview?: string;
}

export async function runLiteraryAgentTwoChapterPaidAudit(
  args: TwoChapterPaidAuditArgs,
): Promise<TwoChapterPaidAuditResult> {
  if (args.ack !== LITERARY_AGENT_TWO_CHAPTER_PAID_ACK) {
    throw new Error(
      `Missing spend acknowledgement. Pass --ack ${LITERARY_AGENT_TWO_CHAPTER_PAID_ACK}`,
    );
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is not set.");
  }

  const hardCapUsd = args.hardCapUsd ?? LITERARY_AGENT_TWO_CHAPTER_HARD_CAP_USD;
  if (!(hardCapUsd > 0) || hardCapUsd > LITERARY_AGENT_TWO_CHAPTER_HARD_CAP_USD) {
    throw new Error(
      `hardCapUsd must be > 0 and ≤ ${LITERARY_AGENT_TWO_CHAPTER_HARD_CAP_USD}`,
    );
  }

  const model =
    args.model ??
    process.env.ANTHROPIC_MODEL ??
    "claude-opus-5-5";
  const includeRubric = args.includeRubric !== false;
  const sourceText = args.manuscriptText ?? TWO_CHAPTER_AUDIT_FIXTURE.text;

  const ledger = createLiteraryAgentCostLedger();
  const startedAt = Date.now();
  let accruedUsd = 0;
  let memo: ReviewResult | null = null;
  let rubric: ReviewResult | null = null;
  let blockedByHardCap = false;
  let error: string | undefined;
  let text = "";
  let wordCount = 0;
  const prevModel = process.env.ANTHROPIC_MODEL;

  try {
    text = extractFirstNChapters(sourceText, 2);
    wordCount = countManuscriptWords(text);
    const statistics = {
      ...buildReviewStatistics({
        manuscriptId: TWO_CHAPTER_AUDIT_FIXTURE.id,
        manuscriptVersionId: "synthetic-two-chapter-v1",
        extractedText: text,
        sentChars: text.length,
        storedWordCount: wordCount,
      }),
      scope: "chapter_segment" as const,
      full_text_supplied: true,
    };

    const estimatedInputTokens = estimateInputTokensForHardCap(text.length);
    const memoHigh = estimateWorstCaseCallUsd({
      model,
      estimatedInputTokens,
      maxOutputTokens: COMMERCIAL_MEMO_MAX_TOKENS,
    });
    assertHardCap({
      accruedUsd,
      nextCallHighUsd: memoHigh,
      hardCapUsd,
      role: "memo_generation",
    });

    const memoStarted = Date.now();
    process.env.ANTHROPIC_MODEL = model;
    try {
      memo = await generateAgentReview(text, null, statistics);
    } finally {
      if (prevModel == null) delete process.env.ANTHROPIC_MODEL;
      else process.env.ANTHROPIC_MODEL = prevModel;
    }

    const memoCall = ledger.record({
      role: "memo_generation",
      model: memo.model,
      usage: usageFromMeta(memo.generationMeta),
      durationMs: Date.now() - memoStarted,
    });
    accruedUsd = Math.round((accruedUsd + (memoCall.costUsd ?? 0)) * 1_000_000) / 1_000_000;

    if (includeRubric) {
      const rubricHigh = estimateWorstCaseCallUsd({
        model: memo.model,
        estimatedInputTokens:
          estimatedInputTokens + estimateInputTokensForHardCap(memo.content?.length ?? 0, 0),
        maxOutputTokens: COMMERCIAL_RUBRIC_MAX_TOKENS,
      });
      assertHardCap({
        accruedUsd,
        nextCallHighUsd: rubricHigh,
        hardCapUsd,
        role: "rubric_generation",
      });

      const rubricStarted = Date.now();
      process.env.ANTHROPIC_MODEL = model;
      try {
        rubric = await generateAgentRubric({
          text,
          intent: null,
          statistics,
          memoContent: memo.content,
        });
      } finally {
        if (prevModel == null) delete process.env.ANTHROPIC_MODEL;
        else process.env.ANTHROPIC_MODEL = prevModel;
      }

      const rubricCall = ledger.record({
        role: "rubric_generation",
        model: rubric.model,
        usage: usageFromMeta(rubric.generationMeta),
        durationMs: Date.now() - rubricStarted,
      });
      accruedUsd =
        Math.round((accruedUsd + (rubricCall.costUsd ?? 0)) * 1_000_000) / 1_000_000;
    }
  } catch (e) {
    if (e instanceof LiteraryAgentTwoChapterHardCapError) {
      blockedByHardCap = true;
      error = e.message;
    } else {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  const costAccounting = ledger.finalize(Date.now() - startedAt);
  const result: TwoChapterPaidAuditResult = {
    ok: error == null && memo != null && (!includeRubric || rubric != null),
    auditId: LITERARY_AGENT_TWO_CHAPTER_AUDIT_ID,
    hardCapUsd,
    chapters: 2,
    model: memo?.model ?? model,
    wordCount,
    memoChars: memo?.content?.length ?? null,
    rubricChars: rubric?.content?.length ?? null,
    accruedUsd: costAccounting.totalRunCostUsd ?? accruedUsd,
    costAccounting,
    blockedByHardCap,
    error,
    memoPreview: memo?.content?.slice(0, 500),
  };

  const resultsDir = args.resultsDir ?? LITERARY_AGENT_TWO_CHAPTER_RESULTS_DIR;
  await mkdir(resultsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const artifactPath = join(resultsDir, `${LITERARY_AGENT_TWO_CHAPTER_AUDIT_ID}-${stamp}.json`);
  await writeFile(
    artifactPath,
    JSON.stringify(
      {
        ...result,
        pricingNote: {
          profile: costAccounting.pricingProfile,
          source: costAccounting.pricingSource,
          opus_rates: ANTHROPIC_RATES_USD_PER_MTOK.opus_4_8,
        },
        fixture: {
          id: TWO_CHAPTER_AUDIT_FIXTURE.id,
          title: TWO_CHAPTER_AUDIT_FIXTURE.title,
          chapters: TWO_CHAPTER_AUDIT_FIXTURE.chapters,
        },
        memoContent: memo?.content ?? null,
        rubricContent: rubric?.content ?? null,
      },
      null,
      2,
    ),
  );
  result.artifactPath = artifactPath;
  return result;
}
