"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";
import { passageInDraft } from "@/lib/edit-choices/overlap.ts";

import { listLineEditorChapterHeadings } from "@/experts/line-editor/live-hard-cap.ts";
import {
  estimateCallCostUsd,
  usageFromAnthropicMessage,
} from "@/lib/editorial-generation/literary-agent-cost.ts";
import {
  buildRomanceUserPrompt,
  ROMANCE_KEY,
  ROMANCE_MAX_TOKENS,
  ROMANCE_SYSTEM,
  romanceSettledFromBible,
  mergeCaseLog,
  parseRomanceResult,
  type CaseLogEntry,
  buildScenePrompt,
  cleanScene,
  normalizeHeatLevel,
  normalizeSceneLength,
  SCENE_MAX_TOKENS,
  SCENE_SYSTEM,
  type HeatLevel,
  type RomanceFinding,
} from "@/lib/romance-expert/romance-expert.ts";
import { getManuscriptMeta, getManuscriptReviewContext } from "@/lib/reviews.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { loadCurrentDecisions } from "@/app/actions/decisions.ts";
import { findingKey, SETTLED_AGAINST, settledLinesFromDecisions } from "@/lib/decisions/decisions.ts";

type Fail = { ok: false; error: string };

const MIGRATION_HINT = "Database migration required. Apply supabase/migrations/0049_expert_passes.sql.";
const friendly = (m: string) => (m.includes("expert_passes") ? MIGRATION_HINT : m);
const COLS = "id, batch_label, chapter_indices, findings, notes, cost_usd, manuscript_version_id, created_at";

export interface RomancePass {
  id: string;
  batch_label: string;
  chapter_indices: number[];
  findings: RomanceFinding[];
  notes: { cases?: CaseLogEntry[]; strengths?: string[]; heat_level?: HeatLevel };
  cost_usd: number | null;
  manuscript_version_id: string | null;
  created_at: string;
}

function resolveModel(): string {
  return (
    process.env.ROMANCE_MODEL?.trim() ||
    process.env.ANTHROPIC_MODEL?.trim() ||
    "claude-opus-4-8"
  );
}

function toPass(r: Record<string, unknown>): RomancePass {
  return {
    ...(r as unknown as RomancePass),
    notes: (r.notes ?? {}) as RomancePass["notes"],
    cost_usd: r.cost_usd == null ? null : Number(r.cost_usd),
  };
}

