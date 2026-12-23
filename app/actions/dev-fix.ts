"use server";

import { wholeStorySystem } from "@/lib/story-check/whole-book.ts";
import { assertManuscriptAccess } from "@/lib/auth/dal.ts";
import { getManuscriptMeta, getManuscriptReviewContext } from "@/lib/reviews.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { listLineEditorChapterHeadings } from "@/experts/line-editor/live-hard-cap.ts";
import { estimateCallCostUsd, usageFromAnthropicMessage } from "@/lib/editorial-generation/literary-agent-cost.ts";
import { findingKey, type DecisionRecord } from "@/lib/decisions/decisions.ts";
import type { ExpertFinding, ReportPriority } from "@/lib/editor-in-chief/consolidate.ts";
import { passageInDraft, passagesOverlap } from "@/lib/edit-choices/overlap.ts";
import { recordDecision } from "@/app/actions/decisions.ts";
import { queueEditChoice } from "@/app/actions/edit-choices.ts";
import { loadEvidenceWithDraft } from "@/lib/fact-check/run.ts";
import { canonCorpus } from "@/lib/fact-check/fact-check.ts";
import {
  DEV_CHAT_SYSTEM,
  DEV_FIX_SYSTEM,
  MIN_PLANS,
  buildDevChatPrompt,
  buildDevFixPrompt,
  houseStyle,
  parseDevChat,
  parseDevPlans,
  passagesFor,
  withOnMyOwn,
  type DevFinding,
  type DevPlan,
  type DevTurn,
} from "@/lib/dev-fix/dev-fix.ts";

type Fail = { ok: false; error: string };

const EXPERT = "developmental_editor";
const HINT = "Developmental fixes need a database update. Apply supabase/migrations/0057_dev_fix_proposals.sql.";
const friendly = (m: string) => (m.includes("dev_fix_proposals") ? HINT : m);
const model = () => process.env.EIC_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";

export interface DevFix {
  finding_key: string;
  plans: DevPlan[];
  recommended: number;
  thread: DevTurn[];
  status: "accepted" | "rejected" | null;
  /** The plan accepted, kept as it was when accepted. */
  chosen: DevPlan | null;
  decided_at: string | null;
  cost_usd: number | null;
}

interface RawFinding {
  finding_id?: string;
  title?: string;
  observation?: string;
  recommendation?: string;
  manuscript_evidence?: Array<{ excerpt?: string; locator?: string }>;
}

/**
 * Where a note comes from: a Developmental Editor finding, or an item in the
 * Editor-in-Chief's revision plan (which may gather findings from several
 * experts, such as the Literary Agent).
 */
export type FixSource = { kind: "dev"; reviewId: string; index: number } | { kind: "eic"; reportId: string; rank: number };

interface Loaded {
  finding: DevFinding;
  /** Row key for the saved proposals and conversation. */
  key: string;
  /** The row the note came from. */
  sourceId: string;
  /** Who queued edits are filed under. */
  lead: { expertKey: string; findingId: string; findingTitle: string; locator: string | null };
  /** Ledger entries a decision is recorded on, with titles as saved, since the ledger keys by them. */
  targets: Array<{ expertKey: string; findingId: string | null; findingTitle: string; excerpt: string | null }>;
}

