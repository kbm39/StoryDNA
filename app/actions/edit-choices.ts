"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";

import { createHash } from "node:crypto";
import mammoth from "mammoth";
import { revalidatePath } from "next/cache";
import { getSupabaseAdmin, MANUSCRIPTS_BUCKET } from "@/lib/supabase/server";
import { applyTrackedEditsToDocx } from "@/lib/docx-track-changes";
import { readDocxSourceWordCount } from "@/lib/docx-properties";
import { countManuscriptWords } from "@/lib/word-count";
import { dedupeChoices, passageInDraft, passagesOverlap } from "@/lib/edit-choices/overlap.ts";
import { getManuscriptReviewContext } from "@/lib/reviews.ts";
import { baseDraftName } from "@/lib/draft-name.ts";
import {
  buildChangeLog,
  countWords,
  dashReport,
  nextRevisedName,
  pacificTimestamp,
  paragraphNumber,
  paragraphsOf,
  type AppliedChange,
  type DecidedNoChange,
} from "@/lib/finish-pass/change-log.ts";
import { uploadToDrive, type DriveResult } from "@/lib/drive/upload.ts";
import { editAlreadyInDraft } from "@/lib/edit-choices/recommended.ts";
import { findingKey, SETTLED_AGAINST } from "@/lib/decisions/decisions.ts";
import { loadCurrentDecisions, recordDecision } from "@/app/actions/decisions.ts";
import { settleEditsInBook } from "@/lib/decisions/ledger-write.ts";
import { matchQuoteStyle } from "@/lib/story-check/mechanics.ts";
import { checkKey, clearedForBook, currentCheck, draftKey, type StoryCheck } from "@/lib/story-check/story-check.ts";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/**
 * Author-chosen expert alternatives (Constitution Amendment 004).
 * Choosing queues a BEFORE/AFTER pair; the export returns the manuscript .docx
 * with every queued choice as a Word tracked change. The stored manuscript is
 * never modified.
 */

export interface EditChoice {
  id: string;
  expert_key: string;
  finding_id: string;
  finding_title: string | null;
  chapter_label: string | null;
  before_text: string;
  after_text: string;
  created_at: string;
  /** Whole-story verdict for this wording in the current draft; null when it has not been checked. */
  story_check?: StoryCheck | null;
}

export interface QueueEditChoiceInput {
  manuscriptId: string;
  expertKey: string;
  findingId: string;
  findingTitle?: string | null;
  chapterLabel?: string | null;
  before: string;
  after: string;
}

type Ok<T> = { ok: true } & T;
type Fail = { ok: false; error: string };

const MIGRATION_HINT =
  "Database migration required. Apply supabase/migrations/0033_expert_edit_choices.sql.";

const STORY_CHECK_HINT =
  "The whole-story check needs a database update. Apply supabase/migrations/0058_story_check.sql.";

function friendly(message: string): string {
  if (message.includes("story_check")) return STORY_CHECK_HINT;
  return message.includes("expert_edit_choices") ? MIGRATION_HINT : message;
}

const CHOICE_COLUMNS =
  "id, expert_key, finding_id, finding_title, chapter_label, before_text, after_text, created_at";

/**
 * The author's chosen edits, oldest first, each with its whole-story verdict
 * when that verdict is still about this wording in the current draft.
 */
