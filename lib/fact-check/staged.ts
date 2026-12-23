import "server-only";

/**
 * A Check facts run in steps. Reading every line of a book takes longer than
 * one request may run, so the run is kept in fact_check_runs and the page
 * calls step() until it reports done. Each step does a bounded piece:
 *
 * 1. findings: every expert finding and its fixes, against the draft, the
 *    series and the bible (as before).
 * 2. fixed: passages already revised, read in place for flow and facts.
 * 3. extract: every line of the draft, window by window, into a fact ledger.
 * 4. compare: the ledger, subject by subject, against itself, the series and
 *    the bible.
 *    Then every conflict is read again with the whole book in view, and one
 *    that is not proven keeps the author's line as the recommendation.
 * 5. propose: three or more proposed fixes, one recommended, for each item.
 * 6. save: items on the skip list are left out; the rest are saved, and each
 *    item's count of runs that flagged it goes up by one.
 *
 * A failed model call is skipped, never fatal.
 */

import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getManuscriptReviewContext } from "@/lib/reviews.ts";
import { listLineEditorChapterHeadings } from "@/experts/line-editor/live-hard-cap.ts";
import { estimateCallCostUsd, usageFromAnthropicMessage } from "@/lib/editorial-generation/literary-agent-cost.ts";
import type { ExpertFinding } from "@/lib/editor-in-chief/consolidate.ts";
import { findingKey } from "@/lib/decisions/decisions.ts";
import { gatherEvidence, type FactCheck } from "./fact-check.ts";
import { confirmItems, loadEvidenceWithDraft, pool, proposeItems, runFactChecks, saveFactChecks } from "./run.ts";
import {
  PROPOSE_BATCH,
  corpusFor,
  fixedReview,
  itemKey,
  lineReview,
  needsModelProposal,
  type ReviewItem,
} from "./review.ts";
import {
  LEDGER_COMPARE_SYSTEM,
  LEDGER_EXTRACT_SYSTEM,
  LEDGER_WINDOWS_PER_STEP,
  batchSubjects,
  buildComparePrompt,
  buildExtractPrompt,
  expandGroups,
  groupFacts,
  ledgerWindows,
  parseConflicts,
  parseExtracted,
  quoteHash,
  subjectsToCompare,
  type LedgerFact,
} from "./ledger.ts";
import { CONFIRM_BATCH, needsConfirming } from "./confirm.ts";
import { RECHECK_BATCH, RECHECK_SYSTEM, buildRecheckPrompt, locateFixedPassages, parseRecheck, type FixedPassage } from "./recheck.ts";

export type Stage = "findings" | "fixed" | "extract" | "compare" | "propose" | "save" | "done";

/** Conflicts read again in one step: one call to load the book, then a few in parallel. */
const CONFIRM_PER_STEP = CONFIRM_BATCH * 5;

/** Model calls in parallel within one step. */
const PER_STEP = 4;

interface State {
  title: string;
  model: string;
  checkedFindings: number;
  booksSearched: number;
  checks: FactCheck[];
  items: ReviewItem[];
  fixed: FixedPassage[];
  fixedNext: number;
  windowCount: number;
  windowNext: number;
  facts: LedgerFact[];
  subjectBatches: string[][] | null;
  subjectNext: number;
  proposeNext: number;
  skipped: number;
  /** The draft the run started on; a different draft mid-run stops it. */
  draftHash: string | null;
  /** Work a model call could not finish even after a retry, reported to the author. */
  unread: { parts: number; groups: number; passages: number };
}

export interface StepResult {
  runId: string;
  stage: Stage;
  /** Plain words for the page, for example "Reading chapters, part 3 of 14". */
  progress: string;
  /** Rough share of the run done, 0 to 1. */
  fraction: number;
  costUsd: number | null;
  done: boolean;
  /** Filled when done. */
  summary?: {
    flagged: number;
    checked: number;
    booksSearched: number;
    lines: number;
    fixed: number;
    skipped: number;
    /** Parts of the book, subject groups and revised passages that could not be checked. */
    unread: { parts: number; groups: number; passages: number };
  };
}

type Fail = { ok: false; error: string };

