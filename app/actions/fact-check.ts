"use server";

import { assertManuscriptAccess } from "@/lib/auth/dal.ts";
import { getManuscriptReviewContext } from "@/lib/reviews.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { gatherExpertFindings } from "@/app/actions/eic-report.ts";
import { runFactChecks, saveFactChecks } from "@/lib/fact-check/run.ts";
import type { FactVerdict } from "@/lib/fact-check/fact-check.ts";

type Fail = { ok: false; error: string };

const MIGRATION_HINT = "Database migration required. Apply supabase/migrations/0052_finding_fact_checks.sql.";
const friendly = (m: string) => (m.includes("finding_fact_checks") ? MIGRATION_HINT : m);

export interface SavedFactCheck {
  finding_key: string;
  expert_key: string;
  target: "finding" | "option";
  option_index: number | null;
  verdict: FactVerdict;
  quote: string | null;
  source: string | null;
  why: string;
}

export interface FactCheckSummary {
  checkedAt: string | null;
  note: string | null;
  costUsd: number | null;
  stale: boolean;
  checks: SavedFactCheck[];
}

/** This book's latest fact check, for the expert pages. */
export async function listFactChecks(manuscriptId: string): Promise<({ ok: true } & FactCheckSummary) | Fail> {
  await assertManuscriptAccess(manuscriptId);
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("finding_fact_checks")
    .select("finding_key, expert_key, target, option_index, verdict, quote, source, why, cost_usd, created_at, manuscript_version_id")
    .eq("manuscript_id", manuscriptId);
  if (error) return { ok: false, error: friendly(error.message) };
  const rows = (data ?? []) as Array<Omit<SavedFactCheck, "target"> & { target: string; cost_usd: number | null; created_at: string; manuscript_version_id: string | null }>;
  const marker = rows.find((r) => r.target === "run") ?? null;
  const cur = await supabase.from("manuscripts").select("current_version_id").eq("id", manuscriptId).maybeSingle();
  const currentVersion = (cur.data as { current_version_id?: string | null } | null)?.current_version_id ?? null;
  const cost = rows.reduce<number | null>((n, r) => (r.cost_usd != null ? (n ?? 0) + Number(r.cost_usd) : n), null);
  return {
    ok: true,
    checkedAt: marker?.created_at ?? null,
    note: marker?.why ?? null,
    costUsd: cost,
    stale: Boolean(marker && currentVersion && marker.manuscript_version_id && marker.manuscript_version_id !== currentVersion),
    checks: rows
      .filter((r) => r.target === "finding" || r.target === "option")
      .map(({ finding_key, expert_key, target, option_index, verdict, quote, source, why }) => ({
        finding_key,
        expert_key,
        target: target as "finding" | "option",
        option_index,
        verdict,
        quote,
        source,
        why,
      })),
  };
}

/** Check every saved finding for this book against the books and the story bible. */
export async function runBookFactCheck(
  manuscriptId: string,
): Promise<({ ok: true; flagged: number; checked: number; booksSearched: number } & FactCheckSummary) | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };
  const gathered = await gatherExpertFindings(manuscriptId);
  if (!gathered) return { ok: false, error: "Manuscript not found." };
  if (gathered.findings.length === 0) return { ok: false, error: "No expert has saved findings for this book yet." };
  const draftText = (await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "";
  const model = process.env.EIC_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";
  const run = await runFactChecks({ manuscriptId, title: gathered.title, findings: gathered.findings, draftText, model });
  const saved = await saveFactChecks(manuscriptId, gathered.currentVersionId, run);
  if (!saved.ok) return { ok: false, error: friendly(saved.error) };
  const listed = await listFactChecks(manuscriptId);
  if (!listed.ok) return listed;
  const flagged = new Set(run.checks.map((c) => c.finding_key)).size;
  return { ...listed, ok: true, flagged, checked: run.checkedFindings, booksSearched: run.booksSearched };
}
