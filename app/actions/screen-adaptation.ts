"use server";

import { assertManuscriptAccess, assertRowAccess } from "@/lib/auth/dal.ts";

import { Document, Packer } from "docx";
import { markdownToParagraphs } from "@/lib/docx-markdown";
import { listLineEditorChapterHeadings } from "@/experts/line-editor/live-hard-cap.ts";
import {
  estimateCallCostUsd,
  usageFromAnthropicMessage,
} from "@/lib/editorial-generation/literary-agent-cost.ts";
import {
  ACT_MAX_TOKENS,
  ACT_SYSTEM,
  actNames,
  buildActPrompt,
  buildOutlinePrompt,
  buildSeasonMapPrompt,
  cleanActText,
  estimatePages,
  normalizeOptions,
  OUTLINE_MAX_TOKENS,
  OUTLINE_SYSTEM,
  parseOutline,
  parseScreenplay,
  parseSeasonMap,
  SCREEN_ADAPTATION_KEY,
  SEASON_MAP_MAX_TOKENS,
  SEASON_MAP_SYSTEM,
  seasonMapMarkdown,
  tailOf,
  toFdx,
  type AdaptationOptions,
  type SeasonMap,
  type TeleplayOutline,
} from "@/lib/screen-adaptation/screen-adaptation.ts";
import { teleplayDocx } from "@/lib/screen-adaptation/teleplay-docx.ts";
import { getManuscriptMeta, getManuscriptReviewContext } from "@/lib/reviews.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";

type Fail = { ok: false; error: string; cost_usd?: number | null };

const MIGRATION_HINT = "Database migration required. Apply supabase/migrations/0049_expert_passes.sql.";
const friendly = (m: string) => (m.includes("expert_passes") ? MIGRATION_HINT : m);
const COLS = "id, batch_label, notes, cost_usd, manuscript_version_id, created_at";

export interface SavedSeasonMap {
  id: string;
  options: AdaptationOptions;
  map: SeasonMap;
  chapter_titles: Record<number, string>;
  cost_usd: number | null;
  manuscript_version_id: string | null;
  created_at: string;
}

export interface SavedTeleplay {
  id: string;
  map_id: string;
  episode: number;
  title: string;
  outline: TeleplayOutline;
  acts: Array<{ name: string; text: string }>;
  pages: number;
  complete: boolean;
  cost_usd: number;
  created_at: string;
}

interface Row {
  id: string;
  batch_label: string;
  notes: Record<string, unknown>;
  cost_usd: number | string | null;
  manuscript_version_id: string | null;
  created_at: string;
}

function resolveModel(): string {
  return process.env.SCREEN_ADAPTATION_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";
}

async function callModel(system: string, user: string, maxTokens: number): Promise<{ text: string; model: string; cost: number | null }> {
  const model = resolveModel();
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const response = await new Anthropic()
    .messages.stream({ model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] })
    .finalMessage();
  const resolved = response.model || model;
  return {
    text: response.content.map((b) => (b.type === "text" ? b.text : "")).join(""),
    model: resolved,
    cost: estimateCallCostUsd(resolved, usageFromAnthropicMessage(response.usage)),
  };
}

async function bookChapters(manuscriptId: string) {
  const ctx = await getManuscriptReviewContext(manuscriptId);
  const text = ctx?.extractedText ?? "";
  if (!text.trim()) return null;
  const headings = listLineEditorChapterHeadings(text);
  const chapters = headings.length
    ? headings.map((h) => ({ index: h.index, title: h.title, text: text.slice(h.start, h.end).trim() }))
    : [{ index: 0, title: "Whole book", text: text.trim() }];
  return { chapters, versionId: ctx?.manuscriptVersionId ?? null };
}

async function bookTitle(manuscriptId: string): Promise<string> {
  const meta = await getManuscriptMeta(manuscriptId);
  return meta?.title.replace(/_/g, " ") ?? "Untitled";
}

