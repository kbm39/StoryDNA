/**
 * Hard caps and defaults for Military Expert live Execute Expert.
 * Ceiling matches dry-draft / paid cert smoke ($2).
 */

export const MILITARY_EXPERT_LIVE_HARD_CAP_USD = 2 as const;

/**
 * Align with MILITARY_EXPERT.maxTokens. 4k was truncating book-scope reviews
 * mid-string ("Unterminated string in JSON"). Worst-case cost at 16k stays ≪ $2.
 */
export const MILITARY_EXPERT_LIVE_MAX_TOKENS = 16_000 as const;

/** Default excerpt gate for live provider calls (cost ceiling). */
export const MILITARY_EXPERT_LIVE_CHAPTERS = 2 as const;

/** Fallback char budget when manuscript lacks CHAPTER headings. */
export const MILITARY_EXPERT_LIVE_MAX_EXCERPT_CHARS = 40_000 as const;

export const MILITARY_EXPERT_LIVE_DEFAULT_MODEL = "claude-opus-4-8" as const;
