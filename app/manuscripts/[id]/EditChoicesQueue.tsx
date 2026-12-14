"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import {
  exportTrackedChangesDocx,
  saveChoicesAsNewVersion,
  listEditChoices,
  removeEditChoice,
  type EditChoice,
} from "@/app/actions/edit-choices.ts";
import { EDIT_CHOICES_CHANGED_EVENT } from "./FindingChoices.tsx";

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

  const refresh = useCallback(async () => {
    const res = await listEditChoices(manuscriptId);
    if (res.ok) {
      setChoices(res.choices);
      setError(null);
    } else {
      setError(res.error);
    }
  }, [manuscriptId]);

  useEffect(() => {
    let cancelled = false;
    void listEditChoices(manuscriptId).then((res) => {
      if (cancelled) return;
      if (res.ok) setChoices(res.choices);
      else setError(res.error);
    });
    const onChange = () => void refresh();
    window.addEventListener(EDIT_CHOICES_CHANGED_EVENT, onChange);
    return () => {
      cancelled = true;
      window.removeEventListener(EDIT_CHOICES_CHANGED_EVENT, onChange);
    };
  }, [manuscriptId, refresh]);

  function exportDocx() {
    startTransition(async () => {
      setNote(null);
      const res = await exportTrackedChangesDocx(manuscriptId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      download(res.filename, res.base64);
      setNote(
        res.failed.length === 0
          ? `Downloaded with ${res.appliedCount} tracked change${res.appliedCount === 1 ? "" : "s"}. Open it in Word to accept or reject each one.`
          : `Downloaded with ${res.appliedCount} tracked changes. ${res.failed.length} could not be found word for word in the Word file and were left out; they are still listed below.`,
      );
    });
  }

  function saveVersion() {
    setConfirming(false);
    startTransition(async () => {
      setNote(null);
      setError(null);
      const res = await saveChoicesAsNewVersion(manuscriptId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      await refresh();
      setSavedDraft(true);
      setNote(
        `Saved as version ${res.versionNumber} with ${res.appliedCount} edit${res.appliedCount === 1 ? "" : "s"} applied. The earlier version is kept.` +
          (res.failed.length ? ` ${res.failed.length} could not be found word for word and are still listed below.` : ""),
      );
    });
  }

  return (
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
            next draft on the site. The earlier draft is always kept.
          </p>
        </div>
        <button
          type="button"
          onClick={exportDocx}
          disabled={pending || choices.length === 0}
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Working…" : `Download Word file (${choices.length})`}
        </button>
      </div>
      {choices.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {!confirming ? (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={pending}
              className="rounded-md border border-accent px-3 py-1.5 font-medium text-accent disabled:opacity-60"
            >
              Apply all {choices.length} and save as a new draft
            </button>
          ) : (
            <>
              <span>
                Apply all {choices.length} edits and make the result your current draft? The earlier
                draft is kept.
              </span>
              <button
                type="button"
                onClick={saveVersion}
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
      {error && <p className="mt-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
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
      {choices.length > 0 && (
        <ol className="mt-3 space-y-2">
          {choices.map((c) => (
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
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
