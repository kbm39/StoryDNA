"use server";

import { assertRowAccess } from "@/lib/auth/dal.ts";
import { getManuscriptMeta, getManuscriptReviewContext } from "@/lib/reviews.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { estimateCallCostUsd, usageFromAnthropicMessage } from "@/lib/editorial-generation/literary-agent-cost.ts";
import type { SeasonMap } from "@/lib/screen-adaptation/screen-adaptation.ts";
import { gatherEvidence } from "@/lib/fact-check/fact-check.ts";
import { loadEvidenceWithDraft, pool, proposeItems } from "@/lib/fact-check/run.ts";
import {
  FACT_ASK_SYSTEM,
  buildFactAskPrompt,
  corpusFor,
  itemTerms,
  parseFactAsk,
  queuesEdit,
  type AskTurn,
  type ReviewItem,
} from "@/lib/fact-check/review.ts";
import {
  LEDGER_EXTRACT_SYSTEM,
  batchSubjects,
  expandGroups,
  buildComparePrompt,
  buildExtractPrompt,
  groupFacts,
  ledgerWindows,
  parseConflicts,
  parseExtracted,
  quoteHash,
  subjectsToCompare,
  type LedgerFact,
} from "@/lib/fact-check/ledger.ts";
import {
  SCREEN_COMPARE_SYSTEM,
  actIndex,
  adaptationChoices,
  mapStrings,
  partLabel,
  quoteInMap,
  replaceInMap,
  replaceInText,
  screenReview,
  type ScreenPart,
} from "@/lib/fact-check/screen.ts";
import type { FactCheckReviewState, SavedFactCheck } from "@/app/actions/fact-check.ts";

type Fail = { ok: false; error: string };

export interface ScreenFactCheck {
  part: ScreenPart;
  checked_at: string;
  cost_usd: number | null;
  /** The text checked; a later rewrite of the part makes the check stale. */
  text_hash: string;
  /** Parts or fact groups that could not be checked even after a retry. */
  unchecked?: number;
  items: SavedFactCheck[];
}

type Notes = Record<string, unknown> & {
  kind?: string;
  map?: SeasonMap;
  map_id?: string;
  acts?: Array<{ name: string; text: string }>;
};

const HINT = "Screen fact checks need a database update. Apply supabase/migrations/0056_fact_check_every_line.sql.";
const friendly = (m: string) => (m.includes("screen_fact_checks") ? HINT : m);

async function loadChecks(passId: string): Promise<ScreenFactCheck[]> {
  const { data } = await getSupabaseAdmin().from("screen_fact_checks").select("check_json").eq("pass_id", passId);
  return ((data ?? []) as Array<{ check_json: ScreenFactCheck }>).map((r) => r.check_json);
}

async function saveCheck(manuscriptId: string, passId: string, check: ScreenFactCheck): Promise<string | null> {
  const { error } = await getSupabaseAdmin()
    .from("screen_fact_checks")
    .upsert(
      { manuscript_id: manuscriptId, pass_id: passId, part: check.part, check_json: check, updated_at: new Date().toISOString() },
      { onConflict: "pass_id,part" },
    );
  return error ? friendly(error.message) : null;
}

const model = () =>
  process.env.SCREEN_ADAPTATION_MODEL?.trim() || process.env.EIC_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";

async function loadPass(passId: string): Promise<{ manuscript_id: string; notes: Notes } | null> {
  const { data } = await getSupabaseAdmin().from("expert_passes").select("manuscript_id, notes").eq("id", passId).maybeSingle();
  return (data as { manuscript_id: string; notes: Notes } | null) ?? null;
}

function partText(notes: Notes, part: ScreenPart): { text: string; label: string } | null {
  const i = actIndex(part);
  // The map is read field by field, so every quote comes from one field and can be fixed there.
  if (i == null) return notes.kind === "map" && notes.map ? { text: mapStrings(notes.map).join("\n\n"), label: partLabel(part) } : null;
  const act = notes.acts?.[i];
  return act ? { text: act.text, label: partLabel(part, act.name) } : null;
}

