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

function friendly(message: string): string {
  return message.includes("expert_edit_choices") ? MIGRATION_HINT : message;
}

export async function listEditChoices(
  manuscriptId: string,
): Promise<Ok<{ choices: EditChoice[] }> | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!manuscriptId) return { ok: false, error: "A manuscript id is required." };
  const { data, error } = await getSupabaseAdmin()
    .from("expert_edit_choices")
    .select("id, expert_key, finding_id, finding_title, chapter_label, before_text, after_text, created_at")
    .eq("manuscript_id", manuscriptId)
    .eq("status", "queued")
    .order("created_at", { ascending: true });
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, choices: (data ?? []) as EditChoice[] };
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
  const replaced = overlapping
    .filter((c) => !(c.expert_key === input.expertKey && c.finding_id === input.findingId))
    .map((c) => ({ expert_key: c.expert_key, finding_title: c.finding_title }));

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
  return { ok: true, choice: data as EditChoice, replaced };
}

export async function removeEditChoice(
  manuscriptId: string,
  choiceId: string,
): Promise<Ok<object> | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const { error } = await getSupabaseAdmin()
    .from("expert_edit_choices")
    .delete()
    .eq("id", choiceId)
    .eq("manuscript_id", manuscriptId);
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true };
}

export async function exportTrackedChangesDocx(
  manuscriptId: string,
): Promise<
  | Ok<{ filename: string; base64: string; appliedCount: number; failed: EditChoice[] }>
  | Fail
> {
  await assertManuscriptAccess(manuscriptId);
  const listed = await listEditChoices(manuscriptId);
  if (!listed.ok) return listed;
  if (listed.choices.length === 0) return { ok: false, error: "No chosen edits to export yet." };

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
  const { kept } = dedupeChoices(listed.choices);
  let result;
  try {
    result = await applyTrackedEditsToDocx(
      Buffer.from(await blob.arrayBuffer()),
      kept.map((c) => ({ id: c.id, before: c.before_text, after: c.after_text })),
      { author: "Galleywright" },
    );
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }

  const base = (manuscript.original_filename || manuscript.title || "manuscript")
    .replace(/\.docx$/i, "")
    .replace(/[^a-zA-Z0-9 ._-]/g, "_");
  return {
    ok: true,
    filename: `${base} - Galleywright tracked changes.docx`,
    base64: result.buffer.toString("base64"),
    appliedCount: result.applied.length,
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
): Promise<Ok<{ versionNumber: number; appliedCount: number; failed: EditChoice[] }> | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const listed = await listEditChoices(manuscriptId);
  if (!listed.ok) return listed;
  if (listed.choices.length === 0) return { ok: false, error: "No chosen edits to apply yet." };

  const supabase = getSupabaseAdmin();
  const { data: manuscript, error } = await supabase
    .from("manuscripts")
    .select("storage_path, original_filename, title, current_version_id")
    .eq("id", manuscriptId)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!manuscript?.storage_path) return { ok: false, error: "Manuscript file not found." };

  const { data: blob, error: dlErr } = await supabase.storage.from(MANUSCRIPTS_BUCKET).download(manuscript.storage_path);
  if (dlErr || !blob) return { ok: false, error: `Could not load the .docx: ${dlErr?.message ?? "missing file"}` };

  const byId = new Map(listed.choices.map((c) => [c.id, c]));
  // Never apply two edits to the same passage; the later choice wins.
  const { kept, dropped } = dedupeChoices(listed.choices);
  let result;
  try {
    result = await applyTrackedEditsToDocx(
      Buffer.from(await blob.arrayBuffer()),
      kept.map((c) => ({ id: c.id, before: c.before_text, after: c.after_text })),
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
  const filename = `${baseName} (Galleywright v${versionNumber}).docx`;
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
    .in("id", [...result.applied.map((a) => a.id), ...dropped.map((d) => d.choice.id)]);
  revalidatePath(`/manuscripts/${manuscriptId}`, "layout");

  return {
    ok: true,
    versionNumber,
    appliedCount: result.applied.length,
    failed: result.failed.map((f) => byId.get(f.id)!).filter(Boolean),
  };
}
