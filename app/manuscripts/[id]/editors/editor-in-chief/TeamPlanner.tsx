"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { createTeamPlan, latestTeamPlan, type SavedTeamPlan } from "@/app/actions/editor-in-chief.ts";
import { listLineEditorChaptersAction } from "@/app/actions/line-editor-execute.ts";
import { AUTHOR_INTENTS } from "@/lib/editor-in-chief/team-plan.ts";
import { describeScope } from "@/lib/editor-in-chief/chapter-scope.ts";
import ChapterPicker, { type PickerChapter } from "../ChapterPicker";
import TeamRunner from "./TeamRunner";

/**
 * Editor-in-Chief, step one: the author names the goal, the EIC recommends
 * which experts to run and in what order. The author decides.
 */
export default function TeamPlanner({ manuscriptId }: { manuscriptId: string }) {
  const [intent, setIntent] = useState<string>("general");
  const [note, setNote] = useState("");
  const [chapters, setChapters] = useState<PickerChapter[]>([]);
  const [scope, setScope] = useState<number[] | null>(null);
  const [saved, setSaved] = useState<SavedTeamPlan | null>(null);
  const [currentVersionId, setCurrentVersionId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let live = true;
    latestTeamPlan(manuscriptId).then((res) => {
      if (!live) return;
      if (!res.ok) return setMessage(res.error);
      setSaved(res.plan);
      setCurrentVersionId(res.currentVersionId);
      if (res.plan) {
        setIntent(res.plan.intent_key);
        setNote(res.plan.author_note ?? "");
        setScope(res.plan.plan.scope?.chapter_indices ?? null);
      }
    });
    listLineEditorChaptersAction(manuscriptId).then((res) => {
      if (live && res.ok) setChapters(res.chapters);
    });
    return () => {
      live = false;
    };
  }, [manuscriptId]);

  function plan() {
    if (scope && scope.length === 0) return setMessage("Tick at least one chapter, or choose the whole book.");
    setMessage("The Editor-in-Chief is reading the book and the reports on file. This takes about a minute.");
    startTransition(async () => {
      const res = await createTeamPlan(manuscriptId, intent, note, scope);
      if (!res.ok) return setMessage(res.error);
      setSaved(res.plan);
      setMessage(null);
    });
  }

  const p = saved?.plan;
  const stale = saved && currentVersionId && saved.manuscript_version_id !== currentVersionId;
  const desk = `/manuscripts/${manuscriptId}/editors`;

  return (
    <div>
      <section className="mb-5 rounded-lg border border-accent/30 bg-paper p-4">
        <h3 className="text-sm font-semibold">What is this pass for?</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {AUTHOR_INTENTS.map((i) => (
            <label
              key={i.key}
              className={`cursor-pointer rounded border px-3 py-2 text-sm ${intent === i.key ? "border-accent bg-accent/10" : "border-black/10"}`}
            >
              <input
                type="radio"
                name="intent"
                value={i.key}
                checked={intent === i.key}
                onChange={() => setIntent(i.key)}
                className="mr-2"
              />
              <span className="font-medium">{i.label}</span>
              <span className="block pl-5 text-xs text-black/55">{i.hint}</span>
            </label>
          ))}
        </div>
        <label className="mt-3 block text-sm">
          <span className="text-xs text-black/60">Anything the Editor-in-Chief should know (optional)</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="For example: going to agents in January, or I rewrote chapters 10 to 14."
            className="mt-1 w-full rounded border border-black/15 bg-paper px-2 py-1"
          />
        </label>
        <div className="mt-3">
          <ChapterPicker chapters={chapters} value={scope} onChange={setScope} disabled={pending} />
          <p className="mt-1 text-xs text-black/55">
            Choose chapters to plan a pass on just those, for example after a rewrite. The team then reads only
            those chapters, and step two builds the plan from their findings.
          </p>
        </div>
        <button
          type="button"
          onClick={plan}
          disabled={pending}
          className="mt-3 rounded bg-accent px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {pending ? "Planning…" : saved ? "Plan again" : "Recommend my editorial team"}
        </button>
        <p className="mt-2 text-xs text-black/55">Costs well under a dollar. Nothing runs until you open an expert and start it.</p>
        {message && <p className="mt-2 text-sm">{message}</p>}
      </section>

      {p && (
        <section>
          <h3 className="font-serif text-lg">Recommended team</h3>
          <p className="mt-1 text-xs text-black/55">
            Planned {saved!.created_at.slice(0, 10)} for: {AUTHOR_INTENTS.find((i) => i.key === saved!.intent_key)?.label}.
            {p.scope ? ` Covers only: ${describeScope(p.scope)}.` : " Covers the whole book."}
            {stale && " You have uploaded a newer draft since this plan; consider planning again."}
          </p>
          {p.summary && <p className="mt-3 text-sm leading-relaxed">{p.summary}</p>}

          <ol className="mt-4 space-y-3">
            {p.steps.map((s) => (
              <li key={s.expert_key} className="rounded-lg border border-black/10 bg-paper p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">
                    {s.order}. {s.name}
                  </span>
                  <span className="text-xs text-black/55">about ${s.estimated_cost_usd}</span>
                </div>
                <p className="mt-1 text-sm">{s.reason}</p>
                {s.focus && (
                  <p className="mt-1 text-sm text-black/70">
                    <span className="font-medium">Focus: </span>
                    {s.focus}
                  </p>
                )}
                <Link href={`${desk}/${s.path}`} className="mt-2 inline-block text-sm text-accent underline">
                  Open {s.name}
                </Link>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm">
            Estimated total if you run every recommended expert: about ${p.estimated_total_usd}.
          </p>
          {p.steps.length > 0 && <TeamRunner key={saved!.id} manuscriptId={manuscriptId} saved={saved!} />}

          {p.skipped.length > 0 && (
            <div className="mt-5">
              <h4 className="text-sm font-semibold">Not recommended for this pass</h4>
              <ul className="mt-2 space-y-1 text-sm">
                {p.skipped.map((s) => (
                  <li key={s.expert_key}>
                    <Link href={`${desk}/${s.path}`} className="font-medium underline">
                      {s.name}
                    </Link>
                    : {s.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
