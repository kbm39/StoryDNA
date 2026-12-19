"use client";

import { useEffect, useState, useTransition } from "react";
import { findOpenFactCheck, startBookFactCheck, stepBookFactCheck } from "@/app/actions/fact-check.ts";
import { FACT_CHECKS_CHANGED_EVENT, factChecksFor, replaceFactChecks } from "@/lib/fact-check/client-store.ts";
import type { FactCheckSummary } from "@/app/actions/fact-check.ts";
import FactCheckReview from "./FactCheckReview.tsx";

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/**
 * "Check facts": test every saved finding and proposed fix for this book,
 * reread every passage already revised, and check every line of the book for
 * consistency, against the draft itself, the other books in the series and
 * the story bible. The run goes in steps, each one request, so a whole book
 * fits; an unfinished run can be resumed. Every flagged fact is collected in
 * one review list with proposed fixes. Nothing in the manuscript changes
 * until the author accepts a fix.
 */
export default function FactCheckPanel({ manuscriptId }: { manuscriptId: string }) {
  const [summary, setSummary] = useState<FactCheckSummary | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [progress, setProgress] = useState<{ text: string; fraction: number } | null>(null);
  const [resumable, setResumable] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const load = () => factChecksFor(manuscriptId).then((s) => live && setSummary(s));
    void load();
    window.addEventListener(FACT_CHECKS_CHANGED_EVENT, load);
    void findOpenFactCheck(manuscriptId).then((r) => live && setResumable(r.run?.runId ?? null));
    return () => {
      live = false;
      window.removeEventListener(FACT_CHECKS_CHANGED_EVENT, load);
    };
  }, [manuscriptId]);

  function run(resumeId?: string) {
    setError(null);
    setMessage(null);
    setResumable(null);
    startTransition(async () => {
      let runId = resumeId;
      if (!runId) {
        const started = await startBookFactCheck(manuscriptId);
        if (!started.ok) {
          setError(started.error);
          return;
        }
        runId = started.runId;
      }
      setProgress({ text: "Starting...", fraction: 0 });
      let failures = 0;
      for (;;) {
        const res = await stepBookFactCheck(manuscriptId, runId).catch((e: unknown) => ({
          ok: false as const,
          error: e instanceof Error ? e.message : "The request failed.",
        }));
        if (!res.ok) {
          const draftChanged = res.error.includes("newer draft");
          // One retry per step: a dropped request is common on a long run.
          if (!draftChanged && ++failures <= 1) continue;
          setProgress(null);
          if (draftChanged) {
            setError(res.error);
            return;
          }
          setResumable(runId);
          setError(`${res.error} The work done so far is kept; click Resume to carry on.`);
          return;
        }
        failures = 0;
        setProgress({ text: res.progress, fraction: res.fraction });
        if (!res.done) continue;
        setProgress(null);
        if (res.list) replaceFactChecks(manuscriptId, res.list);
        const s = res.summary;
        const u = s?.unread;
        const gaps = u && (u.parts || u.groups || u.passages)
          ? ` Some of the book could not be checked this time (${[
              u.parts && `${u.parts} part${u.parts === 1 ? "" : "s"} of the text`,
              u.groups && `${u.groups} group${u.groups === 1 ? "" : "s"} of facts`,
              u.passages && `${u.passages} revised passage${u.passages === 1 ? "" : "s"}`,
            ]
              .filter(Boolean)
              .join(", ")}); run it again to cover them.`
          : "";
        const waiting = res.list?.checks.filter((c) => !c.review && c.skip_status !== "skipped").length ?? 0;
        setMessage(
          s && s.flagged
            ? `Done. ${waiting} item${waiting === 1 ? " needs" : "s need"} your attention: ${s.flagged - s.lines - s.fixed} on expert findings, ${s.lines} from reading every line, ${s.fixed} in passages already revised.${s.skipped ? ` ${s.skipped} on your skip list were left out.` : ""}${gaps}`
            : `Done. Nothing in your books or story bible contradicts the ${s?.checked ?? 0} findings on file or any line of the book.${gaps}`,
        );
        return;
      }
    });
  }

  const contradicted = summary?.checks.filter((c) => c.verdict === "contradicted").length ?? 0;
  const other = (summary?.checks.length ?? 0) - contradicted;
  const open = summary?.checks.filter((c) => !c.review && c.skip_status !== "skipped").length ?? 0;

  return (
    <section className="mb-4 rounded-lg border border-black/10 bg-paper p-3 dark:border-white/15 dark:bg-white/5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">Fact check</h3>
          <p className="mt-0.5 text-xs text-black/55 dark:text-white/55">
            Reads every line of the book for facts that do not match, rereads passages you already revised
            to make sure they flow, and tests every expert&apos;s findings and proposed fixes, all against this
            draft, the other books in the series and your story bible. A note only counts when it can quote
            the passage that proves it. Everything it flags is listed below with proposed fixes. It proposes;
            you decide. A full run takes several minutes and stays on this page while it works.
          </p>
          {summary?.checkedAt && (
            <p className="mt-1 text-xs">
              Last checked {when(summary.checkedAt)}.{" "}
              {contradicted || other
                ? `${contradicted} conflict${contradicted === 1 ? "" : "s"} with your books, ${other} other note${other === 1 ? "" : "s"}, ${open} still to review.`
                : "No problems found."}
              {summary.costUsd != null && ` Cost $${summary.costUsd.toFixed(2)}.`}
              {summary.stale && " You have saved a newer draft since, so run it again."}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {resumable && !pending && (
            <button
              type="button"
              onClick={() => run(resumable)}
              className="rounded-md border border-accent px-3 py-1.5 text-sm font-semibold text-accent"
            >
              Resume the unfinished check
            </button>
          )}
          <button
            type="button"
            onClick={() => run()}
            disabled={pending}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {pending ? "Checking..." : summary?.checkedAt ? "Check facts again" : "Check facts"}
          </button>
        </div>
      </div>
      {progress && (
        <div className="mt-2" role="status" aria-live="polite">
          <div className="h-1.5 w-full overflow-hidden rounded bg-foreground/10">
            <div className="h-full bg-accent transition-all" style={{ width: `${Math.round(progress.fraction * 100)}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted">
            {progress.text} Keep this page open until it finishes.
          </p>
        </div>
      )}
      {message && <p className="mt-2 text-xs text-emerald-800 dark:text-emerald-300">{message}</p>}
      {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
      {summary && <FactCheckReview manuscriptId={manuscriptId} summary={summary} />}
    </section>
  );
}