async function loadSource(manuscriptId: string, source: FixSource): Promise<Loaded | null> {
  if (source.kind === "dev") {
    const { data } = await getSupabaseAdmin()
      .from("developmental_editor_draft_reviews")
      .select("review_json")
      .eq("id", source.reviewId)
      .eq("manuscript_id", manuscriptId)
      .maybeSingle();
    const f = ((data as { review_json?: { findings?: RawFinding[] } } | null)?.review_json?.findings ?? [])[source.index];
    if (!f?.title) return null;
    const excerpt = f.manuscript_evidence?.[0]?.excerpt?.trim() || null;
    const key = findingKey(EXPERT, f.title, excerpt);
    return {
      finding: {
        title: houseStyle(f.title),
        observation: houseStyle(f.observation ?? ""),
        recommendation: houseStyle(f.recommendation ?? ""),
        excerpt,
        locator: f.manuscript_evidence?.[0]?.locator ?? null,
      },
      key,
      sourceId: source.reviewId,
      lead: { expertKey: EXPERT, findingId: f.finding_id || key, findingTitle: houseStyle(f.title), locator: f.manuscript_evidence?.[0]?.locator ?? null },
      targets: [{ expertKey: EXPERT, findingId: f.finding_id ?? null, findingTitle: f.title, excerpt }],
    };
  }
  const { data } = await getSupabaseAdmin()
    .from("eic_reports")
    .select("findings, report")
    .eq("id", source.reportId)
    .eq("manuscript_id", manuscriptId)
    .maybeSingle();
  const row = data as { findings?: ExpertFinding[]; report?: { priorities?: ReportPriority[] } } | null;
  const p = row?.report?.priorities?.find((x) => x.rank === source.rank);
  if (!p) return null;
  const byRef = new Map((row?.findings ?? []).map((f) => [f.ref, f]));
  const fs = p.refs.map((r) => byRef.get(r)).filter((f): f is ExpertFinding => Boolean(f));
  const lead = fs[0];
  const quoted = fs.find((f) => f.excerpt);
  return {
    finding: {
      title: houseStyle(p.title),
      observation: houseStyle(
        [p.why, ...fs.map((f) => `${f.expert}: ${f.observation}`)].filter(Boolean).join("\n"),
      ),
      recommendation: houseStyle(
        [p.author_action, ...fs.map((f) => f.recommendation).filter(Boolean)].filter(Boolean).join(" "),
      ),
      excerpt: quoted?.excerpt ?? null,
      locator: quoted?.locator ?? null,
    },
    key: `eic:${source.reportId}:${source.rank}`,
    sourceId: source.reportId,
    lead: {
      expertKey: lead?.expert_key ?? "editor_in_chief",
      findingId: lead?.ref ?? `eic-${source.rank}`,
      findingTitle: houseStyle(lead?.title ?? p.title),
      locator: lead?.locator ?? null,
    },
    targets: fs.map((f) => ({ expertKey: f.expert_key, findingId: f.ref, findingTitle: f.title, excerpt: f.excerpt })),
  };
}

function toFix(r: Record<string, unknown>): DevFix {
  return {
    finding_key: r.finding_key as string,
    plans: (r.plans as DevPlan[]) ?? [],
    recommended: (r.recommended as number) ?? 0,
    thread: (r.thread as DevTurn[]) ?? [],
    status: (r.status as DevFix["status"]) ?? null,
    chosen: (r.chosen as DevPlan | null) ?? null,
    decided_at: (r.decided_at as string | null) ?? null,
    cost_usd: r.cost_usd == null ? null : Number(r.cost_usd),
  };
}

/** Every saved fix for this book's developmental notes, by finding key. */
export async function listDevFixes(manuscriptId: string): Promise<{ ok: true; fixes: Record<string, DevFix> } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const { data, error } = await getSupabaseAdmin().from("dev_fix_proposals").select("*").eq("manuscript_id", manuscriptId);
  if (error) return { ok: false, error: friendly(error.message) };
  const fixes: Record<string, DevFix> = {};
  for (const r of (data ?? []) as Array<Record<string, unknown>>) fixes[r.finding_key as string] = toFix(r);
  return { ok: true, fixes };
}

async function context(manuscriptId: string, finding: DevFinding) {
  const meta = await getManuscriptMeta(manuscriptId);
  const title = (meta?.title ?? "").replace(/_/g, " ");
  const draft = (await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "";
  const { books, entries } = await loadEvidenceWithDraft(manuscriptId, title, draft);
  const chapters = listLineEditorChapterHeadings(draft).map((h) => ({ title: h.title, start: h.start, end: h.end }));
  return { title, draft, corpus: canonCorpus(books, entries), passages: passagesFor(finding, draft, chapters) };
}

async function save(manuscriptId: string, sourceId: string, key: string, title: string, patch: Record<string, unknown>) {
  return getSupabaseAdmin()
    .from("dev_fix_proposals")
    .upsert(
      { manuscript_id: manuscriptId, review_id: sourceId, finding_key: key, finding_title: title, ...patch, updated_at: new Date().toISOString() },
      { onConflict: "manuscript_id,finding_key" },
    )
    .select("*")
    .single();
}

/**
 * Turn one developmental note into at least two concrete plans, one
 * recommended, plus "Revise it on my own".
 */
export async function proposeDevFixes(manuscriptId: string, source: FixSource): Promise<({ ok: true } & DevFix) | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const loaded = await loadSource(manuscriptId, source);
  if (!loaded) return { ok: false, error: "This note is no longer on file. Run the report again." };
  const ctx = await context(manuscriptId, loaded.finding);
  if (!ctx.draft.trim()) return { ok: false, error: "There is no current draft to revise." };

  let cost: number | null = null;
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  const ask = async (avoid: DevPlan[]) => {
    try {
      const res = await client.messages
        .stream({
          model: model(),
          max_tokens: 10_000,
          system: wholeStorySystem(ctx.draft, DEV_FIX_SYSTEM),
          messages: [{ role: "user", content: buildDevFixPrompt({ title: ctx.title, finding: loaded.finding, passages: ctx.passages, avoid }) }],
        })
        .finalMessage();
      const c = estimateCallCostUsd(res.model || model(), usageFromAnthropicMessage(res.usage));
      if (c != null) cost = (cost ?? 0) + c;
      return parseDevPlans(res.content.map((x) => (x.type === "text" ? x.text : "")).join(""), ctx.draft, ctx.corpus);
    } catch (e) {
      console.error("[dev-fix] propose failed", e instanceof Error ? e.message : e);
      return { plans: [], recommended: 0 };
    }
  };
  const first = await ask([]);
  let plans = first.plans;
  // Every note gets at least two concrete plans; ask once more if short.
  if (plans.length < MIN_PLANS) plans = [...plans, ...(await ask(plans)).plans];
  if (!plans.length) {
    return { ok: false, error: "The editor could not tie a revision to exact words in your draft. Talk it through with the editor, or try again." };
  }
  const proposals = withOnMyOwn(plans, first.plans.length ? first.recommended : 0);
  const { data, error } = await save(manuscriptId, loaded.sourceId, loaded.key, loaded.finding.title, {
    plans: proposals.plans,
    recommended: proposals.recommended,
    cost_usd: cost,
    status: null,
    chosen: null,
    decided_at: null,
  });
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, ...toFix(data as Record<string, unknown>) };
}

