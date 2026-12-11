"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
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
  const router = useRouter();

  function run() {
    startTransition(async () => {
      const next = await executeDevelopmentalEditorAction(
        manuscriptId,
        ackChecked ? DEVELOPMENTAL_EDITOR_EXECUTE_ACK : "",
      );
      setResult(next);
      // Pull the newly saved review into the "Latest review" section below.
      if (next.ok && next.published) router.refresh();
    });
  }

  const canRun = ackChecked && !pending;

  return (
    <div
      id="developmental-editor-execute"
      className="mb-6 rounded-xl border border-black/10 bg-paper p-5 dark:border-white/10 dark:bg-white/5"
    >
      <h3 className="text-base font-semibold">Run the Developmental Editor</h3>
      <p className="mt-1 text-sm text-black/60 dark:text-white/60">
        Reads the whole manuscript once for structure, pacing and character arcs. Costs at most $
        {DEVELOPMENTAL_EDITOR_EXECUTE_HARD_CAP_USD}. Findings are suggestions; nothing in your manuscript changes.
      </p>
      <label className="mt-3 flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1 accent-accent"
          checked={ackChecked}
          onChange={(event) => setAckChecked(event.target.checked)}
          disabled={pending}
        />
        <span className="text-black/75 dark:text-white/75">
          I approve up to ${DEVELOPMENTAL_EDITOR_EXECUTE_HARD_CAP_USD} in AI cost for this run.
        </span>
      </label>

      <button
        type="button"
        onClick={run}
        disabled={!canRun}
        className="mt-3 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Reading the manuscript…" : "Run Developmental Editor"}
      </button>

      {result && !result.ok && (
        <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-100">
          {result.error_message}
        </p>
      )}

      {result?.ok && (
        <div className="mt-4 space-y-3">
          {result.persist_warning ? (
            <p className="rounded-md border border-amber-300/70 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              {result.persist_warning}
            </p>
          ) : null}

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
