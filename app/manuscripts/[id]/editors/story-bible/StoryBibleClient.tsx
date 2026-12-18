"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  decideBibleEntry,
  listArchivistChapters,
  runArchivistForBible,
  saveBibleEntry,
  saveBibleSection,
  type BibleSection,
} from "@/app/actions/story-bible";
import { fieldText, KIND_SPECS, type BibleEntry, type BibleKind } from "@/lib/story-bible/kinds";
import ChapterPicker, { type PickerChapter } from "../ChapterPicker";
import FlagFixes from "./FlagFixes";
import { VerificationNote } from "./BibleAudit";
import type { FlagFixes as FlagFixesData } from "@/lib/story-bible/flag-fixes";

export function ArchivistRunner({
  manuscriptId,
  lastRun,
}: {
  manuscriptId: string;
  lastRun: { created_at: string; status: string; cost_usd: number | null; proposed_count: number; error_message: string | null } | null;
}) {
  const router = useRouter();
  const [ack, setAck] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [chapters, setChapters] = useState<PickerChapter[]>([]);
  const [picked, setPicked] = useState<number[] | null>(null);
  useEffect(() => {
    let live = true;
    listArchivistChapters(manuscriptId).then((res) => {
      if (live && res.ok) setChapters(res.chapters);
    });
    return () => {
      live = false;
    };
  }, [manuscriptId]);
  return (
    <section className="mb-8 rounded-xl border border-rule bg-paper p-5">
      <h3 className="text-base font-semibold">Run the Archivist</h3>
      <p className="mt-1 text-sm text-muted">
        Reads the whole manuscript and proposes Story Bible entries: characters, places, organizations,
        equipment and timeline events, each with the passage it came from, plus any continuity flags.
        Nothing becomes canon until you confirm it. It reads three chapters at a time; keep this page open. Expect several minutes and a few dollars for a full novel.
      </p>
      {lastRun && (
        <p className="mt-2 text-xs text-muted">
          Last run {new Date(lastRun.created_at).toLocaleString()}: {lastRun.status.replace(/_/g, " ")},{" "}
          {lastRun.proposed_count} proposals
          {lastRun.cost_usd != null ? `, $${Number(lastRun.cost_usd).toFixed(2)}` : ""}.
        </p>
      )}
      <div className="mt-3">
        <ChapterPicker chapters={chapters} value={picked} onChange={setPicked} disabled={pending} />
        {picked !== null && (
          <p className="mt-1 text-xs text-muted">
            Reading chosen chapters adds proposals without clearing the ones already waiting for you.
          </p>
        )}
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" className="accent-accent" checked={ack} onChange={(e) => setAck(e.target.checked)} disabled={pending} />
        I approve the AI cost for this run.
      </label>
      <button
        type="button"
        disabled={!ack || pending || (picked !== null && picked.length === 0)}
        onClick={() =>
          start(async () => {
            setMessage("Getting the chapter list…");
            const listed = await listArchivistChapters(manuscriptId);
            if (!listed.ok) return setMessage(listed.error);
            const chosen = picked ? new Set(picked) : null;
            const toRead = chosen ? listed.chapters.filter((c) => chosen.has(c.index)) : listed.chapters;
            const batches: number[][] = [];
            for (let i = 0; i < toRead.length; i += 3) {
              batches.push(toRead.slice(i, i + 3).map((c) => c.index));
            }
            if (batches.length === 0) batches.push([]);
            let proposed = 0;
            let cost = 0;
            for (let i = 0; i < batches.length; i++) {
              const first = listed.chapters.find((c) => c.index === batches[i]![0]);
              setMessage(`Reading part ${i + 1} of ${batches.length}${first ? `, from ${first.title}` : ""}…`);
              const res = await runArchivistForBible(manuscriptId, ack, {
                chapterIndices: batches[i]!.length ? batches[i] : undefined,
                replace: !chosen && i === 0,
              }).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "The request failed." }));
              if (!res.ok) {
                setMessage(`Stopped at part ${i + 1} of ${batches.length}: ${res.error} Proposals from the earlier parts are saved below.`);
                router.refresh();
                return;
              }
              proposed += res.proposed;
              cost += res.cost_usd ?? 0;
            }
            setMessage(`Done. ${proposed} proposals to review below, about $${cost.toFixed(2)}.`);
            router.refresh();
          })
        }
        className="mt-3 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
      >
        {pending
          ? "Reading the manuscript…"
          : picked
            ? `Run Archivist on ${picked.length} chosen chapter${picked.length === 1 ? "" : "s"}`
            : "Run Archivist"}
      </button>
      {message && <p className="mt-2 text-sm">{message}</p>}
    </section>
  );
}

export function SectionEditor({
  manuscriptId,
  section,
  title,
  initial,
}: {
  manuscriptId: string;
  section: BibleSection;
  title: string;
  initial: string;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <section className="mb-8">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-xl">{title}</h3>
        <button type="button" className="text-sm text-accent hover:underline" onClick={() => setEditing((v) => !v)}>
          {editing ? "Cancel" : initial ? "Edit" : "Add"}
        </button>
      </div>
      {editing ? (
        <div className="mt-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} className="w-full rounded-md bg-paper p-3 text-sm ring-1 ring-rule" />
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await saveBibleSection(manuscriptId, section, text);
                if (res.ok) setEditing(false);
              })
            }
            className="mt-2 rounded-md bg-accent px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            Save
          </button>
        </div>
      ) : initial ? (
        <p className="mt-2 max-w-[75ch] whitespace-pre-wrap text-sm">{initial}</p>
      ) : (
        <p className="mt-2 text-sm text-muted">Nothing here yet.</p>
      )}
    </section>
  );
}

