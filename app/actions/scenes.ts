"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";
import { passageInDraft } from "@/lib/edit-choices/overlap.ts";
import { listLineEditorChapterHeadings } from "@/experts/line-editor/live-hard-cap.ts";
import {
  estimateCallCostUsd,
  usageFromAnthropicMessage,
} from "@/lib/editorial-generation/literary-agent-cost.ts";
import { normalizeHeatLevel, type HeatLevel } from "@/lib/romance-expert/romance-expert.ts";
import {
  buildScenePrompt,
  buildSceneSystem,
  cleanScene,
  isSceneExpert,
  lastSentence,
  logLinesFromNotes,
  normalizeSceneLength,
  parseInsertNote,
  SCENE_EXPERTS,
  SCENE_MAX_TOKENS,
  type SceneExpertKey,
} from "@/lib/scene-insert/scene-insert.ts";
import { getManuscriptReviewContext } from "@/lib/reviews.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";

type Fail = { ok: false; error: string };

const COLS = "id, batch_label, chapter_indices, findings, notes, cost_usd, manuscript_version_id, created_at";
const MIGRATION_HINT = "Database migration required. Apply supabase/migrations/0049_expert_passes.sql.";
const friendly = (m: string) => (m.includes("expert_passes") ? MIGRATION_HINT : m);

export interface DraftedScene {
  id: string;
  expert_key: SceneExpertKey;
  placement: string;
  anchor: string;
  brief: string;
  purpose: string;
  scene: string;
  heat_level: HeatLevel | null;
  words: number;
  cost_usd: number | null;
  created_at: string;
}

export interface InsertSuggestion {
  key: string;
  anchor: string;
  chapter: string;
  outline: string;
  purpose: string;
  words: number;
}

interface PassRow {
  id: string;
  batch_label: string;
  chapter_indices: number[];
  findings: Array<{
    finding_id: string;
    suggested_alternatives?: string[];
    manuscript_evidence?: Array<{ excerpt: string; locator: string | null }>;
  }>;
  notes: Record<string, unknown> | null;
  cost_usd: number | string | null;
  manuscript_version_id: string | null;
  created_at: string;
}

function resolveModel(): string {
  return process.env.SCENE_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";
}

function toScene(r: PassRow, expertKey: SceneExpertKey): DraftedScene {
  const n = (r.notes ?? {}) as Record<string, unknown>;
  return {
    id: r.id,
    expert_key: expertKey,
    placement: String(n.placement ?? r.batch_label ?? ""),
    anchor: String(n.anchor ?? ""),
    brief: String(n.brief ?? ""),
    purpose: String(n.purpose ?? ""),
    scene: String(n.scene ?? ""),
    heat_level: n.heat_level ? normalizeHeatLevel(n.heat_level) : null,
    words: Number(n.words ?? 0),
    cost_usd: r.cost_usd == null ? null : Number(r.cost_usd),
    created_at: r.created_at,
  };
}

async function passRows(manuscriptId: string, expertKey: SceneExpertKey): Promise<PassRow[] | Fail> {
  const { data, error } = await getSupabaseAdmin()
    .from("expert_passes")
    .select(COLS)
    .eq("manuscript_id", manuscriptId)
    .eq("expert_key", expertKey)
    .order("created_at", { ascending: false });
  if (error) return { ok: false, error: friendly(error.message) };
  return (data ?? []) as PassRow[];
}

const isScene = (r: PassRow) => (r.notes as { kind?: string } | null)?.kind === "scene";

/** Drafted scenes for one expert, newest first. */
export async function listExpertScenes(
  manuscriptId: string,
  expertKey: string,
): Promise<{ ok: true; scenes: DraftedScene[] } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!isSceneExpert(expertKey)) return { ok: false, error: "This expert does not write scenes." };
  const rows = await passRows(manuscriptId, expertKey);
  if (!Array.isArray(rows)) return rows;
  return { ok: true, scenes: rows.filter(isScene).map((r) => toScene(r, expertKey)) };
}

