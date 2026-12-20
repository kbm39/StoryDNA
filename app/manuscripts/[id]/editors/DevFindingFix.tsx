"use client";

import { useState, useTransition } from "react";
import {
  proposeDevFixes,
  reopenDevFix,
  resolveDevFix,
  talkDevFix,
  type DevFix,
  type FixSource,
} from "@/app/actions/dev-fix.ts";
import type { DevPlan } from "@/lib/dev-fix/dev-fix.ts";
import { rememberDecision } from "@/lib/decisions/client-store.ts";
import { EDIT_CHOICES_CHANGED_EVENT } from "../FindingChoices.tsx";

/**
 * Fixes for one Developmental Editor note: at least two concrete plans, each
 * a list of real edits, one recommended, plus "Revise it on my own". Accept
 * queues a plan's edits into the chosen edits. "Talk it through" opens a
 * conversation with the editor, who may offer a new plan to accept.
 */
export default function DevFindingFix({
  manuscriptId,
  source,
  initial,
}: {
  manuscriptId: string;
  /** A Developmental Editor note, or an item in the Editor-in-Chief's plan. */
  source: FixSource;
  initial: DevFix | null;
}) {
  const [fix, setFix] = useState<DevFix | null>(initial);
  const [choice, setChoice] = useState(initial?.recommended ?? 0);
  const [pending, startTransition] = useTransition();
  const [talking, startTalking] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [talkOpen, setTalkOpen] = useState(Boolean(initial?.thread.length));
  const [question, setQuestion] = useState("");

  function propose() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await proposeDevFixes(manuscriptId, source);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const { ok: _ok, ...next } = res;
      void _ok;
      setFix(next);
      setChoice(next.recommended);
    });
  }

  function resolve(status: "accepted" | "rejected", opts: { choice?: number; fromTurn?: number } = {}) {
    setError(null);
    startTransition(async () => {
      const res = await resolveDevFix({ manuscriptId, source, status, ...opts });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      for (const d of res.decisions) await rememberDecision(manuscriptId, d);
      if (res.queued) window.dispatchEvent(new Event(EDIT_CHOICES_CHANGED_EVENT));
      const { ok: _ok, message: m, decision: _d, decisions: _ds, queued: _q, ...next } = res;
      void _ok;
      void _d;
      void _ds;
      void _q;
      setFix(next);
      setMessage(m);
    });
  }

  function reopen() {
    setError(null);
    startTransition(async () => {
      const res = await reopenDevFix(manuscriptId, source);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      for (const d of res.decisions) await rememberDecision(manuscriptId, d);
      const { ok: _ok, decision: _d, decisions: _ds, ...next } = res;
      void _ok;
      void _d;
      void _ds;
      setFix(next);
      setMessage(
        fix?.chosen?.kind === "edits"
          ? "Back on the list. The edits it queued are still in your chosen edits; remove them there if you no longer want them."
          : "Back on the list.",
      );
    });
  }

  function talk() {
    const q = question.trim();
    if (!q) return;
    setError(null);
    setQuestion("");
    setFix((f) => (f ? { ...f, thread: [...f.thread, { role: "author", text: q }] } : f));
    startTalking(async () => {
      const res = await talkDevFix({ manuscriptId, source, question: q });
      if (!res.ok) {
        setError(res.error);
        setFix((f) => (f ? { ...f, thread: f.thread.slice(0, -1) } : f));
        setQuestion(q);
        return;
      }
      const { ok: _ok, ...next } = res;
      void _ok;
      setFix(next);
    });
  }

  const decided = fix?.status != null;
  const plans = fix?.plans ?? [];

  return (
    <div className="mt-3 rounded-md border border-accent/30 p-3">
      {!plans.length && decided ? (
        <div className="flex flex-wrap items-center gap-2 rounded bg-foreground/[.05] px-2 py-1 text-xs">
          <span className="font-semibold">
            {fix!.status === "rejected" ? "Rejected" : fix!.chosen?.kind === "on_my_own" ? "Revising on your own" : `Accepted: ${fix!.chosen?.title}`}
          </span>
          {fix!.decided_at && <span className="text-black/55">{fix!.decided_at.slice(0, 10)}</span>}
          <button type="button" disabled={pending} onClick={reopen} className="underline">
            Undo
          </button>
          <button type="button" onClick={() => setTalkOpen((v) => !v)} className="underline">
            {talkOpen ? "Close the conversation" : "Talk it through with the editor"}
          </button>
        </div>
      ) : !plans.length ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={propose}
            disabled={pending}
            className="rounded bg-accent px-2.5 py-1 font-semibold text-white disabled:opacity-60"
          >
            {pending ? "The editor is working out revisions, this can take a couple of minutes..." : "Propose fixes"}
          </button>
          <button type="button" onClick={() => setTalkOpen((v) => !v)} className="rounded border border-accent px-2.5 py-1 font-semibold text-accent">
            {talkOpen ? "Close the conversation" : "Talk it through with the editor"}
          </button>
        </div>
      ) : (
        <>
          <p className="text-xs text-muted">
            Proposed revisions ({plans.length}). Pick one, then Accept. Each plan&apos;s edits go into your chosen edits and show in the Word file as tracked changes.
          </p>
          <div className="mt-1.5 space-y-1.5" role="radiogroup" aria-label="Proposed revisions">
            {plans.map((p, n) => (
              <PlanCard
                key={n}
                plan={p}
                n={n}
                recommended={n === fix!.recommended}
                picked={decided ? fix!.chosen?.title === p.title && fix!.status === "accepted" : n === choice}
                disabled={decided || pending}
                onPick={() => setChoice(n)}
              />
            ))}
          </div>
          {decided ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded bg-foreground/[.05] px-2 py-1 text-xs">
              <span className="font-semibold">
                {fix!.status === "rejected" ? "Rejected" : fix!.chosen?.kind === "on_my_own" ? "Revising on your own" : `Accepted: ${fix!.chosen?.title}`}
              </span>
              {fix!.decided_at && <span className="text-black/55">{fix!.decided_at.slice(0, 10)}</span>}
              <button type="button" disabled={pending} onClick={reopen} className="underline">
                Undo
              </button>
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                disabled={pending}
                onClick={() => resolve("accepted", { choice })}
                className="rounded bg-accent px-2.5 py-1 font-semibold text-white disabled:opacity-60"
              >
                {pending ? "Working..." : `Accept ${choice + 1}`}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => resolve("rejected")}
                className="rounded border border-black/20 px-2.5 py-1 font-semibold disabled:opacity-60 dark:border-white/25"
              >
                Reject all
              </button>
              <button
                type="button"
                onClick={() => setTalkOpen((v) => !v)}
                className="rounded border border-accent px-2.5 py-1 font-semibold text-accent"
              >
                {talkOpen ? "Close the conversation" : "Talk it through with the editor"}
              </button>
              <button type="button" disabled={pending} onClick={propose} className="underline disabled:opacity-60">
                Propose different fixes
              </button>
            </div>
          )}
        </>
      )}
      {message && <p className="mt-1.5 text-xs text-emerald-800 dark:text-emerald-300">{message}</p>}
      {error && <p className="mt-1.5 text-xs text-red-700 dark:text-red-300">{error}</p>}

      {talkOpen && (
        <div className="mt-3 space-y-2 border-t border-black/10 pt-2 dark:border-white/10">
          <p className="text-xs text-muted">
            Work through this note with the editor: ask why, push back, or ask for a different kind of fix,
            for example &ldquo;keep the pocket line but cut the others&rdquo; or &ldquo;show me a version where Lynn never says it out loud.&rdquo;
          </p>
          {(fix?.thread ?? []).map((t, i) =>
            t.role === "author" ? (
              <p key={i} className="rounded bg-foreground/[.05] px-2 py-1 text-sm">
                <span className="font-semibold">You: </span>
                {t.text}
              </p>
            ) : (
              <div key={i} className="space-y-1.5 text-sm">
                <p>
                  <span className="font-semibold">Editor: </span>
                  {t.text}
                </p>
                {t.plan && (
                  <div className="rounded border border-black/10 p-2 dark:border-white/15">
                    <PlanCard plan={t.plan} n={-1} recommended={false} picked={false} disabled onPick={() => {}} />
                    {!decided && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => resolve("accepted", { fromTurn: i })}
                        className="mt-1.5 rounded bg-accent px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-60"
                      >
                        Accept this plan
                      </button>
                    )}
                  </div>
                )}
              </div>
            ),
          )}
          {talking && <p className="text-xs text-muted">The editor is reading the chapters...</p>}
          <div className="flex gap-2">
            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  talk();
                }
              }}
              rows={2}
              placeholder="Talk this note through with the editor"
              className="min-w-0 flex-1 rounded border border-black/15 bg-paper p-2 text-sm"
            />
            <button
              type="button"
              disabled={talking || !question.trim()}
              onClick={talk}
              className="self-end rounded bg-accent px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
            >
              Send
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function PlanCard({
  plan,
  n,
  recommended,
  picked,
  disabled,
  onPick,
}: {
  plan: DevPlan;
  n: number;
  recommended: boolean;
  picked: boolean;
  disabled: boolean;
  onPick: () => void;
}) {
  const [open, setOpen] = useState(recommended);
  const body = (
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold">
          {n >= 0 ? `${n + 1}. ` : ""}
          {plan.title}
        </span>
        {recommended && (
          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-900">Recommended</span>
        )}
        {plan.kind === "edits" && (
          <span className="text-[11px] text-muted">
            {plan.edits.length} edit{plan.edits.length === 1 ? "" : "s"}
          </span>
        )}
      </span>
      <span className="mt-0.5 block">{plan.approach}</span>
      {plan.kind === "edits" && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              setOpen((v) => !v);
            }}
            className="mt-1 text-xs text-accent underline"
          >
            {open ? "Hide the edits" : "Show the edits"}
          </button>
          {open && (
            <ol className="mt-1 space-y-1.5">
              {plan.edits.map((e, i) => (
                <li key={i} className="rounded bg-foreground/[.03] p-1.5 text-sm">
                  {e.where && <span className="block text-[11px] text-muted">{e.where}</span>}
                  <span className="block">
                    <span className="font-semibold">Before: </span>
                    <span className="line-through decoration-red-500/60">{e.before}</span>
                  </span>
                  <span className="block">
                    <span className="font-semibold">After: </span>
                    {e.after || <em>(cut)</em>}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </span>
  );
  if (n < 0) return <div className="text-sm">{body}</div>;
  return (
    <label className={`flex cursor-pointer gap-2 rounded border p-2 text-sm ${picked ? "border-accent bg-accent/5" : "border-black/10 dark:border-white/15"}`}>
      <input type="radio" className="mt-1" checked={picked} disabled={disabled} onChange={onPick} />
      {body}
    </label>
  );
}
