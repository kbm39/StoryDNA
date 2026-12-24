"use client";

import { useEffect, useRef, useState } from "react";
import {
  executeLineEditorAction,
  listLineEditorChaptersAction,
} from "@/app/actions/line-editor-execute.ts";
import {
  LINE_EDITOR_EXECUTE_ACK,
  LINE_EDITOR_EXECUTE_HARD_CAP_USD,
} from "@/experts/line-editor/execute-ui-constants.ts";
import {
  canAffordNextBatch,
  planChapterBatches,
  WHOLE_BOOK_DEFAULT_BUDGET_USD,
  type ChapterBatch,
} from "@/lib/line-editor-execute/whole-book.ts";
import FindingChoices, { type ChoosableFinding } from "./FindingChoices.tsx";
import ApproveAllRecommended from "./ApproveAllRecommended.tsx";
import ChapterPicker, { type PickerChapter } from "./editors/ChapterPicker.tsx";

interface BatchOutcome {
  batch: ChapterBatch;
  ok: boolean;
  costUsd: number;
  summary: string | null;
  findings: ChoosableFinding[];
  error?: string;
}

/**
 * Runs the Line Editor across the whole book, two chapters per call, and
 * gathers every finding into one list. Stops at the author's budget or on
 * request. Each batch is also saved as its own draft review.
 */