export async function listEditChoices(
  manuscriptId: string,
): Promise<Ok<{ choices: EditChoice[]; draftName: string | null; storyCheckReady: boolean }> | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!manuscriptId) return { ok: false, error: "A manuscript id is required." };
  const read = (columns: string) =>
    getSupabaseAdmin()
      .from("expert_edit_choices")
      .select(columns)
      .eq("manuscript_id", manuscriptId)
      .eq("status", "queued")
      .order("created_at", { ascending: true });
  let storyCheckReady = true;
  let res = await read(`${CHOICE_COLUMNS}, story_check`);
  if (res.error?.message.includes("story_check")) {
    // The database update has not been applied yet: the list still works.
    storyCheckReady = false;
    res = await read(CHOICE_COLUMNS);
  }
  if (res.error) return { ok: false, error: friendly(res.error.message) };
  const rows = (res.data ?? []) as unknown as EditChoice[];
  if (!rows.length) return { ok: true, choices: [], draftName: null, storyCheckReady };

  const { data: m } = await getSupabaseAdmin()
    .from("manuscripts")
    .select("original_filename, title")
    .eq("id", manuscriptId)
    .maybeSingle();
  const named = m as { original_filename?: string | null; title?: string | null } | null;
  const hash = draftKey((await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "");
  return {
    ok: true,
    draftName: named?.original_filename || named?.title || null,
    storyCheckReady,
    choices: rows.map((c) => ({ ...c, story_check: currentCheck(c.story_check, hash, c.before_text, c.after_text) })),
  };
}

/**
 * Which chosen edits may go into the book. Unchecked edits go in only when the
 * author asked to skip the check; held and reworked ones wait for the author.
 */
function sortByStoryCheck(choices: EditChoice[], includeUnchecked: boolean): { go: EditChoice[]; waiting: number; unchecked: number } {
  const go: EditChoice[] = [];
  let waiting = 0;
  let unchecked = 0;
  for (const c of choices) {
    if (!c.story_check) {
      unchecked++;
      if (includeUnchecked) go.push(c);
    } else if (clearedForBook(c.story_check)) go.push(c);
    else waiting++;
  }
  return { go, waiting, unchecked };
}

const NOT_CHECKED = "These edits have not been read against the whole story yet. Run the check first.";
const NONE_CLEARED = "Every chosen edit is waiting for your decision below, so there is nothing to put in the book yet.";

/**
 * The acceptance on file for a queued edit. Its passage can be longer than the
 * edit's, when only some words of it change, so it is found by overlap, or by
 * the finding when one plan made several edits. New
 * decisions must be written under its passage, or the ledger keeps both.
 */
async function acceptanceFor(manuscriptId: string, c: Pick<EditChoice, "expert_key" | "finding_id" | "finding_title" | "before_text">) {
  for (const d of (await loadCurrentDecisions(manuscriptId)).values()) {
    if (d.decision !== "accepted" && d.decision !== "accepted_modified") continue;
    if (d.expert_key !== c.expert_key || (d.finding_title ?? "") !== (c.finding_title ?? "").slice(0, 500)) continue;
    if ((d.finding_id && d.finding_id === c.finding_id) || (d.excerpt && passagesOverlap(d.excerpt, c.before_text))) return d;
  }
  return null;
}

/** Take the managing editor's new wording for an edit that did not fit the story. */
export async function acceptStoryRework(manuscriptId: string, choiceId: string): Promise<Ok<object> | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const listed = await listEditChoices(manuscriptId);
  if (!listed.ok) return listed;
  const c = listed.choices.find((x) => x.id === choiceId);
  const check = c?.story_check;
  if (!c || !check || check.verdict !== "reworked" || check.rework === null) {
    return { ok: false, error: "That new wording is no longer on file. Run the check again." };
  }
  const hash = draftKey((await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "");
  const fits: StoryCheck = { verdict: "fits", why: "", proof: null, proof_source: null, rework: null, key: checkKey(hash, c.before_text, check.rework) };
  const { error } = await getSupabaseAdmin()
    .from("expert_edit_choices")
    .update({ after_text: check.rework, story_check: fits })
    .eq("id", choiceId)
    .eq("manuscript_id", manuscriptId);
  if (error) return { ok: false, error: friendly(error.message) };
  const prior = await acceptanceFor(manuscriptId, c);
  await recordDecision({
    manuscriptId,
    expertKey: c.expert_key,
    findingId: c.finding_id,
    findingTitle: c.finding_title,
    excerpt: prior?.excerpt ?? c.before_text,
    decision: "accepted_modified",
    chosenText: check.rework || "[cut]",
    note: `Whole-story check: ${check.why}`,
  });
  return { ok: true };
}

