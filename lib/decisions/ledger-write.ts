import "server-only";

/**
 * Writes the author's settled calls to the decisions ledger in the story bible.
 * Rejections are written when they are made. An accepted edit is written only
 * once it is in the book (see in-book.ts).
 */

import { getSupabaseAdmin } from "@/lib/supabase/server";
import { allRows } from "@/lib/story-bible/all-rows.ts";
import { currentDecisions, type DecisionRecord } from "./decisions.ts";
import { acceptancesNowInBook, bookTitleOf, editIsInDraft, waitsForBook, type ListedEdit } from "./in-book.ts";
import { ledgerEntryForDecision, retiresLedgerEntry, WITHDRAWN_CATEGORY } from "./ledger-entry.ts";

export interface LedgerBook {
  id: string;
  title: string;
  series_id?: string | null;
}

type LedgerDecisionRow = Pick<
  DecisionRecord,
  "finding_key" | "expert_key" | "finding_title" | "excerpt" | "decision" | "chosen_text" | "note" | "created_at"
>;

async function ledgerBibleId(book: LedgerBook): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  const col = book.series_id ? "series_id" : "standalone_manuscript_id";
  const key = book.series_id ?? book.id;
  const found = await supabase.from("story_bibles").select("id").eq(col, key).maybeSingle();
  const id = (found.data as { id?: string } | null)?.id;
  if (id) return id;
  const created = await supabase
    .from("story_bibles")
    .insert({ title: `${bookTitleOf(book.title)} Story Bible`, [col]: key })
    .select("id")
    .single();
  return (created.data as { id?: string } | null)?.id ?? null;
}

interface PriorEntry {
  id: string;
  fields: Record<string, string>;
  status: string;
  updated_at: string | null;
}

async function entryFor(bibleId: string, findingKey: string): Promise<PriorEntry | null> {
  const { data } = await getSupabaseAdmin()
    .from("story_bible_entries")
    .select("id, fields, status, updated_at")
    .eq("bible_id", bibleId)
    .eq("kind", "decision")
    .eq("fields->>Key", findingKey)
    .limit(1)
    .maybeSingle();
  return data as PriorEntry | null;
}

async function retire(prev: PriorEntry, why: string, at: string): Promise<void> {
  await getSupabaseAdmin()
    .from("story_bible_entries")
    .update({ status: "rejected", fields: { ...prev.fields, Detail: `${why} Was: ${prev.fields.Detail ?? ""}` }, updated_at: at })
    .eq("id", prev.id);
}

async function writeEntry(book: LedgerBook, bibleId: string, prev: PriorEntry | null, row: LedgerDecisionRow, versionTitle: string): Promise<void> {
  const now = new Date().toISOString();
  const draft = ledgerEntryForDecision({
    bookTitle: bookTitleOf(book.title),
    versionLabel: versionTitle.replace(/_/g, " "),
    expertKey: row.expert_key,
    findingKey: row.finding_key,
    findingTitle: row.finding_title,
    excerpt: row.excerpt,
    decision: row.decision,
    chosenText: row.chosen_text,
    note: row.note,
    date: now.slice(0, 10),
  });
  if (!draft) return;
  const supabase = getSupabaseAdmin();
  const { error } = prev
    ? await supabase
        .from("story_bible_entries")
        .update({ name: draft.name, fields: draft.fields, status: "confirmed", updated_at: now })
        .eq("id", prev.id)
    : await supabase.from("story_bible_entries").insert({
        bible_id: bibleId,
        kind: "decision",
        name: draft.name,
        fields: draft.fields,
        status: "confirmed",
        source: "author",
        source_manuscript_id: book.id,
        updated_at: now,
      });
  if (error) throw new Error(error.message);
}

/** Bring the ledger in step with a decision the author has just made. */
export async function writeLedgerForDecision(book: LedgerBook, row: LedgerDecisionRow): Promise<void> {
  const waits = waitsForBook(row.decision, row.chosen_text);
  const reopens = retiresLedgerEntry(row.decision);
  if (!waits && !reopens && !ledgerEntryForDecision({
    bookTitle: book.title, versionLabel: null, expertKey: row.expert_key, findingKey: row.finding_key, findingTitle: row.finding_title,
    excerpt: row.excerpt, decision: row.decision, chosenText: row.chosen_text, note: row.note, date: "",
  })) return;
  const bibleId = await ledgerBibleId(book);
  if (!bibleId) return;
  const prev = await entryFor(bibleId, row.finding_key);
  if (reopens) {
    if (prev && prev.status !== "rejected") {
      const now = new Date().toISOString();
      await retire(prev, `Reopened by the author on ${now.slice(0, 10)}; no longer settled.`, now);
    }
    return;
  }
  if (waits) {
    // The author has changed their mind about leaving this passage alone, so
    // the old ruling must not be used against the edit. Dated as the decision
    // is, so the edit can still be written once it is in the book.
    if (prev && prev.status !== "rejected" && prev.fields.Category === WITHDRAWN_CATEGORY) {
      await retire(prev, "The author has since accepted an edit here.", row.created_at);
    }
    return;
  }
  await writeEntry(book, bibleId, prev, row, book.title);
}

