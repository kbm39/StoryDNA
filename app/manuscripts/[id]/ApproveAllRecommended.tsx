"use client";

import { useState, useTransition } from "react";
import { queueRecommendedChoices, type RecommendedChoiceInput } from "@/app/actions/edit-choices.ts";
import { recommendedAlternative } from "@/lib/edit-choices/recommended.ts";
import { EDIT_CHOICES_CHANGED_EVENT, type ChoosableFinding } from "./FindingChoices.tsx";

export interface ApprovableFinding {
  expertKey: string;
  finding: ChoosableFinding;
  chapterLabel?: string | null;
}

/** The recommended edit for each finding that has a passage and a usable option. */
export function recommendedEdits(findings: ApprovableFinding[]): RecommendedChoiceInput[] {
  const out: RecommendedChoiceInput[] = [];
  for (const { expertKey, finding, chapterLabel } of findings) {
    const before = finding.manuscript_evidence?.[0]?.excerpt?.trim() ?? "";
    const after = recommendedAlternative(finding);
    if (!before || !after) continue;
    out.push({
      expertKey,
      findingId: finding.finding_id,
      findingTitle: finding.title ?? null,
      chapterLabel: chapterLabel ?? finding.manuscript_evidence?.[0]?.locator ?? null,
      before,
      after,
    });
  }
  return out;
}

/**
 * One button that approves every recommended edit in a list of findings. The
 * edits are queued for the tracked-changes Word download, where the author
 * accepts or rejects each one in Word. Nothing changes the manuscript here.
 */
export default function ApproveAllRecommended({
  manuscriptId,
  findings,
  label = "Approve all recommended edits",
}: {
  manuscriptId: string;
  findings: ApprovableFinding[];
  label?: string;
}) {
  const edits = recommendedEdits(findings);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  if (edits.length === 0) return null;

  function approve() {
    setConfirming(false);
    startTransition(async () => {
      setMessage(null);
      const res = await queueRecommendedChoices(manuscriptId, edits);
      if (!res.ok) {
        setMessage(res.error);
        return;
      }
      const parts = [`${res.queued} recommended ${res.queued === 1 ? "edit" : "edits"} added to your chosen edits.`];
      if (res.alreadyChosen) parts.push(`${res.alreadyChosen} already had an edit you chose, which was kept.`);
      if (res.decidedAgainst) parts.push(`${res.decidedAgainst} you had rejected or set aside were left alone.`);
      if (res.notInDraft) parts.push(`${res.notInDraft} no longer match your current draft and were skipped.`);
      parts.push("When you download the Word file, each one is first read against the whole story. You then accept or reject each change in Word.");
      setMessage(parts.join(" "));
      window.dispatchEvent(new Event(EDIT_CHOICES_CHANGED_EVENT));
    });
  }

  return (
    <div className="my-3 rounded-md border border-accent/30 bg-accent/5 p-3 text-sm">
      {!confirming ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => setConfirming(true)}
          className="rounded bg-accent px-3 py-1.5 font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
        >
          {pending ? "Approving…" : `${label} (${edits.length})`}
        </button>
      ) : (
        <div className="space-y-2">
          <p>
            Approve the recommended option on {edits.length} {edits.length === 1 ? "finding" : "findings"}? Each one
            is read against the whole story first, then becomes a tracked change in the Word download, so you still
            accept or reject every change in Word. An edit that does not fit the story waits for your decision. Findings
            you rejected, already changed, or chose a different option for are left alone.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={approve}
              className="rounded bg-accent px-3 py-1.5 font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
            >
              Approve {edits.length}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="rounded border border-black/15 px-3 py-1.5 dark:border-white/20"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {message && <p className="mt-2">{message}</p>}
    </div>
  );
}
