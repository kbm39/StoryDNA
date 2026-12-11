/**
 * Hard caps and defaults for Line Editor live Execute Expert.
 * Ceiling matches dry-draft / paid cert smoke ($2).
 */

export const LINE_EDITOR_LIVE_HARD_CAP_USD = 2 as const;

/**
 * Align with Military/Librarian live budgets. 4k was truncating book-scope
 * reviews mid-JSON (Unterminated string), especially with suggested_alternatives.
 */
export const LINE_EDITOR_LIVE_MAX_TOKENS = 16_000 as const;

/** Default excerpt gate for live provider calls (cost ceiling). */
export const LINE_EDITOR_LIVE_CHAPTERS = 2 as const;

/** Fallback char budget when manuscript lacks CHAPTER headings. */
export const LINE_EDITOR_LIVE_MAX_EXCERPT_CHARS = 40_000 as const;

export const LINE_EDITOR_LIVE_DEFAULT_MODEL = "claude-opus-4-8" as const;