/** The author overrules the check and uses the edit as written. */
export async function overruleStoryCheck(manuscriptId: string, choiceId: string): Promise<Ok<object> | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const listed = await listEditChoices(manuscriptId);
  if (!listed.ok) return listed;
  const check = listed.choices.find((x) => x.id === choiceId)?.story_check;
  if (!check) return { ok: false, error: "That check is no longer on file. Run it again." };
  const { error } = await getSupabaseAdmin()
    .from("expert_edit_choices")
    .update({ story_check: { ...check, overruled: true } })
    .eq("id", choiceId)
    .eq("manuscript_id", manuscriptId);
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true };
}

/**
 * For each quoted passage, whether it is still in the current draft. Expert
 * pages use this to mark findings whose passage was already changed, so the
 * same fix is not offered again after a saved round.
 */
export async function passagesInCurrentDraft(manuscriptId: string, passages: string[]): Promise<boolean[]> {
  await assertManuscriptAccess(manuscriptId);
  const text = (await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "";
  if (!text.trim()) return passages.map(() => true);
  return passages.slice(0, 2000).map((p) => passageInDraft(p, text));
}

export async function queueEditChoice(
  input: QueueEditChoiceInput,
): Promise<Ok<{ choice: EditChoice; replaced: Array<{ expert_key: string; finding_title: string | null }> }> | Fail> {
  await assertManuscriptAccess(input.manuscriptId);
  const before = input.before?.trim();
  if (!input.manuscriptId || !input.expertKey || !input.findingId) {
    return { ok: false, error: "Missing manuscript, expert or finding." };
  }
  if (!before) return { ok: false, error: "This option has no manuscript text to replace." };
  const after = (input.after ?? "").trim() === "[CUT]" ? "" : (input.after ?? "").trim();

  // A passage already changed in an earlier round must not be edited again.
  const ctx = await getManuscriptReviewContext(input.manuscriptId);
  if (ctx?.extractedText?.trim() && !passageInDraft(before, ctx.extractedText)) {
    return {
      ok: false,
      error:
        "This passage has already changed in your current draft, most likely from an edit you saved in an earlier round, so this fix can't be applied.",
    };
  }

  const supabase = getSupabaseAdmin();
  // One edit per passage: a new choice replaces any queued choice, from this or
  // another expert, that covers the same words.
  const queued = await listEditChoices(input.manuscriptId);
  if (!queued.ok) return queued;
  const overlapping = queued.choices.filter((c) => passagesOverlap(c.before_text, before));
  if (overlapping.length) {
    const { error: delErr } = await supabase
      .from("expert_edit_choices")
      .delete()
      .in("id", overlapping.map((c) => c.id));
    if (delErr) return { ok: false, error: friendly(delErr.message) };
  }
  const displaced = overlapping.filter((c) => !(c.expert_key === input.expertKey && c.finding_id === input.findingId));
  const replaced = displaced.map((c) => ({ expert_key: c.expert_key, finding_title: c.finding_title }));

  const { data, error } = await supabase
    .from("expert_edit_choices")
    .insert({
      manuscript_id: input.manuscriptId,
      expert_key: input.expertKey,
      finding_id: input.findingId,
      finding_title: input.findingTitle ?? null,
      chapter_label: input.chapterLabel ?? null,
      before_text: before,
      after_text: after,
    })
    .select("id, expert_key, finding_id, finding_title, chapter_label, before_text, after_text, created_at")
    .single();
  if (error) return { ok: false, error: friendly(error.message) };
  // The edit this one replaced will not go into the book, so its finding (or
  // the whole plan it belonged to) is no longer settled.
  for (const c of displaced) {
    const prior = await acceptanceFor(input.manuscriptId, c);
    if (!prior) continue;
    await recordDecision({
      manuscriptId: input.manuscriptId,
      expertKey: c.expert_key,
      findingId: c.finding_id,
      findingTitle: c.finding_title,
      excerpt: prior.excerpt,
      decision: "reopened",
      note: "Another chosen edit replaced this one before it went into the book.",
    });
  }
  return { ok: true, choice: data as EditChoice, replaced };
}

/**
 * Take an edit off the list. Its acceptance comes out of the decisions ledger
 * too, or the ledger would go on saying the author settled on wording that
 * never went into the book. "Leave the book as is" is a ruling of its own, so
 * it is recorded as one.
 */
export async function removeEditChoice(
  manuscriptId: string,
  choiceId: string,
  options: { leaveAsIs?: boolean } = {},
): Promise<Ok<object> | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const listed = await listEditChoices(manuscriptId);
  const c = listed.ok ? listed.choices.find((x) => x.id === choiceId) : undefined;
  const { error } = await getSupabaseAdmin()
    .from("expert_edit_choices")
    .delete()
    .eq("id", choiceId)
    .eq("manuscript_id", manuscriptId);
  if (error) return { ok: false, error: friendly(error.message) };
  if (c) {
    const prior = await acceptanceFor(manuscriptId, c);
    if (prior || options.leaveAsIs) {
      const why = c.story_check?.why;
      await recordDecision({
        manuscriptId,
        expertKey: c.expert_key,
        findingId: c.finding_id,
        findingTitle: c.finding_title,
        excerpt: prior?.excerpt ?? c.before_text,
        decision: options.leaveAsIs ? "rejected" : "reopened",
        note: options.leaveAsIs ? `The author left the book as is.${why ? ` Whole-story check: ${why}` : ""}` : "The edit was taken off the list before it went into the book.",
      });
    }
  }
  return { ok: true };
}

