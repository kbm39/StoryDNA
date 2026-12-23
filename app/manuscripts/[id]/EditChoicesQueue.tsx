"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import {
  acceptStoryRework,
  overruleStoryCheck,
  exportTrackedChangesDocx,
  saveChoicesAsNewVersion,
  listEditChoices,
  removeEditChoice,
  type EditChoice,
  type FinishedPass,
} from "@/app/actions/edit-choices.ts";
import { checkChosenEditsStep } from "@/app/actions/story-check.ts";
import { proposeBibleUpdatesForPass } from "@/app/actions/story-bible";
import { EDIT_CHOICES_CHANGED_EVENT } from "./FindingChoices.tsx";
import FactCheckPanel from "./FactCheckPanel.tsx";

function download(filename: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Queued author choices and the tracked-changes Word download. */
export default function EditChoicesQueue({ manuscriptId }: { manuscriptId: string }) {
  const [choices, setChoices] = useState<EditChoice[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [savedDraft, setSavedDraft] = useState(false);
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [pass, setPass] = useState<FinishedPass | null>(null);
  const [bibleNote, setBibleNote] = useState<string | null>(null);
  const [draftName, setDraftName] = useState<string | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  /** What the author was doing when the check could not finish, so they can go on without it. */
  const [skippable, setSkippable] = useState<"download" | "save" | null>(null);

  const unchecked = choices.filter((c) => !c.story_check).length;
  const waiting = choices.filter((c) => c.story_check && c.story_check.verdict !== "fits" && !c.story_check.overruled);
  const reworked = waiting.filter((c) => c.story_check?.verdict === "reworked");

  const refresh = useCallback(async () => {
    const res = await listEditChoices(manuscriptId);
    if (res.ok) {
      setChoices(res.choices);
      setDraftName(res.draftName);
      setError(null);
    } else {
      setError(res.error);
    }
  }, [manuscriptId]);

  useEffect(() => {
    let cancelled = false;
    void listEditChoices(manuscriptId).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setChoices(res.choices);
        setDraftName(res.draftName);
      } else setError(res.error);
    });
    const onChange = () => void refresh();
    window.addEventListener(EDIT_CHOICES_CHANGED_EVENT, onChange);
    return () => {
      cancelled = true;
      window.removeEventListener(EDIT_CHOICES_CHANGED_EVENT, onChange);
    };
  }, [manuscriptId, refresh]);

  /** Read every unchecked edit against the whole story. True when all have a verdict. */
  async function runStoryCheck(): Promise<boolean> {
    if (!unchecked) return true;
    let done = 0;
    let stalled = 0;
    try {
      for (;;) {
        setChecking(`Reading your edits against the whole story: ${done} of ${unchecked} done.`);
        const res = await checkChosenEditsStep(manuscriptId).catch((e: unknown) => ({
          ok: false as const,
          error: e instanceof Error ? e.message : "The request failed.",
        }));
        if (!res.ok) {
          setError(`The whole-story check could not finish. ${res.error}`);
          return false;
        }
        done += res.checked;
        if (res.remaining === 0) return true;
        stalled = res.checked === 0 ? stalled + 1 : 0;
        if (stalled >= 2) {
          setError(`The whole-story check could not reach a verdict on ${res.remaining} of your edits.`);
          return false;
        }
      }
    } finally {
      setChecking(null);
      await refreshChoices();
    }
  }

  const refreshChoices = async () => {
    const res = await listEditChoices(manuscriptId);
    if (res.ok) {
      setChoices(res.choices);
      setDraftName(res.draftName);
    }
  };

  const waitingNote = (n: number) =>
    n ? ` ${n} ${n === 1 ? "edit does" : "edits do"} not fit the whole story as written and ${n === 1 ? "was" : "were"} left out. Decide on ${n === 1 ? "it" : "them"} below.` : "";

  function checkOnly() {
    startTransition(async () => {
      setNote(null);
      setError(null);
      setSkippable(null);
      if (await runStoryCheck()) setNote("Every chosen edit has been read against the whole story.");
    });
  }

  function decide(run: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    startTransition(async () => {
      const res = await run();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      await refresh();
    });
  }

  function exportDocx(skipCheck = false) {
    startTransition(async () => {
      setNote(null);
      setError(null);
      setSkippable(null);
      if (!skipCheck && !(await runStoryCheck())) {
        setSkippable("download");
        return;
      }
      const res = await exportTrackedChangesDocx(manuscriptId, { includeUnchecked: skipCheck });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      download(res.filename, res.base64);
      const skipped =
        res.alreadyAppliedCount > 0
          ? ` ${res.alreadyAppliedCount} ${res.alreadyAppliedCount === 1 ? "edit was" : "edits were"} already in this draft from an earlier round, so ${res.alreadyAppliedCount === 1 ? "it was" : "they were"} left out and cleared rather than written twice.`
          : "";
      setNote(
        (res.failed.length === 0
          ? `Downloaded with ${res.appliedCount} tracked change${res.appliedCount === 1 ? "" : "s"}. Open it in Word to accept or reject each one.`
          : `Downloaded with ${res.appliedCount} tracked changes. ${res.failed.length} could not be found word for word in the Word file and were left out; they are still listed below.`) +
          skipped +
          waitingNote(res.waitingCount),
      );
      if (res.alreadyAppliedCount > 0) void refresh();
    });
  }

  function saveVersion(skipCheck = false) {
    setConfirming(false);
    startTransition(async () => {
      setNote(null);
      setError(null);
      setSkippable(null);
      if (!skipCheck && !(await runStoryCheck())) {
        setSkippable("save");
        return;
      }
      const res = await saveChoicesAsNewVersion(manuscriptId, { includeUnchecked: skipCheck });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      await refresh();
      setSavedDraft(true);
      setPass(res.pass);
      setBibleNote("The Archivist is checking whether this pass changes any canon...");
      const changes = res.pass.changes;
      void proposeBibleUpdatesForPass(manuscriptId, changes).then((b) =>
        setBibleNote(
          !b.ok
            ? `The bible check could not run: ${b.error}`
            : b.proposed === 0
              ? "The Archivist found no bible updates needed for this pass."
              : `The Archivist proposed ${b.proposed} bible update${b.proposed === 1 ? "" : "s"}. Review them on the Story Bible page.`,
        ),
      );
      setNote(
        `Saved as version ${res.versionNumber} with ${res.appliedCount} edit${res.appliedCount === 1 ? "" : "s"} applied. The earlier version is kept.` +
          (res.failed.length ? ` ${res.failed.length} could not be found word for word and are still listed below.` : "") +
          waitingNote(res.waitingCount),
      );
    });
  }

  return (
    <>
    <FactCheckPanel manuscriptId={manuscriptId} />
    <section
      id="chosen-edits"
      className="mb-4 rounded-lg border border-black/10 bg-paper p-3 dark:border-white/15 dark:bg-white/5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Your chosen edits</h3>
          <p className="mt-0.5 text-xs text-black/55 dark:text-white/55">
            Options you pick in any editor&apos;s report collect here. Download them as a Word file
            with tracked changes to review in Word, or apply them all and save the result as your
            next draft on the site. The earlier draft is always kept. Before either one, every edit
            is read against the complete manuscript, your settled decisions and your other edits.
            One that breaks something elsewhere in the story waits here for you.
          </p>
          {draftName && (
            <p className="mt-1 text-xs text-black/55 dark:text-white/55">
              These edits will be made to <strong>{draftName}</strong>. If that is not your newest draft, upload the
              newest one first.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => exportDocx()}
          disabled={pending || choices.length === waiting.length}
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Working…" : `Download Word file (${choices.length - waiting.length})`}
        </button>
      </div>
      {choices.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {unchecked > 0 && (
            <button
              type="button"
              onClick={checkOnly}
              disabled={pending}
              className="rounded-md border border-black/20 px-3 py-1.5 font-medium disabled:opacity-60 dark:border-white/25"
            >
              Check against the whole story ({unchecked})
            </button>
          )}
          {!confirming ? (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={pending || choices.length === waiting.length}
              className="rounded-md border border-accent px-3 py-1.5 font-medium text-accent disabled:opacity-60"
            >
              Apply {choices.length - waiting.length} and save as a new draft
            </button>
          ) : (
            <>
              <span>
                Apply {choices.length - waiting.length} edits and make the result your current draft? The earlier
                draft is kept.
              </span>
              <button
                type="button"
                onClick={() => saveVersion()}
                className="rounded-md bg-accent px-3 py-1.5 font-semibold text-white"
              >
                Yes, save new draft
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="underline">
                Cancel
              </button>
            </>
          )}
        </div>
      )}
      {checking && <p className="mt-2 text-sm" role="status">{checking}</p>}
      {error && <p className="mt-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {skippable && !pending && (
        <button
          type="button"
          className="mt-1 text-sm underline"
          onClick={() => (skippable === "download" ? exportDocx(true) : saveVersion(true))}
        >
          {skippable === "download" ? "Download without finishing the check" : "Save without finishing the check"}
        </button>
      )}
      {waiting.length > 0 && (
        <div className="mt-3 rounded border border-amber-600/40 bg-amber-50 p-2 text-sm dark:bg-amber-900/20">
          <p>
            <strong>
              {waiting.length} {waiting.length === 1 ? "edit needs" : "edits need"} your decision.
            </strong>{" "}
            {waiting.length === 1 ? "It does" : "They do"} not fit the rest of the story as written. Nothing here goes
            into the book until you choose.
          </p>
          {reworked.length > 1 && (
            <button
              type="button"
              disabled={pending}
              className="mt-1 underline disabled:opacity-60"
              onClick={() =>
                decide(async () => {
                  for (const c of reworked) {
                    const res = await acceptStoryRework(manuscriptId, c.id);
                    if (!res.ok) return res;
                  }
                  return { ok: true };
                })
              }
            >
              Use the new wording for all {reworked.length} reworked edits
            </button>
          )}
        </div>
      )}
      {note && (
        <p className="mt-2 text-sm text-emerald-800 dark:text-emerald-200">
          {note}
          {savedDraft && (
            <>
              {" "}
              <a href={`/manuscripts/${manuscriptId}/download`} className="underline">
                Download the new draft
              </a>
              , download it{" "}
              <a href={`/manuscripts/${manuscriptId}/editors/drafts`} className="underline">
                with tracked changes
              </a>
              , or see{" "}
              <a href={`/manuscripts/${manuscriptId}/editors/drafts`} className="underline">
                all your drafts
              </a>
              .
            </>
          )}
        </p>
      )}
      {pass && (
        <div className="mt-3 rounded border border-black/10 p-3 text-sm dark:border-white/15">
          <p className="font-semibold">Pass finished: {pass.newName.replace(/_/g, " ")}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li>
              Paragraphs {pass.checks.paragraphsBefore} to {pass.checks.paragraphsAfter}.{" "}
              {pass.checks.dashCount === 0 ? "Zero em or en dashes." : `${pass.checks.dashCount} em or en dashes found; see the change log.`}{" "}
              {pass.checks.failedCount === 0 ? "Every chosen edit was applied." : `${pass.checks.failedCount} edits could not be applied.`}
            </li>
            <li>
              {pass.summary.decisionsRecorded} decisions recorded since the last draft; {pass.summary.ledgerEntries} written to your{" "}
              <a href={`/manuscripts/${manuscriptId}/editors/story-bible`} className="underline">decisions ledger</a>.
            </li>
            <li>
              {pass.drive.status === "saved"
                ? <>Saved to Google Drive: {pass.drive.files.map((f, k) => <span key={k}>{k ? ", " : ""}{f.link ? <a className="underline" href={f.link} target="_blank" rel="noreferrer">{f.name}</a> : f.name}</span>)}.</>
                : pass.drive.status === "failed"
                  ? `Not saved to Google Drive: ${pass.drive.error} The draft is saved here.`
                  : "Google Drive saving is not set up yet."}
            </li>
            {bibleNote && <li>{bibleNote}</li>}
            {pass.summary.bibleProposalsWaiting > 0 && (
              <li>{pass.summary.bibleProposalsWaiting} earlier bible proposals are still waiting for your decision.</li>
            )}
          </ul>
          <button
            type="button"
            className="mt-2 rounded border border-black/20 px-3 py-1"
            onClick={() => {
              const url = URL.createObjectURL(new Blob([pass.changeLog], { type: "text/plain;charset=utf-8" }));
              const a = document.createElement("a");
              a.href = url;
              a.download = `${pass.newName}_change_log.txt`;
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            Download the change log
          </button>
        </div>
      )}
      {choices.length > 0 && (
        <ol className="mt-3 space-y-2">
          {[...waiting, ...choices.filter((c) => !waiting.includes(c))].map((c) => (
            <li key={c.id} className="rounded border border-black/10 p-2 text-sm dark:border-white/10">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-xs text-black/55 dark:text-white/55">
                  {[c.chapter_label, c.finding_title].filter(Boolean).join(" · ")}
                </p>
                <button
                  type="button"
                  className="text-xs text-black/60 underline dark:text-white/60"
                  onClick={() =>
                    startTransition(async () => {
                      await removeEditChoice(manuscriptId, c.id);
                      await refresh();
                    })
                  }
                >
                  Remove
                </button>
              </div>
              <p className="mt-1">
                <span className="font-semibold">Before: </span>
                <span className="line-through decoration-red-500/60">{c.before_text}</span>
              </p>
              <p>
                <span className="font-semibold">After: </span>
                {c.after_text || <em>(cut)</em>}
              </p>
              {c.story_check && waiting.includes(c) && (
                <div className="mt-2 border-l-2 border-amber-600/60 pl-3">
                  <p>
                    <span className="font-semibold">Against the whole story: </span>
                    {c.story_check.why}
                  </p>
                  {c.story_check.proof ? (
                    <p className="mt-1 text-black/70 dark:text-white/70">
                      {c.story_check.proof_source}: &ldquo;{c.story_check.proof.replace(/^["“]|["”]$/g, "")}&rdquo;
                    </p>
                  ) : c.story_check.proof_source ? (
                    <p className="mt-1 text-black/70 dark:text-white/70">{c.story_check.proof_source}</p>
                  ) : (
                    <p className="mt-1 text-black/70 dark:text-white/70">
                      The check could not point to exact words for this, so weigh it yourself.
                    </p>
                  )}
                  {c.story_check.rework !== null && (
                    <p className="mt-1">
                      <span className="font-semibold">New wording: </span>
                      {c.story_check.rework || <em>(cut)</em>}
                    </p>
                  )}
                  <div className="mt-1 flex flex-wrap gap-3">
                    {c.story_check.rework !== null && (
                      <button type="button" disabled={pending} className="font-semibold underline" onClick={() => decide(() => acceptStoryRework(manuscriptId, c.id))}>
                        Use the new wording (recommended)
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={pending}
                      className={c.story_check.rework === null ? "font-semibold underline" : "underline"}
                      onClick={() => decide(() => removeEditChoice(manuscriptId, c.id, { leaveAsIs: true }))}
                    >
                      Leave the book as is{c.story_check.rework === null ? " (recommended)" : ""}
                    </button>
                    <button type="button" disabled={pending} className="underline" onClick={() => decide(() => overruleStoryCheck(manuscriptId, c.id))}>
                      Use the edit anyway
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
    </>
  );
}
