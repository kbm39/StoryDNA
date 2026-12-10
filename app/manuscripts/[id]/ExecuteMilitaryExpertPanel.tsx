"use client";

import { useState, useTransition } from "react";
import { executeMilitaryExpertAction } from "@/app/actions/military-expert-execute.ts";
import {
  MILITARY_EXPERT_EXECUTE_ACK,
  MILITARY_EXPERT_EXECUTE_DEFAULT_REVIEW_SCOPE,
  MILITARY_EXPERT_EXECUTE_HARD_CAP_USD,
  MILITARY_EXPERT_EXECUTE_REVIEW_SCOPES,
  type MilitaryExpertExecuteReviewScope,
} from "@/experts/military-expert/execute-ui-constants.ts";
import type { MilitaryExpertExecuteUiResult } from "@/lib/military-expert-execute/types.ts";

const SCOPE_HELP: Record<MilitaryExpertExecuteReviewScope, string> = {
  book: "Up to 2 CHAPTER headings (or truncated excerpt), hard-capped ≤ $2.",
  chapter: "First CHAPTER heading (or truncated excerpt), hard-capped ≤ $2.",
  scene: "Shorter scene-sized excerpt, hard-capped ≤ $2.",
};

export default function ExecuteMilitaryExpertPanel({
  manuscriptId,
}: {
  manuscriptId: string;
}) {
  const [reviewScope, setReviewScope] = useState<MilitaryExpertExecuteReviewScope | "">(
    MILITARY_EXPERT_EXECUTE_DEFAULT_REVIEW_SCOPE,
  );
  const [ackChecked, setAckChecked] = useState(false);
  const [result, setResult] = useState<MilitaryExpertExecuteUiResult | null>(null);
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const next = await executeMilitaryExpertAction(
        manuscriptId,
        reviewScope,
        ackChecked ? MILITARY_EXPERT_EXECUTE_ACK : "",
      );
      setResult(next);
    });
  }

  const canRun = Boolean(reviewScope) && ackChecked && !pending;

  return (
    <div
      id="military-expert-execute"
      className="mb-4 rounded-lg border border-black/10 bg-paper p-3 dark:border-white/15 dark:bg-white/5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-black/85 dark:text-white/85">
            Execute Military Expert
          </h3>
          <p className="mt-1 text-xs text-black/55 dark:text-white/55">
            Military Expert runs through Execute Expert — not Literary Agent Publishing Workflow.
            Choose a ReviewScope, acknowledge spend, then run. Results are non-authoritative
            drafts (≤ ${MILITARY_EXPERT_EXECUTE_HARD_CAP_USD}).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full border border-emerald-500/30 bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
            Execute Expert
          </span>
          <span className="rounded-full bg-black/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-black/70 dark:bg-white/15 dark:text-white/80">
            ≤ ${MILITARY_EXPERT_EXECUTE_HARD_CAP_USD}
          </span>
        </div>
      </div>

      <fieldset className="mt-3">
        <legend className="text-xs font-medium text-black/70 dark:text-white/70">
          ReviewScope <span className="font-normal text-black/45 dark:text-white/45">(required)</span>
        </legend>
        <div className="mt-2 flex flex-wrap gap-3">
          {MILITARY_EXPERT_EXECUTE_REVIEW_SCOPES.map((scope) => (
            <label
              key={scope}
              className="flex cursor-pointer items-center gap-1.5 text-sm text-black/80 dark:text-white/80"
            >
              <input
                type="radio"
                name="military-expert-review-scope"
                value={scope}
                checked={reviewScope === scope}
                disabled={pending}
                onChange={() => setReviewScope(scope)}
                className="accent-accent"
              />
              {scope}
            </label>
          ))}
        </div>
        {reviewScope ? (
          <p className="mt-1.5 text-xs text-black/50 dark:text-white/50">
            {SCOPE_HELP[reviewScope]}
          </p>
        ) : (
          <p className="mt-1.5 text-xs text-amber-800 dark:text-amber-200">
            Select a ReviewScope to enable Execute Military Expert.
          </p>
        )}
      </fieldset>

      <label className="mt-3 flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1 accent-accent"
          checked={ackChecked}
          onChange={(event) => setAckChecked(event.target.checked)}
          disabled={pending}
        />
        <span className="text-black/75 dark:text-white/75">
          I acknowledge Anthropic spend for Military Expert Execute Expert (
          <code className="text-[11px]">{MILITARY_EXPERT_EXECUTE_ACK}</code>
          ).
        </span>
      </label>

      <button
        type="button"
        onClick={run}
        disabled={!canRun}
        className="mt-3 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Running Military Expert…" : "Execute Military Expert"}
      </button>

      {result && !result.ok && (
        <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-100">
          {result.error_message}
        </p>
      )}

      {result?.ok && (
        <div className="mt-4 space-y-3">
          <div className="rounded-md border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-sm text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-100">
            {result.banners.map((line) => (
              <p key={line} className="font-medium tracking-wide">
                {line}
              </p>
            ))}
          </div>

          <dl className="grid gap-1 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-black/50 dark:text-white/50">Scope</dt>
              <dd>{result.review_scope}</dd>
            </div>
            <div>
              <dt className="text-black/50 dark:text-white/50">Cost</dt>
              <dd>
                ${result.cost_usd.toFixed(4)} / cap ${result.hard_cap_usd.toFixed(2)}
              </dd>
            </div>
            <div>
              <dt className="text-black/50 dark:text-white/50">Model</dt>
              <dd>{result.model ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-black/50 dark:text-white/50">Draft</dt>
              <dd>
                {result.published
                  ? result.draft_review_id
                    ? `Published · ${result.draft_review_id.slice(0, 8)}…`
                    : "Published"
                  : "Not persisted"}
              </dd>
            </div>
            <div>
              <dt className="text-black/50 dark:text-white/50">Findings</dt>
              <dd>{result.findings.length}</dd>
            </div>
          </dl>

          {result.summary && (
            <p className="text-sm text-black/75 dark:text-white/75">{result.summary}</p>
          )}

          {result.findings.length > 0 && (
            <ol className="space-y-2">
              {result.findings.map((finding) => (
                <li
                  key={finding.id}
                  className="rounded-md border border-black/10 bg-black/[.02] p-3 text-sm dark:border-white/10 dark:bg-white/[.03]"
                >
                  <div className="mb-1 flex flex-wrap gap-1.5 text-[11px] text-black/55 dark:text-white/55">
                    <span className="rounded bg-black/[.06] px-1.5 py-0.5 dark:bg-white/10">
                      {finding.category}
                    </span>
                    {finding.realism_status && (
                      <span className="rounded bg-black/[.06] px-1.5 py-0.5 dark:bg-white/10">
                        {finding.realism_status}
                      </span>
                    )}
                    {finding.severity && (
                      <span className="rounded bg-black/[.06] px-1.5 py-0.5 dark:bg-white/10">
                        {finding.severity}
                      </span>
                    )}
                  </div>
                  <p className="font-medium">{finding.observation}</p>
                  {finding.recommendation && (
                    <p className="mt-1 text-black/65 dark:text-white/65">
                      {finding.recommendation}
                    </p>
                  )}
                  {finding.operational_impact && (
                    <p className="mt-1 text-xs text-black/55 dark:text-white/55">
                      Operational impact: {finding.operational_impact}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
