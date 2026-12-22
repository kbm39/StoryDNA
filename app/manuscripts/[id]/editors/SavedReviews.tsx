import { getSupabaseAdmin } from "@/lib/supabase/server";
import FindingChoices, { type ChoosableFinding } from "../FindingChoices";
import ApproveAllRecommended from "../ApproveAllRecommended";
import DevFindingFix from "./DevFindingFix.tsx";
import { listDevFixes } from "@/app/actions/dev-fix.ts";
import { findingKey } from "@/lib/decisions/decisions.ts";
import { houseStyle } from "@/lib/dev-fix/dev-fix.ts";

interface SavedFinding {
  finding_id?: string;
  title?: string;
  observation?: string;
  severity?: string;
  issue_type?: string;
  recommendation?: string;
  success_criterion?: string | null;
  manuscript_evidence?: Array<{ excerpt?: string; locator?: string }>;
  suggested_alternatives?: string[];
}

interface SavedReview {
  summary?: string;
  strengths?: string[];
  findings?: SavedFinding[];
  next_step?: string;
}

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Phoenix",
  });
}

async function latest(table: string, manuscriptId: string, limit: number) {
  const { data, error } = await getSupabaseAdmin()
    .from(table)
    .select("id, created_at, review_json, metadata")
    .eq("manuscript_id", manuscriptId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data as Array<{ id: string; created_at: string; review_json: SavedReview; metadata: Record<string, unknown> }>;
}

/** The most recent saved Developmental Editor review, so results survive leaving the page. */
export async function SavedDevelopmentalReview({ manuscriptId }: { manuscriptId: string }) {
  const [row] = await latest("developmental_editor_draft_reviews", manuscriptId, 1);
  if (!row) return null;
  const review = row.review_json ?? {};
  const findings = review.findings ?? [];
  // Saved fixes, so proposals and conversations survive leaving the page.
  const saved = await listDevFixes(manuscriptId).catch(() => null);
  const fixes = saved?.ok ? saved.fixes : {};
  // Done when often repeats the recommendation word for word; show it only when it adds something.
  const sameText = (a?: string | null, b?: string | null) =>
    (a ?? "").replace(/\W+/g, " ").trim().toLowerCase() === (b ?? "").replace(/\W+/g, " ").trim().toLowerCase();
  return (
    <section className="mt-8">
      <h3 className="text-xl">Latest review</h3>
      <p className="mt-0.5 text-sm text-muted">Saved {when(row.created_at)}. {findings.length} findings.</p>
      {review.summary && <p className="mt-3 max-w-[70ch]">{houseStyle(review.summary)}</p>}
      {review.strengths && review.strengths.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-medium">What is working</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
            {review.strengths.map((s, i) => (
              <li key={i}>{houseStyle(s)}</li>
            ))}
          </ul>
        </div>
      )}
      <ol className="mt-6 space-y-6">
        {findings.map((f, i) => (
          <li key={f.finding_id ?? i} className="border-l-2 border-accent/50 pl-4 text-sm">
            <p className="text-xs text-muted">
              {i + 1}. {(f.issue_type ?? "other").replace(/_/g, " ")}
              {f.severity ? `, ${f.severity.toLowerCase()} priority` : ""}
            </p>
            {f.title && <p className="mt-0.5 font-semibold">{houseStyle(f.title)}</p>}
            {f.observation && <p className="mt-1 whitespace-pre-wrap">{houseStyle(f.observation)}</p>}
            {f.manuscript_evidence?.[0]?.excerpt && (
              <blockquote className="mt-2 rounded-md bg-paper p-3 ring-1 ring-rule">
                <p className="text-xs text-muted">
                  As written{f.manuscript_evidence[0].locator ? `, ${f.manuscript_evidence[0].locator}` : ""}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap">{houseStyle(f.manuscript_evidence[0].excerpt)}</p>
              </blockquote>
            )}
            {f.recommendation && (
              <div className="mt-2">
                <p className="text-xs text-muted">Recommendation</p>
                <p className="whitespace-pre-wrap">{houseStyle(f.recommendation)}</p>
              </div>
            )}
            {f.success_criterion &&
              !sameText(f.success_criterion.replace(/^Resolved when the revision does this:\s*/i, ""), f.recommendation) && (
                <p className="mt-2 text-muted">
                  <span className="font-medium text-foreground">Done when: </span>
                  {houseStyle(f.success_criterion.replace(/^Resolved when the revision does this:\s*/i, ""))}
                </p>
              )}
            {f.title && (
              <DevFindingFix
                manuscriptId={manuscriptId}
                source={{ kind: "dev", reviewId: row.id, index: i }}
                initial={fixes[findingKey("developmental_editor", f.title, f.manuscript_evidence?.[0]?.excerpt?.trim() || null)] ?? null}
              />
            )}
          </li>
        ))}
      </ol>
      {review.next_step && (
        <p className="mt-6 text-sm">
          <span className="font-medium">Next step: </span>
          {houseStyle(review.next_step)}
        </p>
      )}
    </section>
  );
}

