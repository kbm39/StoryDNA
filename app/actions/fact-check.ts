"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";
import { getManuscriptMeta, getManuscriptReviewContext } from "@/lib/reviews.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { gatherExpertFindings } from "@/app/actions/eic-report.ts";
import { recordDecision } from "@/app/actions/decisions.ts";
import { queueEditChoice } from "@/app/actions/edit-choices.ts";
import { loadSeriesEvidence, runFactChecks, saveFactChecks } from "@/lib/fact-check/run.ts";
import { openRun, startRun, step, type StepResult } from "@/lib/fact-check/staged.ts";
import { gatherEvidence, type FactVerdict } from "@/lib/fact-check/fact-check.ts";
import {
  FACT_ASK_SYSTEM,
  buildFactAskPrompt,
  canRewrite,
  queuesEdit,
  corpusFor,
  itemKey,
  itemTerms,
  parseFactAsk,
  type AskTurn,
  type Proposal,
  type ProposalAction,
  type ReviewItem,
  type ReviewStatus,
} from "@/lib/fact-check/review.ts";
import type { DecisionRecord } from "@/lib/decisions/decisions.ts";
import { replaceInText } from "@/lib/fact-check/screen.ts";
import { looseKey } from "@/lib/humanizer/humanizer.ts";

type Fail = { ok: false; error: string };

const MIGRATION_HINT = "Database migration required. Apply supabase/migrations/0052_finding_fact_checks.sql.";
const REVIEW_MIGRATION_HINT =
  "The fact check review list needs a database update. Apply supabase/migrations/0054_fact_check_review.sql, then run Check facts again.";
const friendly = (m: string) =>
  m.includes("fact_check_reviews") || /column .*(item_key|proposed_|option_text|expert_label)/.test(m)
    ? REVIEW_MIGRATION_HINT
    : m.includes("finding_fact_checks")
      ? MIGRATION_HINT
      : m;

export interface FactCheckReviewState {
  status: ReviewStatus;
  /** Which proposal the author accepted, when known. */
  chosen_index?: number | null;
  chosen_text: string | null;
  note: string | null;
  decided_at: string;
}

export interface SavedFactCheck {
  item_key: string;
  finding_key: string;
  expert_key: string;
  target: "finding" | "option" | "line" | "fixed";
  option_index: number | null;
  verdict: FactVerdict;
  quote: string | null;
  source: string | null;
  why: string;
  /** How many Check facts runs have flagged this item, this one included. */
  times_seen: number;
  /** "skipped" once on the skip list; "keep" when the author chose to keep checking it. */
  skip_status: "skipped" | "keep" | null;
  /** What the review list shows; null on checks saved before the review list existed. */
  expert_label: string | null;
  finding_id: string | null;
  finding_title: string | null;
  claim: string | null;
  excerpt: string | null;
  locator: string | null;
  option_text: string | null;
  /** At least three choices on runs since three proposals; one on older runs; none before 0054. */
  proposals: Proposal[];
  /** Index into proposals of the recommended one. */
  recommended: number;
  review: FactCheckReviewState | null;
}

export interface SkipListEntry {
  item_key: string;
  title: string | null;
  excerpt: string | null;
  locator: string | null;
  why: string | null;
  times_seen: number;
  skip_decided_at: string | null;
}

export interface FactCheckSummary {
  checkedAt: string | null;
  note: string | null;
  costUsd: number | null;
  stale: boolean;
  /** False until migration 0054 is applied. */
  reviewReady: boolean;
  /** Items the author put on the skip list; later runs leave them out. */
  skipList: SkipListEntry[];
  checks: SavedFactCheck[];
}

const BASE_COLUMNS = "finding_key, expert_key, target, option_index, verdict, quote, source, why, cost_usd, created_at, manuscript_version_id";
const REVIEW_COLUMNS =
  ", item_key, expert_label, finding_id, finding_title, claim, excerpt, locator, option_text, proposed_action, proposed_text, proposed_summary";
const MULTI_COLUMNS = ", proposals, recommended_index";

type Row = {
  finding_key: string;
  expert_key: string;
  target: string;
  option_index: number | null;
  verdict: FactVerdict;
  quote: string | null;
  source: string | null;
  why: string;
  cost_usd: number | null;
  created_at: string;
  manuscript_version_id: string | null;
  item_key?: string | null;
  expert_label?: string | null;
  finding_id?: string | null;
  finding_title?: string | null;
  claim?: string | null;
  excerpt?: string | null;
  locator?: string | null;
  option_text?: string | null;
  proposed_action?: string | null;
  proposed_text?: string | null;
  proposed_summary?: string | null;
  proposals?: Proposal[] | null;
  recommended_index?: number | null;
};

