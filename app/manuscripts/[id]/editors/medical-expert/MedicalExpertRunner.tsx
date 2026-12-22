"use client";

import { useEffect, useRef, useState } from "react";
import {
  clearMedicalPasses,
  listMedicalChapters,
  listMedicalPasses,
  runMedicalBatch,
  type MedicalPass,
} from "@/app/actions/medical-expert.ts";
import { canAffordNextBatch, planChapterBatches } from "@/lib/line-editor-execute/whole-book.ts";
import { MEDICAL_EXPERT_KEY, MEDICAL_PER_BATCH_CAP_USD } from "@/lib/medical-expert/medical-expert.ts";
import FindingChoices from "../../FindingChoices.tsx";
import ApproveAllRecommended from "../../ApproveAllRecommended.tsx";
import ChapterPicker, { type PickerChapter } from "../ChapterPicker.tsx";

/**
 * Runs the Medical Expert across the book two chapters at a time. Every batch is
 * saved as soon as it finishes, so results stay when the author leaves the page.
 */
export default function MedicalExpertRunner({ manuscriptId }: { manuscriptId: string }) {
  const [passes, setPasses] = useState<MedicalPass[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [budget, setBudget] = useState(10);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const stopRef = useRef(false);
  const [chapters, setChapters] = useState<PickerChapter[]>([]);
  const [picked, setPicked] = useState<number[] | null>(null);

  useEffect(() => {
    let live = true;
    listMedicalChapters(manuscriptId).then((res) => {
      if (live && res.ok) setChapters(res.chapters);
    });
    return () => {
      live = false;
    };
  }, [manuscriptId]);

  useEffect(() => {
    let live = true;
    listMedicalPasses(manuscriptId).then((res) => {
      if (!live) return;
      if (res.ok) setPasses(res.passes);
      else setStatus(res.error);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [manuscriptId]);

  const done = new Set(passes.flatMap((p) => p.chapter_indices));
  const findingCount = passes.reduce((n, p) => n + p.findings.length, 0);
  const spentTotal = passes.reduce((n, p) => n + (p.cost_usd ?? 0), 0);
  /** The batch furthest into the book already carries every earlier injury forward. */
  const latestWithLog = passes
    .filter((p) => (p.notes.injuries ?? []).length > 0)
    .reduce<MedicalPass | null>(
      (best, p) => (!best || Math.max(-1, ...p.chapter_indices) >= Math.max(-1, ...best.chapter_indices) ? p : best),
      null,
    );
  const injuries = latestWithLog?.notes.injuries ?? [];

  async function start() {
    stopRef.current = false;
    setRunning(true);
    setStatus("Reading the chapter list…");
    const listed = await listMedicalChapters(manuscriptId);
    if (!listed.ok) {
      setStatus(listed.error);
      setRunning(false);
      return;
    }
    const chosen = picked ? new Set(picked) : null;
    const remaining = chosen
      ? listed.chapters.filter((c) => chosen.has(c.index))
      : listed.chapters.filter((c) => !done.has(c.index));
    const batches = listed.chapters.length
      ? planChapterBatches(remaining)
      : [{ indices: [], label: "Whole manuscript" }];
    if (batches.length === 0) {
      setStatus("Every chapter has been read. Choose chapters to read any of them again on your current draft.");
      setRunning(false);
      return;
    }

    const costs: number[] = [];
    let spent = 0;
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i]!;
      if (stopRef.current) {
        setStatus(`Stopped after ${i} of ${batches.length} batches. Run again to pick up where it left off.`);
        break;
      }
      if (!canAffordNextBatch({ spentUsd: spent, batchCostsUsd: costs, budgetUsd: budget, perBatchCapUsd: MEDICAL_PER_BATCH_CAP_USD })) {
        setStatus(`Paused at your $${budget.toFixed(2)} budget. Run again to continue with the next chapters.`);
        break;
      }
      setStatus(`Batch ${i + 1} of ${batches.length}: ${batch.label}…`);
      const res = await runMedicalBatch(manuscriptId, batch.indices, batch.label).catch((e: unknown) => ({
        ok: false as const,
        error: e instanceof Error ? e.message : "The request failed.",
      }));
      if (!res.ok) {
        setStatus(`${batch.label}: ${res.error} Run again to retry from here.`);
        break;
      }
      const cost = res.pass.cost_usd ?? 0;
      costs.push(cost);
      spent += cost;
      setPasses((prev) => [...prev, res.pass]);
      if (i === batches.length - 1) setStatus(`Finished. Read ${batches.length} batches for about $${spent.toFixed(2)}.`);
    }
    setRunning(false);
  }

  async function startOver() {
    const res = await clearMedicalPasses(manuscriptId);
    if (!res.ok) setStatus(res.error);
    else {
      setPasses([]);
      setStatus("Cleared. Choices already in your tracked-changes list stay there.");
    }
  }

  return (
    <div>
      <section className="mb-4 rounded-lg border border-accent/30 bg-paper p-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="block text-xs text-black/60">Budget for this run (USD)</span>
            <input
              type="number"
              min={1}
              step={1}
              value={budget}
              disabled={running}
              onChange={(e) => setBudget(Math.max(1, Number(e.target.value) || 1))}
              className="mt-1 w-24 rounded border border-black/15 bg-paper px-2 py-1"
            />
          </label>
          {!running ? (
            <button
              type="button"
              onClick={start}
              disabled={!loaded || (picked !== null && picked.length === 0)}
              className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {picked
                ? `Read ${picked.length} chosen chapter${picked.length === 1 ? "" : "s"}`
                : done.size > 0
                  ? "Continue with the rest of the book"
                  : "Read the whole book"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (stopRef.current = true)}
              className="rounded border border-black/20 px-3 py-1.5 text-sm"
            >
              Stop after this batch
            </button>
          )}
          {passes.length > 0 && !running && (
            <button type="button" onClick={startOver} className="text-sm text-black/55 underline">
              Start over
            </button>
          )}
        </div>
        <div className="mt-3">
          <ChapterPicker
            chapters={chapters}
            value={picked}
            onChange={setPicked}
            disabled={running}
            readIndices={done}
            wholeLabel={done.size > 0 ? "The rest of the book" : "Whole book"}
          />
        </div>
        <p className="mt-2 text-xs text-black/55">
          Two chapters per batch, each at most about ${MEDICAL_PER_BATCH_CAP_USD}. {passes.length > 0 &&
            `So far: ${done.size} chapters read, ${findingCount} proposed fixes, about $${spentTotal.toFixed(2)} spent.`}
        </p>
        {status && <p className="mt-2 text-sm">{status}</p>}
      </section>

      {injuries.length > 0 && (
        <details className="mb-5 rounded-lg border border-black/10 p-3">
          <summary className="cursor-pointer text-sm font-semibold">
            Injury tracker ({injuries.length})
          </summary>
          <p className="mt-1 text-xs text-black/55">
            Every injury or condition the Medical Expert has noted so far, and where it stands at the last
            chapter read. It carries from batch to batch, so a wound in an early chapter is still checked later.
          </p>
          <table className="mt-2 w-full text-left text-sm">
            <thead className="text-xs text-black/55">
              <tr>
                <th className="py-1 pr-3 font-medium">Character</th>
                <th className="py-1 pr-3 font-medium">Injury or condition</th>
                <th className="py-1 pr-3 font-medium">Where</th>
                <th className="py-1 font-medium">Now</th>
              </tr>
            </thead>
            <tbody>
              {injuries.map((i, n) => (
                <tr key={n} className="border-t border-black/5 align-top">
                  <td className="py-1 pr-3">{i.character}</td>
                  <td className="py-1 pr-3">{i.injury}</td>
                  <td className="py-1 pr-3">{i.chapter}</td>
                  <td className="py-1">{i.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      <ApproveAllRecommended
        manuscriptId={manuscriptId}
        findings={passes.flatMap((pass) =>
          pass.findings.map((f) => ({
            expertKey: MEDICAL_EXPERT_KEY,
            finding: f,
            chapterLabel: f.manuscript_evidence[0]?.locator ?? pass.batch_label,
          })),
        )}
      />
      {passes.map((pass) => (
        <section key={pass.id} className="mb-5">
          <h3 className="mb-2 text-sm font-semibold">
            {pass.batch_label}{" "}
            <span className="font-normal text-black/50">
              ({pass.findings.length === 0 ? "no medical problems found" : `${pass.findings.length} proposed fixes`})
            </span>
          </h3>
          {(pass.notes.strengths ?? []).length > 0 && (
            <div className="mb-2 text-sm text-black/70">
              <span className="font-medium">What the medicine gets right: </span>
              {(pass.notes.strengths ?? []).join("; ")}
            </div>
          )}
          <ul className="space-y-3">
            {pass.findings.map((f) => (
              <FindingChoices
                key={f.finding_id}
                manuscriptId={manuscriptId}
                expertKey={MEDICAL_EXPERT_KEY}
                finding={f}
                chapterLabel={f.manuscript_evidence[0]?.locator ?? pass.batch_label}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
