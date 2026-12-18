"use client";

import { useEffect, useState, useTransition } from "react";
import { runBookFactCheck } from "@/app/actions/fact-check.ts";
import { FACT_CHECKS_CHANGED_EVENT, factChecksFor, replaceFactChecks } from "@/lib/fact-check/client-store.ts";
import type { FactCheckSummary } from "@/app/actions/fact-check.ts";
import FactCheckReview from "./FactCheckReview.tsx";

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/**
 * "Check facts": test every saved finding and proposed fix for this book
 * against the whole draft, the other books in the series and the story bible.
 * Every flagged fact is collected in one review list with a proposed fix, and
 * also appears on its finding. Nothing in the manuscript changes until the
 * author accepts a fix.
 */
export default function FactCheckPanel({ manuscriptId }: { manuscriptId: string }) {
  const [summary, setSummary] = useState<FactCheckSummary | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let live = true;
    const load = () => factChecksFor(manuscriptId).then((s) => live && setSummary(s));
    void load();
    window.addEventListener(FACT_CHECKS_CHANGED_EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(FACT_CHECKS_CHANGED_EVENT, load);
    };
  }, [manuscriptId]);

  function run() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await runBookFactCheck(manuscriptId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const { checkedAt, note, costUsd, stale, reviewReady, checks } = res;
      replaceFactChecks(manuscriptId, { checkedAt, note, costUsd, stale, reviewReady, checks });
      const waiting = checks.filter((c) => !c.review).length;
      setMessage(
        checks.length
          ? `Done. ${waiting} fact${waiting === 1 ? " needs" : "s need"} your attention. Each is listed below with a proposed fix to accept or reject.`
          : `Done. Nothing in your books or story bible contradicts the ${res.checked} findings on file.`,
      );
    });
  }

  const contradicted = summary?.checks.filter((c) => c.verdict === "contradicted").length ?? 0;
  const other = (summary?.checks.length ?? 0) - contradicted;
  const open = summary?.checks.filter((c) => !c.review).length ?? 0;

  return (
    <section className="mb-4 rounded-lg border border-black/10 bg-paper p-3 dark:border-white/15 dark:bg-white/5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">Fact check</h3>
          <p className="mt-0.5 text-xs text-black/55 dark:text-white/55">
            Tests every expert&apos;s findings and proposed fixes against this draft, the other books in the
            series and your story bible. A note only counts when it can quote the passage that proves it.
            Everything it flags is listed below with a proposed fix. It proposes; you decide.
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
        <button
          type="button"
          onClick={run}
          disabled={pending}
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {pending ? "Checking, this can take a few minutes..." : summary?.checkedAt ? "Check facts again" : "Check facts"}
        </button>
      </div>
      {message && <p className="mt-2 text-xs text-emerald-800 dark:text-emerald-300">{message}</p>}
      {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
      {summary && <FactCheckReview manuscriptId={manuscriptId} summary={summary} />}
    </section>
  );
}