type History = { times_seen: number; skip_status: "skipped" | "keep" | null };

function toSaved(r: Row, reviews: Map<string, FactCheckReviewState>, history: Map<string, History>): SavedFactCheck {
  const target = r.target as SavedFactCheck["target"];
  const key = r.item_key || itemKey({ finding_key: r.finding_key, target, option_index: r.option_index });
  return {
    item_key: key,
    finding_key: r.finding_key,
    expert_key: r.expert_key,
    target,
    option_index: r.option_index,
    verdict: r.verdict,
    quote: r.quote,
    source: r.source,
    why: r.why,
    times_seen: history.get(r.item_key || itemKey({ finding_key: r.finding_key, target, option_index: r.option_index }))?.times_seen ?? 1,
    skip_status: history.get(r.item_key || itemKey({ finding_key: r.finding_key, target, option_index: r.option_index }))?.skip_status ?? null,
    expert_label: r.expert_label ?? null,
    finding_id: r.finding_id ?? null,
    finding_title: r.finding_title ?? null,
    claim: r.claim ?? null,
    excerpt: r.excerpt ?? null,
    locator: r.locator ?? null,
    option_text: r.option_text ?? null,
    ...savedProposals(r),
    review: reviews.get(key) ?? null,
  };
}

function savedProposals(r: Row): { proposals: Proposal[]; recommended: number } {
  const many = Array.isArray(r.proposals) ? r.proposals.filter((p) => p && typeof p.summary === "string" && p.action) : [];
  if (many.length) {
    const rec = r.recommended_index ?? 0;
    return { proposals: many, recommended: rec >= 0 && rec < many.length ? rec : 0 };
  }
  if (r.proposed_action && r.proposed_summary) {
    return {
      proposals: [{ action: r.proposed_action as ProposalAction, text: r.proposed_text ?? null, summary: r.proposed_summary }],
      recommended: 0,
    };
  }
  return { proposals: [], recommended: 0 };
}

async function loadReviews(manuscriptId: string): Promise<{ ok: true; reviews: Map<string, FactCheckReviewState> } | Fail> {
  const { data, error } = await getSupabaseAdmin()
    .from("fact_check_reviews")
    .select("*")
    .eq("manuscript_id", manuscriptId);
  if (error) return { ok: false, error: friendly(error.message) };
  const reviews = new Map<string, FactCheckReviewState>();
  for (const r of (data ?? []) as Array<FactCheckReviewState & { item_key: string }>) {
    reviews.set(r.item_key, {
      status: r.status,
      chosen_index: r.chosen_index ?? null,
      chosen_text: r.chosen_text,
      note: r.note,
      decided_at: r.decided_at,
    });
  }
  return { ok: true, reviews };
}

/** This book's latest fact check, with the author's answers, for the expert pages and the review list. */
export async function listFactChecks(manuscriptId: string): Promise<({ ok: true } & FactCheckSummary) | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const supabase = getSupabaseAdmin();
  let reviewReady = true;
  const fetchRows = async (columns: string) => {
    const r = await supabase.from("finding_fact_checks").select(columns).eq("manuscript_id", manuscriptId);
    return { data: r.data as unknown, error: r.error };
  };
  let res = await fetchRows(BASE_COLUMNS + REVIEW_COLUMNS + MULTI_COLUMNS);
  if (res.error && /proposals|recommended_index/.test(res.error.message)) res = await fetchRows(BASE_COLUMNS + REVIEW_COLUMNS);
  if (res.error && friendly(res.error.message) === REVIEW_MIGRATION_HINT) {
    reviewReady = false;
    res = await fetchRows(BASE_COLUMNS);
  }
  if (res.error) return { ok: false, error: friendly(res.error.message) };
  const rows = (res.data ?? []) as Row[];
  let reviews = new Map<string, FactCheckReviewState>();
  if (reviewReady) {
    const loaded = await loadReviews(manuscriptId);
    if (loaded.ok) reviews = loaded.reviews;
    else reviewReady = false;
  }
  const history = new Map<string, History>();
  const skipList: SkipListEntry[] = [];
  const hist = await supabase
    .from("fact_check_history")
    .select("item_key, title, excerpt, locator, why, times_seen, skip_status, skip_decided_at")
    .eq("manuscript_id", manuscriptId);
  for (const h of (hist.error ? [] : (hist.data ?? [])) as Array<SkipListEntry & History>) {
    history.set(h.item_key, { times_seen: h.times_seen, skip_status: h.skip_status });
    if (h.skip_status === "skipped") skipList.push(h);
  }
  const marker = rows.find((r) => r.target === "run") ?? null;
  const cur = await supabase.from("manuscripts").select("current_version_id").eq("id", manuscriptId).maybeSingle();
  const currentVersion = (cur.data as { current_version_id?: string | null } | null)?.current_version_id ?? null;
  const cost = rows.reduce<number | null>((n, r) => (r.cost_usd != null ? (n ?? 0) + Number(r.cost_usd) : n), null);
  return {
    ok: true,
    checkedAt: marker?.created_at ?? null,
    note: marker?.why ?? null,
    costUsd: cost,
    stale: Boolean(marker && currentVersion && marker.manuscript_version_id && marker.manuscript_version_id !== currentVersion),
    reviewReady,
    skipList,
    checks: rows.filter((r) => r.target !== "run").map((r) => toSaved(r, reviews, history)),
  };
}

