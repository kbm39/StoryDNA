"use client";

import { useEffect, useState, useTransition } from "react";
import { recordDecision } from "@/app/actions/decisions.ts";
import { DECISIONS_CHANGED_EVENT, decisionStateFor, rememberDecision } from "@/lib/decisions/client-store.ts";
import {
  DECISION_LABELS,
  DONT_ASK_AGAIN_AFTER_RAISES,
  findingKey,
  SETTLED_AGAINST,
  type Decision,
  type DecisionRecord,
} from "@/lib/decisions/decisions.ts";
import { passagesInCurrentDraft, queueEditChoice } from "@/app/actions/edit-choices.ts";
import { reworkFinding } from "@/app/actions/rework.ts";
import type { ReworkTurn } from "@/lib/rework/rework.ts";
import { FACT_CHECKS_CHANGED_EVENT, factChecksFor } from "@/lib/fact-check/client-store.ts";
import type { SavedFactCheck } from "@/app/actions/fact-check.ts";
import { recommendedIndex } from "@/lib/edit-choices/recommended.ts";

export const EDIT_CHOICES_CHANGED_EVENT = "storydna:edit-choices-changed";

/**
 * One round trip per page: every finding on screen asks whether its passage
 * is still in the current draft, and the questions are sent together.
 */
const draftChecks = new Map<string, Promise<boolean>>();
let pendingBatch: { manuscriptId: string; items: Array<{ passage: string; resolve: (v: boolean) => void }> } | null = null;

function stillInDraft(manuscriptId: string, passage: string): Promise<boolean> {
  const key = `${manuscriptId}\u0000${passage}`;
  const cached = draftChecks.get(key);
  if (cached) return cached;
  const promise = new Promise<boolean>((resolve) => {
    if (!pendingBatch || pendingBatch.manuscriptId !== manuscriptId) {
      const batch = { manuscriptId, items: [] as Array<{ passage: string; resolve: (v: boolean) => void }> };
      pendingBatch = batch;
      setTimeout(() => {
        if (pendingBatch === batch) pendingBatch = null;
        passagesInCurrentDraft(batch.manuscriptId, batch.items.map((i) => i.passage))
          .then((res) => batch.items.forEach((i, n) => i.resolve(res[n] ?? true)))
          .catch(() => batch.items.forEach((i) => i.resolve(true)));
      }, 60);
    }
    pendingBatch.items.push({ passage, resolve });
  });
  draftChecks.set(key, promise);
  return promise;
}

const EXPERT_NAMES: Record<string, string> = {
  literary_agent: "Literary Agent",
  developmental_editor: "Developmental Editor",
  line_editor: "Line Editor",
  humanizer: "Humanizer",
  military_expert: "Military Expert",
  medical_expert: "Medical Expert",
  us_law_enforcement: "US Law Enforcement Expert",
  romance_expert: "Romance Expert",
  librarian: "Librarian",
  archivist: "Archivist",
  editor_in_chief: "Editor-in-Chief",
};

export interface ChoosableFinding {
  finding_id: string;
  title?: string | null;
  observation?: string | null;
  recommendation?: string | null;
  severity?: string | null;
  issue_type?: string | null;
  manuscript_evidence?: Array<{ excerpt?: string | null; locator?: string | null }> | null;
  suggested_alternatives?: string[] | null;
  /** Zero-based index of the expert's recommended option; the first usable option when absent. */
  recommended_alternative?: number | null;
}

function isNote(alternative: string): boolean {
  return /^note:/i.test(alternative.trim());
}

function afterLabel(alternative: string): string {
  return alternative.trim() === "[CUT]" ? "(cut the passage)" : alternative;
}

/**
 * One finding with its proposed responses (Constitution Amendment 004).
 * The author picks an option to queue it for the tracked-changes Word export,
 * or leaves the passage as is. Nothing here changes the manuscript.
 */