export async function exportTrackedChangesDocx(
  manuscriptId: string,
  options: { includeUnchecked?: boolean } = {},
): Promise<
  | Ok<{ filename: string; base64: string; appliedCount: number; alreadyAppliedCount: number; waitingCount: number; failed: EditChoice[] }>
  | Fail
> {
  await assertManuscriptAccess(manuscriptId);
  const listed = await listEditChoices(manuscriptId);
  if (!listed.ok) return listed;
  if (listed.choices.length === 0) return { ok: false, error: "No chosen edits to export yet." };
  const sorted = sortByStoryCheck(listed.choices, options.includeUnchecked === true);
  if (sorted.unchecked && !options.includeUnchecked) return { ok: false, error: NOT_CHECKED };
  if (!sorted.go.length) return { ok: false, error: NONE_CLEARED };
  const draftText = (await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "";

  const supabase = getSupabaseAdmin();
  const { data: manuscript, error } = await supabase
    .from("manuscripts")
    .select("storage_path, original_filename, title")
    .eq("id", manuscriptId)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!manuscript?.storage_path) return { ok: false, error: "Manuscript file not found." };

  const { data: blob, error: dlErr } = await supabase.storage
    .from(MANUSCRIPTS_BUCKET)
    .download(manuscript.storage_path);
  if (dlErr || !blob) {
    return { ok: false, error: `Could not load the .docx: ${dlErr?.message ?? "missing file"}` };
  }

  const byId = new Map(listed.choices.map((c) => [c.id, c]));
  const { kept } = dedupeChoices(sorted.go);
  let result;
  try {
    result = await applyTrackedEditsToDocx(
      Buffer.from(await blob.arrayBuffer()),
      kept.map((c) => ({ id: c.id, before: c.before_text, after: matchQuoteStyle(c.after_text, draftText) })),
      { author: "Galleywright" },
    );
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }

  // Choices whose added words are already in this draft were applied in an
  // earlier round. They are cleared so they are never written twice.
  if (result.alreadyApplied.length) {
    await getSupabaseAdmin()
      .from("expert_edit_choices")
      .delete()
      .in("id", result.alreadyApplied.map((a) => a.id));
  }

  const base = (manuscript.original_filename || manuscript.title || "manuscript")
    .replace(/\.docx$/i, "")
    .replace(/[^a-zA-Z0-9 ._-]/g, "_");
  return {
    ok: true,
    filename: `${base} - Galleywright tracked changes.docx`,
    base64: result.buffer.toString("base64"),
    appliedCount: result.applied.length,
    alreadyAppliedCount: result.alreadyApplied.length,
    waitingCount: sorted.waiting,
    failed: result.failed.map((f) => byId.get(f.id)!).filter(Boolean),
  };
}


