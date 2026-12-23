import "server-only";

/**
 * Runs the fact check: names a fix invents (no model call), the window check
 * of story and scene findings against the whole current book, and canon
 * checks against every book in the series and the story bible. Used by
 * "Check facts" on the expert pages and by the Editor-in-Chief's revision
 * plan. Results are saved per book so every expert page can show them.
 */

import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getManuscriptMeta, getManuscriptReviewContext } from "@/lib/reviews.ts";
import { listLineEditorChapterHeadings } from "@/experts/line-editor/live-hard-cap.ts";
import {
  estimateCallCostUsd,
  usageFromAnthropicMessage,
} from "@/lib/editorial-generation/literary-agent-cost.ts";
import type { ExpertFinding } from "@/lib/editor-in-chief/consolidate.ts";
import {
  VERIFY_SYSTEM,
  buildVerifyUserPrompt,
  findingsToVerify,
  manuscriptWindows,
  mergeVerdicts,
  parseVerifyVerdicts,
  type FindingVerification,
} from "@/lib/editor-in-chief/verify-findings.ts";
import { findingKey } from "@/lib/decisions/decisions.ts";
import type { AskBook, AskEntry } from "@/lib/story-bible/ask.ts";
import { countsAsProof } from "@/lib/story-bible/audit.ts";
import {
  CANON_CHECK_SYSTEM,
  buildCanonCheckPrompt,
  canonBatches,
  findingsForCanonCheck,
  gatherEvidence,
  inventedNameChecks,
  mergeChecks,
  parseCanonChecks,
  type FactCheck,
} from "./fact-check.ts";
import {
  CONFIRM_BATCH,
  CONFIRM_MAX_TOKENS,
  CONFIRM_SYSTEM,
  applyConfirmation,
  buildConfirmPrompt,
  holdRecommendation,
  needsConfirming,
  parseConfirmations,
} from "./confirm.ts";
import { paragraphsOf } from "@/lib/finish-pass/change-log.ts";
import { wholeBookSystem } from "@/lib/story-check/whole-book.ts";
import {
  itemKey,
  PROPOSE_BATCH,
  PROPOSE_FIX_SYSTEM,
  buildMoreEditsPrompt,
  buildProposePrompt,
  corpusFor,
  itemTerms,
  needsModelProposal,
  needsMoreEdits,
  pickRecommended,
  parseProposals,
  reviewItems,
  type ReviewItem,
} from "./review.ts";
import { allRows } from "@/lib/story-bible/all-rows.ts";

/** Calls in flight at once, so a whole book fits inside one request. */
const CONCURRENCY = 4;

export async function pool<T, R>(items: readonly T[], fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Every book in this book's series (this author's, not archived) and the series bible entries. */
export async function loadSeriesEvidence(
  manuscriptId: string,
): Promise<{ books: AskBook[]; entries: AskEntry[] }> {
  const supabase = getSupabaseAdmin();
  const meta = await getManuscriptMeta(manuscriptId);
  if (!meta) return { books: [], entries: [] };

  let bookRows: Array<{ id: string; title: string; series_order: number | null }> = [
    { id: manuscriptId, title: meta.title, series_order: meta.series_order ?? null },
  ];
  if (meta.series_id) {
    const own = await supabase.from("manuscripts").select("owner_id").eq("id", manuscriptId).maybeSingle();
    const ownerId = (own.data as { owner_id?: string | null } | null)?.owner_id ?? null;
    let qb = supabase
      .from("manuscripts")
      .select("id, title, series_order, archived")
      .eq("series_id", meta.series_id)
      .order("series_order", { ascending: true, nullsFirst: false });
    if (ownerId) qb = qb.eq("owner_id", ownerId);
    const list = await qb;
    const live = ((list.data ?? []) as Array<{ id: string; title: string; series_order: number | null; archived: boolean | null }>).filter(
      (m) => !m.archived,
    );
    if (live.length) bookRows = live.slice(0, 12);
  }
  const books: AskBook[] = [];
  for (const b of bookRows) {
    const ctx = await getManuscriptReviewContext(b.id);
    const text = ctx?.extractedText ?? "";
    if (!text.trim()) continue;
    books.push({
      title: b.title.replace(/_/g, " "),
      order: b.series_order,
      text,
      chapters: listLineEditorChapterHeadings(text).map((h) => ({ title: h.title, start: h.start, end: h.end })),
    });
  }

  const bible = await supabase
    .from("story_bibles")
    .select("id")
    .eq(meta.series_id ? "series_id" : "standalone_manuscript_id", meta.series_id ?? manuscriptId)
    .maybeSingle();
  const bibleId = (bible.data as { id?: string } | null)?.id;
  let entries: AskEntry[] = [];
  if (bibleId) {
    const { data, error } = await allRows<AskEntry & { verification: string | null }>((from, to) =>
      supabase
        .from("story_bible_entries")
        .select("kind, name, fields, status, verification")
        .eq("bible_id", bibleId)
        .in("status", ["confirmed", "proposed"])
        .neq("kind", "flag")
        .order("id", { ascending: true })
        .range(from, to),
    );
    if (error) throw new Error(`The story bible could not be read: ${error.message}`);
    // Entries the books contradict are left out until the author fixes or keeps them.
    entries = data
      .filter((e) => e.verification !== "contradicted")
      .map(({ verification, ...e }) => ({ ...e, verified: countsAsProof(verification) }));
  }
  return { books, entries };
}

