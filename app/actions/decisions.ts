"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";

import { currentDecisions, findingKey, type Decision, type DecisionRecord } from "@/lib/decisions/decisions.ts";
import { getManuscriptMeta } from "@/lib/reviews.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { ledgerEntryForDecision, retiresLedgerEntry } from "@/lib/decisions/ledger-entry.ts";

type Fail = { ok: false; error: string };

const MIGRATION_HINT = "Database migration required. Apply supabase/migrations/0048_finding_decisions.sql.";
const friendly = (m: string) => (m.includes("finding_decisions") ? MIGRATION_HINT : m);
const DECISIONS: Decision[] = ["accepted", "accepted_modified", "rejected", "deferred", "reopened", "suppressed", "raised_again"];

/** Every decision the author has made on this book, newest first. */
export async function listDecisionRecords(manuscriptId: string): Promise<{ ok: true; records: DecisionRecord[] } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const { data, error } = await getSupabaseAdmin()
    .from("finding_decisions")
    .select("finding_key, finding_id, expert_key, finding_title, excerpt, decision, chosen_text, note, created_at")
    .eq("manuscript_id", manuscriptId)
    .order("created_at", { ascending: false })
    .limit(5000);
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, records: (data ?? []) as DecisionRecord[] };
}

/** Current decision per finding (reopened findings are left out). */
export async function loadCurrentDecisions(manuscriptId: string): Promise<Map<string, DecisionRecord>> {
  await assertManuscriptAccess(manuscriptId);
  const res = await listDecisionRecords(manuscriptId);
  return res.ok ? currentDecisions(res.records) : new Map();
}

export async function recordDecision(input: {
  manuscriptId: string;
  expertKey: string;
  findingId?: string | null;
  findingTitle?: string | null;
  excerpt?: string | null;
  decision: Decision;
  chosenText?: string | null;
  note?: string | null;
}): Promise<{ ok: true; record: DecisionRecord } | Fail> {
  await assertManuscriptAccess(input.manuscriptId);
  if (!DECISIONS.includes(input.decision)) return { ok: false, error: "Unknown decision." };
  const meta = await getManuscriptMeta(input.manuscriptId);
  if (!meta) return { ok: false, error: "Manuscript not found." };
  const row = {
    manuscript_id: input.manuscriptId,
    manuscript_version_id: meta.current_version_id ?? null,
    finding_key: findingKey(input.expertKey, input.findingTitle, input.excerpt),
    expert_key: input.expertKey,
    finding_id: input.findingId ?? null,
    finding_title: input.findingTitle?.slice(0, 500) ?? null,
    excerpt: input.excerpt?.slice(0, 2000) ?? null,
    decision: input.decision,
    chosen_text: input.chosenText?.slice(0, 4000) ?? null,
    note: input.note?.trim().slice(0, 2000) || null,
  };
  const { data, error } = await getSupabaseAdmin()
    .from("finding_decisions")
    .insert(row)
    .select("finding_key, finding_id, expert_key, finding_title, excerpt, decision, chosen_text, note, created_at")
    .single();
  if (error) return { ok: false, error: friendly(error.message) };
  // Keep the Resolved-Decisions Ledger in the story bible in step. Best effort:
  // the decision itself is already saved, so a ledger hiccup never undoes it.
  try {
    await writeLedgerForDecision(meta, row);
  } catch {
    /* ledger write is best effort */
  }
  return { ok: true, record: data as DecisionRecord };
}

/** Book title without the version suffix, e.g. "Price of Redemption". */
function bookTitleOf(title: string): string {
  return title.replace(/_/g, " ").replace(/\s*\(text\)\s*$/i, "").replace(/\s*REVISED[\s\S]*$/i, "").trim() || title;
}

async function ledgerBibleId(meta: { id: string; title: string; series_id?: string | null }): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  const col = meta.series_id ? "series_id" : "standalone_manuscript_id";
  const key = meta.series_id ?? meta.id;
  const found = await supabase.from("story_bibles").select("id").eq(col, key).maybeSingle();
  const id = (found.data as { id?: string } | null)?.id;
  if (id) return id;
  const created = await supabase
    .from("story_bibles")
    .insert({ title: `${bookTitleOf(meta.title)} Story Bible`, [col]: key })
    .select("id")
    .single();
  return (created.data as { id?: string } | null)?.id ?? null;
}

async function writeLedgerForDecision(
  meta: { id: string; title: string; series_id?: string | null },
  row: {
    finding_key: string;
    expert_key: string;
    finding_title: string | null;
    excerpt: string | null;
    decision: Decision;
    chosen_text: string | null;
    note: string | null;
  },
): Promise<void> {
  const supabase = getSupabaseAdmin();
  const today = new Date().toISOString().slice(0, 10);
  const draft = ledgerEntryForDecision({
    bookTitle: bookTitleOf(meta.title),
    versionLabel: meta.title.replace(/_/g, " "),
    expertKey: row.expert_key,
    findingKey: row.finding_key,
    findingTitle: row.finding_title,
    excerpt: row.excerpt,
    decision: row.decision,
    chosenText: row.chosen_text,
    note: row.note,
    date: today,
  });
  const retire = retiresLedgerEntry(row.decision);
  if (!draft && !retire) return;
  const bibleId = await ledgerBibleId(meta);
  if (!bibleId) return;
  const existing = await supabase
    .from("story_bible_entries")
    .select("id, fields")
    .eq("bible_id", bibleId)
    .eq("kind", "decision")
    .eq("fields->>Key", row.finding_key)
    .limit(1)
    .maybeSingle();
  const prev = existing.data as { id: string; fields: Record<string, string> } | null;
  const now = new Date().toISOString();
  if (retire) {
    if (!prev) return;
    await supabase
      .from("story_bible_entries")
      .update({
        status: "rejected",
        fields: { ...prev.fields, Detail: `Reopened by the author on ${today}; no longer settled. Was: ${prev.fields.Detail ?? ""}` },
        updated_at: now,
      })
      .eq("id", prev.id);
    return;
  }
  if (!draft) return;
  if (prev) {
    await supabase
      .from("story_bible_entries")
      .update({ name: draft.name, fields: draft.fields, status: "confirmed", updated_at: now })
      .eq("id", prev.id);
  } else {
    await supabase.from("story_bible_entries").insert({
      bible_id: bibleId,
      kind: "decision",
      name: draft.name,
      fields: draft.fields,
      status: "confirmed",
      source: "author",
      source_manuscript_id: meta.id,
      updated_at: now,
    });
  }
}