/** Check every saved finding for this book against the books and the story bible. */
export async function runBookFactCheck(
  manuscriptId: string,
): Promise<({ ok: true; flagged: number; checked: number; booksSearched: number } & FactCheckSummary) | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const gathered = await gatherExpertFindings(manuscriptId);
  if (!gathered) return { ok: false, error: "Manuscript not found." };
  if (gathered.findings.length === 0) return { ok: false, error: "No expert has saved findings for this book yet." };
  const draftText = (await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "";
  const model = process.env.EIC_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";
  const run = await runFactChecks({ manuscriptId, title: gathered.title, findings: gathered.findings, draftText, model });
  const saved = await saveFactChecks(manuscriptId, gathered.currentVersionId, run);
  if (!saved.ok) return { ok: false, error: friendly(saved.error) };
  const listed = await listFactChecks(manuscriptId);
  if (!listed.ok) return listed;
  const flagged = new Set(run.checks.map((c) => c.finding_key)).size;
  return { ...listed, ok: true, flagged, checked: run.checkedFindings, booksSearched: run.booksSearched };
}

const modelName = () => process.env.EIC_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";
const STAGED_HINT = "Reading every line needs a database update. Apply supabase/migrations/0056_fact_check_every_line.sql.";

/**
 * Start a full Check facts run: every expert finding, every passage already
 * revised, and every line of the book. The page then calls
 * stepBookFactCheck until it reports done.
 */
export async function startBookFactCheck(manuscriptId: string): Promise<{ ok: true; runId: string } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const meta = await getManuscriptMeta(manuscriptId);
  if (!meta) return { ok: false, error: "Manuscript not found." };
  const res = await startRun({
    manuscriptId,
    versionId: meta.current_version_id ?? null,
    title: meta.title.replace(/_/g, " "),
    model: modelName(),
  });
  if (!res.ok) return { ok: false, error: res.error.includes("fact_check_runs") ? STAGED_HINT : res.error };
  return res;
}

/** An unfinished run from the last two hours, so the page can offer to resume it. */
export async function findOpenFactCheck(manuscriptId: string): Promise<{ ok: true; run: { runId: string; stage: string } | null }> {
  await assertManuscriptAccess(manuscriptId);
  return { ok: true, run: await openRun(manuscriptId).catch(() => null) };
}

/** Do the next piece of a run. When it is done, the result carries the saved list. */
export async function stepBookFactCheck(
  manuscriptId: string,
  runId: string,
): Promise<({ ok: true } & StepResult & { list?: FactCheckSummary }) | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const owner = await getSupabaseAdmin().from("fact_check_runs").select("manuscript_id").eq("id", runId).maybeSingle();
  if ((owner.data as { manuscript_id?: string } | null)?.manuscript_id !== manuscriptId) {
    return { ok: false, error: "This fact check run belongs to another book." };
  }
  const res = await step(runId, async () => {
    const g = await gatherExpertFindings(manuscriptId);
    return g ? { findings: g.findings, changed: g.changed } : null;
  });
  if (!res.ok || !res.done) return res;
  const listed = await listFactChecks(manuscriptId);
  if (!listed.ok) return listed;
  const { ok: _ok, ...list } = listed;
  void _ok;
  return { ...res, list };
}

