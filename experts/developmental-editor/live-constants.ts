/**
 * Hard caps and defaults for Developmental Editor live Execute Expert.
 * Ceiling matches dry-draft / paid cert smoke ($2).
 */

export const DEVELOPMENTAL_EDITOR_LIVE_HARD_CAP_USD = 2 as const;

/**
 * Align with Military/LE/Librarian live budgets. 4k was truncating book-scope
 * reviews mid-string ("Unterminated string in JSON"). Worst-case cost at 16k stays ≪ $2.
 */
export const DEVELOPMENTAL_EDITOR_LIVE_MAX_TOKENS = 16_000 as const;

/** Default excerpt gate for live provider calls (cost ceiling). */
export const DEVELOPMENTAL_EDITOR_LIVE_CHAPTERS = 2 as const;

/**
 * Whole-book read: structure and pacing only make sense across the full story,
 * so the Developmental Editor reads the entire manuscript in one call up to
 * this size (about 175,000 words). Longer books fall back to the first-chapters
 * excerpt below. Worst-case cost at this size stays under the $2 cap.
 */
export const DEVELOPMENTAL_EDITOR_LIVE_WHOLE_BOOK_MAX_CHARS = 720_000 as const;

/** Fallback char budget when manuscript lacks CHAPTER headings. */
export const DEVELOPMENTAL_EDITOR_LIVE_MAX_EXCERPT_CHARS = 40_000 as const;

export const DEVELOPMENTAL_EDITOR_LIVE_DEFAULT_MODEL = "claude-opus-4-8" as const;
