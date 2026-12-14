"use client";

import { useEffect, useState } from "react";
import { queueEditChoice } from "@/app/actions/edit-choices.ts";
import {
  deleteExpertScene,
  listExpertScenes,
  listInsertSuggestions,
  listSceneChapters,
  writeExpertScene,
  type DraftedScene,
  type InsertSuggestion,
} from "@/app/actions/scenes.ts";
import type { HeatLevel } from "@/lib/romance-expert/romance-expert.ts";
import { SCENE_EXPERTS, SCENE_LENGTHS, type SceneExpertKey } from "@/lib/scene-insert/scene-insert.ts";
import { EDIT_CHOICES_CHANGED_EVENT } from "../FindingChoices";

const field = "mt-1 w-full rounded border border-black/15 bg-paper px-2 py-1 text-sm";

function wordCount(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

/**
 * Scenes to insert for one expert: its sparing suggestions (each with its
 * purpose and about how long it would run) and the author's own requests.
 * A drafted scene reaches the book only when the author adds it to the chosen
 * edits, where it is inserted right after its spot.
 */
export default function ScenesPanel({ manuscriptId, expertKey }: { manuscriptId: string; expertKey: SceneExpertKey }) {
  const expert = SCENE_EXPERTS[expertKey];
  const [chapters, setChapters] = useState<Array<{ index: number; title: string }>>([]);
  const [suggestions, setSuggestions] = useState<InsertSuggestion[]>([]);
  const [scenes, setScenes] = useState<DraftedScene[]>([]);
  const [anchor, setAnchor] = useState("");
  const [anchorLabel, setAnchorLabel] = useState("");
  const [chapterIndex, setChapterIndex] = useState<number | "">("");
  const [brief, setBrief] = useState("");
  const [purpose, setPurpose] = useState("");
  const [heat, setHeat] = useState<HeatLevel>("sensual");
  const [words, setWords] = useState<number>(1200);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  async function load() {
    const [c, g, s] = await Promise.all([
      listSceneChapters(manuscriptId),
      listInsertSuggestions(manuscriptId, expertKey),
      listExpertScenes(manuscriptId, expertKey),
    ]);
    return { c, g, s };
  }

  useEffect(() => {
    let live = true;
    load().then(({ c, g, s }) => {
      if (!live) return;
      if (c.ok) setChapters(c.chapters);
      if (g.ok) setSuggestions(g.suggestions);
      if (s.ok) setScenes(s.scenes);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manuscriptId, expertKey]);

  async function refresh() {
    const { c, g, s } = await load();
    if (c.ok) setChapters(c.chapters);
    if (g.ok) setSuggestions(g.suggestions);
    if (s.ok) setScenes(s.scenes);
  }

  function pickSuggestion(s: InsertSuggestion) {
    setAnchor(s.anchor);
    setAnchorLabel(`${s.chapter ? `${s.chapter}, ` : ""}right after: "${s.anchor.slice(0, 120)}${s.anchor.length > 120 ? "…" : ""}"`);
    setChapterIndex("");
    setBrief(s.outline);
    setPurpose(s.purpose);
    setWords(s.words);
    setStatus("The suggestion is in the form below. Adjust it if you like, then write the scene.");
  }

  async function write() {
    setBusy(true);
    setStatus("Writing the scene in your voice. This takes about a minute.");
    const res = await writeExpertScene(manuscriptId, expertKey, {
      anchor: anchor || undefined,
      afterChapterIndex: chapterIndex === "" ? undefined : chapterIndex,
      brief,
      purpose,
      heatLevel: expert.heat ? heat : undefined,
      words,
    }).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "The request failed." }));
    setBusy(false);
    if (!res.ok) return setStatus(res.error);
    setScenes((list) => [res.scene, ...list]);
    setOpen(res.scene.id);
    setStatus(
      `Scene drafted: about ${wordCount(res.scene.scene).toLocaleString("en-US")} words added to the book if you use it. Read it below, then add it to your chosen edits if you want it.`,
    );
  }

  async function addToEdits(scene: DraftedScene) {
    const res = await queueEditChoice({
      manuscriptId,
      expertKey,
      findingId: `scene:${scene.id}`,
      findingTitle: `Inserted scene (${expert.name})`,
      before: scene.anchor,
      after: `${scene.anchor}\n\n${scene.scene}`,
    });
    if (!res.ok) return setStatus(res.error);
    window.dispatchEvent(new Event(EDIT_CHOICES_CHANGED_EVENT));
    setStatus("Added to your chosen edits. It will be inserted right after its spot when you save or download.");
  }

  async function remove(scene: DraftedScene) {
    const res = await deleteExpertScene(manuscriptId, scene.id);
    if (!res.ok) return setStatus(res.error);
    setScenes((list) => list.filter((s) => s.id !== scene.id));
  }

  return (
    <section className="mb-6 rounded-lg border border-black/10 p-3">
      <h3 className="font-semibold">Scenes to insert</h3>
      <p className="mb-3 text-xs text-black/55">
        New scenes written in your voice by the {expert.name}, for example {expert.examples}. It suggests one only
        where the book has a real gap, with what the scene is for and about how long it would be, so you can watch the
        book&rsquo;s length. You can also ask for your own. A scene reaches your book only if you add it to your chosen
        edits.
      </p>

      {suggestions.length > 0 && (
        <div className="mb-4">
          <h4 className="mb-1 text-sm font-medium">The expert suggests adding</h4>
          <ul className="space-y-2">
            {suggestions.map((s) => (
              <li key={s.key} className="rounded border border-black/10 p-2 text-sm">
                <p className="text-xs text-black/55">
                  {s.chapter ? `${s.chapter}, ` : ""}after: &ldquo;{s.anchor.slice(0, 140)}
                  {s.anchor.length > 140 ? "…" : ""}&rdquo;
                </p>
                {s.purpose && (
                  <p className="mt-1">
                    <span className="font-medium">Purpose:</span> {s.purpose}
                  </p>
                )}
                <p className="mt-1">{s.outline}</p>
                <p className="mt-1 text-xs text-black/55">Adds about {s.words.toLocaleString("en-US")} words.</p>
                <button type="button" onClick={() => pickSuggestion(s)} disabled={busy} className="mt-1 underline disabled:opacity-50">
                  Write this scene
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded border border-accent/30 bg-paper p-3">
        <h4 className="mb-2 text-sm font-medium">Write a scene</h4>
        {anchor ? (
          <p className="mb-2 text-sm">
            <span className="text-black/60">Goes </span>
            {anchorLabel}{" "}
            <button
              type="button"
              className="text-xs underline"
              onClick={() => {
                setAnchor("");
                setAnchorLabel("");
              }}
            >
              Choose a chapter instead
            </button>
          </p>
        ) : (
          <label className="mb-2 block text-sm">
            <span className="text-xs text-black/60">Goes at the end of</span>
            <select
              value={chapterIndex === "" ? "" : String(chapterIndex)}
              onChange={(e) => setChapterIndex(e.target.value === "" ? "" : Number(e.target.value))}
              className={field}
            >
              <option value="">Choose a chapter</option>
              {chapters.map((c) => (
                <option key={c.index} value={c.index}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="mb-2 block text-sm">
          <span className="text-xs text-black/60">Who is in it, where, and what happens</span>
          <textarea value={brief} onChange={(e) => setBrief(e.target.value)} rows={4} className={field} />
        </label>
        <label className="mb-2 block text-sm">
          <span className="text-xs text-black/60">What the scene does for the story (optional)</span>
          <input value={purpose} onChange={(e) => setPurpose(e.target.value)} className={field} />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          {expert.heat && (
            <label className="text-sm">
              <span className="block text-xs text-black/60">Heat level</span>
              <select value={heat} onChange={(e) => setHeat(e.target.value as HeatLevel)} className="mt-1 rounded border border-black/15 bg-paper px-2 py-1">
                <option value="closed_door">Closed door</option>
                <option value="sensual">Open door, not explicit</option>
              </select>
            </label>
          )}
          <label className="text-sm">
            <span className="block text-xs text-black/60">Length</span>
            <select value={words} onChange={(e) => setWords(Number(e.target.value))} className="mt-1 rounded border border-black/15 bg-paper px-2 py-1">
              {SCENE_LENGTHS.map((n) => (
                <option key={n} value={n}>
                  About {n.toLocaleString("en-US")} words
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={write}
            disabled={busy || (!anchor && chapterIndex === "") || !brief.trim()}
            className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {busy ? "Writing…" : "Write the scene"}
          </button>
        </div>
        {status && <p className="mt-2 text-sm">{status}</p>}
      </div>

      {scenes.length > 0 && (
        <div className="mt-4">
          <h4 className="mb-1 text-sm font-medium">Drafted scenes</h4>
          <ul className="space-y-2">
            {scenes.map((s) => (
              <li key={s.id} className="rounded border border-black/10 p-2 text-sm">
                <p className="text-xs text-black/55">
                  {s.placement}. About {wordCount(s.scene).toLocaleString("en-US")} words
                  {s.purpose ? `; purpose: ${s.purpose}` : ""}
                  {s.heat_level ? `; ${s.heat_level === "closed_door" ? "closed door" : "open door, not explicit"}` : ""}.
                </p>
                <div className="mt-1 flex flex-wrap gap-3">
                  <button type="button" className="underline" onClick={() => setOpen(open === s.id ? null : s.id)}>
                    {open === s.id ? "Hide scene" : "Read scene"}
                  </button>
                  <button type="button" className="underline" onClick={() => addToEdits(s)}>
                    Add to my chosen edits
                  </button>
                  <button type="button" className="underline" onClick={() => void navigator.clipboard.writeText(s.scene)}>
                    Copy
                  </button>
                  <button type="button" className="text-black/55 underline" onClick={() => remove(s)}>
                    Delete
                  </button>
                </div>
                {open === s.id && (
                  <div className="mt-2 max-h-96 overflow-y-auto whitespace-pre-wrap rounded bg-black/[0.03] p-3 font-serif leading-relaxed">
                    {s.scene}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" onClick={refresh} className="mt-3 text-xs text-black/55 underline">
        Refresh suggestions
      </button>
    </section>
  );
}