/**
 * Accept a plan (every edit is queued as a chosen edit, so it shows in the
 * Word file as tracked changes), choose to revise it on my own, or reject all.
 * `fromTurn` accepts a plan the editor offered in the conversation.
 */
export async function resolveDevFix(input: {
  manuscriptId: string;
  source: FixSource;
  status: "accepted" | "rejected";
  choice?: number | null;
  fromTurn?: number | null;
}): Promise<({ ok: true; message: string; decision: DecisionRecord | null; decisions: DecisionRecord[]; queued: number } & DevFix) | Fail> {
  await assertManuscriptAccess(input.manuscriptId);
  const loaded = await loadSource(input.manuscriptId, input.source);
  if (!loaded) return { ok: false, error: "This note is no longer on file." };
  const existing = await getSupabaseAdmin()
    .from("dev_fix_proposals")
    .select("*")
    .eq("manuscript_id", input.manuscriptId)
    .eq("finding_key", loaded.key)
    .maybeSingle();
  if (existing.error) return { ok: false, error: friendly(existing.error.message) };
  const fix = existing.data ? toFix(existing.data as Record<string, unknown>) : null;
  const plan: DevPlan | null =
    input.status === "rejected"
      ? null
      : input.fromTurn != null
        ? (fix?.thread[input.fromTurn]?.plan ?? null)
        : (fix?.plans[input.choice ?? fix.recommended] ?? null);
  if (input.status === "accepted" && !plan) return { ok: false, error: "That plan is no longer on file." };

  let message: string;
  const decisions: DecisionRecord[] = [];
  let queued = 0;
  // Record the decision on every finding the note stands for; all are returned so the page updates each.
  const decide = async (d: "rejected" | "accepted" | "accepted_modified", note: string, chosenText?: string) => {
    for (const t of loaded.targets) {
      const r = await recordDecision({ manuscriptId: input.manuscriptId, ...t, decision: d, note, chosenText });
      if (r.ok) decisions.push(r.record);
    }
  };

  if (!plan) {
    await decide("rejected", "Rejected every proposed revision.");
    message = "Rejected. The note stays as it is, and the editors will not raise it again.";
  } else if (plan.kind === "on_my_own") {
    await decide("accepted", "The author is revising this by hand.");
    message = "Marked as yours to revise by hand. Nothing was queued.";
  } else {
    const draft = (await getManuscriptReviewContext(input.manuscriptId))?.extractedText ?? "";
    const skipped: string[] = [];
    const done: string[] = [];
    for (const e of plan.edits) {
      // An edit overlapping one already queued from this plan would replace it in the queue.
      if (done.some((d) => passagesOverlap(d, e.before))) {
        skipped.push(e.where ?? "a passage");
        continue;
      }
      if (!passageInDraft(e.before, draft)) {
        skipped.push(e.where ?? "a passage");
        continue;
      }
      const q = await queueEditChoice({
        manuscriptId: input.manuscriptId,
        expertKey: loaded.lead.expertKey,
        findingId: loaded.lead.findingId,
        findingTitle: loaded.lead.findingTitle,
        chapterLabel: e.where ?? loaded.lead.locator,
        before: e.before,
        after: e.after || "[CUT]",
      });
      if (q.ok) {
        queued++;
        done.push(e.before);
      } else skipped.push(e.where ?? "a passage");
    }
    if (!queued) return { ok: false, error: "None of this plan's edits could be queued; the passages have changed. Propose fixes again." };
    await decide("accepted_modified", `Accepted the plan "${plan.title}" (${queued} edit${queued === 1 ? "" : "s"}).`, plan.title);
    message = `Accepted. ${queued} edit${queued === 1 ? " is" : "s are"} in your chosen edits.${
      skipped.length ? ` ${skipped.length} could not be queued because the passage has changed or overlaps another edit (${skipped.join(", ")}).` : ""
    }`;
  }

  const { data, error } = await save(input.manuscriptId, loaded.sourceId, loaded.key, loaded.finding.title, {
    status: input.status,
    chosen: plan,
    decided_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, message, decision: decisions[0] ?? null, decisions, queued, ...toFix(data as Record<string, unknown>) };
}

/** Undo an answer. Edits it queued stay in the chosen edits until removed there. */
export async function reopenDevFix(
  manuscriptId: string,
  source: FixSource,
): Promise<({ ok: true; decision: DecisionRecord | null; decisions: DecisionRecord[] } & DevFix) | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const loaded = await loadSource(manuscriptId, source);
  if (!loaded) return { ok: false, error: "This note is no longer on file." };
  const decisions: DecisionRecord[] = [];
  for (const t of loaded.targets) {
    const d = await recordDecision({ manuscriptId, ...t, decision: "reopened", note: "Reopened from the proposed revisions." });
    if (d.ok) decisions.push(d.record);
  }
  const { data, error } = await save(manuscriptId, loaded.sourceId, loaded.key, loaded.finding.title, { status: null, chosen: null, decided_at: null });
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, decision: decisions[0] ?? null, decisions, ...toFix(data as Record<string, unknown>) };
}

