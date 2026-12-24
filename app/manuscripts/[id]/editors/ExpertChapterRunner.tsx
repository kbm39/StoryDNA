"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { executeDevelopmentalEditorAction } from "@/app/actions/developmental-editor-execute.ts";
import { executeLibrarianAction, listLibrarianChaptersAction } from "@/app/actions/librarian-execute.ts";
import { executeMilitaryExpertAction, listMilitaryExpertChaptersAction } from "@/app/actions/military-expert-execute.ts";
import {
  DEVELOPMENTAL_EDITOR_EXECUTE_ACK,
  DEVELOPMENTAL_EDITOR_EXECUTE_HARD_CAP_USD,
} from "@/experts/developmental-editor/execute-ui-constants.ts";
import { LIBRARIAN_EXECUTE_ACK, LIBRARIAN_EXECUTE_HARD_CAP_USD } from "@/experts/librarian/execute-ui-constants.ts";
import {
  MILITARY_EXPERT_EXECUTE_ACK,
  MILITARY_EXPERT_EXECUTE_HARD_CAP_USD,
} from "@/experts/military-expert/execute-ui-constants.ts";
import { canAffordNextBatch, planChapterBatches, type ChapterBatch } from "@/lib/line-editor-execute/whole-book.ts";
import ChapterPicker, { type PickerChapter } from "./ChapterPicker.tsx";

export type ChapterRunnerExpert = "developmental_editor" | "librarian" | "military_expert";

type Outcome = { ok: true; cost: number } | { ok: false; error: string; cost?: number };

const NAMES: Record<ChapterRunnerExpert, string> = {
  developmental_editor: "Developmental Editor",
  librarian: "Librarian",
  military_expert: "Military Expert",
};

const PER_CALL_CAP: Record<ChapterRunnerExpert, number> = {
  developmental_editor: DEVELOPMENTAL_EDITOR_EXECUTE_HARD_CAP_USD,
  librarian: LIBRARIAN_EXECUTE_HARD_CAP_USD,
  military_expert: MILITARY_EXPERT_EXECUTE_HARD_CAP_USD,
};

async function listChapters(expert: ChapterRunnerExpert, manuscriptId: string): Promise<PickerChapter[]> {
  // The Developmental Editor uses the same chapter headings as the Librarian.
  const res =
    expert === "military_expert"
      ? await listMilitaryExpertChaptersAction(manuscriptId)
      : await listLibrarianChaptersAction(manuscriptId);
  return res.ok ? res.chapters : [];
}

async function runOne(expert: ChapterRunnerExpert, manuscriptId: string, indices: number[]): Promise<Outcome> {
  try {
    if (expert === "developmental_editor") {
      const r = await executeDevelopmentalEditorAction(
        manuscriptId,
        DEVELOPMENTAL_EDITOR_EXECUTE_ACK,
        indices.length ? indices : undefined,
      );
      return r.ok ? { ok: true, cost: r.cost_usd ?? 0 } : { ok: false, error: r.error_message, cost: r.cost_usd ?? 0 };
    }
    const scope = indices.length ? "chapter" : "book";
    const r =
      expert === "librarian"
        ? await executeLibrarianAction(manuscriptId, scope, LIBRARIAN_EXECUTE_ACK, indices.length ? indices : undefined)
        : await executeMilitaryExpertAction(
            manuscriptId,
            scope,
            MILITARY_EXPERT_EXECUTE_ACK,
            indices.length ? indices : undefined,
          );
    return r.ok ? { ok: true, cost: r.cost_usd ?? 0 } : { ok: false, error: r.error_message, cost: r.cost_usd ?? 0 };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The request failed." };
  }
}

/**
 * Runs one expert on the whole book or on chapters the author picks, so a book
 * can be edited as it is written. The Librarian and Military Expert read two
 * chapters per call; the Developmental Editor reads the chosen chapters together,
 * because it judges structure across them. Each call is saved as it finishes.
 */
