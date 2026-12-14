/**
 * Hard-cap helpers for Developmental Editor live Execute Expert.
 * Kept free of the Literary Agent paid-audit / Anthropic static import graph.
 */

import { ratesForModel } from "@/lib/editorial-generation/literary-agent-cost.ts";
import {
  DEVELOPMENTAL_EDITOR_LIVE_CHAPTERS,
  DEVELOPMENTAL_EDITOR_LIVE_MAX_EXCERPT_CHARS,
} from "./live-constants.ts";

export function estimateInputTokensForHardCap(
  textChars: number,
  promptOverhead = 2_000,
): number {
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

export function extractFirstNChaptersOrTruncate(
  text: string,
  chapters: number = DEVELOPMENTAL_EDITOR_LIVE_CHAPTERS,
  maxChars: number = DEVELOPMENTAL_EDITOR_LIVE_MAX_EXCERPT_CHARS,
): string {
  if (chapters < 1) return "";
  const re = /(?:^|\n)(CHAPTER\s+[A-Z0-9][A-Z0-9 -]*(?:\s*[:.]\s*[^\n]{1,80})?|PROLOGUE|EPILOGUE)\s*(?:\n|$)/gi;
  const matches: Array<{ index: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) != null) {
    matches.push({ index: m.index === 0 ? 0 : m.index + 1 });
  }
  let excerpt: string;
  if (matches.length === 0) {
    excerpt = text;
  } else if (matches.length <= chapters) {
    excerpt = text;
  } else {
    excerpt = text.slice(0, matches[chapters].index);
  }
  // Always enforce maxChars so cost/scope caps apply even with CHAPTER headings.
  return excerpt.slice(0, maxChars).trim();
}
