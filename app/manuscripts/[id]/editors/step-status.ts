import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { listReviews } from "@/lib/reviews";
import { resolveAuthoritativeReviewFromList } from "@/lib/authoritative-review-display";
import type { EditorialStepStatus } from "../editorial-steps";

/** Which editors have reviewed this manuscript, for the guide and sidebar. */
export async function loadStepStatus(
  manuscriptId: string,
  currentVersionId: string | null,
): Promise<EditorialStepStatus> {
  const supabase = getSupabaseAdmin();
  const count = async (table: string) => {
    const { count: n, error } = await supabase
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("manuscript_id", manuscriptId);
    return error ? 0 : (n ?? 0);
  };
  const [reviews, developmentalEditorRuns, lineEditorRuns] = await Promise.all([
    listReviews(manuscriptId),
    count("developmental_editor_draft_reviews"),
    count("line_editor_draft_reviews"),
  ]);
  const la = resolveAuthoritativeReviewFromList({
    manuscriptId,
    currentVersionId,
    reviews,
    reviewerType: "commercial",
  });
  return { literaryAgentDone: la.ok, developmentalEditorRuns, lineEditorRuns };
}