/** Talk the note through with the editor. The conversation is saved with the note. */
export async function talkDevFix(input: {
  manuscriptId: string;
  source: FixSource;
  question: string;
}): Promise<({ ok: true } & DevFix) | Fail> {
  await assertManuscriptAccess(input.manuscriptId);
  const question = input.question.trim().slice(0, 3000);
  if (!question) return { ok: false, error: "Type a question first." };
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const loaded = await loadSource(input.manuscriptId, input.source);
  if (!loaded) return { ok: false, error: "This note is no longer on file." };
  const existing = await getSupabaseAdmin()
    .from("dev_fix_proposals")
    .select("*")
    .eq("manuscript_id", input.manuscriptId)
    .eq("finding_key", loaded.key)
    .maybeSingle();
  if (existing.error) return { ok: false, error: friendly(existing.error.message) };
  const fix = existing.data ? toFix(existing.data as Record<string, unknown>) : null;
  const ctx = await context(input.manuscriptId, loaded.finding);
  let cost = fix?.cost_usd ?? null;
  let turn: DevTurn;
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const res = await new Anthropic().messages
      .stream({
        model: model(),
        max_tokens: 6_000,
        system: wholeStorySystem(ctx.draft, DEV_CHAT_SYSTEM),
        messages: [
          {
            role: "user",
            content: buildDevChatPrompt({
              title: ctx.title,
              finding: loaded.finding,
              passages: ctx.passages,
              plans: fix?.plans ?? [],
              history: fix?.thread ?? [],
              question,
            }),
          },
        ],
      })
      .finalMessage();
    const c = estimateCallCostUsd(res.model || model(), usageFromAnthropicMessage(res.usage));
    if (c != null) cost = (cost ?? 0) + c;
    const parsed = parseDevChat(res.content.map((x) => (x.type === "text" ? x.text : "")).join(""), ctx.draft, ctx.corpus);
    if (!parsed) return { ok: false, error: "The editor's answer could not be read. Try asking another way." };
    turn = {
      role: "editor",
      text: parsed.droppedPlan
        ? `${parsed.answer} (A revision was offered, but its edits did not match the words in your draft, so it was left out. Ask again for one.)`
        : parsed.answer,
      plan: parsed.plan,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The request failed." };
  }
  const thread: DevTurn[] = [...(fix?.thread ?? []), { role: "author", text: question }, turn];
  const { data, error } = await save(input.manuscriptId, loaded.sourceId, loaded.key, loaded.finding.title, {
    thread: thread.slice(-40),
    cost_usd: cost,
  });
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, ...toFix(data as Record<string, unknown>) };
}