function toMap(r: Row): SavedSeasonMap {
  const n = r.notes as { options?: AdaptationOptions; map?: SeasonMap; chapter_titles?: Record<number, string> };
  return {
    id: r.id,
    options: normalizeOptions(n.options),
    map: n.map as SeasonMap,
    chapter_titles: n.chapter_titles ?? {},
    cost_usd: r.cost_usd == null ? null : Number(r.cost_usd),
    manuscript_version_id: r.manuscript_version_id,
    created_at: r.created_at,
  };
}

function toTeleplay(r: Row): SavedTeleplay {
  const n = r.notes as Partial<SavedTeleplay> & { kind?: string };
  return {
    id: r.id,
    map_id: String(n.map_id ?? ""),
    episode: Number(n.episode ?? 0),
    title: r.batch_label,
    outline: (n.outline ?? { acts: [] }) as TeleplayOutline,
    acts: n.acts ?? [],
    pages: Number(n.pages ?? 0),
    complete: Boolean(n.complete),
    cost_usd: r.cost_usd == null ? 0 : Number(r.cost_usd),
    created_at: r.created_at,
  };
}

async function rowsFor(manuscriptId: string): Promise<Row[] | Fail> {
  const { data, error } = await getSupabaseAdmin()
    .from("expert_passes")
    .select(COLS)
    .eq("manuscript_id", manuscriptId)
    .eq("expert_key", SCREEN_ADAPTATION_KEY)
    .order("created_at", { ascending: false });
  if (error) return { ok: false, error: friendly(error.message) };
  return (data ?? []) as Row[];
}

/** The newest season map and the teleplays written from it. */
export async function loadScreenAdaptation(
  manuscriptId: string,
): Promise<{ ok: true; map: SavedSeasonMap | null; teleplays: SavedTeleplay[]; currentVersionId: string | null } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const rows = await rowsFor(manuscriptId);
  if (!Array.isArray(rows)) return rows;
  const mapRow = rows.find((r) => r.notes?.kind === "map");
  const map = mapRow ? toMap(mapRow) : null;
  const teleplays = map
    ? rows.filter((r) => r.notes?.kind === "teleplay" && r.notes.map_id === map.id).map(toTeleplay).sort((a, b) => a.episode - b.episode)
    : [];
  const ctx = await getManuscriptReviewContext(manuscriptId);
  return { ok: true, map, teleplays, currentVersionId: ctx?.manuscriptVersionId ?? null };
}

/** Read the whole book and map it into a season. */
export async function createSeasonMap(
  manuscriptId: string,
  rawOptions: Partial<AdaptationOptions>,
): Promise<{ ok: true; map: SavedSeasonMap } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const book = await bookChapters(manuscriptId);
  if (!book) return { ok: false, error: "This manuscript has no text yet." };
  const options = normalizeOptions(rawOptions);
  const title = await bookTitle(manuscriptId);

  let result;
  try {
    result = await callModel(SEASON_MAP_SYSTEM, buildSeasonMapPrompt({ title, options, chapters: book.chapters }), SEASON_MAP_MAX_TOKENS);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The season map request failed." };
  }
  const map = parseSeasonMap(result.text, book.chapters);
  if (!map) return { ok: false, error: "The expert's season map could not be read. Try again.", cost_usd: result.cost };

  const { data, error } = await getSupabaseAdmin()
    .from("expert_passes")
    .insert({
      expert_key: SCREEN_ADAPTATION_KEY,
      manuscript_id: manuscriptId,
      manuscript_version_id: book.versionId,
      batch_label: "Season map",
      chapter_indices: book.chapters.map((c) => c.index),
      findings: [],
      notes: {
        kind: "map",
        options,
        map,
        chapter_titles: Object.fromEntries(book.chapters.map((c) => [c.index, c.title])),
      },
      model: result.model,
      cost_usd: result.cost,
    })
    .select(COLS)
    .single();
  if (error) return { ok: false, error: friendly(error.message), cost_usd: result.cost };
  return { ok: true, map: toMap(data as Row) };
}

async function loadRow(id: string): Promise<(Row & { manuscript_id: string }) | null> {
  const { data } = await getSupabaseAdmin()
    .from("expert_passes")
    .select(`${COLS}, manuscript_id`)
    .eq("id", id)
    .eq("expert_key", SCREEN_ADAPTATION_KEY)
    .maybeSingle();
  return (data as (Row & { manuscript_id: string }) | null) ?? null;
}