/**
 * Apply every chosen edit directly (as if accepted in Word) and save the
 * result as the manuscript's next version. The previous version is kept, so
 * this can be undone by switching back. Applied choices leave the list; any
 * that could not be found word for word stay so the author can see them.
 */
export async function saveChoicesAsNewVersion(
  manuscriptId: string,
  options: { includeUnchecked?: boolean } = {},
): Promise<Ok<{ versionNumber: number; appliedCount: number; waitingCount: number; failed: EditChoice[]; pass: FinishedPass }> | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const listed = await listEditChoices(manuscriptId);
  if (!listed.ok) return listed;
  if (listed.choices.length === 0) return { ok: false, error: "No chosen edits to apply yet." };
  const sorted = sortByStoryCheck(listed.choices, options.includeUnchecked === true);
  if (sorted.unchecked && !options.includeUnchecked) return { ok: false, error: NOT_CHECKED };
  if (!sorted.go.length) return { ok: false, error: NONE_CLEARED };

  const supabase = getSupabaseAdmin();
  const { data: manuscript, error } = await supabase
    .from("manuscripts")
    .select("storage_path, original_filename, title, series_id, current_version_id")
    .eq("id", manuscriptId)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!manuscript?.storage_path) return { ok: false, error: "Manuscript file not found." };

  const { data: blob, error: dlErr } = await supabase.storage.from(MANUSCRIPTS_BUCKET).download(manuscript.storage_path);
  if (dlErr || !blob) return { ok: false, error: `Could not load the .docx: ${dlErr?.message ?? "missing file"}` };

  const baseText = (await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "";
  const byId = new Map(listed.choices.map((c) => [c.id, c]));
  // Never apply two edits to the same passage; the later choice wins.
  const { kept, dropped } = dedupeChoices(sorted.go);
  let result;
  try {
    result = await applyTrackedEditsToDocx(
      Buffer.from(await blob.arrayBuffer()),
      kept.map((c) => ({ id: c.id, before: c.before_text, after: matchQuoteStyle(c.after_text, baseText) })),
      { mode: "accepted" },
    );
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  if (result.applied.length === 0) {
    return { ok: false, error: "None of the chosen edits could be found word for word in the current Word file, so nothing was changed." };
  }

  let extractedText: string;
  try {
    extractedText = (await mammoth.extractRawText({ buffer: result.buffer })).value ?? "";
  } catch {
    return { ok: false, error: "The edited file could not be read back. Nothing was saved." };
  }

  const { data: last } = await supabase
    .from("manuscript_versions")
    .select("version_number")
    .eq("manuscript_id", manuscriptId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  const versionNumber = ((last as { version_number?: number } | null)?.version_number ?? 0) + 1;

  const baseName = baseDraftName(manuscript.original_filename || `${manuscript.title || "manuscript"}.docx`);
  const newName = nextRevisedName(baseName, versionNumber);
  const filename = `${newName}.docx`;
  const storagePath = `${manuscriptId}/v${versionNumber}-${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const { error: upErr } = await supabase.storage
    .from(MANUSCRIPTS_BUCKET)
    .upload(storagePath, result.buffer, { contentType: DOCX_MIME, upsert: false });
  if (upErr) return { ok: false, error: `Storage upload failed: ${upErr.message}` };

  const titles = result.applied.map((a) => byId.get(a.id)?.finding_title).filter(Boolean);
  const { data: version, error: insErr } = await supabase
    .from("manuscript_versions")
    .insert({
      manuscript_id: manuscriptId,
      version_number: versionNumber,
      label: `Galleywright edits applied (${result.applied.length})`,
      source_filename: filename,
      storage_path: storagePath,
      file_size: result.buffer.length,
      extracted_text: extractedText,
      word_count: countManuscriptWords(extractedText),
      source_document_word_count: await readDocxSourceWordCount(result.buffer),
      character_count: extractedText.length,
      content_hash: createHash("sha256").update(extractedText, "utf8").digest("hex"),
      supersedes_version_id: manuscript.current_version_id,
      notes: `Applied ${result.applied.length} chosen expert edits: ${titles.slice(0, 40).join("; ")}`.slice(0, 4000),
    })
    .select("id")
    .single();
  if (insErr || !version) {
    await supabase.storage.from(MANUSCRIPTS_BUCKET).remove([storagePath]);
    return { ok: false, error: `Saving the new version failed: ${insErr?.message ?? "unknown error"}` };
  }

  const { error: curErr } = await supabase
    .from("manuscripts")
    .update({ current_version_id: (version as { id: string }).id })
    .eq("id", manuscriptId);
  if (curErr) return { ok: false, error: `The new version was saved but could not be made current: ${curErr.message}` };

  await supabase
    .from("expert_edit_choices")
    .delete()
    .in("id", [
      ...result.applied.map((a) => a.id),
      ...result.alreadyApplied.map((a) => a.id),
      ...dropped.map((d) => d.choice.id),
    ]);
  revalidatePath(`/manuscripts/${manuscriptId}`, "layout");

  // These edits are now in the book, so the ledger may record them. Best
  // effort: the draft is already saved.
  try {
    const inBook = new Set([...result.applied, ...result.alreadyApplied].map((a) => a.id));
    await settleEditsInBook({
      book: { id: manuscriptId, title: manuscript.title, series_id: manuscript.series_id },
      versionTitle: newName,
      inBook: listed.choices.filter((c) => inBook.has(c.id)),
      waiting: listed.choices.filter((c) => !inBook.has(c.id)),
    });
  } catch {
    /* ledger write is best effort */
  }

  const failed = result.failed.map((f) => byId.get(f.id)!).filter(Boolean);
  const pass = await finishPass({
    manuscriptId,
    baseName,
    newName,
    baseText,
    newText: extractedText,
    baseVersionId: manuscript.current_version_id as string | null,
    applied: result.applied.map((a) => byId.get(a.id)!).filter(Boolean),
    failed,
    docx: result.buffer,
    storagePath,
  });

  return {
    ok: true,
    versionNumber,
    appliedCount: result.applied.length,
    waitingCount: sorted.waiting,
    failed,
    pass,
  };
}

const EXPERT_NAMES: Record<string, string> = {
  literary_agent: "Literary Agent",
  developmental_editor: "Developmental Editor",
  line_editor: "Line Editor",
  military_expert: "Military Expert",
  librarian: "Librarian",
  humanizer: "Humanizer",
  medical_expert: "Medical Expert",
  us_law_enforcement: "US Law Enforcement Expert",
  romance_expert: "Romance Expert",
  archivist: "Archivist",
};

export interface FinishedPass {
  newName: string;
  changeLog: string;
  checks: { paragraphsBefore: number; paragraphsAfter: number; dashCount: number; failedCount: number };
  summary: { decisionsRecorded: number; ledgerEntries: number; bibleProposalsWaiting: number };
  drive: DriveResult;
  /** What changed, for the bible check that follows. */
  changes: Array<{ before: string; after: string; paragraph: number | null; chapter: string | null }>;
}

/**
 * After the new version is saved: write the change log next to it, run the
 * checks, upload both files to Drive when set up, and gather the end-of-pass
 * summary. Never fails the save; problems are reported in the result.
 */
async function finishPass(args: {
  manuscriptId: string;
  baseName: string;
  newName: string;
  baseText: string;
  newText: string;
  baseVersionId: string | null;
  applied: EditChoice[];
  failed: EditChoice[];
  docx: Buffer;
  storagePath: string;
}): Promise<FinishedPass> {
  const supabase = getSupabaseAdmin();
  const baseParas = paragraphsOf(args.baseText);
  const newParas = paragraphsOf(args.newText);
  const dashes = dashReport(args.newText);

  let since: string | null = null;
  if (args.baseVersionId) {
    const { data } = await supabase.from("manuscript_versions").select("created_at").eq("id", args.baseVersionId).maybeSingle();
    since = (data as { created_at?: string } | null)?.created_at ?? null;
  }
  let decisionsQuery = supabase
    .from("finding_decisions")
    .select("expert_key, finding_title, decision, note, created_at")
    .eq("manuscript_id", args.manuscriptId)
    .order("created_at", { ascending: true })
    .limit(2000);
  if (since) decisionsQuery = decisionsQuery.gte("created_at", since);
  const { data: decs } = await decisionsQuery;
  const decisions = (decs ?? []) as Array<{ expert_key: string; finding_title: string | null; decision: string; note: string | null }>;
  const decidedNoChange: DecidedNoChange[] = decisions
    .filter((d) => d.decision === "rejected" || d.decision === "suppressed")
    .map((d) => ({
      expert: EXPERT_NAMES[d.expert_key] ?? d.expert_key,
      findingTitle: d.finding_title,
      decision: d.decision === "suppressed" ? "rejected, never raise again" : "left as is",
      note: d.note,
    }));

  const applied: AppliedChange[] = args.applied.map((c) => ({
    expert: EXPERT_NAMES[c.expert_key] ?? c.expert_key,
    findingTitle: c.finding_title,
    chapter: c.chapter_label,
    before: c.before_text,
    after: c.after_text,
    paragraph: paragraphNumber(baseParas, c.before_text),
  }));

  const changeLog = buildChangeLog({
    newName: args.newName,
    baseName: args.baseName,
    generated: pacificTimestamp(new Date()),
    applied,
    decidedNoChange,
    checks: {
      paragraphsBefore: baseParas.length,
      paragraphsAfter: newParas.length,
      wordsBefore: countWords(args.baseText),
      wordsAfter: countWords(args.newText),
      dashCount: dashes.count,
      dashSamples: dashes.samples,
      failed: args.failed.map((f) => ({ findingTitle: f.finding_title, before: f.before_text })),
    },
  });

  const logPath = args.storagePath.replace(/\.docx$/i, "") + "_change_log.txt";
  await supabase.storage
    .from(MANUSCRIPTS_BUCKET)
    .upload(logPath, Buffer.from(changeLog, "utf8"), { contentType: "text/plain; charset=utf-8", upsert: true });

  // End-of-pass summary.
  const meta = await supabase.from("manuscripts").select("series_id").eq("id", args.manuscriptId).maybeSingle();
  const seriesId = (meta.data as { series_id?: string | null } | null)?.series_id ?? null;
  const bible = await supabase
    .from("story_bibles")
    .select("id")
    .eq(seriesId ? "series_id" : "standalone_manuscript_id", seriesId ?? args.manuscriptId)
    .maybeSingle();
  const bibleId = (bible.data as { id?: string } | null)?.id ?? null;
  let ledgerEntries = 0;
  let bibleProposalsWaiting = 0;
  if (bibleId) {
    let lq = supabase
      .from("story_bible_entries")
      .select("id", { count: "exact", head: true })
      .eq("bible_id", bibleId)
      .eq("kind", "decision")
      .eq("source_manuscript_id", args.manuscriptId);
    if (since) lq = lq.gte("updated_at", since);
    ledgerEntries = (await lq).count ?? 0;
    bibleProposalsWaiting =
      (await supabase.from("story_bible_entries").select("id", { count: "exact", head: true }).eq("bible_id", bibleId).eq("status", "proposed")).count ?? 0;
  }

  const drive = await uploadToDrive([
    { name: `${args.newName}.docx`, mime: DOCX_MIME, body: args.docx },
    { name: `${args.newName}_change_log.txt`, mime: "text/plain", body: Buffer.from(changeLog, "utf8") },
  ]);

  return {
    newName: args.newName,
    changeLog,
    checks: { paragraphsBefore: baseParas.length, paragraphsAfter: newParas.length, dashCount: dashes.count, failedCount: args.failed.length },
    summary: { decisionsRecorded: decisions.length, ledgerEntries, bibleProposalsWaiting },
    drive,
    changes: applied.map((c) => ({ before: c.before, after: c.after, paragraph: c.paragraph, chapter: c.chapter })),
  };
}

export interface RecommendedChoiceInput {
  expertKey: string;
  findingId: string;
  findingTitle?: string | null;
  chapterLabel?: string | null;
  before: string;
  /** The finding's recommended option ("[CUT]" to cut). */
  after: string;
}

export interface ApproveAllResult {
  queued: number;
  /** Already chosen for this finding, or another chosen edit covers the same passage. */
  alreadyChosen: number;
  /** The author rejected, deferred or silenced the finding earlier. */
  decidedAgainst: number;
  /** The passage is no longer in the current draft, or the edit is already in it. */
  notInDraft: number;
}

/**
 * Approve every recommended edit in one step. Each finding's recommended option
 * is queued exactly as if the author had pressed "Use this", so the Word export
 * shows it as a tracked change the author accepts or rejects in Word.
 *
 * Findings the author already decided against, passages already changed in the
 * draft, and passages that already have a chosen edit are left alone: a bulk
 * approval never overrides a choice the author made by hand.
 */
export async function queueRecommendedChoices(
  manuscriptId: string,
  items: RecommendedChoiceInput[],
): Promise<Ok<ApproveAllResult> | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!manuscriptId) return { ok: false, error: "A manuscript id is required." };

  const ctx = await getManuscriptReviewContext(manuscriptId);
  const draftText = ctx?.extractedText ?? "";
  const queued = await listEditChoices(manuscriptId);
  if (!queued.ok) return queued;
  const decisions = await loadCurrentDecisions(manuscriptId);

  const result: ApproveAllResult = { queued: 0, alreadyChosen: 0, decidedAgainst: 0, notInDraft: 0 };
  const taken = [...queued.choices.map((c) => c.before_text)];
  const rows: Array<Record<string, string | null>> = [];
  const accepted: RecommendedChoiceInput[] = [];

  for (const item of items.slice(0, 2000)) {
    const before = item.before?.trim();
    const rawAfter = (item.after ?? "").trim();
    if (!before || !rawAfter || !item.expertKey || !item.findingId) continue;
    const after = rawAfter === "[CUT]" ? "" : rawAfter;

    const decision = decisions.get(findingKey(item.expertKey, item.findingTitle, before));
    if (decision && SETTLED_AGAINST.includes(decision.decision)) {
      result.decidedAgainst++;
      continue;
    }
    if (draftText.trim() && (!passageInDraft(before, draftText) || editAlreadyInDraft(before, after, draftText))) {
      result.notInDraft++;
      continue;
    }
    if (taken.some((t) => passagesOverlap(t, before))) {
      result.alreadyChosen++;
      continue;
    }
    taken.push(before);
    rows.push({
      manuscript_id: manuscriptId,
      expert_key: item.expertKey,
      finding_id: item.findingId,
      finding_title: item.findingTitle ?? null,
      chapter_label: item.chapterLabel ?? null,
      before_text: before,
      after_text: after,
    });
    accepted.push({ ...item, before, after: rawAfter });
  }

  if (rows.length) {
    const { error } = await getSupabaseAdmin().from("expert_edit_choices").insert(rows);
    if (error) return { ok: false, error: friendly(error.message) };
    result.queued = rows.length;
    // Record each approval the same way a single "Use this" does. Best effort:
    // the queued edits are already saved.
    for (let i = 0; i < accepted.length; i += 10) {
      await Promise.allSettled(
        accepted.slice(i, i + 10).map((a) =>
          recordDecision({
            manuscriptId,
            expertKey: a.expertKey,
            findingId: a.findingId,
            findingTitle: a.findingTitle ?? null,
            excerpt: a.before,
            decision: "accepted",
            chosenText: a.after,
          }),
        ),
      );
    }
  }
  revalidatePath(`/manuscripts/${manuscriptId}`, "layout");
  return { ok: true, ...result };
}
