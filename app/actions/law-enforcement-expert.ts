"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";

import { listLineEditorChapterHeadings } from "@/experts/line-editor/live-hard-cap.ts";
import {
  estimateCallCostUsd,
  usageFromAnthropicMessage,
} from "@/lib/editorial-generation/literary-agent-cost.ts";
import {
  buildLawEnforcementUserPrompt,
  LAW_ENFORCEMENT_KEY,
  LE_MAX_TOKENS,
  LE_SYSTEM,
  lawEnforcementSettledFromBible,
  mergeCaseLog,
  parseLawEnforcementResult,
  type CaseLogEntry,
  type LawEnforcementFinding,
} from "@/lib/law-enforcement-expert/law-enforcement-expert.ts";
import { getManuscriptMeta, getManuscriptReviewContext } from "@/lib/reviews.ts";
import { wholeStorySystem } from "@/lib/story-check/whole-book.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { loadCurrentDecisions } from "@/app/actions/decisions.ts";
import { findingKey, SETTLED_AGAINST, settledLinesFromDecisions } from "@/lib/decisions/decisions.ts";
import { allRows } from "@/lib/story-bible/all-rows.ts";

type Fail = { ok: false; error: string; cost_usd?: number | null };

const MIGRATION_HINT = "Database migration required. Apply supabase/migrations/0049_expert_passes.sql.";
const friendly = (m: string) => (m.includes("expert_passes") ? MIGRATION_HINT : m);
const COLS = "id, batch_label, chapter_indices, findings, notes, cost_usd, manuscript_version_id, created_at";

export interface LawEnforcementPass {
  id: string;
  batch_label: string;
  chapter_indices: number[];
  findings: LawEnforcementFinding[];
  notes: { cases?: CaseLogEntry[]; strengths?: string[] };
  cost_usd: number | null;
  manuscript_version_id: string | null;
  created_at: string;
}

function resolveModel(): string {
  return (
    process.env.LAW_ENFORCEMENT_MODEL?.trim() ||
    process.env.ANTHROPIC_MODEL?.trim() ||
    "claude-opus-5-5"
  );
}

function toPass(r: Record<string, unknown>): LawEnforcementPass {
  return {
    ...(r as unknown as LawEnforcementPass),
    notes: (r.notes ?? {}) as LawEnforcementPass["notes"],
    cost_usd: r.cost_usd == null ? null : Number(r.cost_usd),
  };
}

export async function listLawEnforcementChapters(
  manuscriptId: string,
): Promise<{ ok: true; chapters: Array<{ index: number; title: string }> } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const ctx = await getManuscriptReviewContext(manuscriptId);
  if (!ctx?.extractedText?.trim()) return { ok: false, error: "This manuscript has no text yet." };
  return {
    ok: true,
    chapters: listLineEditorChapterHeadings(ctx.extractedText).map((c) => ({ index: c.index, title: c.title })),
  };
}

export async function listLawEnforcementPasses(
  manuscriptId: string,
): Promise<{ ok: true; passes: LawEnforcementPass[] } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const { data, error } = await getSupabaseAdmin()
    .from("expert_passes")
    .select(COLS)
    .eq("manuscript_id", manuscriptId)
    .eq("expert_key", LAW_ENFORCEMENT_KEY)
    .order("created_at", { ascending: true });
  if (error) return { ok: false, error: friendly(error.message) };
  return {
    ok: true,
    // Drafted scenes share the table; they are not readings of the book.
    passes: (data ?? [])
      .map((r) => toPass(r as Record<string, unknown>))
      .filter((p) => (p.notes as { kind?: string }).kind !== "scene"),
  };
}

