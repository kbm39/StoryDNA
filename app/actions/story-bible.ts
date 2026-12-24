"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";

import { revalidatePath } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getManuscriptMeta, getManuscriptReviewContext } from "@/lib/reviews";
import { executeExpert } from "@/lib/execute-expert/execute.ts";
import { isValidContentHash } from "@/lib/execute-expert/pin.ts";
import { ARCHIVIST_DRAFT_EXPERT_VERSION_ID } from "@/lib/archivist-dry-run/types.ts";
import { BIBLE_KINDS, type BibleEntry, type BibleKind } from "@/lib/story-bible/kinds.ts";
import {
  AUDIT_KINDS,
  AUDIT_MAX_PER_RUN,
  BIBLE_AUDIT_SYSTEM,
  auditBatches,
  auditEvidence,
  buildAuditPrompt,
  parseAudit,
  verifyOnConfirm,
  type AuditEntry,
  type AuditResult,
} from "@/lib/story-bible/audit.ts";
import { loadSeriesEvidence } from "@/lib/fact-check/run.ts";
import { proposalsFromArchivistReview } from "@/lib/story-bible/from-archivist.ts";
import { mergeProposals } from "@/lib/story-bible/merge-proposals.ts";
import { listLineEditorChapterHeadings } from "@/experts/line-editor/live-hard-cap.ts";
import { buildFlagFixPrompt, FLAG_FIX_SYSTEM, parseFlagFixes, type FlagFixes } from "@/lib/story-bible/flag-fixes.ts";
import { contextAround } from "@/lib/rework/rework.ts";
import {
  ASK_ARCHIVIST_SYSTEM,
  buildAskPrompt,
  findPassages,
  parseAskAnswer,
  questionTerms,
  relevantEntries,
  type ArchivistAnswer,
  type AskBook,
  type AskEntry,
} from "@/lib/story-bible/ask.ts";
import { estimateCallCostUsd, usageFromAnthropicMessage } from "@/lib/editorial-generation/literary-agent-cost.ts";
import { allRows } from "@/lib/story-bible/all-rows.ts";

export interface StoryBible {
  id: string;
  title: string;
  series_id: string | null;
  overview: string;
  continuity_flags: string;
  revisions_baked_in: string;
  open_threads: string;
}

export type BibleSection = "overview" | "continuity_flags" | "revisions_baked_in" | "open_threads";

type Fail = { ok: false; error: string };

const MIGRATION_HINT = "Database migration required. Apply supabase/migrations/0044_story_bible.sql.";
const friendly = (m: string) =>
  /verification/.test(m)
    ? "Database migration required. Apply supabase/migrations/0053_bible_verification.sql."
    : /story_bible|archivist_runs/.test(m)
      ? MIGRATION_HINT
      : m;

/** The bible for this manuscript's series, or for the book alone if it has no series. */
async function ensureBible(manuscriptId: string): Promise<{ ok: true; bible: StoryBible } | Fail> {
  const supabase = getSupabaseAdmin();
  const meta = await getManuscriptMeta(manuscriptId);
  if (!meta) return { ok: false, error: "Manuscript not found." };
  const seriesId = (meta as { series_id?: string | null }).series_id ?? null;
  const col = seriesId ? "series_id" : "standalone_manuscript_id";
  const key = seriesId ?? manuscriptId;
  const cols = "id, title, series_id, overview, continuity_flags, revisions_baked_in, open_threads";
  const found = await supabase.from("story_bibles").select(cols).eq(col, key).maybeSingle();
  if (found.error) return { ok: false, error: friendly(found.error.message) };
  if (found.data) return { ok: true, bible: found.data as StoryBible };

  let title = `${meta.title.replace(/_/g, " ")} Story Bible`;
  if (seriesId) {
    const s = await supabase.from("series").select("title").eq("id", seriesId).maybeSingle();
    const name = (s.data as { title?: string } | null)?.title;
    if (name) title = `${name} Series Bible`;
  }
  const created = await supabase
    .from("story_bibles")
    .insert({ title, ...(seriesId ? { series_id: seriesId } : { standalone_manuscript_id: manuscriptId }) })
    .select(cols)
    .single();
  if (created.error) return { ok: false, error: friendly(created.error.message) };
  return { ok: true, bible: created.data as StoryBible };
}