function toSaved(it: ReviewItem): SavedFactCheck {
  return {
    item_key: it.item_key,
    finding_key: it.finding_key,
    expert_key: it.expert_key,
    target: "line",
    option_index: null,
    verdict: it.verdict,
    quote: it.quote,
    source: it.source,
    why: it.why,
    times_seen: 1,
    skip_status: null,
    expert_label: it.expert,
    finding_id: it.finding_id,
    finding_title: it.finding_title,
    claim: it.claim,
    excerpt: it.excerpt,
    locator: it.locator,
    option_text: null,
    proposals: it.proposals,
    recommended: it.recommended,
    review: null,
  };
}

/** Saved checks for a season map or teleplay, dropping any made on text that has since changed. */
export async function loadScreenFactChecks(passId: string): Promise<{ ok: true; checks: ScreenFactCheck[] } | Fail> {
  await assertRowAccess("expert_passes", passId);
  const row = await loadPass(passId);
  if (!row) return { ok: false, error: "Not found." };
  const checks = (await loadChecks(passId)).filter((c) => {
    const t = partText(row.notes, c.part);
    return t && quoteHash(t.text) === c.text_hash;
  });
  return { ok: true, checks };
}

/**
 * Fact check the season map or one teleplay act against the novel, the series
 * and the story bible, with proposed fixes for every conflict.
 */
