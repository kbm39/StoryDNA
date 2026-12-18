import "server-only";

import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/dal.ts";
import { getManuscriptMeta } from "@/lib/reviews";
import { fieldText } from "@/lib/story-bible/kinds";
import { SCREEN_ADAPTATION_KEY } from "@/lib/screen-adaptation/screen-adaptation.ts";
import { screenContextBlock, type ScreenContextInput } from "./screen-docs.ts";

const BIBLE_KINDS = ["character", "location", "organization", "timeline", "rule", "decision", "equipment"];

async function confirmedBible(where: { series_id: string } | { standalone_manuscript_id: string }) {
  const supabase = getSupabaseAdmin();
  const [col, key] = Object.entries(where)[0] as [string, string];
  const bible = await supabase.from("story_bibles").select("id").eq(col, key).maybeSingle();
  const bibleId = (bible.data as { id?: string } | null)?.id;
  if (!bibleId) return [];
  const { data } = await supabase
    .from("story_bible_entries")
    .select("kind, name, fields")
    .eq("bible_id", bibleId)
    .eq("status", "confirmed")
    .or("verification.is.null,verification.neq.contradicted")
    .in("kind", BIBLE_KINDS)
    .order("kind")
    .limit(300);
  return ((data ?? []) as Array<{ kind: string; name: string; fields: Record<string, unknown> }>).map((e) => ({
    kind: e.kind,
    name: e.name,
    summary: Object.entries(e.fields ?? {})
      .filter(([k]) => k !== "fixes")
      .map(([k, v]) => `${k}: ${fieldText(v)}`)
      .filter((s) => !s.endsWith(": "))
      .join("; "),
  }));
}

async function latestSeasonMap(manuscriptId: string): Promise<ScreenContextInput["map"]> {
  const { data } = await getSupabaseAdmin()
    .from("expert_passes")
    .select("notes")
    .eq("manuscript_id", manuscriptId)
    .eq("expert_key", SCREEN_ADAPTATION_KEY)
    .order("created_at", { ascending: false })
    .limit(20);
  const row = ((data ?? []) as Array<{ notes: { kind?: string; map?: unknown } | null }>).find(
    (r) => r.notes?.kind === "map",
  );
  const map = row?.notes?.map as
    | { logline?: string; pitch?: string; episodes?: Array<{ number?: number; title?: string; summary?: string }> }
    | undefined;
  if (!map?.logline) return null;
  return {
    logline: map.logline,
    pitch: map.pitch ?? "",
    episodes: (map.episodes ?? []).map((e, i) => ({
      number: e.number ?? i + 1,
      title: e.title ?? "",
      summary: e.summary ?? "",
    })),
  };
}

async function author(): Promise<Pick<ScreenContextInput, "authorName" | "authorEmail">> {
  const user = await getCurrentUser();
  return { authorName: user?.name ?? null, authorEmail: user?.email ?? null };
}

/** Context for a single book's treatment or deck: its bible, its season map and the author. */
export async function bookScreenContext(manuscriptId: string): Promise<string> {
  const meta = await getManuscriptMeta(manuscriptId);
  const seriesId = (meta as { series_id?: string | null } | null)?.series_id ?? null;
  const [bible, map, who] = await Promise.all([
    confirmedBible(seriesId ? { series_id: seriesId } : { standalone_manuscript_id: manuscriptId }),
    latestSeasonMap(manuscriptId),
    author(),
  ]);
  return screenContextBlock({ bible, map, ...who });
}

/** Context for a whole series: the series bible and the author. */
export async function seriesScreenContext(seriesId: string): Promise<string> {
  const [bible, who] = await Promise.all([confirmedBible({ series_id: seriesId }), author()]);
  return screenContextBlock({ bible, map: null, ...who });
}