/**
 * Put an item on the skip list ("skipped"), keep checking it ("keep"), or
 * take it off the list (null). Skipped items are left out of later runs.
 */
export async function setFactCheckSkip(
  manuscriptId: string,
  key: string,
  status: "skipped" | "keep" | null,
): Promise<{ ok: true } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const { error } = await getSupabaseAdmin()
    .from("fact_check_history")
    .update({ skip_status: status, skip_decided_at: status ? new Date().toISOString() : null })
    .eq("manuscript_id", manuscriptId)
    .eq("item_key", key);
  return error ? { ok: false, error: error.message.includes("fact_check_history") ? STAGED_HINT : error.message } : { ok: true };
}

async function loadItem(manuscriptId: string, key: string): Promise<{ ok: true; item: SavedFactCheck } | Fail> {
  const listed = await listFactChecks(manuscriptId);
  if (!listed.ok) return listed;
  if (!listed.reviewReady) return { ok: false, error: REVIEW_MIGRATION_HINT };
  const item = listed.checks.find((c) => c.item_key === key);
  if (!item) return { ok: false, error: "This fact check is no longer on file. Run Check facts again." };
  return { ok: true, item };
}

/**
 * The author's answer to one flagged fact. Accepting carries out the proposal:
 * new wording is queued as a chosen edit, and a finding the books settle is
 * set aside in the decisions ledger. Rejecting keeps the expert's finding and
 * options exactly as they were. Either way the answer is kept across runs.
 */