export async function checkScreenFacts(passId: string, part: ScreenPart): Promise<({ ok: true } & ScreenFactCheck) | Fail> {
  await assertRowAccess("expert_passes", passId);
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const row = await loadPass(passId);
  if (!row) return { ok: false, error: "Not found." };
  const target = partText(row.notes, part);
  if (!target || !target.text.trim()) return { ok: false, error: "There is nothing written here to check yet." };

  const meta = await getManuscriptMeta(row.manuscript_id);
  const title = (meta?.title ?? "").replace(/_/g, " ");
  const draft = (await getManuscriptReviewContext(row.manuscript_id))?.extractedText ?? "";
  const { books, entries } = await loadEvidenceWithDraft(row.manuscript_id, title, draft);
  let mapForChoices: SeasonMap | null = row.notes.map ?? null;
  if (!mapForChoices && row.notes.map_id) mapForChoices = (await loadPass(row.notes.map_id))?.notes.map ?? null;
  const choices = adaptationChoices(mapForChoices);

  let cost: number | null = null;
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  /** One model call, retried once; a second failure throws. */
  const call = async (system: string, user: string, maxTokens: number): Promise<string> => {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await client.messages
          .stream({ model: model(), max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] })
          .finalMessage();
        const c = estimateCallCostUsd(res.model || model(), usageFromAnthropicMessage(res.usage));
        if (c != null) cost = (cost ?? 0) + c;
        return res.content.map((x) => (x.type === "text" ? x.text : "")).join("");
      } catch (e) {
        if (attempt >= 1) throw e;
      }
    }
  };
  let unchecked = 0;

  // 1. What the script states, quoted exactly.
  const windows = ledgerWindows(target.text, 16_000);
  const facts = (
    await pool(windows, async (text, i) => {
      try {
        const raw = await call(
          LEDGER_EXTRACT_SYSTEM,
          buildExtractPrompt({ title: `${title}, screen adaptation`, label: `${target.label}, part ${i + 1} of ${windows.length}`, text }),
          8_000,
        );
        return parseExtracted(raw, text, () => target.label);
      } catch (e) {
        console.error("[screen-fact-check] extract failed", e instanceof Error ? e.message : e);
        unchecked++;
        return [] as LedgerFact[];
      }
    })
  ).flat();

  // 2. Compared with the novel, the series and the bible.
  if (windows.length && unchecked === windows.length) {
    return { ok: false, error: "The fact check could not read this text. Try Check again in a minute." };
  }
  const grouped = groupFacts(facts);
  const groups = expandGroups(grouped);
  const wanted = new Set(subjectsToCompare(grouped, corpusFor(books, entries)));
  const batches = batchSubjects([...groups.keys()].filter((k) => wanted.has(k.replace(/#\d+$/, ""))));
  const conflicts = (
    await pool(batches, async (keys) => {
      const batchGroups = keys.map((k) => [k, groups.get(k) ?? []] as [string, LedgerFact[]]).filter(([, l]) => l.length);
      const evidence = gatherEvidence(books, entries, batchGroups.map(([, l]) => l[0]!.subject), 40_000);
      try {
        const raw = await call(
          SCREEN_COMPARE_SYSTEM,
          `DELIBERATE ADAPTATION CHOICES: ${choices}\n\n${buildComparePrompt({ title, textLabel: target.label, groups: batchGroups, evidence })}`,
          6_000,
        );
        // Only the evidence can prove the adaptation wrong, not the adaptation itself.
        return parseConflicts(raw, batchGroups, evidence).filter((c) => !facts.some((f) => f.quote === c.other_quote));
      } catch (e) {
        console.error("[screen-fact-check] compare failed", e instanceof Error ? e.message : e);
        unchecked++;
        return [];
      }
    })
  ).flat();

  const items = conflicts
    .filter((c) => (actIndex(part) == null && row.notes.map ? quoteInMap(row.notes.map, c.quote) : true))
    .map((c) => screenReview(c, part).item);
  // 3. Three or more proposed fixes, one recommended.
  const pc = await proposeItems({ items, books, entries, title, model: model() });
  if (pc != null) cost = (cost ?? 0) + pc;

  const check: ScreenFactCheck = {
    part,
    checked_at: new Date().toISOString(),
    cost_usd: cost,
    text_hash: quoteHash(target.text),
    unchecked,
    items: items.map(toSaved),
  };
  const err = await saveCheck(row.manuscript_id, passId, check);
  if (err) return { ok: false, error: err };
  return { ok: true, ...check };
}

async function loadScreenItem(passId: string, part: ScreenPart, key: string) {
  const row = await loadPass(passId);
  if (!row) return null;
  const check = (await loadChecks(passId)).find((c) => c.part === part);
  const item = check?.items.find((i) => i.item_key === key);
  return row && check && item ? { row, check, item } : null;
}

/**
 * Accept a proposed fix (corrected wording rewrites that line of the script)
 * or reject them all. The novel is never changed.
 */
export async function resolveScreenFact(input: {
  passId: string;
  part: ScreenPart;
  itemKey: string;
  status: "accepted" | "rejected";
  choice: number | null;
  text: string | null;
  note: string | null;
}): Promise<{ ok: true; review: FactCheckReviewState; message: string; part: ScreenPart; textChanged: boolean } | Fail> {
  await assertRowAccess("expert_passes", input.passId);
  const found = await loadScreenItem(input.passId, input.part, input.itemKey);
  if (!found) return { ok: false, error: "This fact check is no longer on file. Check facts again." };
  const { row, item, check: current } = found;
  const own = input.text?.trim() || null;
  const index = own ? null : (input.choice ?? item.recommended);
  const picked = index != null ? item.proposals[index] : null;
  const notes: Notes = { ...row.notes };
  let message = "Rejected. The script stays as it is.";
  let textChanged = false;
  let chosen: string | null = null;

  if (input.status === "accepted") {
    if (!own && !picked) return { ok: false, error: "That proposal is no longer on file." };
    const action = own ? "use_text" : picked!.action;
    if (queuesEdit(action)) {
      const text = own ?? picked!.text ?? "";
      // The flagged passage anchors the edit; a span is replaced only inside it.
      const quote = item.excerpt ?? "";
      const span = own ? null : (picked?.target ?? null);
      const i = actIndex(input.part);
      if (i == null) {
        const next = notes.map ? replaceInMap(notes.map, quote, text, span) : null;
        if (!next) return { ok: false, error: "That line is no longer in the season map as written. Fix it by hand." };
        notes.map = next;
      } else {
        const acts = [...(notes.acts ?? [])];
        const act = acts[i];
        const replaced = act ? replaceInText(act.text, quote, text, span) : null;
        if (!act || replaced == null) return { ok: false, error: "That line is no longer in the act as written. Fix it by hand." };
        acts[i] = { ...act, text: replaced };
        notes.acts = acts;
      }
      textChanged = true;
      chosen = text;
      message = "Accepted. The script now has the corrected line.";
    } else if (action === "keep_as_written") {
      message = "Accepted. The script keeps this line as a deliberate change for the screen.";
    } else if (action === "set_aside") {
      message = "Accepted. Set aside as not a real conflict.";
    } else {
      message = "Accepted. Marked for you to revise by hand.";
    }
  }

  const review: FactCheckReviewState = {
    status: input.status,
    chosen_index: input.status === "accepted" ? index : null,
    chosen_text: chosen,
    note: input.note?.trim().slice(0, 2000) || null,
    decided_at: new Date().toISOString(),
  };
  const updated: ScreenFactCheck = {
    ...current,
    items: current.items.map((it) => (it.item_key === input.itemKey ? { ...it, review } : it)),
  };
  // A corrected line changes the text, so the check now describes the new text.
  if (textChanged) {
    const t = partText(notes, input.part);
    if (t) updated.text_hash = quoteHash(t.text);
  }
  if (textChanged) {
    const { error } = await getSupabaseAdmin().from("expert_passes").update({ notes }).eq("id", input.passId);
    if (error) return { ok: false, error: error.message };
  }
  const err = await saveCheck(row.manuscript_id, input.passId, updated);
  if (err) return { ok: false, error: err };
  return { ok: true, review, message, part: input.part, textChanged };
}

/** Put a reviewed item back on the list. A corrected line stays in the script. */
export async function reopenScreenFact(passId: string, part: ScreenPart, key: string): Promise<{ ok: true; message: string } | Fail> {
  await assertRowAccess("expert_passes", passId);
  const found = await loadScreenItem(passId, part, key);
  if (!found) return { ok: false, error: "This fact check is no longer on file." };
  const err = await saveCheck(found.row.manuscript_id, passId, {
    ...found.check,
    items: found.check.items.map((it) => (it.item_key === key ? { ...it, review: null } : it)),
  });
  if (err) return { ok: false, error: err };
  return {
    ok: true,
    message: found.item.review?.chosen_text ? "Back on the list. The corrected line stays in the script; change it there if you want." : "Back on the list.",
  };
}

/** A question about one flagged line, answered from the books and the bible only. */
export async function askAboutScreenFact(input: {
  passId: string;
  part: ScreenPart;
  itemKey: string;
  history: AskTurn[];
  question: string;
}): Promise<({ ok: true } & AskTurn) | Fail> {
  await assertRowAccess("expert_passes", input.passId);
  const question = input.question.trim().slice(0, 2000);
  if (!question) return { ok: false, error: "Type a question first." };
  const found = await loadScreenItem(input.passId, input.part, input.itemKey);
  if (!found) return { ok: false, error: "This fact check is no longer on file." };
  const s = found.item;
  const meta = await getManuscriptMeta(found.row.manuscript_id);
  const title = (meta?.title ?? "").replace(/_/g, " ");
  const draft = (await getManuscriptReviewContext(found.row.manuscript_id))?.extractedText ?? "";
  const { books, entries } = await loadEvidenceWithDraft(found.row.manuscript_id, title, draft);
  const item: ReviewItem = {
    item_key: s.item_key,
    finding_key: s.finding_key,
    expert_key: s.expert_key,
    expert: s.expert_label ?? "Fact checker",
    finding_id: s.finding_id,
    finding_title: s.finding_title ?? "",
    claim: s.claim ?? "",
    excerpt: s.excerpt,
    locator: s.locator,
    target: "line",
    option_index: null,
    option_text: null,
    alternatives: [],
    verdict: s.verdict,
    quote: s.quote,
    source: s.source,
    why: s.why,
    proposals: s.proposals,
    recommended: s.recommended,
  };
  const evidence = gatherEvidence(books, entries, itemTerms(item, question), 40_000);
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const res = await new Anthropic().messages.create({
      model: model(),
      max_tokens: 2000,
      system: FACT_ASK_SYSTEM,
      messages: [{ role: "user", content: buildFactAskPrompt({ title: `${title}, screen adaptation`, item, evidence, history: input.history.slice(-8), question }) }],
    });
    const raw = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const parsed = parseFactAsk(raw, evidence, item, corpusFor(books, entries));
    if (!parsed) return { ok: false, error: "The answer could not be read. Try asking another way." };
    const extra = parsed.unproven ? ` (${parsed.unproven} quote${parsed.unproven === 1 ? "" : "s"} could not be found word for word in your books and ${parsed.unproven === 1 ? "was" : "were"} left out.)` : "";
    return { ok: true, role: "checker", text: parsed.answer + extra, quotes: parsed.quotes, revised: parsed.revised };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The request failed." };
  }
}
