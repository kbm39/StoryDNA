/**
 * Whole-book Line Editor: the existing two-chapter run, repeated across the
 * manuscript. Each batch is one server action call so it stays inside the
 * hosting time limit; the browser drives the loop and the author can stop it.
 */

export interface ChapterRef {
  index: number;
  title: string;
}

export interface ChapterBatch {
  indices: number[];
  label: string;
}

export const WHOLE_BOOK_BATCH_SIZE = 2;
export const WHOLE_BOOK_DEFAULT_BUDGET_USD = 10;

export function planChapterBatches(
  chapters: readonly ChapterRef[],
  size = WHOLE_BOOK_BATCH_SIZE,
): ChapterBatch[] {
  const sorted = [...chapters].sort((a, b) => a.index - b.index);
  const batches: ChapterBatch[] = [];
  for (let i = 0; i < sorted.length; i += size) {
    const group = sorted.slice(i, i + size);
    batches.push({
      indices: group.map((c) => c.index),
      label:
        group.length === 1
          ? titleCase(group[0]!.title)
          : `${titleCase(group[0]!.title)} to ${titleCase(group[group.length - 1]!.title)}`,
    });
  }
  return batches;
}

function titleCase(s: string): string {
  return s.trim().toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Stop before a batch would push spending past the budget. The next batch is
 * estimated at the highest cost seen so far (or the per-batch cap before any
 * batch has run).
 */
export function canAffordNextBatch(args: {
  spentUsd: number;
  batchCostsUsd: readonly number[];
  budgetUsd: number;
  perBatchCapUsd: number;
}): boolean {
  const estimate =
    args.batchCostsUsd.length > 0 ? Math.max(...args.batchCostsUsd) : args.perBatchCapUsd;
  return args.spentUsd + estimate <= args.budgetUsd + 1e-9;
}