/** Every decision on this book, newest one per finding. */
async function decisionsFor(manuscriptId: string): Promise<Map<string, DecisionRecord>> {
  const { data, error } = await allRows<DecisionRecord>((from, to) =>
    getSupabaseAdmin()
      .from("finding_decisions")
      .select("finding_key, finding_id, expert_key, finding_title, excerpt, decision, chosen_text, note, created_at")
      .eq("manuscript_id", manuscriptId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (error) throw new Error(error.message);
  return currentDecisions(data);
}

/** Write the accepted edits that are now in the book. Returns how many were written. */
export async function settleEditsInBook(args: {
  book: LedgerBook;
  /** The draft that shows the edits. */
  versionTitle: string;
  inBook: readonly ListedEdit[];
  waiting: readonly ListedEdit[];
}): Promise<number> {
  if (!args.inBook.length) return 0;
  const settled = acceptancesNowInBook((await decisionsFor(args.book.id)).values(), args.inBook, args.waiting);
  if (!settled.length) return 0;
  const bibleId = await ledgerBibleId(args.book);
  if (!bibleId) return 0;
  let written = 0;
  for (const d of settled) {
    const prev = await entryFor(bibleId, d.finding_key);
    // Written already, or changed by the author since: that stands.
    if (prev?.updated_at && Date.parse(prev.updated_at) > Date.parse(d.created_at)) continue;
    await writeEntry(args.book, bibleId, prev, d, args.versionTitle);
    written++;
  }
  return written;
}

async function listedEdits(manuscriptId: string): Promise<Array<ListedEdit & { id: string }>> {
  const { data, error } = await allRows<ListedEdit & { id: string }>((from, to) =>
    getSupabaseAdmin()
      .from("expert_edit_choices")
      .select("id, expert_key, finding_id, finding_title, before_text, after_text")
      .eq("manuscript_id", manuscriptId)
      .eq("status", "queued")
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (error) throw new Error(error.message);
  return data;
}

/**
 * The author uploaded the next draft of the same book, usually after accepting
 * the tracked changes in Word. Edits the draft shows as made go in the ledger
 * and come off the list. Edits the author left out stay out of both.
 */
export async function settleFromUploadedDraft(book: LedgerBook, versionTitle: string, draftText: string): Promise<void> {
  const edits = await listedEdits(book.id);
  const inBook = edits.filter((e) => editIsInDraft(e, draftText));
  const waiting = edits.filter((e) => !inBook.includes(e));
  await settleEditsInBook({ book, versionTitle, inBook, waiting });
  for (let i = 0; i < inBook.length; i += 100) {
    await getSupabaseAdmin().from("expert_edit_choices").delete().in("id", inBook.slice(i, i + 100).map((e) => e.id));
  }
}

/**
 * The author uploaded a new draft as a separate manuscript. Its edits were
 * chosen on an earlier draft of the same book, so look for the newest one that
 * still has a list. That draft's own list is left as it was.
 */
export async function settleFromNewManuscript(created: { id: string; title: string; ownerId: string }, draftText: string): Promise<void> {
  const name = bookTitleOf(created.title).toLowerCase();
  const { data, error } = await getSupabaseAdmin()
    .from("manuscripts")
    .select("id, title, series_id")
    .eq("owner_id", created.ownerId)
    .neq("id", created.id)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(error.message);
  const earlier = ((data ?? []) as LedgerBook[]).filter((m) => bookTitleOf(m.title).toLowerCase() === name).slice(0, 20);
  for (const book of earlier) {
    const edits = await listedEdits(book.id);
    if (!edits.length) continue;
    const inBook = edits.filter((e) => editIsInDraft(e, draftText));
    await settleEditsInBook({ book, versionTitle: created.title, inBook, waiting: edits.filter((e) => !inBook.includes(e)) });
    return;
  }
}
