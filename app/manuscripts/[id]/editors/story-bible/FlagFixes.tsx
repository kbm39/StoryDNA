"use client";

import { useState, useTransition } from "react";
import { proposeFlagFixes } from "@/app/actions/story-bible";
import { queueEditChoice } from "@/app/actions/edit-choices";
import type { FlagFixes as Fixes } from "@/lib/story-bible/flag-fixes";

/** Workable fixes for one continuity flag, with a way to add one to the chosen edits. */
export default function FlagFixes({
  manuscriptId,
  entryId,
  flagName,
  saved,
}: {
  manuscriptId: string;
  entryId: string;
  flagName: string;
  saved: Fixes | null;
}) {
  const [fixes, setFixes] = useState<Fixes | null>(saved);
  const [message, setMessage] = useState<string | null>(null);
  const [added, setAdded] = useState<number | null>(null);
  const [pending, start] = useTransition();

  function propose() {
    setMessage(null);
    start(async () => {
      const res = await proposeFlagFixes(manuscriptId, entryId);
      if (res.ok) {
        setFixes(res.fixes);
        setAdded(null);
      } else setMessage(res.error);
    });
  }

  function add(i: number) {
    const f = fixes?.fixes[i];
    if (!f) return;
    setMessage(null);
    start(async () => {
      const res = await queueEditChoice({
        manuscriptId,
        expertKey: "archivist",
        findingId: `bible-flag:${entryId}`,
        findingTitle: `Continuity: ${flagName}`,
        before: f.passage,
        after: f.replacement,
      });
      if (res.ok) {
        setAdded(i);
        setMessage("Added to your chosen edits.");
      } else setMessage(res.error);
    });
  }

  return (
    <div className="mt-2">
      {!fixes ? (
        <button
          type="button"
          disabled={pending}
          onClick={propose}
          className="rounded border border-accent px-2.5 py-1 text-xs text-accent disabled:opacity-60"
        >
          {pending ? "Working out fixes…" : "Propose fixes"}
        </button>
      ) : (
        <div className="rounded border border-rule p-3 text-sm">
          {fixes.reply && <p className="text-black/75">{fixes.reply}</p>}
          <ul className="mt-2 space-y-2">
            {fixes.fixes.map((f, i) => (
              <li key={i} className={`rounded border p-2 ${added === i ? "border-accent bg-accent/5" : "border-rule"}`}>
                <p className="font-medium">
                  Fix {String.fromCharCode(65 + i)}. {f.label}
                </p>
                <p className="mt-1 font-serif">
                  <span className="text-red-700 line-through">{f.passage}</span>{" "}
                  <span className="text-accent underline underline-offset-2">{f.replacement}</span>
                </p>
                {f.note && <p className="mt-1 text-xs text-muted">{f.note}</p>}
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => add(i)}
                  className="mt-2 rounded bg-accent px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {added === i ? "Added" : "Add to my chosen edits"}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" disabled={pending} onClick={propose} className="mt-2 text-xs text-accent underline">
            {pending ? "Working out fixes…" : "Propose different fixes"}
          </button>
        </div>
      )}
      {message && <p className="mt-1 text-xs text-muted">{message}</p>}
    </div>
  );
}
