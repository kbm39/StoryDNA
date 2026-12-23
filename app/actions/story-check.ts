"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";

import { listEditChoices, type EditChoice } from "@/app/actions/edit-choices.ts";
import { estimateCallCostUsd, usageFromAnthropicMessage } from "@/lib/editorial-generation/literary-agent-cost.ts";
import { paragraphsOf } from "@/lib/finish-pass/change-log.ts";
import { expertRole } from "@/lib/rework/rework.ts";
import { getManuscriptMeta, getManuscriptReviewContext } from "@/lib/reviews.ts";
import { matchQuoteStyle, placeEdit } from "@/lib/story-check/mechanics.ts";
import { independentDecisions, type LedgerDecision } from "@/lib/story-check/own-decisions.ts";
import {
  STORY_CHECK_BATCH,
  STORY_CHECK_MAX_TOKENS,
  STORY_CHECK_SYSTEM,
  buildStoryCheckPrompt,
  draftKey,
  checkKey,
  mechanicalCheck,
  parseStoryChecks,
  relevantDecisions,
  type CheckableEdit,
  type StoryCheck,
} from "@/lib/story-check/story-check.ts";
import { numberedManuscript, wholeStorySystem } from "@/lib/story-check/whole-book.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";

type Fail = { ok: false; error: string };

export interface StoryCheckStep {
  /** Edits given a verdict in this step. */
  checked: number;
  /** Edits still without one. */
  remaining: number;
  costUsd: number | null;
}

const model = () =>
  process.env.STORY_CHECK_MODEL?.trim() || process.env.EIC_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";

/** Every confirmed rule and settled decision in the series bible, read in pages because a ledger can pass 1,000 rows. */
async function settledDecisions(manuscriptId: string): Promise<LedgerDecision[]> {
  const meta = await getManuscriptMeta(manuscriptId);
  if (!meta) return [];
  const supabase = getSupabaseAdmin();
  const bible = await supabase
    .from("story_bibles")
    .select("id")
    .eq(meta.series_id ? "series_id" : "standalone_manuscript_id", meta.series_id ?? manuscriptId)
    .maybeSingle();
  if (bible.error) throw new Error(bible.error.message);
  const bibleId = (bible.data as { id?: string } | null)?.id;
  if (!bibleId) return [];
  const out: LedgerDecision[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("story_bible_entries")
      .select("name, fields")
      .eq("bible_id", bibleId)
      .eq("status", "confirmed")
      .in("kind", ["rule", "decision"])
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Array<{ name: string; fields: Record<string, unknown> | null }>;
    for (const r of rows) {
      const detail = Object.entries(r.fields ?? {})
        .filter(([k, v]) => k !== "Key" && typeof v === "string" && v.trim())
        .map(([, v]) => String(v))
        .join(" ");
      const field = (k: string) => (typeof r.fields?.[k] === "string" ? String(r.fields[k]) : null);
      out.push({ name: r.name, detail, category: field("Category"), anchor: field("Anchor") });
    }
    if (rows.length < 1000) return out;
  }
}

/** Save verdicts. An edit the author changed or removed meanwhile is left alone. */
async function save(choices: readonly EditChoice[], verdicts: ReadonlyMap<string, StoryCheck>): Promise<string | null> {
  for (const c of choices) {
    const v = verdicts.get(c.id);
    if (!v) continue;
    const { error } = await getSupabaseAdmin()
      .from("expert_edit_choices")
      .update({ story_check: v })
      .eq("id", c.id)
      .eq("after_text", c.after_text);
    if (error) return error.message;
  }
  return null;
}

/**
 * Read the next few unchecked edits against the whole story. One request per
 * step keeps each inside the hosting time limit; the page calls it until
 * nothing remains.
 */
export async function checkChosenEditsStep(manuscriptId: string): Promise<({ ok: true } & StoryCheckStep) | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const listed = await listEditChoices(manuscriptId);
  if (!listed.ok) return listed;
  if (!listed.storyCheckReady) {
    return { ok: false, error: "The whole-story check needs a database update. Apply supabase/migrations/0058_story_check.sql." };
  }
  const open = listed.choices.filter((c) => !c.story_check);
  if (!open.length) return { ok: true, checked: 0, remaining: 0, costUsd: null };

  const draft = (await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "";
  if (!draft.trim()) return { ok: false, error: "This manuscript has no text yet." };
  if (!numberedManuscript(draft)) return { ok: false, error: "This manuscript is too long to read in one piece, so the check cannot run." };
  const paras = paragraphsOf(draft);
  const hash = draftKey(draft);
  const asEdit = (c: EditChoice): CheckableEdit => ({
    id: c.id,
    expert: expertRole(c.expert_key).split(",")[0]!,
    title: c.finding_title,
    before: c.before_text,
    after: matchQuoteStyle(c.after_text, draft),
  });
  // Verdicts are filed under the wording as stored, not as styled for the page.
  const file = (c: EditChoice, v: StoryCheck): StoryCheck => ({ ...v, key: checkKey(hash, c.before_text, c.after_text) });

  // 1. Faults that can be proven without a model.
  const mechanical = new Map<string, StoryCheck>();
  for (const c of open) {
    const v = mechanicalCheck(paras, asEdit(c), hash);
    if (v) mechanical.set(c.id, file(c, v));
  }
  if (mechanical.size) {
    const err = await save(open, mechanical);
    if (err) return { ok: false, error: err };
  }
  const left = open
    .filter((c) => !mechanical.has(c.id))
    .map((c) => ({ c, at: placeEdit(paras, c.before_text, "").paragraph ?? Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.c);
  if (!left.length) return { ok: true, checked: mechanical.size, remaining: 0, costUsd: null };
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };

  // 2. The next few edits, read against the whole book.
  const batch = left.slice(0, STORY_CHECK_BATCH);
  const edits = batch.map(asEdit);
  const meta = await getManuscriptMeta(manuscriptId);
  try {
    // An edit still on the list may not count its own acceptance as a settled decision.
    const decisions = relevantDecisions(independentDecisions(await settledDecisions(manuscriptId), listed.choices), edits);
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const res = await new Anthropic().messages
      .stream({
        model: model(),
        max_tokens: STORY_CHECK_MAX_TOKENS,
        system: wholeStorySystem(draft, STORY_CHECK_SYSTEM),
        messages: [
          {
            role: "user",
            content: buildStoryCheckPrompt({
              title: (meta?.title ?? "").replace(/_/g, " "),
              paras,
              batch: edits,
              all: listed.choices.map(asEdit),
              decisions,
            }),
          },
        ],
      })
      .finalMessage();
    const raw = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const parsed = parseStoryChecks({ raw, batch: edits, paras, decisions, draftHash: hash });
    const verdicts = new Map<string, StoryCheck>();
    for (const c of batch) {
      const v = parsed.get(c.id);
      if (v) verdicts.set(c.id, file(c, v));
    }
    const err = await save(batch, verdicts);
    if (err) return { ok: false, error: err };
    return {
      ok: true,
      checked: mechanical.size + verdicts.size,
      remaining: left.length - verdicts.size,
      costUsd: estimateCallCostUsd(res.model || model(), usageFromAnthropicMessage(res.usage)),
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The whole-story check failed." };
  }
}