/** The expert's own insert suggestions from its readings of the current draft. */
export async function listInsertSuggestions(
  manuscriptId: string,
  expertKey: string,
): Promise<{ ok: true; suggestions: InsertSuggestion[] } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!isSceneExpert(expertKey)) return { ok: true, suggestions: [] };
  const rows = await passRows(manuscriptId, expertKey);
  if (!Array.isArray(rows)) return rows;
  const ctx = await getManuscriptReviewContext(manuscriptId);
  const text = ctx?.extractedText ?? "";
  const out: InsertSuggestion[] = [];
  for (const r of [...rows].reverse()) {
    if (isScene(r)) continue;
    for (const f of r.findings ?? []) {
      const ev = f.manuscript_evidence?.[0];
      const note = (f.suggested_alternatives ?? []).map(parseInsertNote).find(Boolean);
      if (!ev?.excerpt || !note) continue;
      // A spot that has changed since the reading can't take the scene any more.
      if (text && !passageInDraft(ev.excerpt, text)) continue;
      out.push({ key: f.finding_id, anchor: ev.excerpt, chapter: ev.locator ?? "", ...note });
    }
  }
  return { ok: true, suggestions: out };
}

/**
 * Draft a scene to insert, after an exact passage or at the end of a chosen
 * chapter. Saved as a proposal; it reaches the book only through the author's
 * chosen edits.
 */
export async function writeExpertScene(
  manuscriptId: string,
  expertKey: string,
  input: { anchor?: string; afterChapterIndex?: number; brief: string; purpose?: string; heatLevel?: HeatLevel; words: number },
): Promise<{ ok: true; scene: DraftedScene } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!isSceneExpert(expertKey)) return { ok: false, error: "This expert does not write scenes." };
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const expert = SCENE_EXPERTS[expertKey];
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
  if (!input.brief.trim()) return { ok: false, error: "Say what happens in the scene." };

  // The expert's running log up to this chapter (injuries, cases or relationships).
  const rows = await passRows(manuscriptId, expertKey);
  const logRow = Array.isArray(rows)
    ? rows.find((r) => !isScene(r) && r.chapter_indices?.length && Math.max(...r.chapter_indices) <= chapter!.index)
    : undefined;
  const heatLevel = expert.heat ? normalizeHeatLevel(input.heatLevel) : undefined;
  const words = normalizeSceneLength(input.words);
  const placement = `In ${chapter.title}, right after: "${anchor.slice(0, 200)}"`;
  const contextText = chapter.text.length > 40_000 ? chapter.text.slice(-40_000) : chapter.text;

  let raw = "";
  let costUsd: number | null = null;
  let model = resolveModel();
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const response = await new Anthropic()
      .messages.stream({
        model,
        max_tokens: SCENE_MAX_TOKENS,
        system: buildSceneSystem(expertKey),
        messages: [
          {
            role: "user",
            content: buildScenePrompt({
              heatLevel,
              brief: input.purpose ? `${input.brief}\nPurpose: ${input.purpose}` : input.brief,
              words,
              placement,
              contextText,
              logLines: logLinesFromNotes(logRow?.notes),
            }),
          },
        ],
      })
      .finalMessage();
    raw = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    model = response.model || model;
    costUsd = estimateCallCostUsd(model, usageFromAnthropicMessage(response.usage));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The scene request failed." };
  }
  const scene = cleanScene(raw);
  if (!scene) return { ok: false, error: "The expert returned no scene. Try again." };

  const { data, error } = await getSupabaseAdmin()
    .from("expert_passes")
    .insert({
      expert_key: expertKey,
      manuscript_id: manuscriptId,
      manuscript_version_id: ctx?.manuscriptVersionId ?? null,
      batch_label: `Scene: ${chapter.title}`,
      chapter_indices: [chapter.index],
      findings: [],
      notes: {
        kind: "scene",
        placement,
        anchor,
        brief: input.brief,
        purpose: input.purpose ?? "",
        scene,
        heat_level: heatLevel ?? null,
        words,
      },
      model,
      cost_usd: costUsd,
    })
    .select(COLS)
    .single();
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, scene: toScene(data as PassRow, expertKey) };
}

export async function deleteExpertScene(manuscriptId: string, sceneId: string): Promise<{ ok: true } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const { error } = await getSupabaseAdmin()
    .from("expert_passes")
    .delete()
    .eq("id", sceneId)
    .eq("manuscript_id", manuscriptId)
    .eq("notes->>kind", "scene");
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true };
}

/** Chapter list for the scene form. */
export async function listSceneChapters(
  manuscriptId: string,
): Promise<{ ok: true; chapters: Array<{ index: number; title: string }> } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const ctx = await getManuscriptReviewContext(manuscriptId);
  const text = ctx?.extractedText ?? "";
  if (!text.trim()) return { ok: false, error: "This manuscript has no text yet." };
  const headings = listLineEditorChapterHeadings(text);
  return {
    ok: true,
    chapters: headings.length ? headings.map((h) => ({ index: h.index, title: h.title })) : [{ index: 0, title: "Whole book" }],
  };
}
