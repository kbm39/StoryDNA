"use client";

import { useEffect, useState, useTransition } from "react";
import {
  createEicReport,
  downloadEicReportDocx,
  latestEicReport,
  type SavedEicReport,
} from "@/app/actions/eic-report.ts";
import { groupLineFindings, type ExpertFinding } from "@/lib/editor-in-chief/consolidate.ts";
import { AUTHOR_INTENTS } from "@/lib/editor-in-chief/team-plan.ts";
import { describeScope } from "@/lib/editor-in-chief/chapter-scope.ts";
import { latestTeamPlan } from "@/app/actions/editor-in-chief.ts";
import { listLineEditorChaptersAction } from "@/app/actions/line-editor-execute.ts";
import ChapterPicker, { type PickerChapter } from "../ChapterPicker";
import FindingChoices, { type ChoosableFinding } from "../../FindingChoices.tsx";
import ApproveAllRecommended from "../../ApproveAllRecommended.tsx";
import WalkThrough from "./WalkThrough";
import DevFindingFix from "../DevFindingFix.tsx";
import { listDevFixes, type DevFix } from "@/app/actions/dev-fix.ts";
import { houseStyle } from "@/lib/dev-fix/dev-fix.ts";

function toChoosable(f: ExpertFinding): ChoosableFinding {
  return {
    finding_id: f.ref,
    title: f.title,
    observation: f.observation,
    recommendation: f.recommendation,
    severity: f.severity,
    issue_type: f.issue_type,
    manuscript_evidence: f.excerpt ? [{ excerpt: f.excerpt, locator: f.locator }] : [],
    suggested_alternatives: f.alternatives,
  };
}