/** The series evidence, with this book's text replaced by the current draft. */
export async function loadEvidenceWithDraft(
  manuscriptId: string,
  title: string,
  draftText: string,
): Promise<{ books: AskBook[]; entries: AskEntry[] }> {
  const { books, entries } = await loadSeriesEvidence(manuscriptId);
  // The draft being checked is the current one, even if the series list holds an older copy.
  const name = title.replace(/_/g, " ");
  const current = books.find((b) => b.title === name);
  if (current && draftText.trim()) {
    current.text = draftText;
    current.chapters = listLineEditorChapterHeadings(draftText).map((h) => ({ title: h.title, start: h.start, end: h.end }));
  } else if (!current && draftText.trim()) {
    books.unshift({
      title: name,
      order: null,
      text: draftText,
      chapters: listLineEditorChapterHeadings(draftText).map((h) => ({ title: h.title, start: h.start, end: h.end })),
    });
  }
  return { books, entries };
}

function premiseToChecks(
  findings: readonly ExpertFinding[],
  verdicts: Map<string, FindingVerification>,
  title: string,
): FactCheck[] {
  const byRef = new Map(findings.map((f) => [f.ref, f]));
  const out: FactCheck[] = [];
  for (const [ref, v] of verdicts) {
    const f = byRef.get(ref);
    if (!f) continue;
    out.push({
      finding_key: findingKey(f.expert_key, f.title, f.excerpt),
      expert_key: f.expert_key,
      ref,
      target: "finding",
      option_index: null,
      verdict: v.verdict === "contradicted" ? "contradicted" : "partly",
      quote: v.quote,
      source: `${title} (this draft)`,
      why: v.why,
    });
  }
  return out;
}

export interface FactCheckRun {
  checks: FactCheck[];
  /** One review item per check, with its proposed fix. */
  items: ReviewItem[];
  costUsd: number | null;
  checkedFindings: number;
  booksSearched: number;
}

/**
 * Check findings against the books and the bible. A failed model call is
 * skipped, never fatal: the run returns what it could check.
 */
