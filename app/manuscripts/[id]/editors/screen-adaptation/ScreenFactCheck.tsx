"use client";

import { useState } from "react";
import {
  askAboutScreenFact,
  reopenScreenFact,
  resolveScreenFact,
  type ScreenFactCheck as Check,
} from "@/app/actions/screen-fact-check.ts";
import type { ScreenPart } from "@/lib/fact-check/screen.ts";
import { sortForReview } from "@/lib/fact-check/review.ts";
import { ReviewCard, type ReviewActions } from "../../FactCheckReview.tsx";

/**
 * The fact check of one season map or teleplay act: every line that does not
 * match the novel, the series or the story bible, each with three or more
 * proposed fixes, one recommended. Accepting corrected wording rewrites that
 * line of the script; the novel never changes.
 */
export default function ScreenFactCheck({
  passId,
  part,
  label,
  check,
  checking,
  locked,
  onRun,
  onChange,
  onTextChanged,
}: {
  passId: string;
  part: ScreenPart;
  label: string;
  check: Check | null;
  checking: boolean;
  /** True while this script is being written, so a fix cannot be overwritten. */
  locked: boolean;
  onRun: () => void;
  onChange: (check: Check) => void;
  onTextChanged: () => void;
}) {
  const [showDone, setShowDone] = useState(false);
  const items = check ? sortForReview(check.items.map((c) => ({ ...c, finding_title: c.finding_title ?? "" }))) : [];
  const open = items.filter((c) => !c.review);
  const done = items.filter((c) => c.review);

  const actions: ReviewActions = {
    async resolve(input) {
      const res = await resolveScreenFact({ passId, part, ...input });
      if (!res.ok) return res;
      if (res.textChanged) onTextChanged();
      return { ok: true, review: res.review, message: res.message };
    },
    async reopen(itemKey) {
      return reopenScreenFact(passId, part, itemKey);
    },
    ask: (input) => askAboutScreenFact({ passId, part, ...input }),
  };

  const update = (key: string, review: (typeof items)[number]["review"]) => {
    if (!check) return;
    onChange({ ...check, items: check.items.map((c) => (c.item_key === key ? { ...c, review } : c)) });
  };

  return (
    <div className="mt-2 rounded-md border border-black/10 p-2 text-sm dark:border-white/15">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs">
          <span className="font-semibold">Fact check of {label}. </span>
          {checking
            ? "Checking against your books and story bible..."
            : check
              ? open.length
                ? `${open.length} line${open.length === 1 ? "" : "s"} to review.`
                : items.length
                  ? "Every flagged line has been reviewed."
                  : check.unchecked
                    ? "Nothing flagged in the parts that were checked."
                    : "Nothing here conflicts with your books or story bible."
              : "Not checked yet."}
          {check?.cost_usd != null && !checking && ` Cost $${check.cost_usd.toFixed(2)}.`}
        </p>
        <div className="flex gap-2 text-xs">
          {done.length > 0 && (
            <button type="button" onClick={() => setShowDone((v) => !v)} className="underline">
              {showDone ? "Hide reviewed" : `Show reviewed (${done.length})`}
            </button>
          )}
          <button type="button" onClick={onRun} disabled={checking || locked} className="text-accent underline disabled:opacity-50">
            {check ? "Check again" : "Check facts"}
          </button>
        </div>
      </div>
      {!checking && check?.unchecked ? (
        <p className="mt-1 text-xs text-amber-800 dark:text-amber-200">
          Part of this could not be checked this time. Click Check again to cover it.
        </p>
      ) : null}
      {locked && open.length > 0 && (
        <p className="mt-1 text-xs text-muted">Accepting fixes opens once this teleplay finishes writing.</p>
      )}
      {(open.length > 0 || showDone) && (
        <ol className="mt-2 space-y-2">
          {[...open, ...(showDone ? done : [])].map((c) => (
            <ReviewCard
              key={c.item_key}
              actions={actions}
              item={c}
              ready={!locked && !checking}
              onReviewed={(review) => update(c.item_key, review)}
            />
          ))}
        </ol>
      )}
    </div>
  );
}
