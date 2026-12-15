/**
 * Workable fixes for a continuity flag. The Archivist's flag says what does not
 * line up; this asks the Archivist for two concrete ways to make it line up,
 * each an exact passage from the draft and its replacement, so the author can
 * add one to their chosen edits. Proposals only; the author decides.
 */

import { passageInDraft } from "../edit-choices/overlap.ts";

export interface FlagFix {
  /** Short plain-words summary of the fix, for example "Move the clock to 2106". */
  label: string;
  /** Exact words from the current draft that change. */
  passage: string;
  /** What those words become. */
  replacement: string;
  /** One sentence on what else, if anything, the author should check. */
  note?: string;
}

export interface FlagFixes {
  reply: string;
  fixes: FlagFix[];
}

export const FLAG_FIX_SYSTEM = `You are the Archivist, who owns continuity in a novel or series. The Archivist flagged something that does not line up in the author's manuscript. Your job now is to propose workable fixes, not to ask the author to look into it.

Rules:
- Give two fixes, each a different way to make the facts agree. Prefer the fix that changes the fewest words and keeps the story's intent, tension and timing.
- Each fix changes one passage. "passage" must be copied exactly, character for character, from the manuscript text you are given, and short: one sentence or clause is best. "replacement" is the new wording that drops in where that passage sits, matching tense, point of view and voice.
- Keep every other fact, name and event. Do not invent new plot.
- "label" names the fix in a few plain words. "note" says in one sentence anything else the author should check, or is empty.
- The author never uses em dashes or en dashes. Use commas, periods, semicolons or recast the sentence.
- "reply" is one or two plain sentences, like an editor talking to a writer, saying which fix you would choose and why.

Return only JSON: {"reply":"...","fixes":[{"label":"...","passage":"...","replacement":"...","note":"..."}]}`;

export function buildFlagFixPrompt(args: {
  flagName: string;
  detail: string;
  evidence: Array<{ excerpt: string; locator?: string }>;
  contexts: string[];
}): string {
  const ev = args.evidence.map((e, i) => `${i + 1}. "${e.excerpt}"${e.locator ? ` (${e.locator})` : ""}`).join("\n");
  const ctx = args.contexts.map((c, i) => `--- Manuscript text ${i + 1} ---\n${c}`).join("\n\n");
  return `Continuity flag: ${args.flagName}

What does not line up:
${args.detail}

Passages the flag points to:
${ev || "(none given)"}

${ctx || "(no manuscript text found around these passages)"}

Propose two workable fixes as JSON.`;
}

function noDashes(s: string): string {
  return s.replace(/\s*[—–]\s*/g, ", ").replace(/\s--\s/g, ", ");
}

/**
 * Read the model's answer. Fixes whose passage is not in the draft word for word
 * are dropped, so every fix that survives can be applied.
 */
export function parseFlagFixes(raw: string, draftText: string): FlagFixes | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let data: unknown;
  try {
    data = JSON.parse(m[0]);
  } catch {
    return null;
  }
  const obj = data as { reply?: unknown; fixes?: unknown };
  const fixes: FlagFix[] = [];
  for (const f of Array.isArray(obj.fixes) ? obj.fixes : []) {
    const x = f as Record<string, unknown>;
    const passage = typeof x.passage === "string" ? x.passage.trim() : "";
    const replacement = typeof x.replacement === "string" ? noDashes(x.replacement.trim()) : "";
    const label = typeof x.label === "string" ? noDashes(x.label.trim()) : "";
    if (!passage || !replacement || !label || passage === replacement) continue;
    if (!passageInDraft(passage, draftText)) continue;
    const note = typeof x.note === "string" && x.note.trim() ? noDashes(x.note.trim()) : undefined;
    fixes.push({ label, passage, replacement, ...(note ? { note } : {}) });
    if (fixes.length === 3) break;
  }
  if (fixes.length === 0) return null;
  const reply = typeof obj.reply === "string" ? noDashes(obj.reply.trim()) : "";
  return { reply, fixes };
}
