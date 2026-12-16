"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";

import { listLineEditorChapterHeadings } from "@/experts/line-editor/live-hard-cap.ts";
import {
  estimateCallCostUsd,
  usageFromAnthropicMessage,
} from "@/lib/editorial-generation/literary-agent-cost.ts";
import {
  AUTHOR_INTENTS,
  buildTeamPlanUserPrompt,
  parseTeamPlan,
  sampleManuscript,
  TEAM_PLAN_SYSTEM,
  type AuthorIntentKey,
  type PriorRun,
  type TeamPlan,
} from "@/lib/editor-in-chief/team-plan.ts";
import { describeScope, normalizeScope, scopeSample } from "@/lib/editor-in-chief/chapter-scope.ts";
import { getManuscriptMeta, getManuscriptReviewContext } from "@/lib/reviews.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";

type Fail = { ok: false; error: string };

const MIGRATION_HINT = "Database migration required. Apply supabase/migrations/0046_eic_team_plans.sql.";
const friendly = (m: string) => (m.includes("eic_team_plans") ? MIGRATION_HINT : m);

export interface SavedTeamPlan {
  id: string;
  intent_key: string;
  author_note: string | null;
  plan: TeamPlan;
  manuscript_version_id: string | null;
  created_at: string;
}

function resolveModel(): string {
  return process.env.EIC_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";
}

/** Which experts already have saved work on this book, and on which draft. */
async function loadPriorRuns(manuscriptId: string, currentVersionId: string | null): Promise<PriorRun[]> {
  const supabase = getSupabaseAdmin();
  const sources: Array<{ key: string; table: string; versioned: boolean; expertKey?: string }> = [
    { key: "literary_agent", table: "reviews", versioned: true },
    { key: "developmental_editor", table: "developmental_editor_draft_reviews", versioned: true },
    { key: "line_editor", table: "line_editor_draft_reviews", versioned: true },
    { key: "military_expert", table: "military_expert_draft_reviews", versioned: true },
    { key: "librarian", table: "librarian_draft_reviews", versioned: true },
    { key: "humanizer", table: "humanizer_passes", versioned: true },
    { key: "medical_expert", table: "expert_passes", versioned: true, expertKey: "medical_expert" },
    { key: "screen_adaptation", table: "expert_passes", versioned: true, expertKey: "screen_adaptation" },
    { key: "us_law_enforcement", table: "expert_passes", versioned: true, expertKey: "us_law_enforcement" },
    { key: "romance_expert", table: "expert_passes", versioned: true, expertKey: "romance_expert" },
    { key: "archivist", table: "archivist_runs", versioned: false },
  ];
  const out: PriorRun[] = [];
  await Promise.all(
    sources.map(async (s) => {
      const cols = s.versioned ? "created_at, manuscript_version_id" : "created_at";
      let query = supabase.from(s.table).select(cols).eq("manuscript_id", manuscriptId);
      if (s.expertKey) query = query.eq("expert_key", s.expertKey).or("notes->>kind.is.null,notes->>kind.neq.scene");
      const { data, error } = await query.order("created_at", { ascending: false }).limit(200);
      if (error || !data?.length) return;
      const rows = data as unknown as Array<{ created_at: string; manuscript_version_id?: string | null }>;
      out.push({
        expertKey: s.key,
        runs: rows.length,
        lastRunAt: rows[0]!.created_at.slice(0, 10),
        onCurrentVersion: Boolean(currentVersionId && rows.some((r) => r.manuscript_version_id === currentVersionId)),
      });
    }),
  );
  return out.sort((a, b) => a.expertKey.localeCompare(b.expertKey));
}

async function bibleSummary(manuscriptId: string, seriesId: string | null): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("story_bibles")
    .select("id, title, overview, open_threads")
    .eq(seriesId ? "series_id" : "standalone_manuscript_id", seriesId ?? manuscriptId)
    .maybeSingle();
  const bible = data as { id: string; title: string; overview: string | null; open_threads: string | null } | null;
  if (!bible) return null;
  const { count } = await supabase
    .from("story_bible_entries")
    .select("id", { count: "exact", head: true })
    .eq("bible_id", bible.id);
  return `${bible.title}, ${count ?? 0} entries. ${(bible.overview ?? "").slice(0, 1200)} Open threads: ${(bible.open_threads ?? "none").slice(0, 600)}`;
}