export async function loadStoryBible(
  manuscriptId: string,
): Promise<{ ok: true; bible: StoryBible; entries: BibleEntry[]; lastRun: { created_at: string; status: string; cost_usd: number | null; proposed_count: number; error_message: string | null } | null } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const ensured = await ensureBible(manuscriptId);
  if (!ensured.ok) return ensured;
  const supabase = getSupabaseAdmin();
  const [entries, run] = await Promise.all([
    allRows<BibleEntry>((from, to) =>
      supabase
        .from("story_bible_entries")
        .select("id, kind, name, fields, status, source, evidence, sort_order, verification, verification_quote, verification_source, verification_why, verified_at")
        .eq("bible_id", ensured.bible.id)
        .neq("status", "rejected")
        .order("sort_order", { ascending: true, nullsFirst: false })
        .order("name", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    supabase
      .from("archivist_runs")
      .select("created_at, status, cost_usd, proposed_count, error_message")
      .eq("manuscript_id", manuscriptId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (entries.error) return { ok: false, error: friendly(entries.error.message) };
  return {
    ok: true,
    bible: ensured.bible,
    entries: entries.data,
    lastRun: (run.data as never) ?? null,
  };
}

export async function saveBibleSection(manuscriptId: string, section: BibleSection, text: string) {
  await assertManuscriptAccess(manuscriptId);
  const ensured = await ensureBible(manuscriptId);
  if (!ensured.ok) return ensured;
  const { error } = await getSupabaseAdmin()
    .from("story_bibles")
    .update({ [section]: text, updated_at: new Date().toISOString() })
    .eq("id", ensured.bible.id);
  if (error) return { ok: false as const, error: friendly(error.message) };
  revalidatePath(`/manuscripts/${manuscriptId}/editors/story-bible`);
  return { ok: true as const };
}

export async function saveBibleEntry(
  manuscriptId: string,
  entry: { id?: string; kind: BibleKind; name: string; fields: Record<string, unknown> },
) {
  await assertManuscriptAccess(manuscriptId);
  if (!BIBLE_KINDS.includes(entry.kind)) return { ok: false as const, error: "Unknown section." };
  if (!entry.name.trim()) return { ok: false as const, error: "A name is required." };
  const ensured = await ensureBible(manuscriptId);
  if (!ensured.ok) return ensured;
  const supabase = getSupabaseAdmin();
  const now = new Date().toISOString();
  const row = {
    kind: entry.kind,
    name: entry.name.trim(),
    fields: entry.fields,
    updated_at: now,
    // What the author writes or corrects by hand is the author's own call.
    verification: "author_decision",
    verification_quote: null,
    verification_source: null,
    verification_why: "You wrote or edited this entry yourself.",
    verified_at: now,
  };
  const { error } = entry.id
    ? await supabase.from("story_bible_entries").update(row).eq("id", entry.id).eq("bible_id", ensured.bible.id)
    : await supabase.from("story_bible_entries").insert({ ...row, bible_id: ensured.bible.id, status: "confirmed", source: "author" });
  if (error) return { ok: false as const, error: friendly(error.message) };
  revalidatePath(`/manuscripts/${manuscriptId}/editors/story-bible`);
  return { ok: true as const };
}

/**
 * Author decision on an Archivist proposal. Confirming a proposal for an entry
 * that already exists merges the new facts into it rather than duplicating it.
 */
export async function decideBibleEntry(manuscriptId: string, entryId: string, decision: "confirm" | "reject") {
  await assertManuscriptAccess(manuscriptId);
  const ensured = await ensureBible(manuscriptId);
  if (!ensured.ok) return ensured;
  const supabase = getSupabaseAdmin();
  const { data: p, error } = await supabase
    .from("story_bible_entries")
    .select("id, kind, name, fields, evidence")
    .eq("id", entryId)
    .eq("bible_id", ensured.bible.id)
    .maybeSingle();
  if (error || !p) return { ok: false as const, error: error ? friendly(error.message) : "Entry not found." };

  if (decision === "reject") {
    await supabase.from("story_bible_entries").update({ status: "rejected" }).eq("id", entryId);
  } else {
    const { data: existing } = await supabase
      .from("story_bible_entries")
      .select("id, fields, evidence")
      .eq("bible_id", ensured.bible.id)
      .eq("kind", p.kind)
      .eq("status", "confirmed")
      .ilike("name", p.name)
      .maybeSingle();
    if (existing) {
      const merged: Record<string, unknown> = { ...(existing.fields as Record<string, unknown>) };
      for (const [k, v] of Object.entries(p.fields as Record<string, unknown>)) {
        const cur = merged[k];
        if (Array.isArray(v)) merged[k] = [...new Set([...(Array.isArray(cur) ? cur : []), ...v])];
        else if (typeof v === "string" && v.trim()) {
          merged[k] = typeof cur === "string" && cur.trim() && !cur.includes(v) ? `${cur}\n${v}` : cur || v;
        } else if (cur == null) merged[k] = v;
      }
      const evidence = [...((existing.evidence as unknown[]) ?? []), ...((p.evidence as unknown[]) ?? [])].slice(0, 8);
      await supabase
        .from("story_bible_entries")
        .update({
          fields: merged,
          evidence,
          updated_at: new Date().toISOString(),
          // New facts were merged in, so the entry needs checking again.
          ...(await confirmVerification(manuscriptId, p.evidence as Array<{ excerpt?: string; locator?: string }>, true)),
        })
        .eq("id", existing.id);
      await supabase.from("story_bible_entries").delete().eq("id", entryId);
    } else {
      await supabase
        .from("story_bible_entries")
        .update({
          status: "confirmed",
          ...(await confirmVerification(manuscriptId, p.evidence as Array<{ excerpt?: string; locator?: string }>, false)),
        })
        .eq("id", entryId);
    }
  }
  revalidatePath(`/manuscripts/${manuscriptId}/editors/story-bible`);
  return { ok: true as const };
}

/** Chapter list for running the Archivist a few chapters at a time. */
export async function listArchivistChapters(manuscriptId: string) {
  await assertManuscriptAccess(manuscriptId);
  const ctx = await getManuscriptReviewContext(manuscriptId);
  if (!ctx?.extractedText?.trim()) return { ok: false as const, error: "This manuscript has no text." };
  return {
    ok: true as const,
    chapters: listLineEditorChapterHeadings(ctx.extractedText).map((c) => ({ index: c.index, title: c.title })),
  };
}

/**
 * Run the Archivist and add its findings as proposals. A whole novel in one
 * request runs past the hosting time limit, so callers pass a few chapters at
 * a time; the first batch of a run passes replace=true to clear this book's
 * earlier unreviewed proposals, and later batches merge into what is there.
 */
export async function runArchivistForBible(
  manuscriptId: string,
  approved: boolean,
  opts: { chapterIndices?: number[]; replace?: boolean } = {},
) {
  await assertManuscriptAccess(manuscriptId);
  if (!approved) return { ok: false as const, error: "Approve the AI cost first." };
  const ensured = await ensureBible(manuscriptId);
  if (!ensured.ok) return ensured;
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false as const, error: "ANTHROPIC_API_KEY is not set." };
  const meta = await getManuscriptMeta(manuscriptId);
  const ctx = await getManuscriptReviewContext(manuscriptId);
  if (!meta || !ctx?.extractedText?.trim()) return { ok: false as const, error: "This manuscript has no text." };
  if (!ctx.manuscriptVersionId || !isValidContentHash((ctx.contentHash ?? "").trim())) {
    return { ok: false as const, error: "This manuscript has no current version to read." };
  }
  const m = meta as { series_id?: string | null; series_order?: number | null };
  const supabase = getSupabaseAdmin();
  let passage = ctx.extractedText;
  if (opts.chapterIndices?.length) {
    const wanted = new Set(opts.chapterIndices);
    const picked = listLineEditorChapterHeadings(ctx.extractedText).filter((h) => wanted.has(h.index));
    if (picked.length === 0) return { ok: false as const, error: "Those chapters were not found." };
    passage = picked.map((h) => ctx.extractedText!.slice(h.start, h.end)).join("\n\n");
  }

  let result;
  try {
    result = await executeExpert(
      {
        expert_key: "archivist",
        expert_version_id: ARCHIVIST_DRAFT_EXPERT_VERSION_ID,
        manuscript_id: manuscriptId,
        manuscript_version_id: ctx.manuscriptVersionId,
        content_hash: ctx.contentHash!.trim(),
        mode: "live",
        manuscript_text: passage,
        series_id: m.series_id ?? null,
        series_order: m.series_order ?? null,
        prior_authoritative_manuscript_versions: [],
      },
      {
        pinned: {
          manuscript_id: manuscriptId,
          manuscript_version_id: ctx.manuscriptVersionId,
          content_hash: ctx.contentHash!.trim(),
        },
      },
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : "The Archivist failed.";
    console.error("[archivist] run threw", { manuscriptId, message });
    await supabase.from("archivist_runs").insert({ manuscript_id: manuscriptId, bible_id: ensured.bible.id, status: "failed", error_message: message });
    return { ok: false as const, error: message };
  }

  const r = result as unknown as {
    ok: boolean;
    diagnostics?: string[];
    error_code?: string;
    findings?: unknown[];
    candidate_canon_delta?: unknown[];
    review?: { findings?: unknown[]; canon_delta?: unknown[] } | null;
    cost?: { total_cost_usd?: number };
    provenance?: { model?: string | null };
  };
  const review = r.review ?? { findings: r.findings ?? [], canon_delta: r.candidate_canon_delta ?? [] };
  const bookLabel = m.series_order ? `Book ${m.series_order}` : "This book";
  const proposals = proposalsFromArchivistReview(review, bookLabel);
  const cost = r.cost?.total_cost_usd ?? null;

  if (!r.ok && proposals.length === 0) {
    console.error("[archivist] run failed", { manuscriptId, error_code: r.error_code, diagnostics: r.diagnostics });
    await supabase.from("archivist_runs").insert({
      manuscript_id: manuscriptId,
      bible_id: ensured.bible.id,
      status: "failed",
      cost_usd: cost,
      model: r.provenance?.model ?? null,
      error_message: (r.diagnostics ?? []).join("; ") || r.error_code || "failed",
    });
    return { ok: false as const, error: (r.diagnostics ?? [])[0] ?? `The Archivist failed (${r.error_code ?? "unknown"}).`, cost_usd: cost };
  }

  // On a fresh run, clear this book's earlier unreviewed Archivist proposals;
  // keep everything the author decided.
  const replace = opts.replace ?? !opts.chapterIndices?.length;
  if (replace) {
    await supabase
      .from("story_bible_entries")
      .delete()
      .eq("bible_id", ensured.bible.id)
      .eq("status", "proposed")
      .eq("source", "archivist")
      .eq("source_manuscript_id", manuscriptId);
  }
  // Later batches often re-propose the same person or place: merge into the
  // existing proposal instead of adding a duplicate.
  const { data: existingRows, error: existingError } = await allRows<{
    id: string;
    kind: string;
    name: string;
    fields: Record<string, unknown>;
    evidence: Array<{ excerpt: string; locator?: string }>;
  }>((from, to) =>
    supabase
      .from("story_bible_entries")
      .select("id, kind, name, fields, evidence")
      .eq("bible_id", ensured.bible.id)
      .eq("status", "proposed")
      .eq("source", "archivist")
      .eq("source_manuscript_id", manuscriptId)
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (existingError) return { ok: false as const, error: friendly(existingError.message), cost_usd: cost };
  const { updates, inserts } = mergeProposals(
    existingRows,
    proposals,
  );
  for (const u of updates) {
    await supabase.from("story_bible_entries").update({ fields: u.fields, evidence: u.evidence }).eq("id", u.id);
  }
  if (inserts.length > 0) {
    const { error } = await supabase.from("story_bible_entries").insert(
      inserts.map((p) => ({
        bible_id: ensured.bible.id,
        kind: p.kind,
        name: p.name,
        fields: p.fields,
        evidence: p.evidence,
        status: "proposed",
        source: "archivist",
        source_manuscript_id: manuscriptId,
      })),
    );
    if (error) return { ok: false as const, error: friendly(error.message), cost_usd: cost };
  }
  await supabase.from("archivist_runs").insert({
    manuscript_id: manuscriptId,
    bible_id: ensured.bible.id,
    status: r.ok ? "completed" : "completed_with_warnings",
    cost_usd: cost,
    model: r.provenance?.model ?? null,
    proposed_count: proposals.length,
    error_message: r.ok ? null : (r.diagnostics ?? []).join("; "),
    review_json: review,
  });
  revalidatePath(`/manuscripts/${manuscriptId}/editors/story-bible`);
  return { ok: true as const, proposed: proposals.length, cost_usd: cost };
}

/**
 * Ask the Archivist for workable fixes to one continuity flag: two concrete
 * edits, each an exact passage from the current draft and its replacement.
 * Saved on the flag so they stay; nothing changes until the author picks one.
 */
export async function proposeFlagFixes(
  manuscriptId: string,
  entryId: string,
): Promise<{ ok: true; fixes: FlagFixes } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const ensured = await ensureBible(manuscriptId);
  if (!ensured.ok) return ensured;
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const supabase = getSupabaseAdmin();
  const { data: e, error } = await supabase
    .from("story_bible_entries")
    .select("id, kind, name, fields, evidence")
    .eq("id", entryId)
    .eq("bible_id", ensured.bible.id)
    .maybeSingle();
  if (error || !e) return { ok: false, error: error ? friendly(error.message) : "Flag not found." };
  if (e.kind !== "flag") return { ok: false, error: "Only continuity flags get proposed fixes." };

  const ctx = await getManuscriptReviewContext(manuscriptId);
  const text = ctx?.extractedText ?? "";
  if (!text.trim()) return { ok: false, error: "This book has no readable text yet." };
  const fields = (e.fields ?? {}) as Record<string, unknown>;
  const evidence = ((e.evidence ?? []) as Array<{ excerpt?: string; locator?: string }>)
    .filter((x) => typeof x.excerpt === "string" && x.excerpt.trim())
    .map((x) => ({ excerpt: x.excerpt!.trim(), locator: x.locator }));
  const contexts = [
    ...new Set(evidence.map((x) => contextAround(text, x.excerpt, 1200)).filter((c): c is string => !!c)),
  ].slice(0, 4);
  if (contexts.length === 0) {
    return { ok: false, error: "The passages this flag points to are not in this book's current draft." };
  }
  const detail = [fields.Where ? `Where: ${String(fields.Where)}` : "", String(fields.Detail ?? "")]
    .filter(Boolean)
    .join("\n");

  const model = process.env.REWORK_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const response = await new Anthropic().messages.create({
      model,
      max_tokens: 2000,
      system: FLAG_FIX_SYSTEM,
      messages: [{ role: "user", content: buildFlagFixPrompt({ flagName: e.name, detail, evidence, contexts }) }],
    });
    const raw = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const parsed = parseFlagFixes(raw, text);
    if (!parsed) return { ok: false, error: "The Archivist could not find a fix it could quote exactly. Try again." };
    await supabase
      .from("story_bible_entries")
      .update({ fields: { ...fields, fixes: parsed }, updated_at: new Date().toISOString() })
      .eq("id", entryId);
    revalidatePath(`/manuscripts/${manuscriptId}/editors/story-bible`);
    return { ok: true, fixes: parsed };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "The request failed." };
  }
}

/**
 * Ask the Archivist a continuity question. It answers only from the story
 * bible and the series' own manuscripts, with exact quotes, and reports any
 * contradiction it finds. Nothing is saved unless the author saves a flag.
 */
export async function askArchivist(
  manuscriptId: string,
  question: string,
): Promise<{ ok: true; answer: ArchivistAnswer; cost_usd: number | null; searched: number } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const q = question.trim();
  if (q.length < 4) return { ok: false, error: "Type a question first." };
  if (q.length > 600) return { ok: false, error: "Keep the question under 600 characters." };
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const ensured = await ensureBible(manuscriptId);
  if (!ensured.ok) return ensured;
  const supabase = getSupabaseAdmin();
  const meta = await getManuscriptMeta(manuscriptId);
  if (!meta) return { ok: false, error: "Manuscript not found." };

  const { data: entries, error } = await allRows<AskEntry>((from, to) =>
    supabase
      .from("story_bible_entries")
      .select("kind, name, fields, status")
      .eq("bible_id", ensured.bible.id)
      .in("status", ["confirmed", "proposed"])
      .or("verification.is.null,verification.neq.contradicted")
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (error) return { ok: false, error: friendly(error.message) };

  // Every book in the series this author owns, in reading order; a standalone book reads only itself.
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

  const terms = questionTerms(q, entries);
  const matched = relevantEntries(entries, terms);
  const passages = findPassages(books, terms);
  const series = meta.series_id
    ? ((await supabase.from("series").select("title").eq("id", meta.series_id).maybeSingle()).data as { title?: string } | null)?.title ?? null
    : null;

  const model = process.env.REWORK_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const response = await new Anthropic().messages.create({
      model,
      max_tokens: 2000,
      system: ASK_ARCHIVIST_SYSTEM,
      messages: [
        {
          role: "user",
          content: buildAskPrompt({
            question: q,
            bookTitle: meta.title.replace(/_/g, " "),
            seriesTitle: series,
            books: books.map((b) => ({ title: b.title, order: b.order })),
            entries: matched,
            passages,
          }),
        },
      ],
    });
    const raw = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const answer = parseAskAnswer(raw);
    if (!answer) return { ok: false, error: "The Archivist did not return a usable answer. Try asking again." };
    const cost = estimateCallCostUsd(response.model || model, usageFromAnthropicMessage(response.usage));
    return { ok: true, answer, cost_usd: cost, searched: books.length };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "The request failed." };
  }
}