function EntryForm({
  manuscriptId,
  kind,
  entry,
  onDone,
}: {
  manuscriptId: string;
  kind: BibleKind;
  entry?: BibleEntry;
  onDone: () => void;
}) {
  const spec = KIND_SPECS.find((k) => k.kind === kind)!;
  const keys = [...spec.fields, ...(spec.bodyField ? [spec.bodyField] : [])];
  const [name, setName] = useState(entry?.name ?? "");
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(keys.map((k) => [k, fieldText(entry?.fields?.[k])])),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="mt-2 space-y-2 rounded-md bg-paper p-3 ring-1 ring-rule">
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={spec.nameLabel} className="w-full rounded border border-rule px-2 py-1 text-sm" />
      {keys.map((k) =>
        k === spec.bodyField ? (
          <textarea key={k} value={values[k]} onChange={(e) => setValues({ ...values, [k]: e.target.value })} placeholder={k} rows={4} className="w-full rounded border border-rule px-2 py-1 text-sm" />
        ) : (
          <input key={k} value={values[k]} onChange={(e) => setValues({ ...values, [k]: e.target.value })} placeholder={k === "Books" ? "Books (comma separated)" : k} className="w-full rounded border border-rule px-2 py-1 text-sm" />
        ),
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const fields: Record<string, unknown> = {};
              for (const k of keys) {
                const v = values[k]?.trim() ?? "";
                if (!v) continue;
                fields[k] = k === "Books" ? v.split(",").map((b) => b.trim()).filter(Boolean) : k === "Number" ? Number(v) || v : v;
              }
              const res = await saveBibleEntry(manuscriptId, { id: entry?.id, kind, name, fields });
              if (!res.ok) setError(res.error);
              else onDone();
            })
          }
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          Save
        </button>
        <button type="button" onClick={onDone} className="rounded-md border border-rule px-3 py-1.5 text-sm">
          Cancel
        </button>
      </div>
    </div>
  );
}

export function KindSection({
  manuscriptId,
  kind,
  entries,
}: {
  manuscriptId: string;
  kind: BibleKind;
  entries: BibleEntry[];
}) {
  const spec = KIND_SPECS.find((k) => k.kind === kind)!;
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const proposed = entries.filter((e) => e.status === "proposed");
  const confirmed = entries.filter((e) => e.status === "confirmed");
  if (kind === "flag" && entries.length === 0) return null;

  const row = (e: BibleEntry) => (
    <li key={e.id} className={`py-3 ${e.status === "proposed" ? "border-l-2 border-accent/60 pl-4" : ""}`}>
      {editingId === e.id ? (
        <EntryForm manuscriptId={manuscriptId} kind={kind} entry={e} onDone={() => setEditingId(null)} />
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold">{e.name}</p>
            <div className="flex items-center gap-3 text-xs">
              {spec.fields
                .map((f) => [f, fieldText(e.fields[f])] as const)
                .filter(([, v]) => v)
                .map(([f, v]) => (
                  <span key={f} className="text-muted">
                    {v}
                  </span>
                ))}
              {e.status === "confirmed" && (
                <button type="button" className="text-accent hover:underline" onClick={() => setEditingId(e.id)}>
                  Edit
                </button>
              )}
            </div>
          </div>
          {spec.bodyField && fieldText(e.fields[spec.bodyField]) && (
            <p className="mt-1 max-w-[75ch] whitespace-pre-wrap text-sm">{fieldText(e.fields[spec.bodyField])}</p>
          )}
          {kind !== "flag" && <VerificationNote manuscriptId={manuscriptId} entry={e} />}
          {e.evidence?.length > 0 && (
            <details className="mt-1 text-xs text-muted">
              <summary className="cursor-pointer">From the manuscript ({e.evidence.length})</summary>
              <ul className="mt-1 space-y-1">
                {e.evidence.map((ev, i) => (
                  <li key={i}>
                    &ldquo;{ev.excerpt}&rdquo;{ev.locator ? `, ${ev.locator}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {kind === "flag" && e.status !== "rejected" && (
            <FlagFixes
              manuscriptId={manuscriptId}
              entryId={e.id}
              flagName={e.name}
              saved={(e.fields.fixes as FlagFixesData | undefined) ?? null}
            />
          )}
          {e.status === "proposed" && (
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => start(async () => void (await decideBibleEntry(manuscriptId, e.id, "confirm")))}
                className="rounded bg-accent px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-60"
              >
                Confirm
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => start(async () => void (await decideBibleEntry(manuscriptId, e.id, "reject")))}
                className="rounded border border-rule px-2.5 py-1 text-xs"
              >
                Not canon
              </button>
            </div>
          )}
        </>
      )}
    </li>
  );

  return (
    <section className="mb-10">
      <div className="flex items-baseline justify-between gap-3 border-b border-rule pb-2">
        <h3 className="text-xl">{spec.title}</h3>
        <span className="text-xs text-muted">
          {confirmed.length} confirmed{proposed.length ? `, ${proposed.length} proposed by the Archivist` : ""}
        </span>
      </div>
      {proposed.length > 0 && <ul className="divide-y divide-rule">{proposed.map(row)}</ul>}
      <ul className="divide-y divide-rule">{confirmed.map(row)}</ul>
      {kind !== "flag" &&
        (adding ? (
          <EntryForm manuscriptId={manuscriptId} kind={kind} onDone={() => setAdding(false)} />
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="mt-2 text-sm text-accent hover:underline">
            Add {spec.nameLabel.toLowerCase()}
          </button>
        ))}
    </section>
  );
}