/** Break one mapped episode into acts and save it as a new teleplay. */
export async function startTeleplay(
  mapId: string,
  episodeNumber: number,
): Promise<{ ok: true; teleplay: SavedTeleplay } | Fail> {
  await assertRowAccess("expert_passes", mapId);
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const mapRow = await loadRow(mapId);
  if (!mapRow || mapRow.notes?.kind !== "map") return { ok: false, error: "Season map not found." };
  const saved = toMap(mapRow);
  const episode = saved.map.episodes.find((e) => e.number === episodeNumber);
  if (!episode) return { ok: false, error: "That episode is not in the map." };
  const book = await bookChapters(mapRow.manuscript_id);
  if (!book) return { ok: false, error: "This manuscript has no text yet." };
  const chapters = book.chapters.filter((c) => episode.chapters.includes(c.index));
  if (chapters.length === 0) return { ok: false, error: "This episode's chapters were not found in the current draft. Map the season again." };
  const title = await bookTitle(mapRow.manuscript_id);
  const names = actNames(saved.options.runtime, saved.options.platform);

  let result;
  try {
    result = await callModel(
      OUTLINE_SYSTEM,
      buildOutlinePrompt({ title, options: saved.options, episode, map: saved.map, chapters }),
      OUTLINE_MAX_TOKENS,
    );
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The outline request failed." };
  }
  const outline = parseOutline(result.text, names, episode.chapters);
  if (!outline) return { ok: false, error: "The episode outline could not be read. Try again." };

  const { data, error } = await getSupabaseAdmin()
    .from("expert_passes")
    .insert({
      expert_key: SCREEN_ADAPTATION_KEY,
      manuscript_id: mapRow.manuscript_id,
      manuscript_version_id: book.versionId,
      batch_label: `Episode ${episode.number}: ${episode.title}`,
      chapter_indices: episode.chapters,
      findings: [],
      notes: { kind: "teleplay", map_id: mapId, episode: episode.number, outline, acts: [], pages: 0, complete: false },
      model: result.model,
      cost_usd: result.cost,
    })
    .select(COLS)
    .single();
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, teleplay: toTeleplay(data as Row) };
}

/** Write the next unwritten act of a teleplay and save it. */
export async function writeNextAct(teleplayId: string): Promise<{ ok: true; teleplay: SavedTeleplay; cost: number } | Fail> {
  await assertRowAccess("expert_passes", teleplayId);
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const row = await loadRow(teleplayId);
  if (!row || row.notes?.kind !== "teleplay") return { ok: false, error: "Teleplay not found." };
  const tp = toTeleplay(row);
  const actIndex = tp.acts.length;
  if (actIndex >= tp.outline.acts.length) return { ok: true, teleplay: tp, cost: 0 };

  const mapRow = await loadRow(tp.map_id);
  if (!mapRow) return { ok: false, error: "Season map not found." };
  const saved = toMap(mapRow);
  const episode = saved.map.episodes.find((e) => e.number === tp.episode);
  if (!episode) return { ok: false, error: "That episode is not in the map." };
  const book = await bookChapters(row.manuscript_id);
  if (!book) return { ok: false, error: "This manuscript has no text yet." };
  const act = tp.outline.acts[actIndex]!;
  const want = new Set(act.chapters.length ? act.chapters : episode.chapters);
  const chapters = book.chapters.filter((c) => want.has(c.index));
  if (chapters.length === 0) return { ok: false, error: "This act's chapters were not found in the current draft." };
  const title = await bookTitle(row.manuscript_id);

  let result;
  try {
    result = await callModel(
      ACT_SYSTEM,
      buildActPrompt({
        title,
        options: saved.options,
        episode,
        outline: tp.outline,
        actIndex,
        chapters,
        previousTail: actIndex > 0 ? tailOf(tp.acts[actIndex - 1]!.text) : "",
      }),
      ACT_MAX_TOKENS,
    );
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The act request failed." };
  }
  const text = cleanActText(result.text, act.name);
  const acts = [...tp.acts, { name: act.name, text }];
  const complete = acts.length >= tp.outline.acts.length;
  const pages = estimatePages(parseScreenplay(acts.map((a) => a.text).join("\n\n")));
  const cost = result.cost ?? 0;
  const { data, error } = await getSupabaseAdmin()
    .from("expert_passes")
    .update({
      notes: { ...row.notes, acts, pages, complete },
      cost_usd: Number((tp.cost_usd + cost).toFixed(4)),
    })
    .eq("id", teleplayId)
    .select(COLS)
    .single();
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, teleplay: toTeleplay(data as Row), cost };
}

