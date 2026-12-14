import { getSupabaseAdmin } from "@/lib/supabase/server";
import SectionIntro from "../SectionIntro";
import { manuscriptPageAccess } from "@/lib/auth/dal.ts";

export const dynamic = "force-dynamic";

interface VersionRow {
  id: string;
  version_number: number;
  label: string | null;
  source_filename: string | null;
  word_count: number | null;
  notes: string | null;
  created_at: string;
}

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default async function DraftsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await manuscriptPageAccess(id);
  const supabase = getSupabaseAdmin();
  const [{ data: manuscript }, { data: versions }] = await Promise.all([
    supabase.from("manuscripts").select("current_version_id").eq("id", id).maybeSingle(),
    supabase
      .from("manuscript_versions")
      .select("id, version_number, label, source_filename, word_count, notes, created_at")
      .eq("manuscript_id", id)
      .order("version_number", { ascending: false }),
  ]);
  const currentId = (manuscript as { current_version_id?: string | null } | null)?.current_version_id ?? null;
  const rows = (versions ?? []) as VersionRow[];
  const current = rows.find((v) => v.id === currentId) ?? rows[0];

  return (
    <div>
      <SectionIntro title="Your drafts">
        Every version of this book: the files you uploaded and each draft saved with &ldquo;Apply all and save as a
        new draft.&rdquo; The current draft is the one every expert and the Editor-in-Chief read. Earlier drafts
        are kept, so you can always download one. &ldquo;With tracked changes&rdquo; gives you that draft compared
        with the one before it, every change shown in red in Word, so you can review, accept or reject each one.
      </SectionIntro>

      {current && (
        <section className="mb-6 rounded-lg border border-accent/30 bg-paper p-4">
          <p className="text-xs text-black/55">Current draft</p>
          <p className="font-semibold">
            Version {current.version_number}
            {current.label ? `: ${current.label}` : ""}
          </p>
          <p className="text-sm text-black/60">
            Saved {when(current.created_at)}
            {current.word_count ? `, ${current.word_count.toLocaleString("en-US")} words` : ""}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <a
              href={`/manuscripts/${id}/versions/${current.id}/download`}
              className="inline-block rounded bg-accent px-3 py-1.5 text-sm font-medium text-white"
            >
              Download current draft (Word)
            </a>
            {rows.some((v) => v.version_number < current.version_number) && (
              <a href={`/manuscripts/${id}/versions/${current.id}/redline`} className="text-sm underline">
                Download with tracked changes from the draft before it
              </a>
            )}
          </div>
        </section>
      )}

      {rows.length === 0 ? (
        <p className="text-sm">No drafts saved yet.</p>
      ) : (
        <ol className="space-y-3">
          {rows.map((v) => (
            <li key={v.id} className="rounded border border-black/10 p-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">
                  Version {v.version_number}
                  {v.label ? `: ${v.label}` : ""}
                  {v.id === current?.id && <span className="ml-2 rounded bg-accent/15 px-1.5 py-0.5 text-xs text-accent">current</span>}
                </p>
                <span className="flex gap-3">
                  <a href={`/manuscripts/${id}/versions/${v.id}/download`} className="underline">
                    Download
                  </a>
                  {rows.some((o) => o.version_number < v.version_number) && (
                    <a href={`/manuscripts/${id}/versions/${v.id}/redline`} className="underline">
                      With tracked changes
                    </a>
                  )}
                </span>
              </div>
              <p className="text-xs text-black/55">
                {when(v.created_at)}
                {v.word_count ? `, ${v.word_count.toLocaleString("en-US")} words` : ""}
                {v.source_filename ? `, ${v.source_filename}` : ""}
              </p>
              {v.notes && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-black/60">What changed</summary>
                  <p className="mt-1 text-xs text-black/70">{v.notes}</p>
                </details>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
