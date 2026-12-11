"use client";

import { useState, useTransition } from "react";
import { executeDevelopmentalEditorAction } from "@/app/actions/developmental-editor-execute.ts";
import {
  DEVELOPMENTAL_EDITOR_EXECUTE_ACK,
  DEVELOPMENTAL_EDITOR_EXECUTE_HARD_CAP_USD,
} from "@/experts/developmental-editor/execute-ui-constants.ts";
import type { DevelopmentalEditorExecuteUiResult } from "@/lib/developmental-editor-execute/types.ts";

export default function ExecuteDevelopmentalEditorPanel({
  manuscriptId,
}: {
  manuscriptId: string;
}) {
  const [ackChecked, setAckChecked] = useState(false);
  const [result, setResult] = useState<DevelopmentalEditorExecuteUiResult | null>(null);
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const next = await executeDevelopmentalEditorAction(
        manuscriptId,
        ackChecked ? DEVELOPMENTAL_EDITOR_EXECUTE_ACK : "",
      );
      setResult(next);
    });
  }

  const canRun = ackChecked && !pending;

  return (
    <div
      id="developmental-editor-execute"
      className="mb-4 rounded-lg border border-black/10 bg-paper p-3 dark:border-white/15 dark:bg-white/5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-black/85 dark:text-white/85">
            Execute Developmental Editor
          </h3>
          <p className="mt-1 text-xs text-black/55 dark:text-white/55">
            Developmental Editor runs through Execute Expert — not Literary Agent Publishing
            Workflow. Uses a hard-capped excerpt (≤ ${DEVELOPMENTAL_EDITOR_EXECUTE_HARD_CAP_USD}).
            Results are non-authoritative drafts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full border border-emerald-500/30 bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
            Execute Expert
          </span>
          <span className="rounded-full bg-black/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-black/70 dark:bg-white/15 dark:text-white/80">
            ≤ ${DEVELOPMENTAL_EDITOR_EXECUTE_HARD_CAP_USD}
          </span>
        </div>
      </div>

      <label className="mt-3 flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1 accent-accent"
          checked={ackChecked}
          onChange={(event) => setAckChecked(event.target.checked)}
          disabled={pending}
        />
        <span className="text-black/75 dark:text-white/75">
          I acknowledge Anthropic spend for Developmental Editor Execute Expert (
          <code className="text-[11px]">{DEVELOPMENTAL_EDITOR_EXECUTE_ACK}</code>
          ).
        </span>
      </label>

      <button
        type="button"
        onClick={run}
        disabled={!canRun}
        className="mt-3 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Running Developmental Editor…" : "Execute Developmental Editor"}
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
              <dt className="text-black/50 dark:text-white/50">Intake</dt>
              <dd>
                {result.used_handoff_brief
                  ? `${result.brief_entry_count} LA handoff item${
                      result.brief_entry_count === 1 ? "" : "s"
                    }`
                  : "Manuscript excerpt only (no LA handoff brief)"}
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
                    {finding.priority_rank != null && (
                      <span className="rounded bg-accent/15 px-1.5 py-0.5 font-medium text-accent">
                        #{finding.priority_rank}
                      </span>
                    )}
                    <span className="rounded bg-black/[.06] px-1.5 py-0.5 dark:bg-white/10">
                      {finding.issue_type}
                    </span>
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
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