/** Remove the last written act so it can be written again. */
export async function rewriteLastAct(teleplayId: string): Promise<{ ok: true; teleplay: SavedTeleplay } | Fail> {
  await assertRowAccess("expert_passes", teleplayId);
  const row = await loadRow(teleplayId);
  if (!row || row.notes?.kind !== "teleplay") return { ok: false, error: "Teleplay not found." };
  const tp = toTeleplay(row);
  const acts = tp.acts.slice(0, -1);
  const { data, error } = await getSupabaseAdmin()
    .from("expert_passes")
    .update({ notes: { ...row.notes, acts, complete: false, pages: estimatePages(parseScreenplay(acts.map((a) => a.text).join("\n\n"))) } })
    .eq("id", teleplayId)
    .select(COLS)
    .single();
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, teleplay: toTeleplay(data as Row) };
}

export async function deleteTeleplay(teleplayId: string): Promise<{ ok: true } | Fail> {
  await assertRowAccess("expert_passes", teleplayId);
  const { error } = await getSupabaseAdmin()
    .from("expert_passes")
    .delete()
    .eq("id", teleplayId)
    .eq("expert_key", SCREEN_ADAPTATION_KEY);
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true };
}

function safeName(s: string): string {
  return s.replace(/[^A-Za-z0-9 ._-]/g, "").replace(/\s+/g, " ").trim() || "Manuscript";
}

function generatedStamp(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    dateStyle: "long",
    timeStyle: "short",
  }) + " PT";
}

export async function downloadSeasonMapDocx(mapId: string): Promise<{ ok: true; base64: string; filename: string } | Fail> {
  await assertRowAccess("expert_passes", mapId);
  const row = await loadRow(mapId);
  if (!row || row.notes?.kind !== "map") return { ok: false, error: "Season map not found." };
  const saved = toMap(row);
  const title = await bookTitle(row.manuscript_id);
  const md = seasonMapMarkdown(title, saved.map, saved.options, generatedStamp(saved.created_at));
  const buf = await Packer.toBuffer(new Document({ sections: [{ children: markdownToParagraphs(md) }] }));
  return { ok: true, base64: Buffer.from(buf).toString("base64"), filename: `${safeName(title)} season map.docx` };
}

export async function downloadTeleplay(
  teleplayId: string,
  format: "docx" | "fdx",
): Promise<{ ok: true; base64: string; filename: string; mime: string } | Fail> {
  await assertRowAccess("expert_passes", teleplayId);
  const row = await loadRow(teleplayId);
  if (!row || row.notes?.kind !== "teleplay") return { ok: false, error: "Teleplay not found." };
  const tp = toTeleplay(row);
  if (tp.acts.length === 0) return { ok: false, error: "No acts have been written yet." };
  const title = await bookTitle(row.manuscript_id);
  const elements = parseScreenplay(tp.acts.map((a) => a.text).join("\n\n"));
  const titleLines = [title.toUpperCase(), `"${tp.title}"`, `Based on the novel ${title}`, `Adaptation draft, ${generatedStamp(new Date().toISOString())}`];
  const base = `${safeName(title)} ${safeName(tp.title)} teleplay`;
  if (format === "fdx") {
    return {
      ok: true,
      base64: Buffer.from(toFdx(elements, titleLines), "utf8").toString("base64"),
      filename: `${base}.fdx`,
      mime: "application/xml",
    };
  }
  const buf = await teleplayDocx(elements, titleLines);
  return {
    ok: true,
    base64: buf.toString("base64"),
    filename: `${base}.docx`,
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  };
}
