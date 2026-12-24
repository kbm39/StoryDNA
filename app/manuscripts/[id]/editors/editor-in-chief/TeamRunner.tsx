"use client";

import { useRef, useState } from "react";
import type { SavedTeamPlan } from "@/app/actions/editor-in-chief.ts";
import { executeDevelopmentalEditorAction } from "@/app/actions/developmental-editor-execute.ts";
import { startLiteraryAgentPublishingWorkflow } from "@/app/actions/editorial-workflows.ts";
import { listHumanizerChapters, runHumanizerBatch } from "@/app/actions/humanizer.ts";
import { listMedicalChapters, runMedicalBatch } from "@/app/actions/medical-expert.ts";
import { listLawEnforcementChapters, runLawEnforcementBatch } from "@/app/actions/law-enforcement-expert.ts";
import { listRomanceChapters, runRomanceBatch } from "@/app/actions/romance-expert.ts";
import { createSeasonMap } from "@/app/actions/screen-adaptation.ts";
import { executeLibrarianAction, listLibrarianChaptersAction } from "@/app/actions/librarian-execute.ts";
import { executeLineEditorAction, listLineEditorChaptersAction } from "@/app/actions/line-editor-execute.ts";
import { executeMilitaryExpertAction, listMilitaryExpertChaptersAction } from "@/app/actions/military-expert-execute.ts";
import { listArchivistChapters, runArchivistForBible } from "@/app/actions/story-bible.ts";
import { DEVELOPMENTAL_EDITOR_EXECUTE_ACK } from "@/experts/developmental-editor/execute-ui-constants.ts";
import { LIBRARIAN_EXECUTE_ACK } from "@/experts/librarian/execute-ui-constants.ts";
import { LINE_EDITOR_EXECUTE_ACK } from "@/experts/line-editor/execute-ui-constants.ts";
import { MILITARY_EXPERT_EXECUTE_ACK } from "@/experts/military-expert/execute-ui-constants.ts";
import { BATCHED_EXPERTS, canAffordJob, planTeamJobs, type Chapter, type TeamJob } from "@/lib/editor-in-chief/run-team.ts";

type JobState = { status: "waiting" | "running" | "done" | "failed" | "skipped"; note?: string; cost?: number };
type Outcome = { ok: true; cost: number; note?: string } | { ok: false; error: string; cost?: number };

const LITERARY_AGENT_ESTIMATE_USD = 5;

/** Not every failure reaches the AI provider, so the cost is optional. */
function costOf(r: object): number {
  return "cost_usd" in r && typeof r.cost_usd === "number" ? r.cost_usd : 0;
}

function storageKey(manuscriptId: string, planId: string) {
  return `storydna:team-run:${manuscriptId}:${planId}`;
}

function loadDone(manuscriptId: string, planId: string): Record<string, JobState> {
  try {
    return JSON.parse(localStorage.getItem(storageKey(manuscriptId, planId)) ?? "{}") as Record<string, JobState>;
  } catch {
    return {};
  }
}

function saveDone(manuscriptId: string, planId: string, states: Record<string, JobState>) {
  try {
    const done = Object.fromEntries(Object.entries(states).filter(([, s]) => s.status === "done"));
    localStorage.setItem(storageKey(manuscriptId, planId), JSON.stringify(done));
  } catch {
    // Private windows can refuse storage; the run still works, it just cannot resume.
  }
}

async function chaptersFor(manuscriptId: string, expertKey: string): Promise<Chapter[]> {
  const res =
    expertKey === "line_editor"
      ? await listLineEditorChaptersAction(manuscriptId)
      : expertKey === "military_expert"
        ? await listMilitaryExpertChaptersAction(manuscriptId)
        : expertKey === "librarian"
          ? await listLibrarianChaptersAction(manuscriptId)
          : expertKey === "archivist"
            ? await listArchivistChapters(manuscriptId)
            : expertKey === "medical_expert"
              ? await listMedicalChapters(manuscriptId)
              : expertKey === "us_law_enforcement"
              ? await listLawEnforcementChapters(manuscriptId)
              : expertKey === "romance_expert"
              ? await listRomanceChapters(manuscriptId)
              : await listHumanizerChapters(manuscriptId);
  return res.ok ? res.chapters : [];
}

