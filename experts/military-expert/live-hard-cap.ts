/**
 * Hard-cap helpers for Military Expert live Execute Expert.
 * Kept free of the Literary Agent paid-audit / Anthropic static import graph.
 */

import { ratesForModel } from "@/lib/editorial-generation/literary-agent-cost.ts";
import {
  MILITARY_EXPERT_LIVE_CHAPTERS,
  MILITARY_EXPERT_LIVE_MAX_EXCERPT_CHARS,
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

const CHAPTER_HEADING_RE = /(?:^|\n)(CHAPTER\s+[A-Z0-9][A-Z0-9 -]*(?:\s*[:.]\s*[^\n]{1,80})?|PROLOGUE|EPILOGUE)\s*(?:\n|$)/gi;

export interface MilitaryExpertChapterHeading {
  /** 0-based index among detected CHAPTER headings. */
  index: number;
  title: string;
  /** Start offset of the chapter heading in the manuscript text. */
  start: number;
  /** Exclusive end offset (start of next chapter, or text length). */
  end: number;
}

/** Detect CHAPTER headings for ReviewScope chapter/scene picks. */
export function listMilitaryExpertChapterHeadings(
  text: string,
): MilitaryExpertChapterHeading[] {
  const re = new RegExp(CHAPTER_HEADING_RE.source, CHAPTER_HEADING_RE.flags);
  const matches: Array<{ title: string; start: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) != null) {
    matches.push({
      title: (m[1] ?? "CHAPTER").trim(),
      start: m.index === 0 ? 0 : m.index + 1,
    });
  }
  return matches.map((match, index) => ({
    index,
    title: match.title,
    start: match.start,
    end: index + 1 < matches.length ? matches[index + 1]!.start : text.length,
  }));
}

export function extractFirstNChaptersOrTruncate(
  text: string,
  chapters: number = MILITARY_EXPERT_LIVE_CHAPTERS,
  maxChars: number = MILITARY_EXPERT_LIVE_MAX_EXCERPT_CHARS,
): string {
  if (chapters < 1) return "";
  const headings = listMilitaryExpertChapterHeadings(text);
  let excerpt: string;
  if (headings.length === 0) {
    excerpt = text;
  } else if (headings.length <= chapters) {
    excerpt = text;
  } else {
    excerpt = text.slice(0, headings[chapters]!.start);
  }
  // Always enforce maxChars so scene/dialogue scope caps apply even with CHAPTER headings.
  return excerpt.slice(0, maxChars).trim();
}

/**
 * Build a hard-capped excerpt from selected chapter indices (0-based).
 * Falls back to first-N behavior when indices are empty / manuscript has no headings.
 */
export function extractSelectedChaptersOrTruncate(
  text: string,
  chapterIndices: readonly number[] | undefined,
  args?: { maxChapters?: number; maxChars?: number },
): string {
  const maxChapters = args?.maxChapters ?? MILITARY_EXPERT_LIVE_CHAPTERS;
  const maxChars = args?.maxChars ?? MILITARY_EXPERT_LIVE_MAX_EXCERPT_CHARS;
  const headings = listMilitaryExpertChapterHeadings(text);

  if (!chapterIndices?.length || headings.length === 0) {
    return extractFirstNChaptersOrTruncate(text, maxChapters, maxChars);
  }

  const uniqueSorted = [...new Set(chapterIndices)]
    .filter((index) => Number.isInteger(index) && index >= 0 && index < headings.length)
    .sort((a, b) => a - b)
    .slice(0, Math.max(1, maxChapters));

  if (uniqueSorted.length === 0) {
    return extractFirstNChaptersOrTruncate(text, maxChapters, maxChars);
  }

  const parts: string[] = [];
  let remaining = maxChars;
  for (const index of uniqueSorted) {
    if (remaining <= 0) break;
    const heading = headings[index]!;
    const slice = text.slice(heading.start, heading.end).trim();
    if (!slice) continue;
    const clipped = slice.slice(0, remaining);
    parts.push(clipped);
    remaining -= clipped.length + 2;
  }

  if (parts.length === 0) {
    return extractFirstNChaptersOrTruncate(text, maxChapters, maxChars);
  }
  return parts.join("\n\n").trim();
}
