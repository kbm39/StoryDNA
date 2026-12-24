/**
 * Fields the platform can settle for itself, so a wrong word from the model
 * never costs the author a report they paid for.
 */

const key = (value: unknown) =>
  typeof value === "string" ? value.trim().toLowerCase().replace(/[^a-z]+/g, "_").replace(/^_+|_+$/g, "") : "";

/**
 * The review's status label. An allowed word is kept. Anything else is settled
 * from what arrived: a report with findings is complete; one without is only
 * partial, because nothing shows that the read was finished.
 */
export function coerceReviewStatus<T extends string>(
  value: unknown,
  allowed: readonly T[],
  findingCount: number,
): T | "complete" | "partial" {
  const k = key(value);
  const known = allowed.find((a) => a === k);
  if (known) return known;
  if (/^(partial|incomplete)/.test(k)) return "partial";
  return value == null || findingCount > 0 ? "complete" : "partial";
}

const EXPERT_WORDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/police|law_enforcement|corrections|detective|forensic/, "police_expert"],
  [/legal|law|attorney|court/, "legal_expert"],
  [/medic|doctor|trauma|clinical/, "medical_expert"],
  [/psych|mental_health/, "psychologist"],
  [/intelligence|espionage|tradecraft/, "intelligence_expert"],
  [/military|tactical|weapons|firearm/, "military_expert"],
  [/librarian|research|fact_check/, "librarian"],
];

/** The allowed expert a model meant ("law_enforcement_expert" is the police expert), or null. */
export function coerceEscalationExpert<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  const k = key(value);
  if (!k) return null;
  const known = allowed.find((a) => a === k);
  if (known) return known;
  for (const [pattern, name] of EXPERT_WORDS) {
    const match = pattern.test(k) ? allowed.find((a) => a === name) : undefined;
    if (match) return match;
  }
  return null;
}