/** Saved Line Editor runs (each covers one or two chapters), newest first, with choosable options. */
export async function SavedLineEditorReviews({ manuscriptId }: { manuscriptId: string }) {
  const rows = await latest("line_editor_draft_reviews", manuscriptId, 40);
  if (rows.length === 0) return null;
  const total = rows.reduce((n, r) => n + (r.review_json?.findings?.length ?? 0), 0);
  return (
    <section className="mt-8">
      <h3 className="text-xl">Saved Line Editor findings</h3>
      <p className="mt-0.5 text-sm text-muted">
        {rows.length} saved {rows.length === 1 ? "run" : "runs"}, {total} findings. Newest first.
      </p>
      {rows.map((row) => (
        <div key={row.id} className="mt-6">
          <p className="text-sm font-medium">Run saved {when(row.created_at)}</p>
          {row.review_json?.summary && (
            <p className="mt-1 max-w-[70ch] text-sm text-muted">{row.review_json.summary}</p>
          )}
          <ApproveAllRecommended
            manuscriptId={manuscriptId}
            label="Approve all recommended edits in this run"
            findings={(row.review_json?.findings ?? []).map((f, i) => ({
              expertKey: "line_editor",
              finding: { ...(f as ChoosableFinding), finding_id: `${row.id}:${f.finding_id ?? i}` },
            }))}
          />
          <ol className="mt-3 space-y-5">
            {(row.review_json?.findings ?? []).map((f, i) => (
              <FindingChoices
                key={`${row.id}-${f.finding_id ?? i}`}
                manuscriptId={manuscriptId}
                expertKey="line_editor"
                finding={{ ...(f as ChoosableFinding), finding_id: `${row.id}:${f.finding_id ?? i}` }}
                chapterLabel={null}
              />
            ))}
          </ol>
        </div>
      ))}
    </section>
  );
}

const STATUS_WORDS: Record<string, string> = {
  accurate: "accurate",
  credible: "credible",
  plausible_but_unusual: "plausible but unusual",
  context_dependent: "depends on context",
  likely_inaccurate: "likely inaccurate",
  inaccurate: "inaccurate",
  outside_expertise: "needs another specialist",
  insufficient_evidence: "not enough to judge",
};

interface SpecialistFinding extends SavedFinding {
  category?: string;
  realism_status?: string;
  accuracy_status?: string;
  operational_impact?: string;
  research_impact?: string;
  preservation_note?: string;
}

/** A saved Military Expert or Librarian finding in the shape the choices card uses. */
function specialistChoosable(rowId: string, f: SpecialistFinding, i: number): ChoosableFinding {
  const status = f.realism_status ?? f.accuracy_status ?? "";
  const label = [(f.category ?? "").replace(/_/g, " "), STATUS_WORDS[status] ?? status.replace(/_/g, " ")]
    .filter(Boolean)
    .join(", ");
  const impact = f.operational_impact ?? f.research_impact;
  return {
    finding_id: `${rowId}:${f.finding_id ?? i}`,
    title: f.title,
    observation: [f.observation, impact ? `Why it matters: ${impact}` : ""].filter(Boolean).join(" "),
    recommendation: [f.recommendation, f.preservation_note ? `Keep: ${f.preservation_note}` : ""]
      .filter(Boolean)
      .join(" "),
    severity: f.severity,
    issue_type: label || null,
    manuscript_evidence: f.manuscript_evidence ?? [],
    suggested_alternatives: f.suggested_alternatives ?? [],
  };
}

/**
 * Saved Military Expert or Librarian runs, newest first. Findings show in
 * plain words with their quoted passage and choosable fixes (Amendment 004).
 */
export async function SavedSpecialistReviews({
  manuscriptId,
  table,
  expertKey,
  title,
}: {
  manuscriptId: string;
  table: "military_expert_draft_reviews" | "librarian_draft_reviews";
  expertKey: "military_expert" | "librarian";
  title: string;
}) {
  const rows = await latest(table, manuscriptId, 20);
  if (rows.length === 0) return null;
  return (
    <section className="mt-8">
      <h3 className="text-xl">{title}</h3>
      <p className="mt-0.5 text-sm text-muted">
        {rows.length} saved {rows.length === 1 ? "run" : "runs"}. Newest first.
      </p>
      {rows.map((row) => {
        const findings = (row.review_json?.findings ?? []) as SpecialistFinding[];
        return (
          <div key={row.id} className="mt-6">
            <p className="text-sm font-medium">
              Run saved {when(row.created_at)}, {findings.length} findings
            </p>
            {row.review_json?.summary && (
              <p className="mt-1 max-w-[70ch] text-sm text-muted">{row.review_json.summary}</p>
            )}
            <ApproveAllRecommended
              manuscriptId={manuscriptId}
              label="Approve all recommended edits in this run"
              findings={findings.map((f, i) => ({
                expertKey,
                finding: specialistChoosable(row.id, f, i),
                chapterLabel: f.manuscript_evidence?.[0]?.locator ?? null,
              }))}
            />
            <ol className="mt-3 space-y-5">
              {findings.map((f, i) => {
                const finding = specialistChoosable(row.id, f, i);
                return (
                  <FindingChoices
                    key={finding.finding_id}
                    manuscriptId={manuscriptId}
                    expertKey={expertKey}
                    finding={finding}
                    chapterLabel={f.manuscript_evidence?.[0]?.locator ?? null}
                  />
                );
              })}
            </ol>
          </div>
        );
      })}
    </section>
  );
}