/** Save a contradiction the Archivist found as a continuity flag, chosen by the author. */
export async function saveArchivistFlag(
  manuscriptId: string,
  flag: { summary: string; quotes: Array<{ label: string; quote: string }> },
) {
  await assertManuscriptAccess(manuscriptId);
  const summary = flag.summary.trim();
  if (!summary) return { ok: false as const, error: "Nothing to save." };
  const ensured = await ensureBible(manuscriptId);
  if (!ensured.ok) return ensured;
  const quotes = flag.quotes.filter((x) => x.quote?.trim()).slice(0, 4);
  const { error } = await getSupabaseAdmin()
    .from("story_bible_entries")
    .insert({
      bible_id: ensured.bible.id,
      kind: "flag",
      name: summary.length > 90 ? `${summary.slice(0, 87)}...` : summary,
      fields: { Where: quotes.map((x) => x.label).filter(Boolean).join("; "), Detail: summary },
      evidence: quotes.map((x) => ({ excerpt: x.quote.trim(), ...(x.label ? { locator: x.label } : {}) })),
      status: "confirmed",
      source: "author",
      updated_at: new Date().toISOString(),
    });
  if (error) return { ok: false as const, error: friendly(error.message) };
  revalidatePath(`/manuscripts/${manuscriptId}/editors/story-bible`);
  return { ok: true as const };
}

