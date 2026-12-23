"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getManuscriptMeta, getManuscriptReviewContext } from "@/lib/reviews.ts";
import { recordDecision, loadCurrentDecisions } from "@/app/actions/decisions.ts";
import { queueEditChoice } from "@/app/actions/edit-choices.ts";
import { settledLinesFromDecisions } from "@/lib/decisions/decisions.ts";
import { relevantDecisionLines, type EicReport, type ExpertFinding } from "@/lib/editor-in-chief/consolidate.ts";
import {
  WALK_ASK_SYSTEM,
  WALK_SYSTEM,
  buildWalkUserPrompt,
  evidenceForPriority,
  paragraphs,
  parseWalkAnswer,
  parseWalkCard,
  type WalkCard,
  type WalkOption,
} from "@/lib/editor-in-chief/walkthrough.ts";
import { estimateCallCostUsd, usageFromAnthropicMessage } from "@/lib/editorial-generation/literary-agent-cost.ts";
import { allRows } from "@/lib/story-bible/all-rows.ts";

type Fail = { ok: false; error: string };

function walkModel(): string {
  return process.env.EIC_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";
}

interface Loaded {
  title: string;
  report: EicReport;
  findings: ExpertFinding[];
  draft: string;
  paras: string[];
  bibleId: string | null;
}

async function load(manuscriptId: string, reportId: string): Promise<Loaded | Fail> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("eic_reports")
    .select("report, findings")
    .eq("id", reportId)
    .eq("manuscript_id", manuscriptId)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "Report not found." };
  const meta = await getManuscriptMeta(manuscriptId);
  if (!meta) return { ok: false, error: "Manuscript not found." };
  const draft = (await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "";
  if (!draft.trim()) return { ok: false, error: "The current draft's text is not available yet." };
  const bible = await supabase
    .from("story_bibles")
    .select("id")
    .eq(meta.series_id ? "series_id" : "standalone_manuscript_id", meta.series_id ?? manuscriptId)
    .maybeSingle();
  const row = data as { report: EicReport; findings: ExpertFinding[] };
  return {
    title: meta.title.replace(/_/g, " "),
    report: row.report,
    findings: row.findings ?? [],
    draft,
    paras: paragraphs(draft),
    bibleId: (bible.data as { id?: string } | null)?.id ?? null,
  };
}

async function decisionLines(manuscriptId: string, bibleId: string | null, findings: ExpertFinding[]): Promise<string[]> {
  const decided = await loadCurrentDecisions(manuscriptId);
  const lines = settledLinesFromDecisions(decided.values(), 20);
  if (bibleId) {
    const { data, error } = await allRows<{ name: string; fields: Record<string, unknown> }>((from, to) =>
      getSupabaseAdmin()
        .from("story_bible_entries")
        .select("name, fields")
        .eq("bible_id", bibleId)
        .eq("kind", "decision")
        .eq("status", "confirmed")
        .order("id", { ascending: true })
        .range(from, to),
    );
    if (error) throw new Error(error.message);
    lines.push(...relevantDecisionLines(data, findings, 20));
  }
  return lines;
}

function itemFindings(l: Loaded, rank: number): { findings: ExpertFinding[]; priority: EicReport["priorities"][number] } | null {
  const priority = l.report.priorities.find((p) => p.rank === rank);
  if (!priority) return null;
  const byRef = new Map(l.findings.map((f) => [f.ref, f]));
  const findings = priority.refs.map((r) => byRef.get(r)).filter((f): f is ExpertFinding => !!f);
  return findings.length ? { findings, priority } : null;
}

