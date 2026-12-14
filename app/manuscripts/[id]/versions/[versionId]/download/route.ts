import { getSupabaseAdmin, MANUSCRIPTS_BUCKET } from "@/lib/supabase/server";
import { draftFileName } from "@/lib/draft-name.ts";
import { manuscriptRouteDenied } from "@/lib/auth/dal.ts";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function asciiName(name: string): string {
  const base = name.replace(/[^a-zA-Z0-9._ ()-]+/g, "").trim() || "manuscript.docx";
  return base.toLowerCase().endsWith(".docx") ? base : `${base}.docx`;
}

/** Download one saved draft of a manuscript as its Word file. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; versionId: string }> },
) {
  const { id, versionId } = await params;
  const denied = await manuscriptRouteDenied(id);
  if (denied) return denied;
  const supabase = getSupabaseAdmin();
  const { data: version, error } = await supabase
    .from("manuscript_versions")
    .select("storage_path, source_filename")
    .eq("id", versionId)
    .eq("manuscript_id", id)
    .maybeSingle();
  if (error) return new Response(error.message, { status: 500 });
  if (!version?.storage_path) return new Response("Draft not found", { status: 404 });

  const { data: blob, error: dlErr } = await supabase.storage.from(MANUSCRIPTS_BUCKET).download(version.storage_path);
  if (dlErr || !blob) return new Response("File not found", { status: 404 });
  const buffer = Buffer.from(await blob.arrayBuffer());
  const name = asciiName(draftFileName(version.source_filename || "manuscript.docx"));

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": DOCX_MIME,
      "Content-Disposition": `attachment; filename="${name}"`,
      "Content-Length": String(buffer.byteLength),
      "Cache-Control": "no-store",
    },
  });
}