export default function ExpertChapterRunner({
  manuscriptId,
  expert,
}: {
  manuscriptId: string;
  expert: ChapterRunnerExpert;
}) {
  const router = useRouter();
  const name = NAMES[expert];
  const [chapters, setChapters] = useState<PickerChapter[]>([]);
  const [picked, setPicked] = useState<number[] | null>(null);
  const [budget, setBudget] = useState(10);
  const [ack, setAck] = useState(false);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const stopRef = useRef(false);

  useEffect(() => {
    let live = true;
    listChapters(expert, manuscriptId).then((c) => {
      if (live) setChapters(c);
    });
    return () => {
      live = false;
    };
  }, [expert, manuscriptId]);

  function plan(): ChapterBatch[] {
    const chosen = picked ? chapters.filter((c) => picked.includes(c.index)) : chapters;
    if (expert === "developmental_editor") {
      if (!picked) return [{ indices: [], label: "Whole book" }];
      return chosen.length ? [{ indices: chosen.map((c) => c.index), label: `${chosen.length} chosen chapters` }] : [];
    }
    if (chapters.length === 0) return [{ indices: [], label: "Whole manuscript" }];
    return planChapterBatches(chosen);
  }

  async function start() {
    stopRef.current = false;
    setRunning(true);
    const batches = plan();
    const costs: number[] = [];
    let spent = 0;
    let finished = 0;
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i]!;
      if (stopRef.current) {
        setStatus(`Stopped after ${i} of ${batches.length}. Choose the remaining chapters to continue.`);
        break;
      }
      if (
        !canAffordNextBatch({
          spentUsd: spent,
          batchCostsUsd: costs,
          budgetUsd: budget,
          perBatchCapUsd: PER_CALL_CAP[expert],
        })
      ) {
        setStatus(`Paused at your $${budget.toFixed(2)} budget after ${i} of ${batches.length}.`);
        break;
      }
      setStatus(batches.length > 1 ? `Part ${i + 1} of ${batches.length}: ${batch.label}…` : `Reading ${batch.label.toLowerCase()}…`);
      const out = await runOne(expert, manuscriptId, batch.indices);
      if (!out.ok) {
        setStatus(`${batch.label}: ${out.error}${out.cost ? ` This part was not saved. It cost about $${out.cost.toFixed(2)}.` : ""}`);
        break;
      }
      costs.push(out.cost);
      spent += out.cost;
      finished += 1;
      router.refresh();
      if (i === batches.length - 1) {
        setStatus(`Finished ${finished === 1 ? "" : `${finished} parts `}for about $${spent.toFixed(2)}. The findings are below.`);
      }
    }
    setRunning(false);
  }

  const nothingPicked = picked !== null && picked.length === 0;
  const runLabel = picked
    ? `Run the ${name} on ${picked.length} chosen chapter${picked.length === 1 ? "" : "s"}`
    : `Run the ${name} on the whole book`;

  return (
    <section className="mb-6 rounded-xl border border-accent/30 bg-paper p-4 dark:border-white/10 dark:bg-white/5">
      <h3 className="text-sm font-semibold">Read the book or chosen chapters</h3>
      <p className="mt-1 text-xs text-black/60 dark:text-white/60">
        {expert === "developmental_editor"
          ? "The Developmental Editor reads the chapters you choose together, so it can judge how they work as a stretch of story. Pick a single chapter to check it as you write."
          : `The ${name} reads two chapters at a time and saves each part as it finishes. Pick any chapters to check them as you write or after you revise.`}
      </p>
      <div className="mt-3">
        <ChapterPicker chapters={chapters} value={picked} onChange={setPicked} disabled={running} />
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        {expert !== "developmental_editor" && (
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
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={ack}
            disabled={running}
            onChange={(e) => setAck(e.target.checked)}
            className="accent-accent"
          />
          {expert === "developmental_editor"
            ? `I approve AI spend of up to $${PER_CALL_CAP[expert].toFixed(2)} for this read.`
            : "I approve AI spend up to this budget."}
        </label>
        {running ? (
          <button
            type="button"
            onClick={() => {
              stopRef.current = true;
              setStatus("Stopping after the current part…");
            }}
            className="rounded-md border border-black/20 px-3 py-1.5 text-sm dark:border-white/25"
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={start}
            disabled={!ack || nothingPicked}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {runLabel}
          </button>
        )}
      </div>
      {status && <p className="mt-2 text-sm text-black/75 dark:text-white/75">{status}</p>}
    </section>
  );
}
