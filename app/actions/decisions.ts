"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";

import { currentDecisions, findingKey, type Decision, type DecisionRecord } from "@/lib/decisions/decisions.ts";
import { getManuscriptMeta } from "@/lib/reviews.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { writeLedgerForDecision } from "@/lib/decisions/ledger-write.ts";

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
  // Keep the Resolved-Decisions Ledger in the story bible in step. An accepted
  // edit is not written yet: it waits until it is in the book. Best effort:
  // the decision itself is already saved, so a ledger hiccup never undoes it.
  try {
    await writeLedgerForDecision(meta, data as DecisionRecord);
  } catch {
    /* ledger write is best effort */
  }
  return { ok: true, record: data as DecisionRecord };
}
