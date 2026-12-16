"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { importDecisionLedgerRows } from "@/app/actions/story-bible";
import { ledgerRowsFromCsv } from "@/lib/story-bible/ledger-import";

const BATCH = 200;

/**
 * Bring in the author's Resolved-Decisions Ledger from a CSV file, such as a
 * Notion database export. Settled calls become confirmed decision entries, and
 * the Editor-in-Chief will not rank them again as new problems.
 */
export default function LedgerImport({ manuscriptId }: { manuscriptId: string }) {
  const [scope, setScope] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    startTransition(async () => {
      const text = await file.text();
      const parsed = ledgerRowsFromCsv(text, { scopeFilter: scope.split(",") });
      if (parsed.error) return setMessage(parsed.error);
      if (parsed.rows.length === 0) return setMessage(`No settled decisions found (${parsed.skipped} rows skipped).`);
      let added = 0;
      let already = 0;
      for (let i = 0; i < parsed.rows.length; i += BATCH) {
        setMessage(`Adding decisions ${i + 1} to ${Math.min(i + BATCH, parsed.rows.length)} of ${parsed.rows.length}...`);
        const res = await importDecisionLedgerRows(manuscriptId, parsed.rows.slice(i, i + BATCH));
        if (!res.ok) return setMessage(res.error);
        added += res.added;
        already += res.alreadyThere;
      }
      setMessage(
        `Added ${added} decisions. ${already} were already in the bible. ${parsed.skipped} rows were skipped (not settled, another series, or duplicates).`,
      );
      router.refresh();
    });
  }

  return (
    <section className="my-6 rounded border border-gray-200 p-4">
      <h3 className="font-semibold">Import your decisions ledger</h3>
      <p className="mt-1 text-sm text-gray-600">
        Upload a CSV of the calls you have already settled, for example a Notion export of your Resolved-Decisions
        Ledger. It needs a Question column and a Decision column; Reasoning, Date Decided, Status and Scope are used
        when present. Only rows marked Settled come in. The Editor-in-Chief will not raise these points again as new
        problems.
      </p>
      <label className="mt-3 block text-sm">
        Only rows whose Scope mentions (optional, separate with commas):{" "}
        <input
          className="ml-1 rounded border px-2 py-1"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          placeholder="JTHE, Both series"
        />
      </label>
      <input className="mt-3 block text-sm" type="file" accept=".csv,text/csv" disabled={pending} onChange={onFile} />
      {message && <p className="mt-2 text-sm text-gray-700">{message}</p>}
    </section>
  );
}