export async function resolveFactCheck(input: {
  manuscriptId: string;
  itemKey: string;
  status: ReviewStatus;
  /** Which proposal to accept; the recommended one when left out. */
  choice?: number | null;
  /** Wording to use instead of any proposal, such as a revision from the questions. */
  text?: string | null;
  note?: string | null;
}): Promise<{ ok: true; review: FactCheckReviewState; decision: DecisionRecord | null; queued: boolean; message: string } | Fail> {
  await assertManuscriptAccess(input.manuscriptId);
  if (input.status !== "accepted" && input.status !== "rejected") return { ok: false, error: "Unknown answer." };
  const loaded = await loadItem(input.manuscriptId, input.itemKey);
  if (!loaded.ok) return loaded;
  const it = loaded.item;
  const own = input.text?.trim() || null;
  const index = own ? null : (input.choice ?? it.recommended);
  const picked = index != null ? (it.proposals[index] ?? null) : null;
  if (input.status === "accepted" && !own && !picked) {
    return { ok: false, error: "That proposal is no longer on file. Run Check facts again." };
  }
  const action: ProposalAction | null = own ? "use_text" : (picked?.action ?? null);
  let decision: DecisionRecord | null = null;
  let queued = false;
  let chosen: string | null = null;
  let message = "Rejected. The expert's finding and options stay as they were.";

  if (input.status === "accepted") {
    if (!action) return { ok: false, error: "This check has no proposed fix yet. Run Check facts again to get one." };
    if (queuesEdit(action)) {
      const text = own ?? picked?.text ?? "";
      if (!text.trim()) return { ok: false, error: "The proposed fix has no wording to use." };
      if (!it.excerpt?.trim()) return { ok: false, error: "This finding did not quote the manuscript, so the fix cannot become an edit. Apply it by hand." };
      // A span edit replaces only its own words; whole-passage wording needs a passage short enough to have been seen whole.
      const span = own ? null : (picked?.target ?? null);
      if (!span && !canRewrite(it)) return { ok: false, error: "The quoted passage is too long to replace safely in one edit. Apply the fix by hand." };
      // The edit must land on the flagged passage. A span used alone only when it appears once in the draft;
      // otherwise the edit carries the whole passage with the span swapped, so it cannot hit an earlier copy.
      let before = it.excerpt;
      let after = text;
      if (span) {
        const draft = (await getManuscriptReviewContext(input.manuscriptId))?.extractedText ?? "";
        // Loose matching, as the edit queue and Word export use: quotes, ellipses, spacing and case count as equal.
        const d = looseKey(draft).toLowerCase();
        const sp = looseKey(span).toLowerCase();
        const first = d.indexOf(sp);
        const unique = first >= 0 && d.indexOf(sp, first + 1) < 0;
        if (unique) before = span;
        else {
          const swapped = replaceInText(it.excerpt, span, text);
          if (swapped == null) return { ok: false, error: "The words this edit replaces are no longer in the passage. Run Check facts again." };
          after = swapped;
        }
      }
      const q = await queueEditChoice({
        manuscriptId: input.manuscriptId,
        expertKey: it.expert_key,
        findingId: it.finding_id || it.finding_key,
        findingTitle: it.finding_title,
        chapterLabel: it.locator,
        before,
        after,
      });
      if (!q.ok) return q;
      queued = true;
      chosen = text;
      const d = await recordDecision({
        manuscriptId: input.manuscriptId,
        expertKey: it.expert_key,
        findingId: it.finding_id,
        findingTitle: it.finding_title,
        excerpt: it.excerpt,
        decision: "accepted_modified",
        chosenText: text,
        note:
          action === "use_option"
            ? `The fact check review chose the expert's option ${String.fromCharCode(65 + (picked?.option_index ?? 0))}.`
            : "Corrected by the fact check review.",
      });
      if (d.ok) decision = d.record;
      message =
        action === "use_option"
          ? `Accepted. The expert's option ${String.fromCharCode(65 + (picked?.option_index ?? 0))} is in your chosen edits.`
          : "Accepted. The corrected wording is in your chosen edits.";
    } else if (action === "set_aside") {
      const d = await recordDecision({
        manuscriptId: input.manuscriptId,
        expertKey: it.expert_key,
        findingId: it.finding_id,
        findingTitle: it.finding_title,
        excerpt: it.excerpt,
        decision: "rejected",
        note: `Set aside by the fact check: ${it.why}`.slice(0, 2000),
      });
      if (!d.ok) return d;
      decision = d.record;
      message = "Accepted. The finding is set aside, and the experts will be told not to raise it again.";
    } else if (action === "avoid_option") {
      message = `Accepted. Option ${String.fromCharCode(65 + (it.option_index ?? 0))} is marked as wrong on the facts. Pick another option on the finding, or leave the passage.`;
    } else if (action === "keep_as_written") {
      // Keeping a line the check questioned settles the point, so it goes in the
      // ledger and no expert is told to change it. This is how a book that
      // arrives with no ledger builds one.
      if (it.target === "line" || it.target === "fixed") {
        const d = await recordDecision({
          manuscriptId: input.manuscriptId,
          expertKey: it.expert_key,
          findingId: it.finding_id,
          findingTitle: it.finding_title,
          excerpt: it.excerpt,
          decision: "rejected",
          note: `The author's line stands: ${it.why}`.slice(0, 2000),
        });
        if (!d.ok) return d;
        decision = d.record;
      }
      message = "Accepted. The passage stays exactly as you wrote it.";
    } else if (action === "revise_by_hand") {
      message = "Accepted. Marked for you to revise by hand; nothing was queued.";
    } else {
      message = "Accepted. The finding stays open on its expert's page for you to decide.";
    }
  }

  const review: FactCheckReviewState = {
    status: input.status,
    chosen_index: input.status === "accepted" ? index : null,
    chosen_text: chosen,
    note: input.note?.trim().slice(0, 2000) || null,
    decided_at: new Date().toISOString(),
  };
  const row: Record<string, unknown> = {
    manuscript_id: input.manuscriptId,
    item_key: it.item_key,
    status: review.status,
    proposed_action: input.status === "accepted" ? action : null,
    chosen_index: review.chosen_index,
    chosen_text: review.chosen_text,
    note: review.note,
    decided_at: review.decided_at,
  };
  const upsert = (r: Record<string, unknown>) =>
    getSupabaseAdmin().from("fact_check_reviews").upsert(r, { onConflict: "manuscript_id,item_key" });
  let { error } = await upsert(row);
  if (error && /chosen_index/.test(error.message)) {
    // Before migration 0055.
    delete row.chosen_index;
    ({ error } = await upsert(row));
  }
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, review, decision, queued, message };
}

/**
 * Put a reviewed fact back on the list. If accepting it had set the finding
 * aside or recorded new wording in the decisions ledger, the finding is
 * reopened there too, so the experts may raise it again. An edit it queued
 * stays in the chosen edits until removed there.
 */