export async function latestTeamPlan(
  manuscriptId: string,
): Promise<{ ok: true; plan: SavedTeamPlan | null; currentVersionId: string | null } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const meta = await getManuscriptMeta(manuscriptId);
  if (!meta) return { ok: false, error: "Manuscript not found." };
  const { data, error } = await getSupabaseAdmin()
    .from("eic_team_plans")
    .select("id, intent_key, author_note, plan, manuscript_version_id, created_at")
    .eq("manuscript_id", manuscriptId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, plan: (data as SavedTeamPlan | null) ?? null, currentVersionId: meta.current_version_id ?? null };
}

/** Ask the Editor-in-Chief which experts this book needs for the author's goal. */
export async function createTeamPlan(
  manuscriptId: string,
  intentKey: string,
  authorNote: string,
  chapterIndices: number[] | null = null,
): Promise<{ ok: true; plan: SavedTeamPlan } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!AUTHOR_INTENTS.some((i) => i.key === intentKey)) return { ok: false, error: "Pick a goal for this pass." };
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };

  const meta = await getManuscriptMeta(manuscriptId);
  if (!meta) return { ok: false, error: "Manuscript not found." };
  const ctx = await getManuscriptReviewContext(manuscriptId);
  const text = ctx?.extractedText ?? "";
  if (!text.trim()) return { ok: false, error: "This manuscript has no text yet." };

  const supabase = getSupabaseAdmin();
  let seriesTitle: string | null = null;
  if (meta.series_id) {
    const s = await supabase.from("series").select("title").eq("id", meta.series_id).maybeSingle();
    seriesTitle = (s.data as { title?: string } | null)?.title ?? null;
  }
  const headings = listLineEditorChapterHeadings(text);
  const chapterTitles = headings.map((h) => h.title);
  if (chapterIndices && chapterIndices.length === 0) return { ok: false, error: "Tick at least one chapter, or choose the whole book." };
  const scope = normalizeScope(chapterIndices, headings);
  const currentVersionId = ctx?.manuscriptVersionId ?? meta.current_version_id ?? null;

  const user = buildTeamPlanUserPrompt({
    title: meta.title.replace(/_/g, " "),
    wordCount: meta.word_count ?? null,
    seriesTitle,
    seriesOrder: meta.series_order ?? null,
    chapterTitles: scope ? scope.chapter_titles : chapterTitles,
    excerpt: scope ? scopeSample(text, headings, scope) : sampleManuscript(text),
    scopeDescription: scope ? describeScope(scope) : null,
    bibleSummary: await bibleSummary(manuscriptId, meta.series_id ?? null),
    priorRuns: await loadPriorRuns(manuscriptId, currentVersionId),
    intentKey: intentKey as AuthorIntentKey,
    authorNote: authorNote.slice(0, 2000),
  });

  const model = resolveModel();
  let raw = "";
  let resolvedModel = model;
  let costUsd: number | null = null;
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const response = await new Anthropic().messages
      .stream({
        model,
        max_tokens: 4000,
        system: TEAM_PLAN_SYSTEM,
        messages: [{ role: "user", content: user }],
      })
      .finalMessage();
    raw = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    resolvedModel = response.model || model;
    costUsd = estimateCallCostUsd(resolvedModel, usageFromAnthropicMessage(response.usage));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The Editor-in-Chief request failed." };
  }

  const plan = parseTeamPlan(raw, scope ? scope.chapter_indices.length : chapterTitles.length);
  if (!plan) return { ok: false, error: "The Editor-in-Chief did not return a usable plan. Try again." };
  plan.scope = scope;

  const { data, error } = await supabase
    .from("eic_team_plans")
    .insert({
      manuscript_id: manuscriptId,
      manuscript_version_id: currentVersionId,
      intent_key: intentKey,
      author_note: authorNote.trim() || null,
      plan,
      model: resolvedModel,
      cost_usd: costUsd,
    })
    .select("id, intent_key, author_note, plan, manuscript_version_id, created_at")
    .single();
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, plan: data as SavedTeamPlan };
}