export async function listRomanceChapters(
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

export async function listRomancePasses(
  manuscriptId: string,
): Promise<{ ok: true; passes: RomancePass[] } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const { data, error } = await getSupabaseAdmin()
    .from("expert_passes")
    .select(COLS)
    .eq("manuscript_id", manuscriptId)
    .eq("expert_key", ROMANCE_KEY)
    .order("created_at", { ascending: true });
  if (error) return { ok: false, error: friendly(error.message) };
  return {
    ok: true,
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
  const { data } = await supabase
    .from("story_bible_entries")
    .select("kind, name, fields")
    .eq("bible_id", bibleId)
    .eq("status", "confirmed")
    .in("kind", ["rule", "decision"]);
  return romanceSettledFromBible((data ?? []) as Array<{ kind: string; name: string; fields: Record<string, unknown> }>);
}

/** The relationship log from every batch that covered earlier chapters of this draft. */
function priorCaseLog(passes: RomancePass[], firstIndex: number, versionId: string | null): CaseLogEntry[] {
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
 * Read one batch of chapters for the romantic thread, save the findings and the
 * updated relationship log, and return them. One call per batch keeps each request
 * inside the hosting time limit.
 */
export async function runRomanceBatch(
  manuscriptId: string,
  chapterIndices: number[],
  batchLabel: string,
  heatLevel: HeatLevel = "sensual",
): Promise<{ ok: true; pass: RomancePass } | Fail> {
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

  const prior = await listRomancePasses(manuscriptId);
  if (!prior.ok) return prior;
  const versionId = ctx?.manuscriptVersionId ?? null;
  const caseLog = priorCaseLog(prior.passes, Math.min(...(chapterIndices.length ? chapterIndices : [0])), versionId);

  const decided = await loadCurrentDecisions(manuscriptId);
  const user = buildRomanceUserPrompt({
    heatLevel: normalizeHeatLevel(heatLevel),
    batchLabel,
    chapterText: passage,
    settledDecisions: [...(await settledDecisions(manuscriptId)), ...settledLinesFromDecisions(decided.values())],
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
        max_tokens: ROMANCE_MAX_TOKENS,
        system: ROMANCE_SYSTEM,
        messages: [{ role: "user", content: user }],
      })
      .finalMessage();
    raw = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    resolvedModel = response.model || model;
    costUsd = estimateCallCostUsd(resolvedModel, usageFromAnthropicMessage(response.usage));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The Romance Expert request failed." };
  }

  const result = parseRomanceResult(raw, passage, `rom${Date.now().toString(36)}`);
  const findings = result.findings.filter((f) => {
    const d = decided.get(findingKey(ROMANCE_KEY, f.title, f.manuscript_evidence[0]?.excerpt));
    return !d || !SETTLED_AGAINST.includes(d.decision);
  });
  const cases = mergeCaseLog(caseLog, result.cases);

  const { data, error } = await getSupabaseAdmin()
    .from("expert_passes")
    .insert({
      expert_key: ROMANCE_KEY,
      manuscript_id: manuscriptId,
      manuscript_version_id: versionId,
      batch_label: batchLabel,
      chapter_indices: chapterIndices,
      findings,
      notes: { cases, strengths: result.strengths, heat_level: normalizeHeatLevel(heatLevel) },
      model: resolvedModel,
      cost_usd: costUsd,
    })
    .select(COLS)
    .single();
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, pass: toPass(data as Record<string, unknown>) };
}

export async function clearRomancePasses(manuscriptId: string): Promise<{ ok: true } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const { error } = await getSupabaseAdmin()
    .from("expert_passes")
    .delete()
    .eq("manuscript_id", manuscriptId)
    .eq("expert_key", ROMANCE_KEY);
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true };
}


// ---------------------------------------------------------------------------
// Scenes

export interface RomanceScene {
  id: string;
  placement: string;
  anchor: string;
  brief: string;
  scene: string;
  heat_level: HeatLevel;
  words: number;
  cost_usd: number | null;
  created_at: string;
}

function toScene(r: Record<string, unknown>): RomanceScene {
  const n = (r.notes ?? {}) as Partial<RomanceScene>;
  return {
    id: String(r.id),
    placement: String(n.placement ?? r.batch_label ?? ""),
    anchor: String(n.anchor ?? ""),
    brief: String(n.brief ?? ""),
    scene: String(n.scene ?? ""),
    heat_level: normalizeHeatLevel(n.heat_level),
    words: Number(n.words ?? 0),
    cost_usd: r.cost_usd == null ? null : Number(r.cost_usd),
    created_at: String(r.created_at),
  };
}

export async function listRomanceScenes(manuscriptId: string): Promise<{ ok: true; scenes: RomanceScene[] } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const { data, error } = await getSupabaseAdmin()
    .from("expert_passes")
    .select(COLS)
    .eq("manuscript_id", manuscriptId)
    .eq("expert_key", ROMANCE_KEY)
    .order("created_at", { ascending: false });
  if (error) return { ok: false, error: friendly(error.message) };
  return {
    ok: true,
    scenes: (data ?? [])
      .filter((r) => ((r as { notes?: { kind?: string } }).notes ?? {}).kind === "scene")
      .map((r) => toScene(r as Record<string, unknown>)),
  };
}