function Finding({ f, manuscriptId, note, changed }: { f: ExpertFinding; manuscriptId: string; note?: string; changed?: boolean }) {
  if (changed) {
    return (
      <div className="border-l-2 border-black/15 py-1 pl-4 text-sm text-black/55">
        <p className="text-xs">
          {f.expert}
          {f.locator ? `, ${f.locator}` : ""}. No longer in your current draft word for word, usually because you already changed it, so no fix is offered again.
        </p>
        <p className="line-through decoration-black/30">{f.title}</p>
      </div>
    );
  }
  if (f.excerpt && f.alternatives.length) {
    return (
      <div>
        <p className="mb-1 text-xs text-black/55">{f.expert}{note ? `. ${note}` : ""}</p>
        <ul>
          <FindingChoices manuscriptId={manuscriptId} expertKey={f.expert_key} finding={toChoosable(f)} chapterLabel={f.locator} countRaises={false} />
        </ul>
      </div>
    );
  }
  return (
    <div className="border-l-2 border-accent/50 py-1 pl-4 text-sm">
      <p className="text-xs text-black/55">
        {f.expert}
        {f.locator ? `, ${f.locator}` : ""}
        {f.severity ? `, ${f.severity.toLowerCase()} priority` : ""}
        {note ? `. ${note}` : ""}
      </p>
      {/* A title cut from the start of the observation is shown once, whole. */}
      {f.observation && f.observation.startsWith(f.title) ? (
        <p className="font-medium whitespace-pre-wrap">{houseStyle(f.observation)}</p>
      ) : (
        <>
          <p className="font-medium">{houseStyle(f.title)}</p>
          {f.observation && f.observation !== f.title && <p className="mt-1 whitespace-pre-wrap">{houseStyle(f.observation)}</p>}
        </>
      )}
      {f.recommendation && <p className="mt-1 text-black/70">Recommends: {houseStyle(f.recommendation)}</p>}
      {f.alternatives.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {f.alternatives.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Editor-in-Chief, step two: one adjudicated revision plan from every saved
 * expert finding. Original findings are shown unchanged; the author decides.
 */
export default function EicReportPanel({ manuscriptId }: { manuscriptId: string }) {
  const [saved, setSaved] = useState<SavedEicReport | null>(null);
  const [available, setAvailable] = useState<Record<string, number>>({});
  const [currentVersionId, setCurrentVersionId] = useState<string | null>(null);
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const [intent, setIntent] = useState("general");
  const [note, setNote] = useState("");
  const [chapters, setChapters] = useState<PickerChapter[]>([]);
  const [scope, setScope] = useState<number[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [walking, setWalking] = useState(false);
  const [pending, startTransition] = useTransition();
  const [fixes, setFixes] = useState<Record<string, DevFix>>({});

  useEffect(() => {
    let live = true;
    latestEicReport(manuscriptId).then((res) => {
      if (!live) return;
      if (!res.ok) return setMessage(res.error);
      setSaved(res.report);
      setAvailable(res.available);
      setCurrentVersionId(res.currentVersionId);
      setChanged(new Set(res.changedRefs));
      if (res.report) setIntent(res.report.intent_key);
      // Start from the latest team plan's chapters, so a chapter pass stays a chapter pass.
      latestTeamPlan(manuscriptId).then((tp) => {
        if (live && tp.ok) setScope(tp.plan?.plan.scope?.chapter_indices ?? res.report?.report.scope?.chapter_indices ?? null);
      });
    });
    // Saved proposed revisions for plan items, so they survive leaving the page.
    listDevFixes(manuscriptId)
      .then((res) => {
        if (live && res.ok) setFixes(res.fixes);
      })
      .catch(() => {});
    listLineEditorChaptersAction(manuscriptId).then((res) => {
      if (live && res.ok) setChapters(res.chapters);
    });
    return () => {
      live = false;
    };
  }, [manuscriptId]);

  function run() {
    if (scope && scope.length === 0) return setMessage("Tick at least one chapter, or choose the whole book.");
    setMessage("The Editor-in-Chief is reading every expert's findings. This takes one to three minutes.");
    startTransition(async () => {
      const res = await createEicReport(manuscriptId, intent, note, scope);
      if (!res.ok) return setMessage(res.error);
      setSaved(res.report);
      setChanged(new Set());
      setMessage(null);
    });
  }

  function download() {
    if (!saved) return;
    startTransition(async () => {
      const res = await downloadEicReportDocx(saved.id);
      if (!res.ok) return setMessage(res.error);
      const bytes = Uint8Array.from(atob(res.base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(
        new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = res.filename;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  const total = Object.values(available).reduce((n, v) => n + v, 0);
  const r = saved?.report;
  const byRef = new Map((saved?.findings ?? []).map((f) => [f.ref, f]));
  const held = new Map((r?.hold_line_refs ?? []).map((h) => [h.ref, h.reason]));
  const lineGroups = saved ? groupLineFindings(saved.findings) : [];

  return (
    <div className="mt-10">
      <h3 className="font-serif text-xl">Step two: one revision plan</h3>
      <p className="mt-1 text-sm text-black/70">
        After the experts have run, the Editor-in-Chief reads all their findings, merges duplicates,
        rules where they disagree, and puts everything in one order: story first, then scenes, then
        sentences. Every expert&apos;s original finding and proposed fixes stay as written. You decide.
      </p>
      <p className="mt-2 text-sm">
        {total === 0
          ? "No expert findings are saved for this book yet."
          : `On file: ${Object.entries(available).map(([k, v]) => `${k} ${v}`).join(", ")}.`}
      </p>

      <div className="mt-3">
        <ChapterPicker chapters={chapters} value={scope} onChange={setScope} disabled={pending} />
        <p className="mt-1 text-xs text-black/55">
          With chapters chosen, the plan keeps only findings on those chapters, plus book-wide story notes so a big problem is not hidden.
        </p>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="block text-xs text-black/60">Goal</span>
          <select
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            className="mt-1 rounded border border-black/15 bg-paper px-2 py-1"
          >
            {AUTHOR_INTENTS.map((i) => (
              <option key={i.key} value={i.key}>
                {i.label}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-[16rem] flex-1 text-sm">
          <span className="block text-xs text-black/60">Note (optional)</span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="mt-1 w-full rounded border border-black/15 bg-paper px-2 py-1"
          />
        </label>
        <button
          type="button"
          onClick={run}
          disabled={pending || total === 0}
          className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {saved ? "Build a new plan" : "Build my revision plan"}
        </button>
        {saved && (
          <button type="button" onClick={download} disabled={pending} className="rounded border border-black/20 px-3 py-1.5 text-sm">
            Download as Word memo
          </button>
        )}
      </div>
      {message && <p className="mt-2 text-sm">{message}</p>}

      {r && saved && (
        <div className="mt-6">
          <p className="text-xs text-black/55">
            Built {saved.created_at.slice(0, 10)} from {saved.findings.length} findings, for:{" "}
            {AUTHOR_INTENTS.find((i) => i.key === saved.intent_key)?.label}.
            {r.scope ? ` Covers only: ${describeScope(r.scope)}.` : ""}
            {currentVersionId && saved.manuscript_version_id !== currentVersionId && " A newer draft has been saved since. Passages you already changed are marked and offer no fix; build the plan again for a fresh one."}
          </p>
          {r.summary && <p className="mt-3 max-w-[70ch] leading-relaxed">{r.summary}</p>}

          {r.priorities.length > 0 && !walking && (
            <button
              type="button"
              onClick={() => setWalking(true)}
              className="mt-4 rounded bg-accent px-3 py-1.5 text-sm font-medium text-white"
            >
              Work through this plan one item at a time
            </button>
          )}
          {walking && (
            <WalkThrough
              manuscriptId={manuscriptId}
              reportId={saved.id}
              ranks={r.priorities.map((p) => p.rank)}
              onClose={() => setWalking(false)}
            />
          )}

          <ApproveAllRecommended
            manuscriptId={manuscriptId}
            label="Approve every recommended edit in this plan"
            findings={saved.findings
              .filter(
                (f) =>
                  f.excerpt &&
                  f.alternatives.length > 0 &&
                  !held.has(f.ref) &&
                  !r.set_aside.some((a) => a.ref === f.ref && a.action === "set_aside"),
              )
              .map((f) => ({ expertKey: f.expert_key, finding: toChoosable(f), chapterLabel: f.locator }))}
          />
          <p className="text-xs text-black/55">
            Lines the plan holds until a story fix lands, and findings it set aside, are not included.
          </p>

          <h4 className="mt-6 text-lg">Revision plan, in order</h4>
          <ol className="mt-3 space-y-6">
            {r.priorities.map((p) => (
              <li key={p.rank} className="rounded-lg border border-black/10 bg-paper p-4">
                <p className="text-xs text-black/55">
                  {p.rank}. {p.level} level{p.owner ? `, owned by ${p.owner}` : ""}
                </p>
                <p className="mt-0.5 font-semibold">{houseStyle(p.title)}</p>
                {p.why && <p className="mt-1 text-sm">{houseStyle(p.why)}</p>}
                {p.author_action && (
                  <p className="mt-1 text-sm">
                    <span className="font-medium">Your decision: </span>
                    {houseStyle(p.author_action)}
                  </p>
                )}
                {/* Items whose findings carry no ready edits get proposed revisions and a conversation with the editor. */}
                {(p.refs.length === 0 ||
                  p.refs.some((ref) => {
                    const f = byRef.get(ref);
                    return !f || !f.excerpt || !f.alternatives.length || changed.has(ref);
                  })) && (
                  <DevFindingFix
                    // Remount once saved revisions load, so they show.
                    key={`${saved.id}:${p.rank}:${fixes[`eic:${saved.id}:${p.rank}`] ? "saved" : "new"}`}
                    manuscriptId={manuscriptId}
                    source={{ kind: "eic", reportId: saved.id, rank: p.rank }}
                    initial={fixes[`eic:${saved.id}:${p.rank}`] ?? null}
                  />
                )}
                <div className="mt-3 space-y-3">
                  {p.refs.map((ref) => {
                    const f = byRef.get(ref);
                    return f ? <Finding key={ref} f={f} manuscriptId={manuscriptId} changed={changed.has(ref)} /> : null;
                  })}
                </div>
              </li>
            ))}
          </ol>

          {r.conflicts.length > 0 && (
            <>
              <h4 className="mt-8 text-lg">Where the experts disagree</h4>
              <ul className="mt-3 space-y-4">
                {r.conflicts.map((c, i) => (
                  <li key={i} className="text-sm">
                    <p className="font-medium">{c.question}</p>
                    <p className="mt-1">
                      Recommendation: {c.ruling} <span className="text-black/55">(basis: {c.basis})</span>
                    </p>
                    <details className="mt-1">
                      <summary className="cursor-pointer text-black/60">See the findings</summary>
                      <div className="mt-2 space-y-3">
                        {c.refs.map((ref) => {
                          const f = byRef.get(ref);
                          return f ? <Finding key={ref} f={f} manuscriptId={manuscriptId} changed={changed.has(ref)} /> : null;
                        })}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </>
          )}

          {(r.set_aside.length > 0 || r.unplaced_refs.length > 0) && (
            <>
              <h4 className="mt-8 text-lg">Recommended to set aside or downgrade</h4>
              <p className="mt-1 text-sm text-black/60">
                Still yours to use. The Editor-in-Chief gives its reason for each.
              </p>
              <div className="mt-3 space-y-3">
                {r.set_aside.map((a) => {
                  const f = byRef.get(a.ref);
                  return f ? (
                    <Finding key={a.ref} f={f} manuscriptId={manuscriptId} changed={changed.has(a.ref)} note={`${a.action.replace("_", " ")}: ${a.reason}`} />
                  ) : null;
                })}
                {r.unplaced_refs.map((ref) => {
                  const f = byRef.get(ref);
                  return f ? <Finding key={ref} f={f} manuscriptId={manuscriptId} changed={changed.has(ref)} note="Not ranked by the Editor-in-Chief" /> : null;
                })}
              </div>
            </>
          )}

          {lineGroups.length > 0 && (
            <>
              <h4 className="mt-8 text-lg">Sentence work by chapter</h4>
              <p className="mt-1 text-sm text-black/60">
                Do these after the plan above. Items marked to wait sit in scenes a structural fix may change.
              </p>
              <div className="mt-3 space-y-2">
                {lineGroups.map((g) => (
                  <details key={g.chapter} className="rounded border border-black/10 bg-paper p-2">
                    <summary className="cursor-pointer text-sm">
                      {g.chapter}: {g.items.length} proposed fixes
                      {g.items.some((f) => held.has(f.ref)) && ", some waiting on structural work"}
                    </summary>
                    <div className="mt-3 space-y-3">
                      {g.items.map((f) => (
                        <Finding
                          key={f.ref}
                          f={f}
                          manuscriptId={manuscriptId}
                          note={held.has(f.ref) ? `Wait: ${held.get(f.ref)}` : undefined}
                        />
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