/**
 * Add Resolved-Decisions Ledger rows (parsed in the browser from a CSV export)
 * as confirmed "decision" entries. Rows already in the bible with the same
 * name are skipped, so importing the same export twice adds nothing. Sent in
 * batches by the caller to stay under the request size limit.
 */
export async function importDecisionLedgerRows(
  manuscriptId: string,
  rows: Array<{ name: string; fields: Record<string, string> }>,
): Promise<{ ok: true; added: number; alreadyThere: number } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const clean = (Array.isArray(rows) ? rows : [])
    .filter((r) => typeof r?.name === "string" && r.name.trim() && r.fields && typeof r.fields === "object")
    .slice(0, 500);
  if (clean.length === 0) return { ok: false, error: "No ledger rows to add." };
  const ensured = await ensureBible(manuscriptId);
  if (!ensured.ok) return ensured;
  const supabase = getSupabaseAdmin();
  const existing = await allRows<{ name: string }>((from, to) =>
    supabase
      .from("story_bible_entries")
      .select("name")
      .eq("bible_id", ensured.bible.id)
      .eq("kind", "decision")
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (existing.error) return { ok: false, error: friendly(existing.error.message) };
  const have = new Set(existing.data.map((r) => r.name.trim().toLowerCase()));
  const fresh = clean.filter((r) => !have.has(r.name.trim().toLowerCase()));
  if (fresh.length) {
    const now = new Date().toISOString();
    const { error } = await supabase.from("story_bible_entries").insert(
      fresh.map((r) => ({
        bible_id: ensured.bible.id,
        kind: "decision",
        name: r.name.trim().slice(0, 300),
        fields: Object.fromEntries(
          Object.entries(r.fields)
            .filter(([, v]) => typeof v === "string")
            .map(([k, v]) => [k, (v as string).slice(0, 4000)]),
        ),
        status: "confirmed",
        source: "notion_import",
        updated_at: now,
      })),
    );
    if (error) return { ok: false, error: friendly(error.message) };
  }
  revalidatePath(`/manuscripts/${manuscriptId}/editors/story-bible`);
  return { ok: true, added: fresh.length, alreadyThere: clean.length - fresh.length };
}