/** Write the card for one item of the plan: verdict, problem, plan, options. */
export async function walkthroughCard(
  manuscriptId: string,
  reportId: string,
  rank: number,
): Promise<{ ok: true; card: WalkCard; total: number; cost_usd: number | null } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const l = await load(manuscriptId, reportId);
  if ("ok" in l) return l;
  const item = itemFindings(l, rank);
  if (!item) return { ok: false, error: "That item is not in this plan." };
  const model = walkModel();
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const res = await new Anthropic().messages
      .stream({
        model,
        max_tokens: 6_000,
        system: WALK_SYSTEM,
        messages: [
          {
            role: "user",
            content: buildWalkUserPrompt({
              title: l.title,
              priority: item.priority,
              findings: item.findings,
              setAsideReasons: l.report.set_aside.filter((a) => item.priority.refs.includes(a.ref)).map((a) => a.reason),
              evidence: evidenceForPriority(l.paras, item.findings),
              decisions: await decisionLines(manuscriptId, l.bibleId, item.findings),
            }),
          },
        ],
      })
      .finalMessage();
    const raw = res.content.map((x) => (x.type === "text" ? x.text : "")).join("");
    const card = parseWalkCard(raw, { priority: item.priority, draft: l.draft, paras: l.paras });
    if (!card) return { ok: false, error: "The editor did not return a usable card. Try again." };
    return {
      ok: true,
      card,
      total: l.report.priorities.length,
      cost_usd: estimateCallCostUsd(res.model || model, usageFromAnthropicMessage(res.usage)),
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The request failed." };
  }
}

/** Ask the editor a question about the current card. May return a new wording option. */
export async function askAboutWalkthroughCard(
  manuscriptId: string,
  reportId: string,
  card: WalkCard,
  question: string,
): Promise<{ ok: true; reply: string; option: WalkOption | null } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const q = question.trim();
  if (!q) return { ok: false, error: "Type a question first." };
  const l = await load(manuscriptId, reportId);
  if ("ok" in l) return l;
  const item = itemFindings(l, card.rank);
  if (!item) return { ok: false, error: "That item is not in this plan." };
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const res = await new Anthropic().messages.create({
      model: walkModel(),
      max_tokens: 2_000,
      system: WALK_ASK_SYSTEM,
      messages: [
        {
          role: "user",
          content: `${buildWalkUserPrompt({
            title: l.title,
            priority: item.priority,
            findings: item.findings,
            setAsideReasons: [],
            evidence: evidenceForPriority(l.paras, item.findings),
            decisions: [],
          })}\n\nTHE CARD YOU WROTE:\n${JSON.stringify({ verdict: card.verdict, problem: card.problem, plan: card.plan, options: card.options.map((o) => ({ label: o.label, before: o.before, after: o.after })) })}\n\nTHE AUTHOR ASKS: ${q.slice(0, 2000)}`,
        },
      ],
    });
    const raw = res.content.map((x) => (x.type === "text" ? x.text : "")).join("");
    return { ok: true, ...parseWalkAnswer(raw, l.draft) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The request failed." };
  }
}

/**
 * The author's choice on a card. An edit is queued for the next version (it is
 * applied when the author saves the pass); every finding in the item gets the
 * decision, which also writes the ledger. "Leave as is" records a rejection.
 */
export async function decideWalkthroughCard(input: {
  manuscriptId: string;
  reportId: string;
  card: WalkCard;
  option: WalkOption | null;
  ownWording: boolean;
  note: string;
}): Promise<{ ok: true; queued: boolean } | Fail> {
  await assertManuscriptAccess(input.manuscriptId);
  const l = await load(input.manuscriptId, input.reportId);
  if ("ok" in l) return l;
  const item = itemFindings(l, input.card.rank);
  if (!item) return { ok: false, error: "That item is not in this plan." };
  const opt = input.option && input.option.before ? input.option : null;
  const lead = item.findings[0]!;
  let queued = false;
  if (opt) {
    const q = await queueEditChoice({
      manuscriptId: input.manuscriptId,
      expertKey: lead.expert_key,
      findingId: lead.ref,
      findingTitle: lead.title,
      chapterLabel: lead.locator,
      before: opt.before,
      after: opt.after === "" ? "[CUT]" : opt.after,
    });
    if (!q.ok) return q;
    queued = true;
  }
  const decision = !opt ? "rejected" : input.ownWording || opt.id === "Q" ? "accepted_modified" : "accepted";
  const note = [input.note.trim(), !opt ? input.card.verdict.why : ""].filter(Boolean).join(" ").slice(0, 2000) || null;
  for (const f of item.findings) {
    const r = await recordDecision({
      manuscriptId: input.manuscriptId,
      expertKey: f.expert_key,
      findingId: f.ref,
      findingTitle: f.title,
      excerpt: f.excerpt,
      decision,
      chosenText: opt ? opt.after || "[cut]" : null,
      note,
    });
    if (!r.ok) return r;
  }
  return { ok: true, queued };
}
