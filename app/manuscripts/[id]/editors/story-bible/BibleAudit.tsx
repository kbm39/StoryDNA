"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { auditStoryBible, keepBibleEntryAsDecision } from "@/app/actions/story-bible";
import { VERIFICATION_LABELS, type BibleVerification } from "@/lib/story-bible/audit";
import type { BibleEntry } from "@/lib/story-bible/kinds";

const ORDER: Array<BibleVerification | "unchecked"> = ["contradicted", "not_found", "partly", "unchecked", "supported", "author_decision"];
const WORDS: Record<BibleVerification | "unchecked", string> = {
  contradicted: "contradicted by the books",
  not_found: "not found in the books",
  partly: "partly backed",
  unchecked: "not checked yet",
  supported: "backed by the books",
  author_decision: "kept as your decision",
};

/**
 * Check the bible against the books. Entries the books do not back stay in
 * the bible, but no expert or fact check uses them as proof until the author
 * fixes them or keeps them as a decision.
 */
export default function BibleAudit({ manuscriptId, counts }: { manuscriptId: string; counts: Record<string, number> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const unchecked = counts.unchecked ?? 0;
  const total = Object.values(counts).reduce((n, v) => n + v, 0);
  const checkedAny = total > unchecked;

  function run(startOver: boolean) {
    setError(null);
    setMessage(null);
    start(async () => {
      const res = await auditStoryBible(manuscriptId, startOver);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMessage(
        `Checked ${res.checked} entries${res.cost_usd != null ? ` for $${res.cost_usd.toFixed(2)}` : ""}.` +
          (res.remaining ? ` ${res.remaining} still to check: press Continue.` : " Every entry has been checked."),
      );
      router.refresh();
    });
  }

  if (total === 0) return null;
  return (
    <section className="mb-8 rounded-lg border border-rule bg-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-lg">Check the bible against the books</h3>
          <p className="mt-1 max-w-[75ch] text-sm text-muted">
            Reads every book in the series and tests each character, place, organization, item, book and timeline
            entry. An entry counts as proof for the experts and the fact check only when a passage backs it, or
            when you keep it as your own decision. Nothing is deleted.
          </p>
          <p className="mt-2 text-sm">
            {ORDER.filter((k) => counts[k])
              .map((k) => `${counts[k]} ${WORDS[k]}`)
              .join(" · ")}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          {unchecked > 0 && (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(false)}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
            >
              {pending ? "Checking, this can take a few minutes..." : checkedAny ? `Continue (${unchecked} left)` : "Check the bible"}
            </button>
          )}
          {checkedAny && !pending && (
            <button type="button" onClick={() => run(true)} className="text-xs text-accent underline">
              Check everything again
            </button>
          )}
        </div>
      </div>
      {message && <p className="mt-2 text-xs text-emerald-800">{message}</p>}
      {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
    </section>
  );
}

/** The audit result on one entry, with "Keep as my decision" where the books do not back it. */
export function VerificationNote({ manuscriptId, entry }: { manuscriptId: string; entry: BibleEntry }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const v = entry.verification ?? null;
  if (entry.status !== "confirmed" || !v || v === "author_decision") {
    return v === "author_decision" ? <p className="mt-1 text-[11px] text-muted">{VERIFICATION_LABELS.author_decision}</p> : null;
  }
  const tone =
    v === "supported"
      ? "border-emerald-300 bg-emerald-50 text-emerald-950"
      : v === "contradicted"
        ? "border-red-300 bg-red-50 text-red-950"
        : "border-amber-300 bg-amber-50 text-amber-950";
  return (
    <div className={`mt-1.5 max-w-[75ch] rounded border px-2 py-1.5 text-xs ${tone}`}>
      <p>
        <span className="font-semibold">{VERIFICATION_LABELS[v]}.</span> {entry.verification_why}
      </p>
      {entry.verification_quote && (
        <p className="mt-0.5">
          {entry.verification_source ? <span className="text-black/60">{entry.verification_source}: </span> : null}
          &ldquo;{entry.verification_quote}&rdquo;
        </p>
      )}
      {v !== "supported" && (
        <p className="mt-1">
          The experts and the fact check do not use this entry as proof. Correct it with Edit, or{" "}
          <button
            type="button"
            disabled={pending}
            onClick={() => start(async () => void (await keepBibleEntryAsDecision(manuscriptId, entry.id), router.refresh()))}
            className="font-semibold underline disabled:opacity-60"
          >
            keep it as my decision
          </button>
          .
        </p>
      )}
    </div>
  );
}