export async function reopenFactCheck(
  manuscriptId: string,
  key: string,
): Promise<{ ok: true; decision: DecisionRecord | null } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const supabase = getSupabaseAdmin();
  const prior = await supabase
    .from("fact_check_reviews")
    .select("status, proposed_action")
    .eq("manuscript_id", manuscriptId)
    .eq("item_key", key)
    .maybeSingle();
  if (prior.error) return { ok: false, error: friendly(prior.error.message) };
  const was = prior.data as { status: ReviewStatus; proposed_action: ProposalAction | null } | null;

  let decision: DecisionRecord | null = null;
  if (was?.status === "accepted" && was.proposed_action && (was.proposed_action === "set_aside" || (was.proposed_action === "keep_as_written" && /^(line|fixed):/.test(key)) || queuesEdit(was.proposed_action))) {
    const loaded = await loadItem(manuscriptId, key);
    if (loaded.ok) {
      const it = loaded.item;
      const d = await recordDecision({
        manuscriptId,
        expertKey: it.expert_key,
        findingId: it.finding_id,
        findingTitle: it.finding_title,
        excerpt: it.excerpt,
        decision: "reopened",
        note: "Reopened from the fact check review.",
      });
      if (!d.ok) return d;
      decision = d.record;
    }
  }

  const { error } = await supabase.from("fact_check_reviews").delete().eq("manuscript_id", manuscriptId).eq("item_key", key);
  return error ? { ok: false, error: friendly(error.message) } : { ok: true, decision };
}

/**
 * A question about one flagged fact. The answer comes from the books and the
 * story bible only; a quote counts only if it is found word for word there.
 * Nothing is saved until the author accepts a fix.
 */
export async function askAboutFactCheck(input: {
  manuscriptId: string;
  itemKey: string;
  history: AskTurn[];
  question: string;
}): Promise<({ ok: true } & AskTurn & { unproven: number }) | Fail> {
  await assertManuscriptAccess(input.manuscriptId);
  const question = input.question.trim().slice(0, 2000);
  if (!question) return { ok: false, error: "Type a question first." };
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const loaded = await loadItem(input.manuscriptId, input.itemKey);
  if (!loaded.ok) return loaded;
  const s = loaded.item;
  const item: ReviewItem = {
    item_key: s.item_key,
    finding_key: s.finding_key,
    expert_key: s.expert_key,
    expert: s.expert_label ?? s.expert_key,
    finding_id: s.finding_id,
    finding_title: s.finding_title ?? "",
    claim: s.claim ?? "",
    excerpt: s.excerpt,
    locator: s.locator,
    target: s.target,
    option_index: s.option_index,
    option_text: s.option_text,
    alternatives: [],
    verdict: s.verdict,
    quote: s.quote,
    source: s.source,
    why: s.why,
    proposals: s.proposals,
    recommended: s.recommended,
  };

  const meta = await getManuscriptMeta(input.manuscriptId);
  const { books, entries } = await loadSeriesEvidence(input.manuscriptId);
  // The current draft is the one being checked.
  const draft = (await getManuscriptReviewContext(input.manuscriptId))?.extractedText ?? "";
  const title = (meta?.title ?? "").replace(/_/g, " ");
  const current = books.find((b) => b.title === title);
  if (current && draft.trim()) current.text = draft;
  const evidence = gatherEvidence(books, entries, itemTerms(item, question), 40_000);
  const model = process.env.EIC_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";

  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const res = await new Anthropic().messages.create({
      model,
      max_tokens: 2000,
      system: FACT_ASK_SYSTEM,
      messages: [
        {
          role: "user",
          content: buildFactAskPrompt({ title, item, evidence, history: input.history.slice(-8), question }),
        },
      ],
    });
    const raw = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const parsed = parseFactAsk(raw, evidence, item, corpusFor(books, entries));
    if (!parsed) return { ok: false, error: "The answer could not be read. Try asking another way." };
    const notes: string[] = [];
    if (parsed.unproven) {
      notes.push(
        `${parsed.unproven === 1 ? "One quote" : `${parsed.unproven} quotes`} could not be found word for word in your books and ${parsed.unproven === 1 ? "was" : "were"} left out.`,
      );
    }
    if (parsed.droppedRevision) notes.push("A new wording was offered but named something your books never mention, so it was left out.");
    return {
      ok: true,
      role: "checker",
      text: notes.length ? `${parsed.answer} (${notes.join(" ")})` : parsed.answer,
      quotes: parsed.quotes,
      revised: parsed.revised,
      unproven: parsed.unproven,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The request failed." };
  }
}