async function settledDecisions(manuscriptId: string): Promise<string[]> {
  const meta = await getManuscriptMeta(manuscriptId);
  if (!meta) return [];
  const seriesId = (meta as { series_id?: string | null }).series_id ?? null;
  const supabase = getSupabaseAdmin();
  const bible = await supabase
    .from("story_bibles")
    .select("id")
    .eq(seriesId ? "series_id" : "standalone_manuscript_id", seriesId ?? manuscriptId)
    .maybeSingle();
  const bibleId = (bible.data as { id?: string } | null)?.id;
  if (!bibleId) return [];
  const { data, error } = await allRows<{ kind: string; name: string; fields: Record<string, unknown> }>((from, to) =>
    supabase
      .from("story_bible_entries")
      .select("kind, name, fields")
      .eq("bible_id", bibleId)
      .eq("status", "confirmed")
      .in("kind", ["rule", "decision"])
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (error) throw new Error(error.message);
  return lawEnforcementSettledFromBible(data);
}

/** The case log from every batch that covered earlier chapters of this draft. */
function priorCaseLog(passes: LawEnforcementPass[], firstIndex: number, versionId: string | null): CaseLogEntry[] {
  const sameDraft = passes.filter((p) => !versionId || p.manuscript_version_id === versionId);
  const pool = sameDraft.length ? sameDraft : passes;
  let log: CaseLogEntry[] = [];
  for (const p of pool) {
    const last = Math.max(-1, ...p.chapter_indices);
    if (p.chapter_indices.length && last < firstIndex) log = mergeCaseLog(log, p.notes.cases ?? []);
  }
  return log;
}

/**
 * Read one batch of chapters for law enforcement realism, save the findings and the
 * updated case log, and return them. One call per batch keeps each request
 * inside the hosting time limit.
 */
export async function runLawEnforcementBatch(
  manuscriptId: string,
  chapterIndices: number[],
  batchLabel: string,
): Promise<{ ok: true; pass: LawEnforcementPass } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const ctx = await getManuscriptReviewContext(manuscriptId);
  const text = ctx?.extractedText ?? "";
  if (!text.trim()) return { ok: false, error: "This manuscript has no text yet." };

  const headings = listLineEditorChapterHeadings(text);
  const wanted = new Set(chapterIndices);
  const passage = headings.length
    ? headings.filter((h) => wanted.has(h.index)).map((h) => text.slice(h.start, h.end)).join("\n\n")
    : text.slice(0, 120_000);
  if (!passage.trim()) return { ok: false, error: "Those chapters were not found." };

  const prior = await listLawEnforcementPasses(manuscriptId);
  if (!prior.ok) return prior;
  const versionId = ctx?.manuscriptVersionId ?? null;
  const caseLog = priorCaseLog(prior.passes, Math.min(...(chapterIndices.length ? chapterIndices : [0])), versionId);

  const decided = await loadCurrentDecisions(manuscriptId);
  // Without the author's rulings the expert would raise settled points again.
  const settled = await settledDecisions(manuscriptId).catch(() => null);
  if (!settled) return { ok: false, error: "The story bible could not be read, so nothing was checked. Try again in a moment." };
  const user = buildLawEnforcementUserPrompt({
    batchLabel,
    chapterText: passage,
    settledDecisions: [...settled, ...settledLinesFromDecisions(decided.values())],
    caseLog,
  });

  const model = resolveModel();
  let raw = "";
  let costUsd: number | null = null;
  let resolvedModel = model;
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const response = await new Anthropic()
      .messages.stream({
        model,
        max_tokens: LE_MAX_TOKENS,
        system: wholeStorySystem(text, LE_SYSTEM),
        messages: [{ role: "user", content: user }],
      })
      .finalMessage();
    raw = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    resolvedModel = response.model || model;
    costUsd = estimateCallCostUsd(resolvedModel, usageFromAnthropicMessage(response.usage));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The Law Enforcement Expert request failed." };
  }

  const result = parseLawEnforcementResult(raw, passage, `le${Date.now().toString(36)}`);
  const findings = result.findings.filter((f) => {
    const d = decided.get(findingKey(LAW_ENFORCEMENT_KEY, f.title, f.manuscript_evidence[0]?.excerpt));
    return !d || !SETTLED_AGAINST.includes(d.decision);
  });
  const cases = mergeCaseLog(caseLog, result.cases);

  const { data, error } = await getSupabaseAdmin()
    .from("expert_passes")
    .insert({
      expert_key: LAW_ENFORCEMENT_KEY,
      manuscript_id: manuscriptId,
      manuscript_version_id: versionId,
      batch_label: batchLabel,
      chapter_indices: chapterIndices,
      findings,
      notes: { cases, strengths: result.strengths },
      model: resolvedModel,
      cost_usd: costUsd,
    })
    .select(COLS)
    .single();
  if (error) return { ok: false, error: friendly(error.message), cost_usd: costUsd };
  return { ok: true, pass: toPass(data as Record<string, unknown>) };
}

export async function clearLawEnforcementPasses(manuscriptId: string): Promise<{ ok: true } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const { error } = await getSupabaseAdmin()
    .from("expert_passes")
    .delete()
    .eq("manuscript_id", manuscriptId)
    .eq("expert_key", LAW_ENFORCEMENT_KEY);
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true };
}
