"use server";

import { getSupabaseAdmin, MANUSCRIPTS_BUCKET } from "@/lib/supabase/server";
import { applyTrackedEditsToDocx } from "@/lib/docx-track-changes";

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

export async function queueEditChoice(
  input: QueueEditChoiceInput,
): Promise<Ok<{ choice: EditChoice }> | Fail> {
  const before = input.before?.trim();
  if (!input.manuscriptId || !input.expertKey || !input.findingId) {
    return { ok: false, error: "Missing manuscript, expert or finding." };
  }
  if (!before) return { ok: false, error: "This option has no manuscript text to replace." };
  const after = (input.after ?? "").trim() === "[CUT]" ? "" : (input.after ?? "").trim();

  const supabase = getSupabaseAdmin();
  // Choosing another option for the same passage replaces the earlier choice.
  const { error: delErr } = await supabase
    .from("expert_edit_choices")
    .delete()
    .eq("manuscript_id", input.manuscriptId)
    .eq("expert_key", input.expertKey)
    .eq("finding_id", input.findingId)
    .eq("before_text", before)
    .eq("status", "queued");
  if (delErr) return { ok: false, error: friendly(delErr.message) };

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
  return { ok: true, choice: data as EditChoice };
}

export async function removeEditChoice(
  manuscriptId: string,
  choiceId: string,
): Promise<Ok<object> | Fail> {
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
  let result;
  try {
    result = await applyTrackedEditsToDocx(
      Buffer.from(await blob.arrayBuffer()),
      listed.choices.map((c) => ({ id: c.id, before: c.before_text, after: c.after_text })),
      { author: "StoryDNA" },
    );
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }

  const base = (manuscript.original_filename || manuscript.title || "manuscript")
    .replace(/\.docx$/i, "")
    .replace(/[^a-zA-Z0-9 ._-]/g, "_");
  return {
    ok: true,
    filename: `${base} - StoryDNA tracked changes.docx`,
    base64: result.buffer.toString("base64"),
    appliedCount: result.applied.length,
    failed: result.failed.map((f) => byId.get(f.id)!).filter(Boolean),
  };
}