export async function runFactChecks(args: {
  manuscriptId: string;
  title: string;
  findings: readonly ExpertFinding[];
  draftText: string;
  model: string;
  /** Also read the whole current draft for story and scene findings. */
  windows?: boolean;
  /** Write proposed fixes too. A staged run proposes for all its items at the end instead. */
  propose?: boolean;
}): Promise<FactCheckRun> {
  const { books, entries } = await loadEvidenceWithDraft(args.manuscriptId, args.title, args.draftText);

  const checks: FactCheck[] = [...inventedNameChecks(args.findings, books, entries)];
  let costUsd: number | null = null;
  const addCost = (model: string, usage: Parameters<typeof usageFromAnthropicMessage>[0]) => {
    const c = estimateCallCostUsd(model, usageFromAnthropicMessage(usage));
    if (c != null) costUsd = (costUsd ?? 0) + c;
  };

  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();

  // Story and scene findings against the whole current draft.
  if (args.windows !== false && args.draftText.trim()) {
    const toVerify = findingsToVerify([...args.findings]);
    if (toVerify.length) {
      const windows = manuscriptWindows(args.draftText);
      const known = new Set(toVerify.map((f) => f.ref));
      const verdicts = await pool(windows, async (windowText, i) => {
        try {
          const res = await client.messages
            .stream({
              model: args.model,
              max_tokens: 6_000,
              system: VERIFY_SYSTEM,
              messages: [
                {
                  role: "user",
                  content: buildVerifyUserPrompt({
                    title: args.title,
                    windowIndex: i,
                    windowCount: windows.length,
                    windowText,
                    findings: toVerify,
                  }),
                },
              ],
            })
            .finalMessage();
          addCost(res.model || args.model, res.usage);
          return parseVerifyVerdicts(res.content.map((x) => (x.type === "text" ? x.text : "")).join(""), known, args.draftText);
        } catch (e) {
          console.error("[fact-check] window check failed", e instanceof Error ? e.message : e);
          return [];
        }
      });
      checks.push(...premiseToChecks(args.findings, mergeVerdicts(verdicts.flat()), args.title.replace(/_/g, " ")));
    }
  }

  // Every finding that names something, and every fix that adds a fact, against the series and the bible.
  const canon = findingsForCanonCheck(args.findings, entries);
  const batches = canonBatches(canon);
  const results = await pool(batches, async (batch) => {
    const terms = [...new Set(batch.flatMap((b) => b.terms))];
    const evidence = gatherEvidence(books, entries, terms);
    if (!evidence.length) return [];
    try {
      const res = await client.messages
        .stream({
          model: args.model,
          max_tokens: 6_000,
          system: CANON_CHECK_SYSTEM,
          messages: [{ role: "user", content: buildCanonCheckPrompt({ title: args.title, findings: batch, evidence }) }],
        })
        .finalMessage();
      addCost(res.model || args.model, res.usage);
      return parseCanonChecks(res.content.map((x) => (x.type === "text" ? x.text : "")).join(""), batch, evidence);
    } catch (e) {
      console.error("[fact-check] canon check failed", e instanceof Error ? e.message : e);
      return [];
    }
  });
  checks.push(...results.flat());
  const merged = mergeChecks(checks);

  // Three or more proposed fixes for every flagged item, one recommended.
  // Wording that names something the books never mention is dropped, and
  // proposals that invent nothing fill each item up to three.
  const items = reviewItems(merged, args.findings);
  if (args.propose !== false) {
    const c = await proposeItems({ items, books, entries, title: args.title, model: args.model });
    if (c != null) costUsd = (costUsd ?? 0) + c;
  }

  return {
    checks: merged,
    items,
    costUsd,
    checkedFindings: args.findings.length,
    booksSearched: books.length,
  };
}

/** Actions migration 0054 accepts in proposed_action. */
const SINGLE_ACTIONS = new Set(["use_text", "set_aside", "avoid_option", "keep_finding"]);

function reviewColumns(c: FactCheck, it: ReviewItem | undefined, full: boolean): Record<string, unknown> {
  let rec = it?.proposals[it.recommended];
  if (!full && rec && !SINGLE_ACTIONS.has(rec.action)) rec = it?.proposals.find((p) => SINGLE_ACTIONS.has(p.action));
  const multi = full
    ? {
        proposals: it?.proposals.map((p) => ({ ...p, text: p.text?.slice(0, 4000) ?? null })) ?? null,
        recommended_index: it ? it.recommended : null,
      }
    : {};
  return {
    ...multi,
    item_key: itemKey(c),
    expert_label: it?.expert ?? null,
    finding_id: it?.finding_id ?? null,
    finding_title: it?.finding_title ?? null,
    claim: it?.claim?.slice(0, 4000) ?? null,
    excerpt: it?.excerpt ?? null,
    locator: it?.locator ?? null,
    option_text: it?.option_text?.slice(0, 4000) ?? null,
    // The recommended proposal, for anything that reads only one.
    proposed_action: rec?.action ?? null,
    proposed_text: rec?.text?.slice(0, 4000) ?? null,
    proposed_summary: rec?.summary ?? null,
  };
}

/**
 * Read each conflict again with the whole book in view and settle whether it
 * is one. An item whose reading fails or is skipped counts as unproven, so the
 * author's line stays the recommendation. Returns the cost.
 */