/** The whole Resolved-Decisions Ledger as CSV text, for download. */
export async function exportDecisionLedgerCsv(manuscriptId: string): Promise<{ ok: true; csv: string; count: number } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const ensured = await ensureBible(manuscriptId);
  if (!ensured.ok) return ensured;
  const { data: rows, error } = await allRows<{ name: string; fields: Record<string, unknown>; status: string }>((from, to) =>
    getSupabaseAdmin()
      .from("story_bible_entries")
      .select("name, fields, status, created_at")
      .eq("bible_id", ensured.bible.id)
      .eq("kind", "decision")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (error) return { ok: false, error: friendly(error.message) };
  const { ledgerCsv } = await import("@/lib/story-bible/ledger-import.ts");
  return { ok: true, csv: ledgerCsv(rows), count: rows.length };
}

/**
 * After a pass is saved: propose the bible updates its changes require (the
 * author's Rules 10 and 11). Additions arrive as proposed entries; an entry
 * made wrong, or already disagreeing with the book, arrives as a continuity
 * flag. Nothing becomes canon until the author approves it.
 */
export async function proposeBibleUpdatesForPass(
  manuscriptId: string,
  changes: Array<{ before: string; after: string; paragraph: number | null; chapter: string | null }>,
): Promise<{ ok: true; proposed: number; cost_usd: number | null } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const list = (Array.isArray(changes) ? changes : [])
    .filter((c) => typeof c?.before === "string" && c.before.trim())
    .slice(0, 200);
  if (list.length === 0) return { ok: true, proposed: 0, cost_usd: null };
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const ensured = await ensureBible(manuscriptId);
  if (!ensured.ok) return ensured;
  const meta = await getManuscriptMeta(manuscriptId);
  const bookTitle = (meta?.title ?? "This book").replace(/_/g, " ").replace(/\s*REVISED[\s\S]*$/i, "").trim();
  const supabase = getSupabaseAdmin();
  const { data, error: bibleError } = await allRows<{ kind: string; name: string; fields: Record<string, unknown> }>((from, to) =>
    supabase
      .from("story_bible_entries")
      .select("kind, name, fields")
      .eq("bible_id", ensured.bible.id)
      .eq("status", "confirmed")
      .not("kind", "in", "(decision,flag)")
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (bibleError) return { ok: false, error: friendly(bibleError.message) };
  const { entriesTouchedBy, buildBiblePassPrompt, parseBiblePassProposals, BIBLE_PASS_SYSTEM } = await import(
    "@/lib/finish-pass/bible-proposals.ts"
  );
  const entries = data.map((e) => ({
    kind: e.kind,
    name: e.name,
    text: Object.values(e.fields ?? {})
      .filter((v): v is string => typeof v === "string")
      .join(" "),
  }));
  const model = process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";
  let raw = "";
  let cost: number | null = null;
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const res = await new Anthropic().messages.create({
      model,
      max_tokens: 4000,
      system: BIBLE_PASS_SYSTEM,
      messages: [{ role: "user", content: buildBiblePassPrompt(bookTitle, list, entriesTouchedBy(list, entries)) }],
    });
    raw = res.content.map((x) => (x.type === "text" ? x.text : "")).join("");
    cost = estimateCallCostUsd(res.model || model, usageFromAnthropicMessage(res.usage));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The Archivist request failed." };
  }
  const proposals = parseBiblePassProposals(raw, bookTitle);
  if (proposals.length) {
    const { error } = await supabase.from("story_bible_entries").insert(
      proposals.map((p) => ({
        bible_id: ensured.bible.id,
        kind: p.kind,
        name: p.name,
        fields: p.fields,
        evidence: p.evidence,
        status: "proposed",
        source: "archivist",
        source_manuscript_id: manuscriptId,
      })),
    );
    if (error) return { ok: false, error: friendly(error.message) };
    revalidatePath(`/manuscripts/${manuscriptId}/editors/story-bible`);
  }
  return { ok: true, proposed: proposals.length, cost_usd: cost };
}