function locatorFinder(draft: string): (needle: string) => string | null {
  const heads = listLineEditorChapterHeadings(draft);
  const squashed = draft.replace(/\s+/g, " ");
  // Chapter starts in the whitespace-squashed text, by mapping offsets once.
  const starts = heads.map((h) => ({ title: h.title, at: draft.slice(0, h.start).replace(/\s+/g, " ").length }));
  return (needle: string) => {
    if (!starts.length) return null;
    const i = squashed.indexOf(needle.replace(/\s+/g, " "));
    if (i < 0) return null;
    let title: string | null = null;
    for (const s of starts) if (s.at <= i) title = s.title;
    return title;
  };
}

function offsetLocator(draft: string): (offset: number) => string | null {
  const heads = listLineEditorChapterHeadings(draft);
  const starts = heads.map((h) => ({ title: h.title, at: draft.slice(0, h.start).replace(/\s+/g, " ").length }));
  return (offset: number) => {
    let title: string | null = null;
    for (const s of starts) if (s.at <= offset) title = s.title;
    return title;
  };
}

async function loadRun(runId: string): Promise<{ manuscript_id: string; manuscript_version_id: string | null; stage: Stage; state: State; cost_usd: number | null } | null> {
  const { data } = await getSupabaseAdmin()
    .from("fact_check_runs")
    .select("manuscript_id, manuscript_version_id, stage, state, cost_usd")
    .eq("id", runId)
    .maybeSingle();
  return (data as never) ?? null;
}

async function saveRun(runId: string, stage: Stage, state: State, costUsd: number | null, error: string | null = null) {
  await getSupabaseAdmin()
    .from("fact_check_runs")
    .update({ stage, state, cost_usd: costUsd, error, updated_at: new Date().toISOString() })
    .eq("id", runId);
}

/** Start a run. The caller has already checked access. */
export async function startRun(args: {
  manuscriptId: string;
  versionId: string | null;
  title: string;
  model: string;
}): Promise<{ ok: true; runId: string } | Fail> {
  const state: State = {
    title: args.title,
    model: args.model,
    checkedFindings: 0,
    booksSearched: 0,
    checks: [],
    items: [],
    fixed: [],
    fixedNext: 0,
    windowCount: 0,
    windowNext: 0,
    facts: [],
    subjectBatches: null,
    subjectNext: 0,
    proposeNext: 0,
    skipped: 0,
    draftHash: null,
    unread: { parts: 0, groups: 0, passages: 0 },
  };
  const { data, error } = await getSupabaseAdmin()
    .from("fact_check_runs")
    .insert({ manuscript_id: args.manuscriptId, manuscript_version_id: args.versionId, stage: "findings", state })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, runId: (data as { id: string }).id };
}

/** The newest unfinished run for this book from the last two hours, to resume. */
export async function openRun(manuscriptId: string): Promise<{ runId: string; stage: Stage } | null> {
  const since = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const { data } = await getSupabaseAdmin()
    .from("fact_check_runs")
    .select("id, stage")
    .eq("manuscript_id", manuscriptId)
    .neq("stage", "done")
    .gte("updated_at", since)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const r = data as { id: string; stage: Stage } | null;
  return r ? { runId: r.id, stage: r.stage } : null;
}

const STAGE_SHARE: Record<Stage, [number, number]> = {
  findings: [0, 0.15],
  fixed: [0.15, 0.25],
  extract: [0.25, 0.6],
  compare: [0.6, 0.8],
  propose: [0.8, 0.97],
  save: [0.97, 1],
  done: [1, 1],
};
const share = (stage: Stage, part: number) => {
  const [a, b] = STAGE_SHARE[stage];
  return a + (b - a) * Math.max(0, Math.min(1, part));
};

/**
 * Do the next piece of a run. `gather` supplies the expert findings, so this
 * module does not depend on the server actions.
 */