export async function confirmItems(args: {
  items: readonly ReviewItem[];
  books: readonly AskBook[];
  title: string;
  draftText: string;
  model: string;
}): Promise<number | null> {
  const open = args.items.filter((it) => needsConfirming(it) && !it.confirmation);
  if (!open.length) return null;
  const paras = paragraphsOf(args.draftText);
  const otherBooks = args.books.filter((b) => b.title !== args.title.replace(/_/g, " "));
  const system = wholeBookSystem(args.draftText, CONFIRM_SYSTEM);
  let costUsd: number | null = null;
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  const read = async (batch: ReviewItem[]) => {
    try {
      const res = await client.messages
        .stream({
          model: args.model,
          max_tokens: CONFIRM_MAX_TOKENS,
          system,
          messages: [{ role: "user", content: buildConfirmPrompt({ title: args.title, items: batch, paras, otherBooks }) }],
        })
        .finalMessage();
      const c = estimateCallCostUsd(res.model || args.model, usageFromAnthropicMessage(res.usage));
      if (c != null) costUsd = (costUsd ?? 0) + c;
      return parseConfirmations(res.content.map((x) => (x.type === "text" ? x.text : "")).join(""), batch, paras, otherBooks);
    } catch (e) {
      console.error("[fact-check] confirm failed", e instanceof Error ? e.message : e);
      return new Map() as ReturnType<typeof parseConfirmations>;
    }
  };
  const batches: ReviewItem[][] = [];
  for (let i = 0; i < open.length; i += CONFIRM_BATCH) batches.push(open.slice(i, i + CONFIRM_BATCH));
  // The first call loads the book into the cache; the rest reuse it at a small fraction of the price.
  const got = [await read(batches[0]!), ...(await pool(batches.slice(1), read))];
  batches.forEach((batch, i) => batch.forEach((it) => applyConfirmation(it, got[i]!.get(it.item_key))));
  return costUsd;
}

/**
 * Write three or more proposed fixes, one recommended, for every item whose
 * passage the model can see whole. Items keep their defaults on any failure.
 * Returns the cost.
 */
export async function proposeItems(args: {
  items: ReviewItem[];
  books: readonly AskBook[];
  entries: readonly AskEntry[];
  title: string;
  model: string;
  /** The current draft, so edits are written with the whole book in view. Leave out for a script. */
  draftText?: string;
}): Promise<number | null> {
  const { books, entries, items } = args;
  const system = args.draftText?.trim() ? wholeBookSystem(args.draftText, PROPOSE_FIX_SYSTEM) : PROPOSE_FIX_SYSTEM;
  const kept = new Map(items.map((it) => [it.item_key, it.proposals.find((p) => p.action === "keep_as_written")]));
  let costUsd: number | null = null;
  const corpus = corpusFor(books, entries);
  const toPropose = items.filter(needsModelProposal);
  if (!toPropose.length) return null;
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  const proposeBatches: ReviewItem[][] = [];
  for (let i = 0; i < toPropose.length; i += PROPOSE_BATCH) proposeBatches.push(toPropose.slice(i, i + PROPOSE_BATCH));
  const proposals = await pool(proposeBatches, async (batch) => {
    const evidence = gatherEvidence(books, entries, [...new Set(batch.flatMap((it) => itemTerms(it)))]);
    try {
      const res = await client.messages
        .stream({
          model: args.model,
          max_tokens: 10_000,
          system,
          messages: [{ role: "user", content: buildProposePrompt({ title: args.title, items: batch, evidence }) }],
        })
        .finalMessage();
      const c = estimateCallCostUsd(res.model || args.model, usageFromAnthropicMessage(res.usage));
      if (c != null) costUsd = (costUsd ?? 0) + c;
      return parseProposals(res.content.map((x) => (x.type === "text" ? x.text : "")).join(""), batch, corpus);
    } catch (e) {
      console.error("[fact-check] proposals failed", e instanceof Error ? e.message : e);
      return new Map<string, { proposals: ReviewItem["proposals"]; recommended: number }>();
    }
  });
  for (const map of proposals) {
    for (const it of items) {
      const p = map.get(it.item_key);
      if (p) {
        it.proposals = p.proposals;
        it.recommended = p.recommended;
      }
    }
  }

  // Every item needs two concrete edits. Ask once more for any still short.
  const short = toPropose.filter(needsMoreEdits);
  const moreBatches: ReviewItem[][] = [];
  for (let i = 0; i < short.length; i += PROPOSE_BATCH) moreBatches.push(short.slice(i, i + PROPOSE_BATCH));
  const more = await pool(moreBatches, async (batch) => {
    const evidence = gatherEvidence(books, entries, [...new Set(batch.flatMap((it) => itemTerms(it)))]);
    try {
      const res = await client.messages
        .stream({
          model: args.model,
          max_tokens: 8_000,
          system,
          messages: [{ role: "user", content: buildMoreEditsPrompt({ title: args.title, items: batch, evidence }) }],
        })
        .finalMessage();
      const c = estimateCallCostUsd(res.model || args.model, usageFromAnthropicMessage(res.usage));
      if (c != null) costUsd = (costUsd ?? 0) + c;
      return parseProposals(res.content.map((x) => (x.type === "text" ? x.text : "")).join(""), batch, corpus, "more");
    } catch (e) {
      console.error("[fact-check] more edits failed", e instanceof Error ? e.message : e);
      return new Map<string, { proposals: ReviewItem["proposals"]; recommended: number }>();
    }
  });
  for (const map of more) {
    for (const it of items) {
      const p = map.get(it.item_key);
      if (p) {
        it.proposals = p.proposals;
        it.recommended = p.recommended;
      }
    }
  }
  // Whatever the passes produced, "revise it yourself" is never the recommendation.
  for (const it of items) it.recommended = pickRecommended(it.proposals, it.recommended);
  // A line that was not proven wrong keeps "keep as written" as its recommendation.
  for (const it of items) holdRecommendation(it, kept.get(it.item_key));
  return costUsd;
}

