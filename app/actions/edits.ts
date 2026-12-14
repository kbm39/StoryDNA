"use server";

import { assertManuscriptAccess, assertSuggestionAccess } from "@/lib/auth/dal.ts";

import { revalidatePath } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getManuscriptText } from "@/lib/reviews";
import { proposeEdits as proposeOpenAI } from "@/lib/ai/openai";
import { proposeEdits as proposeClaude } from "@/lib/ai/anthropic";
import type { EditPair } from "@/lib/ai/shared";
import { queueEditChoice } from "@/app/actions/edit-choices.ts";

export interface ProposeEditsResult {
  ok: boolean;
  edits?: EditPair[];
  note?: string;
  error?: string;
}

export interface ApplyEditsResult {
  ok: boolean;
  appliedCount?: number;
  failed?: EditPair[];
  error?: string;
}

/** Ask the suggestion's model to turn it into concrete find/replace edits. */
export async function proposeEditsForSuggestion(
  suggestionId: string,
  manuscriptId: string,
): Promise<ProposeEditsResult> {
  await assertSuggestionAccess(suggestionId);
  await assertManuscriptAccess(manuscriptId);
  const supabase = getSupabaseAdmin();
  const { data: suggestion, error } = await supabase
    .from("suggestions")
    .select("id, provider, content, issue_id, comment_id")
    .eq("id", suggestionId)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!suggestion) return { ok: false, error: "Suggestion not found." };

  const text = await getManuscriptText(manuscriptId);
  if (!text || !text.trim()) return { ok: false, error: "Manuscript has no text." };

  // A suggestion hangs off either a review issue or an uploaded editorial comment.
  let issueTitle = "this issue";
  if (suggestion.issue_id) {
    const { data: issue } = await supabase
      .from("issues")
      .select("title")
      .eq("id", suggestion.issue_id)
      .maybeSingle();
    issueTitle = issue?.title ?? issueTitle;
  } else if (suggestion.comment_id) {
    const { data: comment } = await supabase
      .from("editorial_comments")
      .select("comment")
      .eq("id", suggestion.comment_id)
      .maybeSingle();
    issueTitle = comment?.comment ?? issueTitle;
  }

  try {
    const fn = suggestion.provider === "openai" ? proposeOpenAI : proposeClaude;
    const result = await fn(issueTitle, suggestion.content, text);
    return { ok: true, edits: result.edits, note: result.note };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Add approved edits to the author's chosen edits. They are applied with
 * every other expert's picks through "Apply all and save as a new draft" (or
 * the tracked-changes download), so the one-edit-per-passage rule and the
 * drafts history cover them too. The Word file is not changed here.
 */
export async function applyEditsToManuscript(
  manuscriptId: string,
  suggestionId: string,
  edits: EditPair[],
): Promise<ApplyEditsResult> {
  await assertManuscriptAccess(manuscriptId);
  await assertSuggestionAccess(suggestionId);
  const clean = edits.filter((e) => e.find?.trim() && typeof e.replace === "string");
  if (clean.length === 0) return { ok: false, error: "No edits to add." };

  let added = 0;
  const failed: EditPair[] = [];
  const reasons = new Set<string>();
  for (const [i, e] of clean.entries()) {
    const res = await queueEditChoice({
      manuscriptId,
      expertKey: "literary_agent",
      findingId: `suggestion:${suggestionId}:${i}`,
      findingTitle: "Literary Agent suggestion",
      before: e.find,
      after: e.replace,
    });
    if (res.ok) added++;
    else {
      failed.push(e);
      reasons.add(res.error);
    }
  }
  if (added === 0) return { ok: false, failed, error: [...reasons].join(" ") || "None of the edits could be added." };

  await getSupabaseAdmin().from("suggestions").update({ applied: true }).eq("id", suggestionId);
  revalidatePath(`/manuscripts/${manuscriptId}`);
  return { ok: true, appliedCount: added, failed };
}