export default function FindingChoices({
  manuscriptId,
  expertKey,
  finding,
  chapterLabel,
  countRaises = true,
}: {
  manuscriptId: string;
  expertKey: string;
  finding: ChoosableFinding;
  chapterLabel?: string | null;
  /** False where a finding is only being redisplayed (the Editor-in-Chief plan), so it is not counted as raised again. */
  countRaises?: boolean;
}) {
  const before = finding.manuscript_evidence?.[0]?.excerpt?.trim() ?? "";
  const locator = finding.manuscript_evidence?.[0]?.locator ?? null;
  const alternatives = (finding.suggested_alternatives ?? []).filter((a) => a.trim());
  const recommended = recommendedIndex(finding);
  const [chosen, setChosen] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [talkOpen, setTalkOpen] = useState(false);
  const key = findingKey(expertKey, finding.title, before);
  const [decision, setDecision] = useState<DecisionRecord | null>(null);
  const [reasonFor, setReasonFor] = useState<"rejected" | "deferred" | null>(null);
  const [reason, setReason] = useState("");
  const [showDecided, setShowDecided] = useState(false);
  const [alreadyChanged, setAlreadyChanged] = useState(false);

  useEffect(() => {
    if (!before) return;
    let live = true;
    stillInDraft(manuscriptId, before).then((present) => {
      if (live) setAlreadyChanged(!present);
    });
    return () => {
      live = false;
    };
  }, [manuscriptId, before]);
  const [raises, setRaises] = useState(0);
  const [facts, setFacts] = useState<SavedFactCheck[]>([]);

  useEffect(() => {
    let live = true;
    const load = () =>
      factChecksFor(manuscriptId).then((s) => {
        if (live) setFacts(s.checks.filter((c) => c.finding_key === key && c.expert_key === expertKey));
      });
    void load();
    window.addEventListener(FACT_CHECKS_CHANGED_EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(FACT_CHECKS_CHANGED_EVENT, load);
    };
  }, [manuscriptId, key, expertKey]);
  const findingFact = facts.find((c) => c.target === "finding") ?? null;
  const optionFacts = new Map(facts.filter((c) => c.target === "option" && c.option_index != null).map((c) => [c.option_index!, c]));

  useEffect(() => {
    let live = true;
    const sighting = `${expertKey}:${finding.finding_id}`;
    const load = () =>
      decisionStateFor(manuscriptId).then((state) => {
        if (!live) return;
        const current = state.current.get(key) ?? null;
        setDecision(current);
        const seen = state.sightings.get(key);
        // A settled point shown by a finding we have not logged yet has been
        // raised again: log it once so the count survives page loads.
        if (countRaises && current && SETTLED_AGAINST.includes(current.decision) && !seen?.has(sighting)) {
          void recordDecision({
            manuscriptId,
            expertKey,
            findingId: finding.finding_id,
            findingTitle: finding.title ?? null,
            excerpt: before || null,
            decision: "raised_again",
          }).then((res) => {
            if (res.ok) void rememberDecision(manuscriptId, res.record);
          });
          setRaises((seen?.size ?? 0) + 1);
          return;
        }
        setRaises(seen?.size ?? 0);
      });
    void load();
    window.addEventListener(DECISIONS_CHANGED_EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(DECISIONS_CHANGED_EVENT, load);
    };
  }, [manuscriptId, key, expertKey, finding.finding_id, finding.title, before, countRaises]);

  async function record(d: Decision, chosenText?: string | null, note?: string | null) {
    const res = await recordDecision({
      manuscriptId,
      expertKey,
      findingId: finding.finding_id,
      findingTitle: finding.title ?? null,
      excerpt: before || null,
      decision: d,
      chosenText: chosenText ?? null,
      note: note ?? null,
    });
    if (!res.ok) {
      setMessage(res.error);
      return;
    }
    await rememberDecision(manuscriptId, res.record);
  }

  function decide(d: "rejected" | "deferred" | "reopened" | "suppressed", note?: string) {
    startTransition(async () => {
      await record(d, null, note ?? null);
      setReasonFor(null);
      setReason("");
      setShowDecided(false);
      setMessage(
        d === "reopened"
          ? "Reopened."
          : d === "suppressed"
            ? "Done. No expert will be asked to raise this again."
            : d === "rejected"
            ? "Rejected. Experts will be told not to raise it again."
            : "Deferred. It stays on file for a later pass.",
      );
    });
  }
  const [thread, setThread] = useState<ReworkTurn[]>([]);
  const [ask, setAsk] = useState("");
  const [asking, startAsking] = useTransition();

  function sendAsk() {
    const instruction = ask.trim();
    if (!instruction) return;
    const history = thread;
    setThread([...history, { role: "author", text: instruction }]);
    setAsk("");
    startAsking(async () => {
      const res = await reworkFinding({
        manuscriptId,
        expertKey,
        findingTitle: finding.title ?? "",
        observation: finding.observation ?? "",
        passage: before,
        originalOptions: alternatives.filter((a) => !isNote(a)),
        history,
        instruction,
      });
      setThread((t) => [
        ...t,
        res.ok
          ? { role: "editor", text: res.reply, options: res.options }
          : { role: "editor", text: res.error, options: [] },
      ]);
    });
  }

  function choose(after: string) {
    startTransition(async () => {
      const res = await queueEditChoice({
        manuscriptId,
        expertKey,
        findingId: finding.finding_id,
        findingTitle: finding.title ?? null,
        chapterLabel: chapterLabel ?? null,
        before,
        after,
      });
      if (!res.ok) {
        setMessage(res.error);
        return;
      }
      setChosen(after);
      setDraft(null);
      await record(alternatives.includes(after) ? "accepted" : "accepted_modified", after);
      const replacedNote = res.replaced.length
        ? ` It replaces the edit you had chosen for the same passage${res.replaced
            .map((r) => ` from the ${EXPERT_NAMES[r.expert_key] ?? "other expert"}${r.finding_title ? ` ("${r.finding_title}")` : ""}`)
            .join(" and")}, so the passage is only changed once.`
        : "";
      setMessage(`Added to your chosen edits.${replacedNote}`);
      window.dispatchEvent(new Event(EDIT_CHOICES_CHANGED_EVENT));
    });
  }

  if (alreadyChanged && !chosen) {
    return (
      <li className="border-l-2 border-black/15 py-1 pl-4 text-sm text-black/55 dark:border-white/15 dark:text-white/55">
        <p className="text-[11px]">
          {chapterLabel ? `${chapterLabel}. ` : ""}No longer in your current draft word for word, usually because you already changed it, so no fix is offered again.
        </p>
        <p className="line-through decoration-black/30">{finding.title}</p>
      </li>
    );
  }

  return (
    <li className="border-l-2 border-accent/50 py-1 pl-4 text-sm">
      <div className="mb-1 flex flex-wrap gap-1.5 text-[11px] text-black/55 dark:text-white/55">
        {chapterLabel && (
          <span className="rounded bg-accent/15 px-1.5 py-0.5 font-medium text-accent">{chapterLabel}</span>
        )}
        {finding.issue_type && (
          <span className="rounded bg-foreground/[.06] px-1.5 py-0.5">{finding.issue_type.replace(/_/g, " ")}</span>
        )}
        {finding.severity && (
          <span className="rounded bg-foreground/[.06] px-1.5 py-0.5">{finding.severity.toLowerCase()} priority</span>
        )}
      </div>
      {finding.title && <p className="font-semibold">{finding.title}</p>}
      {finding.observation && <p className="mt-0.5">{finding.observation}</p>}
      {finding.recommendation && (
        <p className="mt-1 text-black/65 dark:text-white/65">{finding.recommendation}</p>
      )}

      {findingFact && <FactNote check={findingFact} subject="This finding" />}

      {decision && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded bg-foreground/[.05] px-2 py-1 text-xs">
          <span className="font-semibold">{DECISION_LABELS[decision.decision]}</span>
          <span className="text-black/55">{decision.created_at.slice(0, 10)}</span>
          {decision.note && <span>Reason: {decision.note}</span>}
          <button type="button" disabled={pending} onClick={() => decide("reopened")} className="underline">
            Reopen
          </button>
          {SETTLED_AGAINST.includes(decision.decision) && (
            <button type="button" onClick={() => setShowDecided((v) => !v)} className="underline">
              {showDecided ? "Hide options" : "Show options"}
            </button>
          )}
        </div>
      )}

      {decision &&
        (decision.decision === "rejected" || decision.decision === "deferred") &&
        raises >= DONT_ASK_AGAIN_AFTER_RAISES && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs">
            <span>
              The experts have raised this {raises} times after you {decision.decision === "rejected" ? "rejected" : "deferred"} it.
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() => decide("suppressed", decision.note ?? undefined)}
              className="rounded bg-foreground/80 px-2 py-1 font-semibold text-white disabled:opacity-60"
            >
              Don&apos;t ask me again
            </button>
          </div>
        )}

      {decision && SETTLED_AGAINST.includes(decision.decision) && !showDecided ? null : (
      <>
      {before ? (
        <div className="mt-2 rounded-md bg-paper p-3 ring-1 ring-rule">
          <p className="text-xs text-muted">
            As written{locator ? `, ${locator}` : ""}
          </p>
          <p className="mt-0.5 whitespace-pre-wrap">{before}</p>
        </div>
      ) : null}

      {alternatives.length > 0 && (
        <div className="mt-2 space-y-1.5">
          <p className="text-xs text-muted">Your options</p>
          {alternatives.map((alternative, i) => {
            const letter = String.fromCharCode(65 + i);
            const choosable = Boolean(before) && !isNote(alternative);
            const isChosen = chosen === alternative;
            return (
              <div
                key={`${i}-${alternative}`}
                className={`flex flex-wrap items-start justify-between gap-2 rounded border p-2 ${
                  isChosen
                    ? "border-emerald-400 bg-emerald-50 dark:border-emerald-500/50 dark:bg-emerald-500/10"
                    : "border-black/10 dark:border-white/10"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap">
                    <span className="font-semibold">{letter}. </span>
                    {i === recommended && (
                      <span className="mr-1 rounded bg-accent/10 px-1.5 py-0.5 text-[11px] font-semibold text-accent">
                        Recommended
                      </span>
                    )}
                    {afterLabel(alternative)}
                  </p>
                  {optionFacts.get(i) && <FactNote check={optionFacts.get(i)!} subject={`Option ${letter}`} />}
                </div>
                {choosable && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => choose(alternative)}
                      className="rounded bg-accent px-2 py-1 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
                    >
                      {isChosen ? "Chosen" : "Use this"}
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => setDraft(afterLabel(alternative) === "(cut the passage)" ? "" : alternative)}
                      className="rounded border border-black/15 px-2 py-1 text-xs dark:border-white/20"
                    >
                      Edit first
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          <p className="text-xs text-black/55 dark:text-white/55">
            {String.fromCharCode(65 + alternatives.length)}. Leave as is (choose nothing; the passage stays unchanged).
          </p>
          {draft !== null && (
            <div className="space-y-1.5">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={3}
                className="w-full rounded border border-black/15 bg-paper p-2 text-sm dark:border-white/20 dark:bg-white/5"
              />
              <button
                type="button"
                disabled={pending}
                onClick={() => choose(draft.trim() ? draft : "[CUT]")}
                className="rounded bg-accent px-2 py-1 text-xs font-semibold text-white disabled:opacity-60"
              >
                Use my version
              </button>
            </div>
          )}
          {before && (
            <div className="pt-1">
              {!talkOpen ? (
                <button
                  type="button"
                  onClick={() => setTalkOpen(true)}
                  className="text-xs text-accent underline"
                >
                  Work on it with the editor
                </button>
              ) : (
                <div className="space-y-2 rounded-md border border-accent/30 p-2">
                  <p className="text-xs text-muted">
                    Tell the editor what you want, for example &ldquo;keep option B but make it angrier&rdquo; or
                    &ldquo;he would never say that out loud.&rdquo; Pick any version it offers.
                  </p>
                  {thread.map((t, i) =>
                    t.role === "author" ? (
                      <p key={i} className="rounded bg-foreground/[.05] px-2 py-1">
                        <span className="font-semibold">You: </span>
                        {t.text}
                      </p>
                    ) : (
                      <div key={i} className="space-y-1.5">
                        <p>
                          <span className="font-semibold">Editor: </span>
                          {t.text}
                        </p>
                        {(t.options ?? []).map((o, j) => {
                          const isChosen = chosen === o;
                          return (
                            <div
                              key={j}
                              className={`flex flex-wrap items-start justify-between gap-2 rounded border p-2 ${
                                isChosen ? "border-emerald-400 bg-emerald-50" : "border-black/10"
                              }`}
                            >
                              <p className="min-w-0 flex-1 whitespace-pre-wrap">{afterLabel(o)}</p>
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  disabled={pending}
                                  onClick={() => choose(o)}
                                  className="rounded bg-accent px-2 py-1 text-xs font-semibold text-white disabled:opacity-60"
                                >
                                  {isChosen ? "Chosen" : "Use this"}
                                </button>
                                <button
                                  type="button"
                                  disabled={pending}
                                  onClick={() => setDraft(o === "[CUT]" ? "" : o)}
                                  className="rounded border border-black/15 px-2 py-1 text-xs"
                                >
                                  Edit first
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ),
                  )}
                  {asking && <p className="text-xs text-muted">The editor is rewriting…</p>}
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
                      placeholder="What should change?"
                      className="min-w-0 flex-1 rounded border border-black/15 bg-paper p-2 text-sm"
                    />
                    <button
                      type="button"
                      disabled={asking || !ask.trim()}
                      onClick={sendAsk}
                      className="self-end rounded bg-accent px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                    >
                      Send
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {!before && (
            <p className="text-xs text-amber-800 dark:text-amber-200">
              This finding did not quote the manuscript, so it cannot become a tracked change. Apply it by hand if you agree.
            </p>
          )}
        </div>
      )}
      {!decision && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          {reasonFor ? (
            <>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={reasonFor === "rejected" ? "Why not? (optional, helps the experts)" : "Until when or why? (optional)"}
                className="min-w-[14rem] flex-1 rounded border border-black/15 bg-paper px-2 py-1"
              />
              <button
                type="button"
                disabled={pending}
                onClick={() => decide(reasonFor, reason)}
                className="rounded bg-foreground/80 px-2 py-1 font-semibold text-white disabled:opacity-60"
              >
                {reasonFor === "rejected" ? "Reject" : "Defer"}
              </button>
              <button type="button" onClick={() => setReasonFor(null)} className="underline">
                Cancel
              </button>
            </>
          ) : (
            <>
              <span className="text-black/55">Not for this book?</span>
              <button type="button" onClick={() => setReasonFor("rejected")} className="underline">
                Reject
              </button>
              <button type="button" onClick={() => setReasonFor("deferred")} className="underline">
                Defer
              </button>
            </>
          )}
        </div>
      )}
      </>
      )}
      {message && <p className="mt-1.5 text-xs text-black/60 dark:text-white/60">{message}</p>}
    </li>
  );
}

/** A fact check note on a finding or one of its options. It informs; the author decides. */
function FactNote({ check, subject }: { check: SavedFactCheck; subject: string }) {
  const red = check.verdict === "contradicted";
  const lead =
    check.verdict === "contradicted"
      ? `Fact check: ${subject} conflicts with your books.`
      : check.verdict === "partly"
        ? `Fact check: your books partly answer ${subject.toLowerCase()}.`
        : "Fact check:";
  return (
    <div
      className={`mt-1.5 rounded border px-2 py-1.5 text-xs ${
        red ? "border-red-300 bg-red-50 text-red-950" : "border-amber-300 bg-amber-50 text-amber-950"
      }`}
    >
      <p>
        <span className="font-semibold">{lead}</span> {check.verdict === "not_in_books" ? check.why : null}
      </p>
      {check.quote && (
        <p className="mt-0.5">
          {check.source ? <span className="text-black/60">{check.source}: </span> : null}&ldquo;{check.quote}&rdquo;
        </p>
      )}
      {check.verdict !== "not_in_books" && check.why && <p className="mt-0.5">{check.why}</p>}
      <p className="mt-0.5 text-black/55">If the expert is right and the check is wrong, ignore this note.</p>
    </div>
  );
}
