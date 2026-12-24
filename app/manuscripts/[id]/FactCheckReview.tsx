"use client";

import { useState, useTransition } from "react";
import {
  askAboutFactCheck,
  reopenFactCheck,
  resolveFactCheck,
  setFactCheckSkip,
  type FactCheckSummary,
  type SavedFactCheck,
} from "@/app/actions/fact-check.ts";
import { replaceFactChecks } from "@/lib/fact-check/client-store.ts";
import { rememberDecision } from "@/lib/decisions/client-store.ts";
import { sortForReview, type AskTurn, type ProposalAction } from "@/lib/fact-check/review.ts";
import { EDIT_CHOICES_CHANGED_EVENT } from "./FindingChoices.tsx";

/** Items shown before "Show more", so a long list stays usable. */
const PAGE = 15;

const VERDICT_LABEL: Record<SavedFactCheck["verdict"], string> = {
  contradicted: "Conflicts with your books",
  not_in_books: "Not in your books",
  partly: "Partly answered by your books",
  flow: "Does not read smoothly",
};

const TARGET_LABEL: Partial<Record<SavedFactCheck["target"], string>> = {
  line: "Found reading every line",
  fixed: "Passage you already revised",
};

/** On the third run that flags an item, the author is asked about the skip list. */
const REPEAT_AT = 3;

const ACTION_LABEL: Record<ProposalAction, string> = {
  use_text: "Use this wording",
  use_option: "Use another of the expert's options",
  set_aside: "Set the finding aside",
  keep_as_written: "Keep your passage as written",
  revise_by_hand: "Revise it yourself",
  keep_finding: "Leave the finding open",
  avoid_option: "Do not use this option",
};

function letter(i: number | null): string {
  return String.fromCharCode(65 + (i ?? 0));
}

/**
 * Every fact the check flagged, in one list for review. Each item shows the
 * problem, three or more proposed fixes with one recommended, and Accept,
 * Reject and More context. More context opens the evidence and a place to
 * ask questions before deciding. An item flagged by a third run asks whether
 * to go on the skip list, which later runs leave out. Nothing changes the
 * manuscript until the author accepts.
 */
