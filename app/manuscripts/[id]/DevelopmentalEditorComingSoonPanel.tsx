import type { DevelopmentalBrief } from "@/experts/developmental-editor/contracts";
import DevelopmentalEditorDryDraftRunner from "./DevelopmentalEditorDryDraftRunner";

/**
 * Coming Soon Developmental Editor intake panel.
 * Shows prioritized Literary Agent handoff items; optional local hard-capped dry draft.
 */
export default function DevelopmentalEditorComingSoonPanel({
  brief,
  manuscriptId,
  dryDraftUiAllowed,
}: {
  brief: DevelopmentalBrief;
  manuscriptId: string;
  dryDraftUiAllowed: boolean;
}) {
  if (brief.entry_count === 0) return null;

  return (
    <div id="developmental-editor-brief" className="mt-8">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-semibold">Developmental Editor · intake brief</h3>
        <span className="rounded-full border border-emerald-500/30 bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          Certified
        </span>
      </div>
      <p className="mb-3 text-sm text-black/55 dark:text-white/55">
        Prioritized structural items routed from the Literary Agent review. Developmental Editor is
        certified and selectable on Expert Team, but Expert Team Run does not start it — only
        Literary Agent Publishing Workflow launches from that button. Live Execute Expert exists in
        the library (hard-capped, non-authoritative) and is not surfaced here as a review column yet.
        {dryDraftUiAllowed
          ? " Local hard-capped dry drafts below are non-authoritative and are not saved as reviews."
          : " Offline hard-capped dry drafts (`npm run draft:developmental-editor`) are non-authoritative CLI artifacts only."}
      </p>
      <p className="mb-4 text-xs text-black/45 dark:text-white/45">
        {brief.memo_recommendation && brief.memo_recommendation !== "UNKNOWN" ? (
          <>
            Memo decision: <span className="font-medium">{brief.memo_recommendation}</span>
            {" · "}
          </>
        ) : null}
        {brief.entry_count} prioritized item{brief.entry_count === 1 ? "" : "s"}
      </p>

      <ol className="space-y-3">
        {brief.entries.map((entry) => (
          <li
            key={entry.issue_id}
            className="rounded-xl border border-black/10 bg-paper p-4 shadow-sm dark:border-white/15 dark:bg-white/5"
          >
            <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded bg-accent/15 px-1.5 py-0.5 font-medium text-accent">
                #{entry.priority_rank}
              </span>
              {entry.severity && (
                <span className="rounded bg-black/[.06] px-1.5 py-0.5 dark:bg-white/10">
                  {entry.severity}
                </span>
              )}
              {entry.issue_type !== "other" && (
                <span className="rounded bg-black/[.06] px-1.5 py-0.5 dark:bg-white/10">
                  {entry.issue_type}
                </span>
              )}
              {entry.source_section && (
                <span className="text-black/45 dark:text-white/45">{entry.source_section}</span>
              )}
            </div>
            <p className="font-medium">{entry.text}</p>
            {entry.success_criterion && (
              <p className="mt-1 text-sm text-black/60 dark:text-white/60">
                <span className="font-medium">Fixed =</span>{" "}
                <span className="italic">{entry.success_criterion}</span>
              </p>
            )}
            {entry.linked_candidate_count > 0 && (
              <p className="mt-2 text-[11px] text-black/45 dark:text-white/45">
                {entry.linked_candidate_count} linked revision candidate
                {entry.linked_candidate_count === 1 ? "" : "s"}
              </p>
            )}
          </li>
        ))}
      </ol>

      {brief.memo_section_excerpts.length > 0 && (
        <div className="mt-4 rounded-md border border-black/10 bg-black/[.02] p-3 text-xs text-black/60 dark:border-white/10 dark:bg-white/[.03] dark:text-white/60">
          <p className="mb-1 font-medium text-black/70 dark:text-white/70">Memo excerpts</p>
          <ul className="list-disc space-y-1 pl-4">
            {brief.memo_section_excerpts.map((excerpt) => (
              <li key={excerpt.slice(0, 48)}>{excerpt}</li>
            ))}
          </ul>
        </div>
      )}

      {dryDraftUiAllowed ? (
        <DevelopmentalEditorDryDraftRunner manuscriptId={manuscriptId} />
      ) : null}
    </div>
  );
}
