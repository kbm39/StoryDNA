/**
 * Editor-in-Chief: limit a pass to chapters the author chooses.
 *
 * The author can point the Editor-in-Chief at, say, chapters 10 to 14 after a
 * rewrite. The team plan reads only those chapters, Run the team sends each
 * expert through only those chapters, and the revision plan keeps only the
 * findings on them plus book-wide story notes that name no passage, so a big
 * structural problem is never hidden. Pure functions; callers pass headings.
 */

import { passageInDraft } from "@/lib/edit-choices/overlap.ts";

export interface ChapterSpan {
  index: number;
  title: string;
  start: number;
  end: number;
}

export interface ChapterScope {
  chapter_indices: number[];
  chapter_titles: string[];
}

/** Keep only real chapter numbers, sorted and unique. Null or empty means the whole book. */
export function normalizeScope(indices: readonly number[] | null | undefined, spans: readonly ChapterSpan[]): ChapterScope | null {
  if (!indices || indices.length === 0) return null;
  const known = new Map(spans.map((s) => [s.index, s]));
  const picked = [...new Set(indices.filter((i) => Number.isInteger(i) && known.has(i)))].sort((a, b) => a - b);
  if (picked.length === 0 || picked.length === spans.length) return null;
  return { chapter_indices: picked, chapter_titles: picked.map((i) => known.get(i)!.title) };
}

/** The text of the chosen chapters, joined in book order. */
export function scopeText(text: string, spans: readonly ChapterSpan[], scope: ChapterScope): string {
  const want = new Set(scope.chapter_indices);
  return spans
    .filter((s) => want.has(s.index))
    .map((s) => text.slice(s.start, s.end))
    .join("\n\n");
}

/**
 * A sample of the chosen chapters for the team plan, capped in length. Long
 * selections keep the opening of every chosen chapter rather than only the first.
 */
export function scopeSample(text: string, spans: readonly ChapterSpan[], scope: ChapterScope, maxChars = 32_000): string {
  const want = new Set(scope.chapter_indices);
  const parts = spans.filter((s) => want.has(s.index)).map((s) => text.slice(s.start, s.end));
  const total = parts.reduce((n, p) => n + p.length, 0);
  if (total <= maxChars) return parts.join("\n\n");
  const each = Math.max(1_000, Math.floor(maxChars / parts.length));
  return parts.map((p) => (p.length > each ? `${p.slice(0, each)}\n[...]` : p)).join("\n\n");
}

/**
 * Keep findings that quote a passage in the chosen chapters, and story or
 * scene notes that quote nothing (book-wide notes the author should still see).
 */
export function filterFindingsToScope<T extends { excerpt: string | null; level: string }>(
  findings: readonly T[],
  scopedText: string,
): T[] {
  return findings.filter((f) => {
    if (!f.excerpt?.trim()) return f.level !== "line";
    return passageInDraft(f.excerpt, scopedText);
  });
}

/** Plain words for the chosen chapters, for prompts and memos. */
export function describeScope(scope: ChapterScope): string {
  const titles = scope.chapter_titles.map((t) => t.trim().toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()));
  return titles.length <= 6 ? titles.join(", ") : `${titles.slice(0, 5).join(", ")} and ${titles.length - 5} more`;
}
