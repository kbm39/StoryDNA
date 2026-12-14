import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/dal.ts";
import type { Manuscript } from "@/lib/types";

/** List manuscripts, newest first. Omits the heavy extracted_text column. */
export async function listManuscripts(): Promise<Manuscript[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("manuscripts")
    .select(
      "id, title, original_filename, storage_path, file_size, word_count, status, archived, series_id, series_order, created_at, updated_at",
    )
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  // extracted_text isn't selected here; cast through unknown for the list view.
  return (data ?? []).map((row) => ({ ...row, extracted_text: null })) as Manuscript[];
}