/** Replace this book's saved checks with a new run. */
export async function saveFactChecks(
  manuscriptId: string,
  versionId: string | null,
  run: FactCheckRun,
  /**
   * Which review list columns the database has: "full" from migration 0055,
   * "single" (one proposal per check) from 0054, "none" before that.
   */
  opts: {
    reviewColumns?: "full" | "single" | "none";
    /**
     * "findings" (the default, as the Editor-in-Chief uses it) replaces only
     * finding and option checks, keeping every-line and revised-passage items;
     * "all" replaces everything, as a full Check facts run does.
     */
    scope?: "findings" | "all";
  } = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  const level = opts.reviewColumns ?? "full";
  const supabase = getSupabaseAdmin();
  const runAt = new Date().toISOString();
  let delQ = supabase.from("finding_fact_checks").delete().eq("manuscript_id", manuscriptId);
  if (opts.scope !== "all") delQ = delQ.in("target", ["finding", "option", "run"]);
  const del = await delQ;
  if (del.error) return { ok: false, error: del.error.message };
  if (!run.checks.length) {
    // Keep a marker row so the page can say when the book was last checked.
    const { error } = await supabase.from("finding_fact_checks").insert({
      manuscript_id: manuscriptId,
      manuscript_version_id: versionId,
      finding_key: "",
      expert_key: "",
      target: "run",
      verdict: "none",
      why: `Checked ${run.checkedFindings} findings against ${run.booksSearched} book${run.booksSearched === 1 ? "" : "s"}.`,
      cost_usd: run.costUsd,
      created_at: runAt,
    });
    return error ? { ok: false, error: error.message } : { ok: true };
  }
  const byKey = new Map(run.items.map((it) => [it.item_key, it]));
  const rows: Array<Record<string, unknown>> = run.checks.map((c, i) => {
    const it = byKey.get(itemKey(c));
    return {
      manuscript_id: manuscriptId,
      manuscript_version_id: versionId,
      finding_key: c.finding_key,
      expert_key: c.expert_key,
      target: c.target,
      option_index: c.option_index,
      verdict: c.verdict,
      quote: c.quote,
      source: c.source,
      why: c.why,
      cost_usd: i === 0 ? run.costUsd : null,
      created_at: runAt,
      ...(level === "none" ? {} : reviewColumns(c, it, level === "full")),
    };
  });
  rows.push({
    manuscript_id: manuscriptId,
    manuscript_version_id: versionId,
    finding_key: "",
    expert_key: "",
    target: "run",
    option_index: null,
    verdict: "none",
    quote: null,
    source: null,
    why: `Checked ${run.checkedFindings} findings against ${run.booksSearched} book${run.booksSearched === 1 ? "" : "s"}.`,
    cost_usd: null,
    created_at: runAt,
  });
  const { error } = await supabase.from("finding_fact_checks").insert(rows);
  // An older database lacks some review columns; save what it can hold.
  if (error && level === "full" && /proposals|recommended_index|proposed_action_check/.test(error.message)) {
    return saveFactChecks(manuscriptId, versionId, run, { ...opts, reviewColumns: "single" });
  }
  if (error && level !== "none" && /item_key|proposed_|option_text|expert_label|schema cache/.test(error.message)) {
    return saveFactChecks(manuscriptId, versionId, run, { ...opts, reviewColumns: "none" });
  }
  return error ? { ok: false, error: error.message } : { ok: true };
}