/**
 * Verification fields for a proposal the author confirms: supported when one
 * of its passages is in the books word for word, otherwise not found. A merge
 * adds new facts, so a merged entry is checked again in the next audit.
 */
async function confirmVerification(
  manuscriptId: string,
  evidence: Array<{ excerpt?: string; locator?: string }> | null,
  merged: boolean,
) {
  const now = new Date().toISOString();
  if (merged) {
    return { verification: null, verification_quote: null, verification_source: null, verification_why: null, verified_at: null };
  }
  const { books } = await loadSeriesEvidence(manuscriptId);
  const v = verifyOnConfirm(evidence ?? [], books);
  return {
    verification: v.verification,
    verification_quote: v.quote,
    verification_source: v.source,
    verification_why: v.why,
    verified_at: now,
  };
}

const AUDIT_CONCURRENCY = 3;

/**
 * Bible audit: check confirmed, fact-bearing entries against every book in the
 * series. Each click checks up to AUDIT_MAX_PER_RUN entries not yet checked;
 * "start over" clears earlier results first. Only supported entries and the
 * author's own decisions count as proof afterwards. Nothing is deleted.
 */
export async function auditStoryBible(
  manuscriptId: string,
  startOver = false,
): Promise<
  | { ok: true; checked: number; remaining: number; counts: Record<string, number>; cost_usd: number | null }
  | Fail
