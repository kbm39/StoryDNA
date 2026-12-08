"use client";

import { useState, useTransition } from "react";
import ReactMarkdown from "react-markdown";
import { runDevelopmentalEditorDryDraftAction } from "@/app/actions/developmental-editor-dry-draft.ts";
import { DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK } from "@/experts/developmental-editor/dry-draft-constants.ts";
import type { DevelopmentalEditorDryDraftUiResult } from "@/lib/developmental-editor-dry-draft/types.ts";

export default function DevelopmentalEditorDryDraftRunner({
  manuscriptId,
}: {
  manuscriptId: string;
}) {
  const [ackChecked, setAckChecked] = useState(false);
  const [result, setResult] = useState<DevelopmentalEditorDryDraftUiResult | null>(
    null,
  );
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const next = await runDevelopmentalEditorDryDraftAction(
        manuscriptId,
        ackChecked ? DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK : "",
      );
      setResult(next);
    });
  }

  return (
    <div
      id="developmental-editor-dry-draft"
      className="mt-6 rounded-xl border border-dashed border-black/20 bg-black/[.02] p-4 dark:border-white/25 dark:bg-white/[.03]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="font-semibold">Hard-capped dry draft</h4>
          <p className="mt-1 text-sm text-black/60 dark:text-white/60">
            One Anthropic call on the first 1–2 <span className="font-medium">CHAPTER</span>{" "}
            headings, driven by this intake brief. Cap $2. Non-authoritative — not a review
            column and not Execute Expert.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-900 dark:bg-amber-500/20 dark:text-amber-100">
            Dry draft
          </span>
          <span className="rounded-full bg-black/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-black/70 dark:bg-white/15 dark:text-white/80">
            ≤ $2
          </span>
        </div>
      </div>

      <label className="mt-4 flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={ackChecked}
          onChange={(event) => setAckChecked(event.target.checked)}
          disabled={pending}
        />
        <span>
          I acknowledge Anthropic spend for this Developmental dry draft (
          <code className="text-[11px]">{DEVELOPMENTAL_EDITOR_DRY_DRAFT_ACK}</code>
          ).
        </span>
      </label>

      <button
        type="button"
        onClick={run}
        disabled={pending || !ackChecked}
        className="mt-3 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Running dry draft…" : "Run Developmental dry draft — ≤ $2"}
      </button>

      {result && !result.ok && (
        <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-100">
          {result.error_message}
        </p>
      )}

      {result?.ok && (
        <div className="mt-5 space-y-4">
          <div className="rounded-lg border border-amber-300/80 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
            {result.banners.map((line) => (
              <p key={line} className="font-semibold tracking-wide">
                {line}
              </p>
            ))}
          </div>

          <dl className="grid gap-1 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-black/50 dark:text-white/50">Model</dt>
              <dd>{result.model}</dd>
            </div>
            <div>
              <dt className="text-black/50 dark:text-white/50">Cost</dt>
              <dd>
                {result.costUsd != null ? `$${result.costUsd.toFixed(4)}` : "—"} / cap $
                {result.hardCapUsd.toFixed(2)}
              </dd>
            </div>
            <div>
              <dt className="text-black/50 dark:text-white/50">Excerpt</dt>
              <dd>
                {result.chapters} chapter{result.chapters === 1 ? "" : "s"} ·{" "}
                {result.wordCount.toLocaleString()} words
              </dd>
            </div>
            <div>
              <dt className="text-black/50 dark:text-white/50">Intake</dt>
              <dd>
                {result.briefEntryCount} item{result.briefEntryCount === 1 ? "" : "s"}
                {result.memoRecommendation
                  ? ` · ${result.memoRecommendation}`
                  : ""}
              </dd>
            </div>
          </dl>

          <div className="rounded-lg border border-black/10 bg-paper p-4 dark:border-white/15 dark:bg-white/5">
            <h5 className="mb-2 font-semibold">Structure notes</h5>
            <div className="prose prose-sm max-w-none dark:prose-invert prose-headings:font-semibold">
              <ReactMarkdown>{result.draftContent}</ReactMarkdown>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
