import { getSupabaseAdmin } from "@/lib/supabase/server";
import FindingChoices, { type ChoosableFinding } from "../FindingChoices";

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
  return (
    <section className="mt-8">
      <h3 className="text-xl">Latest review</h3>
      <p className="mt-0.5 text-sm text-muted">Saved {when(row.created_at)}. {findings.length} findings.</p>
      {review.summary && <p className="mt-3 max-w-[70ch]">{review.summary}</p>}
      {review.strengths && review.strengths.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-medium">What is working</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
            {review.strengths.map((s, i) => (
              <li key={i}>{s}</li>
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
            {f.title && <p className="mt-0.5 font-semibold">{f.title}</p>}
            {f.observation && <p className="mt-1 whitespace-pre-wrap">{f.observation}</p>}
            {f.manuscript_evidence?.[0]?.excerpt && (
              <blockquote className="mt-2 rounded-md bg-paper p-3 ring-1 ring-rule">
                <p className="text-xs text-muted">
                  As written{f.manuscript_evidence[0].locator ? `, ${f.manuscript_evidence[0].locator}` : ""}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap">{f.manuscript_evidence[0].excerpt}</p>
              </blockquote>
            )}
            {f.recommendation && (
              <div className="mt-2">
                <p className="text-xs text-muted">Recommendation</p>
                <p className="whitespace-pre-wrap">{f.recommendation}</p>
              </div>
            )}
            {f.success_criterion && (
              <p className="mt-2 text-muted">
                <span className="font-medium text-foreground">Done when: </span>
                {f.success_criterion.replace(/^Resolved when the revision does this:\s*/i, "")}
              </p>
            )}
          </li>
        ))}
      </ol>
      {review.next_step && (
        <p className="mt-6 text-sm">
          <span className="font-medium">Next step: </span>
          {review.next_step}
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