> {
  await assertManuscriptAccess(manuscriptId);
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const ensured = await ensureBible(manuscriptId);
  if (!ensured.ok) return ensured;
  const supabase = getSupabaseAdmin();
  if (startOver) {
    const reset = await supabase
      .from("story_bible_entries")
      .update({ verification: null, verification_quote: null, verification_source: null, verification_why: null, verified_at: null })
      .eq("bible_id", ensured.bible.id)
      .eq("status", "confirmed")
      .in("kind", [...AUDIT_KINDS])
      .neq("verification", "author_decision");
    if (reset.error) return { ok: false, error: friendly(reset.error.message) };
  }
  const { data: pending, error } = await allRows<AuditEntry>((from, to) =>
    supabase
      .from("story_bible_entries")
      .select("id, kind, name, fields")
      .eq("bible_id", ensured.bible.id)
      .eq("status", "confirmed")
      .in("kind", [...AUDIT_KINDS])
      .is("verification", null)
      .order("kind")
      .order("name")
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (error) return { ok: false, error: friendly(error.message) };
  const todo = pending.slice(0, AUDIT_MAX_PER_RUN);

  const { books } = await loadSeriesEvidence(manuscriptId);
  if (!books.length) return { ok: false, error: "No book text found for this series. Upload a manuscript first." };
  const seriesTitle = ensured.bible.title;
  const model = process.env.ARCHIVIST_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";
  let cost: number | null = null;
  const results: AuditResult[] = [];
  const batches = auditBatches(todo);
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(AUDIT_CONCURRENCY, batches.length) }, async () => {
      while (next < batches.length) {
        const batch = batches[next++]!;
        const passages = auditEvidence(books, batch);
        try {
          const res = await client.messages
            .stream({
              model,
              max_tokens: 6_000,
              system: BIBLE_AUDIT_SYSTEM,
              messages: [{ role: "user", content: buildAuditPrompt({ seriesTitle, entries: batch, passages }) }],
            })
            .finalMessage();
          const c = estimateCallCostUsd(res.model || model, usageFromAnthropicMessage(res.usage));
          if (c != null) cost = (cost ?? 0) + c;
          results.push(...parseAudit(res.content.map((x) => (x.type === "text" ? x.text : "")).join(""), batch, passages));
        } catch (e) {
          // A failed batch stays unchecked and is picked up by the next run.
          console.error("[bible-audit] batch failed", e instanceof Error ? e.message : e);
        }
      }
    }),
  );

  const now = new Date().toISOString();
  for (const r of results) {
    const { error: upErr } = await supabase
      .from("story_bible_entries")
      .update({
        verification: r.verification,
        verification_quote: r.quote,
        verification_source: r.source,
        verification_why: r.why,
        verified_at: now,
      })
      .eq("id", r.id)
      .eq("bible_id", ensured.bible.id);
    if (upErr) return { ok: false, error: friendly(upErr.message) };
  }

  const all = await allRows<{ verification: string | null }>((from, to) =>
    supabase
      .from("story_bible_entries")
      .select("verification")
      .eq("bible_id", ensured.bible.id)
      .eq("status", "confirmed")
      .in("kind", [...AUDIT_KINDS])
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (all.error) return { ok: false, error: friendly(all.error.message) };
  const counts: Record<string, number> = {};
  for (const r of all.data) {
    const k = r.verification ?? "unchecked";
    counts[k] = (counts[k] ?? 0) + 1;
  }
  revalidatePath(`/manuscripts/${manuscriptId}/editors/story-bible`);
  return { ok: true, checked: results.length, remaining: counts.unchecked ?? 0, counts, cost_usd: cost };
}

/** The author keeps an entry the audit could not back up, as their own decision. */
export async function keepBibleEntryAsDecision(manuscriptId: string, entryId: string) {
  await assertManuscriptAccess(manuscriptId);
  const ensured = await ensureBible(manuscriptId);
  if (!ensured.ok) return ensured;
  const { error } = await getSupabaseAdmin()
    .from("story_bible_entries")
    .update({
      verification: "author_decision",
      verification_why: "You kept this entry as your own decision.",
      verified_at: new Date().toISOString(),
    })
    .eq("id", entryId)
    .eq("bible_id", ensured.bible.id);
  if (error) return { ok: false as const, error: friendly(error.message) };
  revalidatePath(`/manuscripts/${manuscriptId}/editors/story-bible`);
  return { ok: true as const };
}