export default function WholeBookLineEditor({ manuscriptId }: { manuscriptId: string }) {
  const [budget, setBudget] = useState<number>(WHOLE_BOOK_DEFAULT_BUDGET_USD);
  const [ack, setAck] = useState(false);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<BatchOutcome[]>([]);
  const [totalBatches, setTotalBatches] = useState(0);
  const stopRef = useRef(false);
  const [chapters, setChapters] = useState<PickerChapter[]>([]);
  const [picked, setPicked] = useState<number[] | null>(null);

  useEffect(() => {
    let live = true;
    listLineEditorChaptersAction(manuscriptId).then((res) => {
      if (live && res.ok) setChapters(res.chapters);
    });
    return () => {
      live = false;
    };
  }, [manuscriptId]);

  const spent = outcomes.reduce((s, o) => s + o.costUsd, 0);
  const findingCount = outcomes.reduce((s, o) => s + o.findings.length, 0);

  async function start() {
    stopRef.current = false;
    setRunning(true);
    setOutcomes([]);
    setStatus("Reading chapter list…");
    const listed = await listLineEditorChaptersAction(manuscriptId);
    if (!listed.ok || listed.chapters.length === 0) {
      setStatus(
        listed.ok
          ? "No CHAPTER headings found, so the book cannot be split into batches. Use the single run below."
          : listed.error_message,
      );
      setRunning(false);
      return;
    }
    const chosen = picked ? new Set(picked) : null;
    const batches = planChapterBatches(chosen ? listed.chapters.filter((c) => chosen.has(c.index)) : listed.chapters);
    setTotalBatches(batches.length);

    const done: BatchOutcome[] = [];
    let spentSoFar = 0;
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i]!;
      if (stopRef.current) {
        setStatus(`Stopped by you after ${i} of ${batches.length} batches.`);
        break;
      }
      if (
        !canAffordNextBatch({
          spentUsd: spentSoFar,
          batchCostsUsd: done.filter((d) => d.ok).map((d) => d.costUsd),
          budgetUsd: budget,
          perBatchCapUsd: LINE_EDITOR_EXECUTE_HARD_CAP_USD,
        })
      ) {
        setStatus(
          `Paused at your $${budget.toFixed(2)} budget after ${i} of ${batches.length} batches. Raise the budget and run again to continue.`,
        );
        break;
      }
      setStatus(`Batch ${i + 1} of ${batches.length}: ${batch.label}…`);
      let outcome: BatchOutcome;
      try {
        const res = await executeLineEditorAction(
          manuscriptId,
          "chapter",
          LINE_EDITOR_EXECUTE_ACK,
          batch.indices,
        );
        outcome = res.ok
          ? {
              batch,
              ok: true,
              costUsd: res.cost_usd,
              summary: res.summary,
              findings: (res.review?.findings ?? []) as ChoosableFinding[],
            }
          : { batch, ok: false, costUsd: res.cost_usd ?? 0, summary: null, findings: [], error: res.error_message };
      } catch (e) {
        outcome = {
          batch,
          ok: false,
          costUsd: 0,
          summary: null,
          findings: [],
          error: e instanceof Error ? e.message : "The request failed.",
        };
      }
      done.push(outcome);
      spentSoFar += outcome.costUsd;
      setOutcomes([...done]);
      if (i === batches.length - 1) {
        setStatus(`Finished all ${batches.length} batches.`);
      }
    }
    setRunning(false);
  }

  return (
    <section
      id="line-editor-whole-book"
      className="mb-4 rounded-lg border border-accent/30 bg-paper p-3 dark:border-accent/40 dark:bg-white/5"
    >
      <h3 className="text-sm font-semibold">Line Editor: whole book</h3>
      <p className="mt-1 text-xs text-black/55 dark:text-white/55">
        Reads every chapter, two at a time, and gathers all findings in one list. Each batch costs
        at most ${LINE_EDITOR_EXECUTE_HARD_CAP_USD}. The run pauses before it would pass your budget.
      </p>

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="block text-xs text-black/60 dark:text-white/60">Budget for this run (USD)</span>
          <input
            type="number"
            min={1}
            step={1}
            value={budget}
            disabled={running}
            onChange={(e) => setBudget(Math.max(1, Number(e.target.value) || 1))}
            className="mt-1 w-24 rounded border border-black/15 bg-paper px-2 py-1 dark:border-white/20 dark:bg-white/5"
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={ack}
            disabled={running}
            onChange={(e) => setAck(e.target.checked)}
            className="accent-accent"
          />
          I approve Anthropic spend up to this budget.
        </label>
        {running ? (
          <button
            type="button"
            onClick={() => {
              stopRef.current = true;
              setStatus("Stopping after the current batch…");
            }}
            className="rounded-md border border-black/20 px-3 py-1.5 text-sm dark:border-white/25"
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={start}
            disabled={!ack || (picked !== null && picked.length === 0)}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {picked
              ? `Run Line Editor on ${picked.length} chosen chapter${picked.length === 1 ? "" : "s"}`
              : "Run Line Editor on the whole book"}
          </button>
        )}
      </div>

      <div className="mt-3">
        <ChapterPicker chapters={chapters} value={picked} onChange={setPicked} disabled={running} />
      </div>

      {status && <p className="mt-2 text-sm text-black/75 dark:text-white/75">{status}</p>}
      {outcomes.length > 0 && (
        <p className="mt-1 text-xs text-black/55 dark:text-white/55">
          {outcomes.length} of {totalBatches} batches · {findingCount} findings · spent ${spent.toFixed(2)} of $
          {budget.toFixed(2)}
        </p>
      )}

      <ApproveAllRecommended
        manuscriptId={manuscriptId}
        findings={outcomes.flatMap((o) =>
          o.findings.map((f) => ({
            expertKey: "line_editor",
            finding: { ...f, finding_id: `${o.batch.indices.join("-")}:${f.finding_id}` },
            chapterLabel: o.batch.label,
          })),
        )}
      />
      {outcomes.map((o) => (
        <div key={o.batch.label} className="mt-4">
          <h4 className="text-sm font-semibold">
            {o.batch.label}
            <span className="ml-2 text-xs font-normal text-black/50 dark:text-white/50">
              {o.ok ? `$${o.costUsd.toFixed(2)} · ${o.findings.length} findings` : o.costUsd > 0 ? `failed, cost $${o.costUsd.toFixed(2)}` : "failed"}
            </span>
          </h4>
          {!o.ok && <p className="mt-1 text-sm text-red-700 dark:text-red-300">{o.error}</p>}
          {o.summary && <p className="mt-1 text-sm text-black/70 dark:text-white/70">{o.summary}</p>}
          {o.findings.length > 0 && (
            <ol className="mt-2 space-y-2">
              {o.findings.map((f) => (
                <FindingChoices
                  key={`${o.batch.label}-${f.finding_id}`}
                  manuscriptId={manuscriptId}
                  expertKey="line_editor"
                  finding={{ ...f, finding_id: `${o.batch.indices.join("-")}:${f.finding_id}` }}
                  chapterLabel={o.batch.label}
                />
              ))}
            </ol>
          )}
        </div>
      ))}
    </section>
  );
}