export async function step(
  runId: string,
  gather: () => Promise<{ findings: ExpertFinding[]; changed: ExpertFinding[] } | null>,
): Promise<({ ok: true } & StepResult) | Fail> {
  const run = await loadRun(runId);
  if (!run) return { ok: false, error: "This fact check run is no longer on file. Start a new one." };
  const { manuscript_id: manuscriptId } = run;
  const state = run.state;
  let stage = run.stage;
  let cost = run.cost_usd == null ? null : Number(run.cost_usd);
  const addCost = (c: number | null) => {
    if (c != null) cost = (cost ?? 0) + c;
  };
  const result = (progress: string, fraction: number, summary?: StepResult["summary"]): { ok: true } & StepResult => ({
    ok: true,
    runId,
    stage,
    progress,
    fraction,
    costUsd: cost,
    done: stage === "done",
    summary,
  });
  if (stage === "done") return result("Done.", 1);

  const draft = (await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "";
  // A run reads one draft. If a newer draft was saved mid-run, its notes and offsets no longer line up.
  const hash = quoteHash(draft);
  if (state.draftHash == null) state.draftHash = hash;
  else if (state.draftHash !== hash) {
    await saveRun(runId, "done", state, cost, "draft changed");
    return { ok: false, error: "You saved a newer draft while the check was running, so it stopped. Click Check facts again to check the new draft." };
  }
  state.unread ??= { parts: 0, groups: 0, passages: 0 };
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  /** One model call, retried once; a second failure throws. */
  const call = async (system: string, user: string, maxTokens: number): Promise<string> => {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await client.messages
          .stream({ model: state.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] })
          .finalMessage();
        addCost(estimateCallCostUsd(res.model || state.model, usageFromAnthropicMessage(res.usage)));
        return res.content.map((x) => (x.type === "text" ? x.text : "")).join("");
      } catch (e) {
        if (attempt >= 1) throw e;
      }
    }
  };

  if (stage === "findings") {
    const gathered = await gather();
    if (!gathered) return { ok: false, error: "Manuscript not found." };
    if (gathered.findings.length) {
      const r = await runFactChecks({
        manuscriptId,
        title: state.title,
        findings: gathered.findings,
        draftText: draft,
        model: state.model,
        propose: false,
      });
      state.checks.push(...r.checks);
      state.items.push(...r.items);
      addCost(r.costUsd);
      state.booksSearched = r.booksSearched;
    }
    state.checkedFindings = gathered.findings.length;

    // Passages already revised: find their new wording to read in place.
    const { data } = await getSupabaseAdmin()
      .from("finding_decisions")
      .select("finding_key, chosen_text, created_at")
      .eq("manuscript_id", manuscriptId)
      .not("chosen_text", "is", null)
      .order("created_at", { ascending: false })
      .limit(5000);
    const chosen = new Map<string, string[]>();
    for (const d of (data ?? []) as Array<{ finding_key: string; chosen_text: string }>) {
      chosen.set(d.finding_key, [...(chosen.get(d.finding_key) ?? []), d.chosen_text]);
    }
    state.fixed = draft.trim()
      ? locateFixedPassages(
          gathered.changed,
          draft,
          (f) => chosen.get(findingKey(f.expert_key, f.title, f.excerpt)) ?? [],
          offsetLocator(draft),
        )
      : [];
    state.windowCount = draft.trim() ? ledgerWindows(draft).length : 0;
    stage = state.fixed.length ? "fixed" : state.windowCount ? "extract" : "propose";
    await saveRun(runId, stage, state, cost);
    return result(
      `Checked ${gathered.findings.length} expert findings. ${state.fixed.length} revised passage${state.fixed.length === 1 ? "" : "s"} to reread next.`,
      share("fixed", 0),
    );
  }

  if (stage === "fixed") {
    const { books, entries } = await loadEvidenceWithDraft(manuscriptId, state.title, draft);
    const batches: FixedPassage[][] = [];
    for (let i = state.fixedNext; i < state.fixed.length && batches.length < PER_STEP; i += RECHECK_BATCH) {
      batches.push(state.fixed.slice(i, i + RECHECK_BATCH));
    }
    const found = await pool(batches, async (batch) => {
      const terms = [...new Set(batch.flatMap((p) => (p.now.match(/\b[A-Z][a-zA-Z'-]{2,}\b/g) ?? []).slice(0, 6)))];
      const evidence = gatherEvidence(books, entries, terms, 40_000);
      try {
        const raw = await call(RECHECK_SYSTEM, buildRecheckPrompt({ title: state.title, items: batch, evidence }), 6_000);
        return parseRecheck(raw, batch, evidence).map((issue) => ({ issue, passage: batch.find((p) => p.finding.ref === issue.ref)! }));
      } catch (e) {
        console.error("[fact-check] recheck failed", e instanceof Error ? e.message : e);
        state.unread.passages += batch.length;
        return [];
      }
    });
    for (const { issue, passage } of found.flat()) {
      const { check, item } = fixedReview(issue, passage.finding, (f) => findingKey(f.expert_key, f.title, f.excerpt), quoteHash, passage.locator);
      if (state.items.some((x) => x.item_key === item.item_key)) continue;
      state.checks.push(check);
      state.items.push(item);
    }
    state.fixedNext += batches.reduce((n, b) => n + b.length, 0);
    if (state.fixedNext >= state.fixed.length) stage = state.windowCount ? "extract" : "propose";
    await saveRun(runId, stage, state, cost);
    return result(
      `Reread ${Math.min(state.fixedNext, state.fixed.length)} of ${state.fixed.length} revised passages.`,
      share("fixed", state.fixedNext / Math.max(1, state.fixed.length)),
    );
  }

  if (stage === "extract") {
    const windows = ledgerWindows(draft);
    state.windowCount = windows.length;
    const locate = locatorFinder(draft);
    const todo = windows.slice(state.windowNext, state.windowNext + LEDGER_WINDOWS_PER_STEP);
    const got = await pool(todo, async (text, i) => {
      try {
        const raw = await call(
          LEDGER_EXTRACT_SYSTEM,
          buildExtractPrompt({ title: state.title, label: `Part ${state.windowNext + i + 1} of ${windows.length}`, text }),
          8_000,
        );
        return parseExtracted(raw, text, locate);
      } catch (e) {
        console.error("[fact-check] extract failed", e instanceof Error ? e.message : e);
        state.unread.parts += 1;
        return [];
      }
    });
    state.facts.push(...got.flat());
    state.windowNext += todo.length;
    if (state.windowNext >= windows.length) stage = "compare";
    await saveRun(runId, stage, state, cost);
    return result(
      `Read part ${Math.min(state.windowNext, windows.length)} of ${windows.length} of the book. ${state.facts.length} facts noted so far.`,
      share("extract", state.windowNext / Math.max(1, windows.length)),
    );
  }

  if (stage === "compare") {
    const { books, entries } = await loadEvidenceWithDraft(manuscriptId, state.title, draft);
    const grouped = groupFacts(state.facts);
    const groups = expandGroups(grouped);
    if (!state.subjectBatches) {
      // The book's own text is not proof of itself, so the corpus here is the rest of the series and the bible.
      const others = books.filter((b) => b.title !== state.title.replace(/_/g, " "));
      const wanted = new Set(subjectsToCompare(grouped, corpusFor(others, entries)));
      state.subjectBatches = batchSubjects([...groups.keys()].filter((k) => wanted.has(k.replace(/#\d+$/, ""))));
    }
    const batches = state.subjectBatches.slice(state.subjectNext, state.subjectNext + PER_STEP);
    const conflicts = await pool(batches, async (keys) => {
      const batchGroups = keys.map((k) => [k, groups.get(k) ?? []] as [string, LedgerFact[]]).filter(([, l]) => l.length);
      const terms = batchGroups.map(([, l]) => l[0]!.subject);
      const evidence = gatherEvidence(
        books.filter((b) => b.title !== state.title.replace(/_/g, " ")),
        entries,
        terms,
        40_000,
      );
      try {
        const raw = await call(
          LEDGER_COMPARE_SYSTEM,
          buildComparePrompt({ title: state.title, textLabel: "the current draft", groups: batchGroups, evidence }),
          6_000,
        );
        return parseConflicts(raw, batchGroups, evidence);
      } catch (e) {
        console.error("[fact-check] compare failed", e instanceof Error ? e.message : e);
        state.unread.groups += keys.length;
        return [];
      }
    });
    for (const c of conflicts.flat()) {
      const { check, item } = lineReview(c, quoteHash);
      if (state.items.some((x) => x.item_key === item.item_key)) continue;
      state.checks.push(check);
      state.items.push(item);
    }
    state.subjectNext += batches.length;
    const total = state.subjectBatches.length;
    if (state.subjectNext >= total) {
      stage = "propose";
      state.facts = []; // no longer needed; keeps the saved run small
    }
    await saveRun(runId, stage, state, cost);
    return result(
      `Compared ${Math.min(state.subjectNext, total)} of ${total} groups of people, places and things.`,
      share("compare", state.subjectNext / Math.max(1, total)),
    );
  }

  if (stage === "propose") {
    const { books, entries } = await loadEvidenceWithDraft(manuscriptId, state.title, draft);
    // First prove each conflict; no fix is written for a flag nobody has checked.
    const unread = state.items.filter((it) => !it.confirmation && needsConfirming(it));
    if (unread.length) {
      const some = unread.slice(0, CONFIRM_PER_STEP);
      addCost(await confirmItems({ items: some, books, title: state.title, draftText: draft, model: state.model }));
      // The saved check carries what the second reading found, not the first guess.
      const byKey = new Map(some.map((it) => [it.item_key, it]));
      for (const c of state.checks) {
        const it = byKey.get(itemKey(c));
        if (!it) continue;
        c.why = it.why;
        c.verdict = it.verdict;
      }
      await saveRun(runId, stage, state, cost);
      const read = state.items.filter((it) => it.confirmation).length;
      const total = read + unread.length - some.length;
      return result(`Read ${read} of ${total} possible conflicts again against the whole book.`, share("propose", (0.5 * read) / total));
    }
    const need = state.items.filter(needsModelProposal);
    const slice = need.slice(state.proposeNext, state.proposeNext + PER_STEP * PROPOSE_BATCH);
    if (slice.length) addCost(await proposeItems({ items: slice, books, entries, title: state.title, model: state.model, draftText: draft }));
    state.proposeNext += slice.length;
    if (state.proposeNext >= need.length) stage = "save";
    await saveRun(runId, stage, state, cost);
    return result(
      `Wrote proposed fixes for ${Math.min(state.proposeNext, need.length)} of ${need.length} items.`,
      share("propose", 0.5 + (0.5 * state.proposeNext) / Math.max(1, need.length)),
    );
  }

  // save
  const supabase = getSupabaseAdmin();
  const hist = await supabase.from("fact_check_history").select("item_key, times_seen, skip_status").eq("manuscript_id", manuscriptId);
  const history = new Map(
    ((hist.data ?? []) as Array<{ item_key: string; times_seen: number; skip_status: string | null }>).map((h) => [h.item_key, h]),
  );
  const skippedKeys = new Set([...history.values()].filter((h) => h.skip_status === "skipped").map((h) => h.item_key));
  const keptItems = state.items.filter((it) => !skippedKeys.has(it.item_key));
  const keptKeys = new Set(keptItems.map((it) => it.item_key));
  const keptChecks = state.checks.filter((c) => keptKeys.has(itemKey(c)));
  state.skipped = state.items.length - keptItems.length;

  const saved = await saveFactChecks(
    manuscriptId,
    run.manuscript_version_id,
    { checks: keptChecks, items: keptItems, costUsd: cost, checkedFindings: state.checkedFindings, booksSearched: state.booksSearched },
    { scope: "all" },
  );
  if (!saved.ok) {
    await saveRun(runId, "save", state, cost, saved.error);
    return { ok: false, error: saved.error };
  }

  if (!hist.error) {
    const now = new Date().toISOString();
    const rows = state.items.map((it) => ({
      manuscript_id: manuscriptId,
      item_key: it.item_key,
      title: it.finding_title.slice(0, 500),
      excerpt: it.excerpt?.slice(0, 2000) ?? null,
      locator: it.locator,
      why: it.why.slice(0, 2000),
      times_seen: (history.get(it.item_key)?.times_seen ?? 0) + 1,
      last_seen_at: now,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase.from("fact_check_history").upsert(rows.slice(i, i + 500), { onConflict: "manuscript_id,item_key" });
      if (error) console.error("[fact-check] history failed", error.message);
    }
  }

  stage = "done";
  const lines = keptItems.filter((it) => it.target === "line").length;
  const fixed = keptItems.filter((it) => it.target === "fixed").length;
  state.items = [];
  state.checks = [];
  state.fixed = [];
  await saveRun(runId, stage, state, cost);
  return result("Done.", 1, {
    flagged: keptItems.length,
    checked: state.checkedFindings,
    booksSearched: state.booksSearched,
    lines,
    fixed,
    skipped: state.skipped,
    unread: state.unread,
  });
}