export default function FactCheckReview({ manuscriptId, summary }: { manuscriptId: string; summary: FactCheckSummary }) {
  const [tab, setTab] = useState<"open" | "done" | "skip">("open");
  const [shown, setShown] = useState(PAGE);
  const [skipError, setSkipError] = useState<string | null>(null);
  const actions = bookActions(manuscriptId);
  const all = sortForReview(
    summary.checks.filter((c) => c.skip_status !== "skipped").map((c) => ({ ...c, finding_title: c.finding_title ?? "" })),
  );
  const open = all.filter((c) => !c.review);
  const done = all.filter((c) => c.review);
  const list = tab === "open" ? open : tab === "done" ? done : [];

  if (!summary.checks.length && !summary.skipList.length) return null;

  function update(key: string, review: SavedFactCheck["review"]) {
    replaceFactChecks(manuscriptId, {
      ...summary,
      checks: summary.checks.map((c) => (c.item_key === key ? { ...c, review } : c)),
    });
  }

  async function skip(item: SavedFactCheck | null, key: string, status: "skipped" | "keep" | null) {
    setSkipError(null);
    const res = await setFactCheckSkip(manuscriptId, key, status);
    if (!res.ok) {
      setSkipError(res.error);
      return;
    }
    const skipList =
      status === "skipped" && item
        ? [
            ...summary.skipList.filter((e) => e.item_key !== key),
            {
              item_key: key,
              title: item.finding_title,
              excerpt: item.excerpt,
              locator: item.locator,
              why: item.why,
              times_seen: item.times_seen,
              skip_decided_at: new Date().toISOString(),
            },
          ]
        : summary.skipList.filter((e) => e.item_key !== key);
    replaceFactChecks(manuscriptId, {
      ...summary,
      skipList,
      checks: summary.checks.map((c) => (c.item_key === key ? { ...c, skip_status: status } : c)),
    });
  }

  return (
    <div id="fact-check-review" className="mt-3 border-t border-black/10 pt-3 dark:border-white/15">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Facts to review</h4>
        <div className="flex gap-1 text-xs">
          <button
            type="button"
            onClick={() => setTab("open")}
            className={`rounded px-2 py-1 ${tab === "open" ? "bg-accent text-white" : "border border-black/15 dark:border-white/20"}`}
          >
            Needs attention ({open.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("done")}
            className={`rounded px-2 py-1 ${tab === "done" ? "bg-accent text-white" : "border border-black/15 dark:border-white/20"}`}
          >
            Reviewed ({done.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("skip")}
            className={`rounded px-2 py-1 ${tab === "skip" ? "bg-accent text-white" : "border border-black/15 dark:border-white/20"}`}
          >
            Skip list ({summary.skipList.length})
          </button>
        </div>
      </div>
      {!summary.reviewReady && (
        <p className="mt-2 text-xs text-amber-800 dark:text-amber-200">
          Accepting and rejecting needs a database update: apply supabase/migrations/0054_fact_check_review.sql, then
          run Check facts again.
        </p>
      )}
      {tab === "open" && open.length === 0 && (
        <p className="mt-2 text-xs text-emerald-800 dark:text-emerald-300">Every flagged fact has been reviewed.</p>
      )}
      {tab === "done" && done.length === 0 && <p className="mt-2 text-xs text-muted">Nothing reviewed yet.</p>}
      {skipError && <p className="mt-2 text-xs text-red-700">{skipError}</p>}
      {tab === "skip" && (
        <div className="mt-2 space-y-2">
          <p className="text-xs text-muted">
            Items on the skip list are left out of every later fact check. Take one off and the next run checks it again.
          </p>
          {summary.skipList.length === 0 && <p className="text-xs text-muted">Nothing on the skip list.</p>}
          {summary.skipList.map((e) => (
            <div key={e.item_key} className="rounded border border-black/10 p-2 text-sm dark:border-white/15">
              <p className="font-semibold">{e.title || "Fact check item"}</p>
              {e.locator && <p className="text-xs text-muted">{e.locator}</p>}
              {e.why && <p className="mt-0.5">{e.why}</p>}
              {e.excerpt && <p className="mt-0.5 text-black/70 dark:text-white/70">&ldquo;{e.excerpt}&rdquo;</p>}
              <p className="mt-1 text-xs text-muted">Flagged by {e.times_seen} runs.</p>
              <button type="button" onClick={() => void skip(null, e.item_key, null)} className="mt-1 text-xs text-accent underline">
                Take off the skip list
              </button>
            </div>
          ))}
        </div>
      )}
      <ol className="mt-2 space-y-2">
        {list.slice(0, shown).map((c) => (
          <ReviewCard
            key={c.item_key}
            actions={actions}
            item={c}
            ready={summary.reviewReady}
            onReviewed={(review) => update(c.item_key, review)}
            onSkip={(status) => skip(c, c.item_key, status)}
          />
        ))}
      </ol>
      {list.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className="mt-2 text-xs text-accent underline">
          Show {Math.min(PAGE, list.length - shown)} more of {list.length - shown}
        </button>
      )}
    </div>
  );
}

type Fail = { ok: false; error: string };

/** What a review card calls to act on an item; the book and Screen Adaptation each supply their own. */
export interface ReviewActions {
  resolve(input: {
    itemKey: string;
    status: "accepted" | "rejected";
    choice: number | null;
    text: string | null;
    note: string | null;
  }): Promise<{ ok: true; review: NonNullable<SavedFactCheck["review"]>; message: string } | Fail>;
  reopen(itemKey: string, hadText: boolean): Promise<{ ok: true; message: string } | Fail>;
  ask(input: { itemKey: string; history: AskTurn[]; question: string }): Promise<({ ok: true } & AskTurn) | Fail>;
}

/** The book's review actions: accepted wording becomes a chosen edit, and lands in the decisions ledger once it is in the book. */
export function bookActions(manuscriptId: string): ReviewActions {
  return {
    async resolve(input) {
      const res = await resolveFactCheck({ manuscriptId, ...input });
      if (!res.ok) return res;
      if (res.decision) await rememberDecision(manuscriptId, res.decision);
      if (res.queued) window.dispatchEvent(new Event(EDIT_CHOICES_CHANGED_EVENT));
      return { ok: true, review: res.review, message: res.message };
    },
    async reopen(itemKey, hadText) {
      const res = await reopenFactCheck(manuscriptId, itemKey);
      if (!res.ok) return res;
      if (res.decision) await rememberDecision(manuscriptId, res.decision);
      return {
        ok: true,
        message: hadText
          ? "Back on the list. The edit it queued is still in your chosen edits; remove it there if you no longer want it."
          : "Back on the list.",
      };
    },
    ask: (input) => askAboutFactCheck({ manuscriptId, ...input }),
  };
}

export function ReviewCard({
  actions,
  item,
  ready,
  onReviewed,
  onSkip,
}: {
  actions: ReviewActions;
  item: SavedFactCheck;
  ready: boolean;
  onReviewed: (review: SavedFactCheck["review"]) => void;
  /** Leave out where there is no skip list. */
  onSkip?: (status: "skipped" | "keep") => Promise<void>;
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [thread, setThread] = useState<AskTurn[]>([]);
  const [ask, setAsk] = useState("");
  const [asking, startAsking] = useTransition();
  const red = item.verdict === "contradicted";
  const proposals = item.proposals;
  const [choice, setChoice] = useState(item.recommended);
  const p = proposals[choice] ?? null;
  const subject =
    item.target === "option" ? `Option ${letter(item.option_index)} of "${item.finding_title}"` : item.finding_title || "This finding";

  function resolve(status: "accepted" | "rejected", text?: string) {
    setError(null);
    startTransition(async () => {
      const res = await actions.resolve({
        itemKey: item.item_key,
        status,
        choice: text ? null : choice,
        text: text ?? null,
        note: reason || null,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setRejecting(false);
      setReason("");
      setMessage(res.message);
      onReviewed(res.review);
    });
  }

  function reopen() {
    setError(null);
    startTransition(async () => {
      const res = await actions.reopen(item.item_key, Boolean(item.review?.chosen_text));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMessage(res.message);
      onReviewed(null);
    });
  }

  function sendAsk() {
    const question = ask.trim();
    if (!question) return;
    const history = thread;
    setThread([...history, { role: "author", text: question }]);
    setAsk("");
    startAsking(async () => {
      const res = await actions.ask({ itemKey: item.item_key, history, question });
      setThread((t) => [...t, res.ok ? { role: "checker", text: res.text, quotes: res.quotes, revised: res.revised } : { role: "checker", text: res.error }]);
    });
  }

  return (
    <li className={`rounded border-l-2 py-2 pl-3 pr-2 text-sm ${red ? "border-red-400" : "border-amber-400"} bg-foreground/[.02]`}>
      <div className="mb-1 flex flex-wrap gap-1.5 text-[11px]">
        <span className={`rounded px-1.5 py-0.5 font-medium ${red ? "bg-red-100 text-red-900" : "bg-amber-100 text-amber-900"}`}>
          {item.verdict === "partly" && (item.target === "line" || item.target === "fixed")
            ? "Questioned, not proven wrong"
            : VERDICT_LABEL[item.verdict]}
        </span>
        {item.expert_label && <span className="rounded bg-foreground/[.06] px-1.5 py-0.5">{item.expert_label}</span>}
        {item.locator && <span className="rounded bg-accent/15 px-1.5 py-0.5 text-accent">{item.locator}</span>}
        {TARGET_LABEL[item.target] && <span className="rounded bg-foreground/[.06] px-1.5 py-0.5">{TARGET_LABEL[item.target]}</span>}
        {item.times_seen > 1 && <span className="rounded bg-foreground/[.06] px-1.5 py-0.5">Flagged {item.times_seen} times</span>}
      </div>
      {onSkip && !item.review && item.times_seen >= REPEAT_AT && item.skip_status == null && (
        <div className="mb-2 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
          <p>
            <span className="font-semibold">Repeat: </span>this has come up in {item.times_seen} fact checks. Put it on the skip
            list so later checks leave it out?
          </p>
          <div className="mt-1 flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => startTransition(() => onSkip("skipped"))}
              className="rounded bg-amber-700 px-2 py-0.5 font-semibold text-white disabled:opacity-60"
            >
              Yes, skip it
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => startTransition(() => onSkip("keep"))}
              className="rounded border border-amber-700 px-2 py-0.5 font-semibold disabled:opacity-60"
            >
              No, keep checking it
            </button>
          </div>
        </div>
      )}
      <p className="font-semibold">{subject}</p>

      <p className="mt-1">
        <span className="font-semibold">The problem: </span>
        {item.why}
      </p>
      {item.quote && (
        <p className="mt-0.5 text-black/70 dark:text-white/70">
          {item.source ? <span className="text-black/55 dark:text-white/55">{item.source}: </span> : null}&ldquo;{item.quote}&rdquo;
        </p>
      )}

      <div className="mt-2 rounded-md bg-paper p-2 ring-1 ring-rule">
        <p className="text-xs text-muted">
          {proposals.length > 1 ? `Proposed solutions (${proposals.length}). Pick one, then Accept.` : "Proposed solution"}
        </p>
        {proposals.length ? (
          <div className="mt-1 space-y-1.5" role="radiogroup" aria-label="Proposed solutions">
            {proposals.map((q, n) => {
              const picked = item.review ? item.review.status === "accepted" && item.review.chosen_index === n : n === choice;
              return (
                <label
                  key={n}
                  className={`flex cursor-pointer gap-2 rounded border p-2 ${
                    picked ? "border-accent bg-accent/5" : "border-black/10 dark:border-white/15"
                  } ${item.review ? "cursor-default" : ""}`}
                >
                  <input
                    type="radio"
                    name={`proposal-${item.item_key}`}
                    className="mt-1"
                    checked={picked}
                    disabled={Boolean(item.review) || pending}
                    onChange={() => setChoice(n)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold">{n + 1}. {ACTION_LABEL[q.action]}</span>
                      {n === item.recommended && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-900">
                          Recommended
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block">{q.summary}</span>
                    {q.text && (
                      <span className="mt-1 block space-y-1">
                        {(q.target ?? item.excerpt) && (
                          <span className="block">
                            <span className="font-semibold">Before: </span>
                            <span className="line-through decoration-red-500/60">{q.target ?? item.excerpt}</span>
                          </span>
                        )}
                        <span className="block">
                          <span className="font-semibold">After: </span>
                          {q.text}
                        </span>
                      </span>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        ) : (
          <p className="mt-0.5 text-black/60 dark:text-white/60">
            This check was saved before proposed fixes existed. Run Check facts again to get them.
          </p>
        )}
      </div>

      {item.review ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded bg-foreground/[.05] px-2 py-1 text-xs">
          <span className="font-semibold">{item.review.status === "accepted" ? "Accepted" : "Rejected"}</span>
          <span className="text-black/55">{item.review.decided_at.slice(0, 10)}</span>
          {item.review.note && <span>Reason: {item.review.note}</span>}
          <button type="button" disabled={pending} onClick={reopen} className="underline">
            Undo
          </button>
          <button type="button" onClick={() => setMore((v) => !v)} className="underline">
            {more ? "Less context" : "More context"}
          </button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          {rejecting ? (
            <>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why? (optional, for example: the expert is right)"
                className="min-w-[14rem] flex-1 rounded border border-black/15 bg-paper px-2 py-1"
              />
              <button
                type="button"
                disabled={pending}
                onClick={() => resolve("rejected")}
                className="rounded bg-foreground/80 px-2.5 py-1 font-semibold text-white disabled:opacity-60"
              >
                Reject
              </button>
              <button type="button" onClick={() => setRejecting(false)} className="underline">
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={pending || !p || !ready}
                onClick={() => resolve("accepted")}
                className="rounded bg-accent px-2.5 py-1 font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
              >
                {pending ? "Working..." : proposals.length > 1 ? `Accept ${choice + 1}` : "Accept"}
              </button>
              <button
                type="button"
                disabled={pending || !ready}
                onClick={() => setRejecting(true)}
                className="rounded border border-black/20 px-2.5 py-1 font-semibold disabled:opacity-60 dark:border-white/25"
              >
                {proposals.length > 1 ? "Reject all" : "Reject"}
              </button>
              <button
                type="button"
                onClick={() => setMore((v) => !v)}
                className="rounded border border-accent px-2.5 py-1 font-semibold text-accent"
              >
                {more ? "Less context" : "More context"}
              </button>
            </>
          )}
        </div>
      )}
      {message && <p className="mt-1.5 text-xs text-emerald-800 dark:text-emerald-300">{message}</p>}
      {error && <p className="mt-1.5 text-xs text-red-700 dark:text-red-300">{error}</p>}

      {more && (
        <div className="mt-2 space-y-2 rounded-md border border-accent/30 p-2">
          {item.claim && (
            <div>
              <p className="text-xs text-muted">What the {item.expert_label ?? "expert"} said</p>
              <p className="mt-0.5 whitespace-pre-wrap">{item.claim}</p>
            </div>
          )}
          {item.excerpt && (
            <div>
              <p className="text-xs text-muted">As written{item.locator ? `, ${item.locator}` : ""}</p>
              <p className="mt-0.5 whitespace-pre-wrap">{item.excerpt}</p>
            </div>
          )}
          {item.option_text && (
            <div>
              <p className="text-xs text-muted">The expert&apos;s option {letter(item.option_index)}, the one checked</p>
              <p className="mt-0.5 whitespace-pre-wrap">{item.option_text === "[CUT]" ? "(cut the passage)" : item.option_text}</p>
            </div>
          )}
          <div>
            <p className="text-xs text-muted">What the books say</p>
            <p className="mt-0.5">
              {item.quote
                ? `${item.source ? `${item.source}: ` : ""}"${item.quote}"`
                : "No passage settles it. The check found nothing in your books or story bible that mentions this, which is the problem."}
            </p>
          </div>

          <div className="space-y-1.5 border-t border-black/10 pt-2 dark:border-white/10">
            <p className="text-xs text-muted">
              Ask the fact checker anything about this, for example &ldquo;where else does the book mention her age?&rdquo; or
              &ldquo;give me a version that keeps the hospital.&rdquo; Answers come only from your books and story bible.
            </p>
            {thread.map((t, i) =>
              t.role === "author" ? (
                <p key={i} className="rounded bg-foreground/[.05] px-2 py-1">
                  <span className="font-semibold">You: </span>
                  {t.text}
                </p>
              ) : (
                <div key={i} className="space-y-1">
                  <p>
                    <span className="font-semibold">Fact checker: </span>
                    {t.text}
                  </p>
                  {(t.quotes ?? []).map((q, j) => (
                    <p key={j} className="pl-3 text-xs text-black/70 dark:text-white/70">
                      <span className="text-black/55 dark:text-white/55">{q.source}: </span>&ldquo;{q.quote}&rdquo;
                    </p>
                  ))}
                  {t.revised && !item.review && (
                    <div className="flex flex-wrap items-start justify-between gap-2 rounded border border-black/10 p-2 dark:border-white/10">
                      <p className="min-w-0 flex-1 whitespace-pre-wrap">
                        <span className="font-semibold">New wording: </span>
                        {t.revised}
                      </p>
                      <button
                        type="button"
                        disabled={pending || !ready}
                        onClick={() => resolve("accepted", t.revised!)}
                        className="rounded bg-accent px-2 py-1 text-xs font-semibold text-white disabled:opacity-60"
                      >
                        Accept this wording
                      </button>
                    </div>
                  )}
                </div>
              ),
            )}
            {asking && <p className="text-xs text-muted">The fact checker is reading your books...</p>}
            <div className="flex gap-2">
              <textarea
                value={ask}
                onChange={(e) => setAsk(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendAsk();
                  }
                }}
                rows={2}
                placeholder="Ask a question about this fact"
                className="min-w-0 flex-1 rounded border border-black/15 bg-paper p-2 text-sm"
              />
              <button
                type="button"
                disabled={asking || !ask.trim() || !ready}
                onClick={sendAsk}
                className="self-end rounded bg-accent px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
              >
                Ask
              </button>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}