async function runJob(manuscriptId: string, job: TeamJob, scoped: boolean): Promise<Outcome> {
  try {
    switch (job.expert_key) {
      case "literary_agent": {
        const r = await startLiteraryAgentPublishingWorkflow(manuscriptId);
        return r.ok
          ? { ok: true, cost: LITERARY_AGENT_ESTIMATE_USD, note: "Started in the background; its review appears on the Literary Agent page when done." }
          : { ok: false, error: r.error ?? "Could not start the Literary Agent." };
      }
      case "developmental_editor": {
        const r = await executeDevelopmentalEditorAction(
          manuscriptId,
          DEVELOPMENTAL_EDITOR_EXECUTE_ACK,
          job.chapter_indices.length ? job.chapter_indices : undefined,
        );
        return r.ok ? { ok: true, cost: r.cost_usd ?? 0, note: r.persist_warning ?? undefined } : { ok: false, error: r.error_message, cost: r.cost_usd ?? 0 };
      }
      case "archivist": {
        const r = await runArchivistForBible(manuscriptId, true, {
          chapterIndices: job.chapter_indices.length ? job.chapter_indices : undefined,
          // A chapter pass adds proposals; it never clears the ones already waiting.
          replace: !scoped && (job.id.endsWith(":0") || job.id === "archivist"),
        });
        return r.ok
          ? { ok: true, cost: r.cost_usd ?? 0, note: `${r.proposed} continuity proposals for the story bible.` }
          : { ok: false, error: r.error, cost: costOf(r) };
      }
      case "line_editor": {
        const r = await executeLineEditorAction(
          manuscriptId,
          job.chapter_indices.length ? "chapter" : "book",
          LINE_EDITOR_EXECUTE_ACK,
          job.chapter_indices.length ? job.chapter_indices : undefined,
        );
        return r.ok ? { ok: true, cost: r.cost_usd ?? 0 } : { ok: false, error: r.error_message, cost: r.cost_usd ?? 0 };
      }
      case "military_expert": {
        const r = await executeMilitaryExpertAction(
          manuscriptId,
          job.chapter_indices.length ? "chapter" : "book",
          MILITARY_EXPERT_EXECUTE_ACK,
          job.chapter_indices.length ? job.chapter_indices : undefined,
        );
        return r.ok ? { ok: true, cost: r.cost_usd ?? 0 } : { ok: false, error: r.error_message, cost: r.cost_usd ?? 0 };
      }
      case "librarian": {
        const r = await executeLibrarianAction(
          manuscriptId,
          job.chapter_indices.length ? "chapter" : "book",
          LIBRARIAN_EXECUTE_ACK,
          job.chapter_indices.length ? job.chapter_indices : undefined,
        );
        return r.ok ? { ok: true, cost: r.cost_usd ?? 0 } : { ok: false, error: r.error_message, cost: r.cost_usd ?? 0 };
      }
      case "humanizer": {
        const r = await runHumanizerBatch(manuscriptId, job.chapter_indices, job.label);
        return r.ok ? { ok: true, cost: r.pass.cost_usd ?? 0, note: `${r.pass.findings.length} proposed fixes.` } : { ok: false, error: r.error, cost: costOf(r) };
      }
      case "screen_adaptation": {
        const r = await createSeasonMap(manuscriptId, {});
        return r.ok
          ? { ok: true, cost: r.map.cost_usd ?? 0, note: `Season mapped into ${r.map.map.episodes.length} episodes. Write teleplays on the Screen Adaptation page.` }
          : { ok: false, error: r.error, cost: costOf(r) };
      }
      case "romance_expert": {
        const r = await runRomanceBatch(manuscriptId, job.chapter_indices, job.label, "sensual");
        return r.ok ? { ok: true, cost: r.pass.cost_usd ?? 0, note: `${r.pass.findings.length} proposed fixes.` } : { ok: false, error: r.error, cost: costOf(r) };
      }
      case "us_law_enforcement": {
        const r = await runLawEnforcementBatch(manuscriptId, job.chapter_indices, job.label);
        return r.ok ? { ok: true, cost: r.pass.cost_usd ?? 0, note: `${r.pass.findings.length} proposed fixes.` } : { ok: false, error: r.error, cost: costOf(r) };
      }
      case "medical_expert": {
        const r = await runMedicalBatch(manuscriptId, job.chapter_indices, job.label);
        return r.ok ? { ok: true, cost: r.pass.cost_usd ?? 0, note: `${r.pass.findings.length} proposed fixes.` } : { ok: false, error: r.error, cost: costOf(r) };
      }
      default:
        return { ok: false, error: "This expert cannot be run from here yet." };
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The request failed." };
  }
}

/**
 * Runs the recommended experts in the Editor-in-Chief's order, two chapters
 * at a time where an expert needs it, within the author's budget. The page
 * must stay open; finished steps are remembered so a run can be resumed.
 */
export default function TeamRunner({ manuscriptId, saved }: { manuscriptId: string; saved: SavedTeamPlan }) {
  const [budget, setBudget] = useState(() => Math.max(5, Math.ceil(saved.plan.estimated_total_usd)));
  const [jobs, setJobs] = useState<TeamJob[]>([]);
  const [states, setStates] = useState<Record<string, JobState>>({});
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const stopRef = useRef(false);
  const scope = saved.plan.scope?.chapter_indices ?? null;

  async function start() {
    stopRef.current = false;
    setRunning(true);
    setStatus("Getting the chapter list…");
    const chaptersByExpert: Record<string, Chapter[]> = {};
    for (const s of saved.plan.steps) {
      if (BATCHED_EXPERTS.has(s.expert_key)) {
        chaptersByExpert[s.expert_key] = await chaptersFor(manuscriptId, s.expert_key);
      }
    }
    const planned = planTeamJobs(saved.plan.steps, chaptersByExpert, scope);
    const remembered = loadDone(manuscriptId, saved.id);
    const initial: Record<string, JobState> = {};
    for (const j of planned) initial[j.id] = remembered[j.id] ?? { status: "waiting" };
    setJobs(planned);
    setStates(initial);

    let spent = 0;
    let current = initial;
    const update = (id: string, s: JobState) => {
      current = { ...current, [id]: s };
      setStates(current);
      saveDone(manuscriptId, saved.id, current);
    };

    for (let i = 0; i < planned.length; i++) {
      const job = planned[i]!;
      if (current[job.id]?.status === "done") continue;
      if (stopRef.current) {
        setStatus("Stopped. Press Run the team again to continue where it left off.");
        setRunning(false);
        return;
      }
      if (!canAffordJob(spent, budget)) {
        setStatus(`Paused at your $${budget} budget after about $${spent.toFixed(2)}. Raise the budget and run again to continue.`);
        setRunning(false);
        return;
      }
      update(job.id, { status: "running" });
      setStatus(`${job.name}: ${job.label}…`);
      const out = await runJob(manuscriptId, job, Boolean(scope));
      if (out.ok) {
        spent += out.cost;
        update(job.id, { status: "done", cost: out.cost, note: out.note });
      } else {
        spent += out.cost ?? 0;
        update(job.id, { status: "failed", note: out.error, cost: out.cost });
      }
    }
    const failed = Object.values(current).filter((s) => s.status === "failed").length;
    setStatus(
      `Finished for about $${spent.toFixed(2)} this run.${failed ? ` ${failed} step${failed === 1 ? "" : "s"} failed; run again to retry them.` : ""} Next, build your revision plan below.`,
    );
    setRunning(false);
  }

  const doneCount = Object.values(states).filter((s) => s.status === "done").length;

  return (
    <section className="mt-6 rounded-lg border border-accent/30 bg-paper p-4">
      <h4 className="font-semibold">Run the team</h4>
      <p className="mt-1 text-sm text-black/70">
        Runs every recommended expert in this order.{" "}
        {scope
          ? "This pass covers only the chapters you chose: experts that read two chapters at a time go through just those chapters, and the Developmental Editor reads them together. The Literary Agent and Screen Adaptation, if recommended, still read the whole book."
          : "Experts that read two chapters at a time go through the whole book."}{" "}
        Keep this page open while it works; if you leave, run it again and it picks up where it stopped.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="block text-xs text-black/60">Budget for this run (USD)</span>
          <input
            type="number"
            min={2}
            step={1}
            value={budget}
            disabled={running}
            onChange={(e) => setBudget(Math.max(2, Number(e.target.value) || 2))}
            className="mt-1 w-24 rounded border border-black/15 bg-paper px-2 py-1"
          />
        </label>
        {!running ? (
          <button type="button" onClick={start} className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white">
            {doneCount > 0 ? "Continue the team" : "Run the team"}
          </button>
        ) : (
          <button type="button" onClick={() => (stopRef.current = true)} className="rounded border border-black/20 px-3 py-1.5 text-sm">
            Stop after this step
          </button>
        )}
      </div>
      <p className="mt-2 text-xs text-black/55">
        The Editor-in-Chief&apos;s estimate for this team is about ${saved.plan.estimated_total_usd}. The run pauses
        before any step that could go over your budget.
      </p>
      {status && <p className="mt-2 text-sm">{status}</p>}
      {jobs.length > 0 && (
        <ol className="mt-3 space-y-1 text-sm">
          {jobs.map((j) => {
            const s = states[j.id] ?? { status: "waiting" };
            const mark = { waiting: "○", running: "…", done: "✓", failed: "✕", skipped: "–" }[s.status];
            return (
              <li key={j.id} className={s.status === "failed" ? "text-red-700" : s.status === "done" ? "" : "text-black/60"}>
                <span className="inline-block w-5">{mark}</span>
                {j.name}, {j.label}
                {s.cost && s.status === "failed"
                  ? ` (not saved, cost about $${s.cost.toFixed(2)})`
                  : s.cost != null && s.status === "done"
                    ? ` (about $${s.cost.toFixed(2)})`
                    : ""}
                {s.note ? `. ${s.note}` : ""}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
