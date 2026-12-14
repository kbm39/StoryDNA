import { compareDocx } from "@/lib/docx-compare.ts";
import { baseDraftName } from "@/lib/draft-name.ts";
import { getSupabaseAdmin, MANUSCRIPTS_BUCKET } from "@/lib/supabase/server";
import { manuscriptRouteDenied } from "@/lib/auth/dal.ts";

export const maxDuration = 120;

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function asciiName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._ ()-]+/g, "").trim() || "manuscript tracked changes.docx";
}

/**
 * This draft compared with the draft before it, as a Word file with every
 * change shown as a tracked change (a redline). Optional ?from=<versionId>
 * compares against a different earlier draft.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; versionId: string }> },
) {
  const { id, versionId } = await params;
  const denied = await manuscriptRouteDenied(id);
  if (denied) return denied;
  const fromId = new URL(request.url).searchParams.get("from");
  const supabase = getSupabaseAdmin();
  const { data: versions, error } = await supabase
    .from("manuscript_versions")
    .select("id, version_number, storage_path, source_filename")
    .eq("manuscript_id", id)
    .order("version_number", { ascending: true });
  if (error) return new Response(error.message, { status: 500 });
  const list = (versions ?? []) as Array<{ id: string; version_number: number; storage_path: string | null; source_filename: string | null }>;
  const later = list.find((v) => v.id === versionId);
  if (!later?.storage_path) return new Response("Draft not found", { status: 404 });
  const earlier = fromId
    ? list.find((v) => v.id === fromId && v.version_number < later.version_number)
    : [...list].reverse().find((v) => v.version_number < later.version_number);
  if (!earlier?.storage_path) return new Response("There is no earlier draft to compare with.", { status: 404 });

  const [a, b] = await Promise.all([
    supabase.storage.from(MANUSCRIPTS_BUCKET).download(earlier.storage_path),
    supabase.storage.from(MANUSCRIPTS_BUCKET).download(later.storage_path),
  ]);
  if (a.error || !a.data || b.error || !b.data) return new Response("File not found", { status: 404 });

  let result;
  try {
    result = await compareDocx(Buffer.from(await a.data.arrayBuffer()), Buffer.from(await b.data.arrayBuffer()));
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "The comparison failed.", { status: 500 });
  }
  const base = baseDraftName(later.source_filename || "manuscript.docx");
  const name = asciiName(`${base} v${later.version_number} changes from v${earlier.version_number} (tracked).docx`);
  return new Response(new Uint8Array(result.buffer), {
    headers: {
      "Content-Type": DOCX_MIME,
      "Content-Disposition": `attachment; filename="${name}"`,
      "Content-Length": String(result.buffer.byteLength),
      "Cache-Control": "no-store",
    },
  });
}