/** The last sentence of a chapter, used as the spot a scene is inserted after. */
function lastSentence(chapterText: string): string {
  const paras = chapterText.split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean);
  const last = paras[paras.length - 1] ?? "";
  const parts = last.split(/(?<=[.!?]["'\u201d\u2019)]?)\s+/).filter(Boolean);
  const tail = parts[parts.length - 1] ?? last;
  return tail.length >= 12 ? tail : last;
}

/**
 * Draft a new romantic scene to insert, either after an exact passage (an
 * expert suggestion) or at the end of a chosen chapter (the author's own
 * request). The draft is saved and returned; it reaches the book only if the
 * author adds it to their chosen edits.
 */
export async function writeRomanceScene(
  manuscriptId: string,
  input: { anchor?: string; afterChapterIndex?: number; brief: string; heatLevel: HeatLevel; words: number },
): Promise<{ ok: true; scene: RomanceScene } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const ctx = await getManuscriptReviewContext(manuscriptId);
  const text = ctx?.extractedText ?? "";
  if (!text.trim()) return { ok: false, error: "This manuscript has no text yet." };
  const headings = listLineEditorChapterHeadings(text);
  const chapters = headings.length
    ? headings.map((h) => ({ index: h.index, title: h.title, text: text.slice(h.start, h.end) }))
    : [{ index: 0, title: "Whole book", text }];

  let chapter = chapters.find((c) => c.index === input.afterChapterIndex);
  let anchor = (input.anchor ?? "").trim();
  if (anchor) {
    if (!passageInDraft(anchor, text)) {
      return { ok: false, error: "That spot is no longer in your current draft word for word, so the scene can't be placed there." };
    }
    chapter = chapters.find((c) => passageInDraft(anchor, c.text)) ?? chapter;
  } else if (chapter) {
    anchor = lastSentence(chapter.text);
  }
  if (!chapter || !anchor) return { ok: false, error: "Choose where the scene goes." };
  const brief = input.brief.trim();
  if (!brief && !input.anchor) return { ok: false, error: "Say who is in the scene and what happens." };

  const prior = await listRomancePasses(manuscriptId);
  const log = prior.ok
    ? priorCaseLog(prior.passes, chapter.index + 1, ctx?.manuscriptVersionId ?? null)
    : [];
  const heatLevel = normalizeHeatLevel(input.heatLevel);
  const words = normalizeSceneLength(input.words);
  const placement = `In ${chapter.title}, right after: "${anchor.slice(0, 200)}"`;
  const contextText = chapter.text.length > 40_000 ? chapter.text.slice(-40_000) : chapter.text;

  let raw = "";
  let costUsd: number | null = null;
  let resolvedModel = resolveModel();
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const response = await new Anthropic()
      .messages.stream({
        model: resolvedModel,
        max_tokens: SCENE_MAX_TOKENS,
        system: SCENE_SYSTEM,
        messages: [{ role: "user", content: buildScenePrompt({ heatLevel, brief, words, placement, contextText, relationshipLog: log }) }],
      })
      .finalMessage();
    raw = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    resolvedModel = response.model || resolvedModel;
    costUsd = estimateCallCostUsd(resolvedModel, usageFromAnthropicMessage(response.usage));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The scene request failed." };
  }
  const scene = cleanScene(raw);
  if (!scene) return { ok: false, error: "The expert returned no scene. Try again." };

  const { data, error } = await getSupabaseAdmin()
    .from("expert_passes")
    .insert({
      expert_key: ROMANCE_KEY,
      manuscript_id: manuscriptId,
      manuscript_version_id: ctx?.manuscriptVersionId ?? null,
      batch_label: `Scene: ${chapter.title}`,
      chapter_indices: [chapter.index],
      findings: [],
      notes: { kind: "scene", placement, anchor, brief, scene, heat_level: heatLevel, words },
      model: resolvedModel,
      cost_usd: costUsd,
    })
    .select(COLS)
    .single();
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, scene: toScene(data as Record<string, unknown>) };
}

export async function deleteRomanceScene(manuscriptId: string, sceneId: string): Promise<{ ok: true } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const { error } = await getSupabaseAdmin()
    .from("expert_passes")
    .delete()
    .eq("id", sceneId)
    .eq("manuscript_id", manuscriptId)
    .eq("expert_key", ROMANCE_KEY);
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true };
}
