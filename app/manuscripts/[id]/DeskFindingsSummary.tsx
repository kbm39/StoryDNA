import Link from "next/link";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export interface DeskFinding {
  expert: "Developmental Editor" | "Line Editor";
  title: string;
  severity: string | null;
}

/** Findings from the latest desk runs, so the Issues page is the one list of what needs fixing. */
export async function loadDeskFindings(manuscriptId: string): Promise<DeskFinding[]> {
  const supabase = getSupabaseAdmin();
  const pull = async (table: string, expert: DeskFinding["expert"], limit: number) => {
    const { data, error } = await supabase
      .from(table)
      .select("review_json, created_at")
      .eq("manuscript_id", manuscriptId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error || !data) return [] as DeskFinding[];
    return data.flatMap((row) => {
      const findings = (row.review_json as { findings?: unknown[] } | null)?.findings ?? [];
      return findings.map((f) => {
        const x = (f ?? {}) as { title?: unknown; observation?: unknown; severity?: unknown };
        return {
          expert,
          title: String(x.title || x.observation || "Untitled finding"),
          severity: typeof x.severity === "string" ? x.severity : null,
        };
      });
    });
  };
  const [de, le] = await Promise.all([
    pull("developmental_editor_draft_reviews", "Developmental Editor", 1),
    pull("line_editor_draft_reviews", "Line Editor", 20),
  ]);
  return [...de, ...le];
}

export default function DeskFindingsSummary({
  manuscriptId,
  findings,
}: {
  manuscriptId: string;
  findings: DeskFinding[];
}) {
  const desk = `/manuscripts/${manuscriptId}/editors`;
  return (
    <div className="mt-10">
      <h3 className="text-lg">From the editorial desk</h3>
      {findings.length === 0 ? (
        <p className="mt-1 text-sm text-muted">
          No findings from the Developmental or Line Editor yet. Run them from the{" "}
          <Link href={desk} className="text-accent hover:underline">
            editorial desk
          </Link>
          .
        </p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {findings.map((f, i) => (
            <li key={i} className="flex flex-wrap items-baseline gap-x-3 text-sm">
              <Link
                href={`${desk}/${f.expert === "Line Editor" ? "line-editor" : "developmental-editor"}`}
                className="text-xs text-accent hover:underline"
              >
                {f.expert}
              </Link>
              <span>{f.title}</span>
              {f.severity && <span className="text-xs text-muted">{f.severity.toLowerCase()} priority</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
