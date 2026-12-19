"use client";

import { useEffect, useRef, useState } from "react";
import {
  createSeasonMap,
  deleteTeleplay,
  downloadSeasonMapDocx,
  downloadTeleplay,
  loadScreenAdaptation,
  rewriteLastAct,
  startTeleplay,
  writeNextAct,
  type SavedSeasonMap,
  type SavedTeleplay,
} from "@/app/actions/screen-adaptation.ts";
import {
  DEFAULT_OPTIONS,
  parseScreenplay,
  type AdaptationOptions,
  type ScreenProblem,
} from "@/lib/screen-adaptation/screen-adaptation.ts";
import { checkScreenFacts, loadScreenFactChecks, type ScreenFactCheck as FactCheckResult } from "@/app/actions/screen-fact-check.ts";
import type { ScreenPart } from "@/lib/fact-check/screen.ts";
import ScreenFactCheck from "./ScreenFactCheck.tsx";

function saveFile(base64: string, filename: string, mime: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <label className="text-sm">
      <span className="block text-xs text-black/60">{label}</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as T)}
        className="mt-1 rounded border border-black/15 bg-paper px-2 py-1"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function ScriptPreview({ text }: { text: string }) {
  const els = parseScreenplay(text);
  return (
    <div className="max-h-[32rem] overflow-y-auto rounded border border-black/10 bg-white p-4 font-mono text-[13px] leading-snug text-black">
      {els.map((e, i) => {
        switch (e.type) {
          case "act":
          case "end":
            return <p key={i} className="my-4 text-center underline">{e.text}</p>;
          case "scene":
            return <p key={i} className="mt-5 font-semibold">{e.text}</p>;
          case "character":
            return <p key={i} className="mt-3 pl-[38%]">{e.text}</p>;
          case "parenthetical":
            return <p key={i} className="pl-[30%] pr-[25%]">{e.text}</p>;
          case "dialogue":
            return <p key={i} className="pl-[20%] pr-[20%]">{e.text}</p>;
          case "transition":
            return <p key={i} className="mt-3 text-right">{e.text}</p>;
          default:
            return <p key={i} className="mt-3">{e.text}</p>;
        }
      })}
    </div>
  );
}

function Problems({ title, intro, list }: { title: string; intro: string; list: ScreenProblem[] }) {
  if (list.length === 0) return null;
  return (
    <section className="mb-5">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mb-2 text-xs text-black/55">{intro}</p>
      <ol className="space-y-3">
        {list.map((p, n) => (
          <li key={n} className="rounded border border-black/10 p-3 text-sm">
            <p className="font-medium">
              {n + 1}. {p.problem}
              {p.chapter_title && <span className="font-normal text-black/50"> ({p.chapter_title})</span>}
            </p>
            {p.quote && <p className="mt-1 border-l-2 border-black/15 pl-2 text-black/70">{p.quote}</p>}
            <ul className="mt-2 space-y-1">
              {p.options.map((o, i) => (
                <li key={i}>
                  <span className="font-medium">{String.fromCharCode(65 + i)}.</span> {o}
                </li>
              ))}
              <li className="text-black/55">
                <span className="font-medium">{String.fromCharCode(65 + p.options.length)}.</span> Leave as is.
              </li>
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * Screen Adaptation Expert: map the book into a season, then write any
 * episode as a teleplay, one act per request so each stays inside the
 * hosting time limit. Everything is saved as it is written.
 */
export default function ScreenAdaptationClient({ manuscriptId }: { manuscriptId: string }) {
  const [saved, setSaved] = useState<SavedSeasonMap | null>(null);
  const [teleplays, setTeleplays] = useState<SavedTeleplay[]>([]);
  const [currentVersionId, setCurrentVersionId] = useState<string | null>(null);
  const [options, setOptions] = useState<AdaptationOptions>(DEFAULT_OPTIONS);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const stopRef = useRef(false);
  // Fact checks of the season map and each teleplay act, keyed "passId|part".
  const [facts, setFacts] = useState<Record<string, FactCheckResult>>({});
  const [checking, setChecking] = useState<Record<string, boolean>>({});
  const factKey = (passId: string, part: ScreenPart) => `${passId}|${part}`;

  /** Check one season map or act against the books. Runs alongside writing; it never blocks it. */
  async function runFactCheck(passId: string, part: ScreenPart) {
    const key = factKey(passId, part);
    setChecking((c) => ({ ...c, [key]: true }));
    const res = await checkScreenFacts(passId, part).catch((e: unknown) => ({
      ok: false as const,
      error: e instanceof Error ? e.message : "The fact check failed.",
    }));
    setChecking((c) => ({ ...c, [key]: false }));
    if (res.ok) {
      const { ok: _ok, ...check } = res;
      void _ok;
      setFacts((f) => ({ ...f, [key]: check }));
    } else setStatus(`Fact check: ${res.error}`);
  }

  /** Reload after a fact check fix rewrote a line of the script. */
  async function reloadScripts() {
    const res = await loadScreenAdaptation(manuscriptId);
    if (res.ok) {
      setSaved(res.map);
      setTeleplays(res.teleplays);
    }
  }

  useEffect(() => {
    let live = true;
    loadScreenAdaptation(manuscriptId).then((res) => {
      if (!live) return;
      if (res.ok) {
        setSaved(res.map);
        setTeleplays(res.teleplays);
        setCurrentVersionId(res.currentVersionId);
        if (res.map) setOptions(res.map.options);
        const passIds = [...(res.map ? [res.map.id] : []), ...res.teleplays.map((t) => t.id)];
        void Promise.all(passIds.map((id) => loadScreenFactChecks(id).catch(() => null))).then((results) => {
          if (!live) return;
          setFacts((prev) => {
            const next = { ...prev };
            results.forEach((r, i) => {
              if (r?.ok) for (const c of r.checks) next[`${passIds[i]}|${c.part}`] = c;
            });
            return next;
          });
        });
      } else setStatus(res.error);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [manuscriptId]);

  const putTeleplay = (tp: SavedTeleplay) =>
    setTeleplays((prev) => [...prev.filter((t) => t.id !== tp.id), tp].sort((a, b) => a.episode - b.episode));

  async function mapSeason() {
    setBusy("map");
    setStatus("Reading the whole book and mapping the season. This takes one to four minutes; keep the page open.");
    const res = await createSeasonMap(manuscriptId, options).catch((e: unknown) => ({
      ok: false as const,
      error: e instanceof Error ? e.message : "The request failed.",
    }));
    if (res.ok) {
      setSaved(res.map);
      setTeleplays([]);
      setStatus(
        `Season mapped into ${res.map.map.episodes.length} episodes for about $${(res.map.cost_usd ?? 0).toFixed(2)}. Checking its facts against your books now.`,
      );
      void runFactCheck(res.map.id, "map");
    } else setStatus(res.error);
    setBusy(null);
  }

  async function writeEpisode(episode: number, from?: SavedTeleplay) {
    if (!saved) return;
    stopRef.current = false;
    setBusy(`ep${episode}`);
    setOpen(episode);
    let tp = from ?? teleplays.find((t) => t.episode === episode) ?? null;
    if (!tp) {
      setStatus(`Episode ${episode}: breaking the episode into acts…`);
      const res = await startTeleplay(saved.id, episode).catch((e: unknown) => ({
        ok: false as const,
        error: e instanceof Error ? e.message : "The request failed.",
      }));
      if (!res.ok) {
        setStatus(res.error);
        setBusy(null);
        return;
      }
      tp = res.teleplay;
      putTeleplay(tp);
    }
    let current: SavedTeleplay = tp;
    while (!current.complete) {
      if (stopRef.current) {
        setStatus(`Stopped after ${current.acts.length} of ${current.outline.acts.length} acts. Continue any time.`);
        break;
      }
      const next = current.outline.acts[current.acts.length];
      setStatus(`Episode ${episode}: writing ${next?.name ?? "the next act"} (${current.acts.length + 1} of ${current.outline.acts.length})…`);
      const res: Awaited<ReturnType<typeof writeNextAct>> = await writeNextAct(current.id).catch((e: unknown) => ({
        ok: false as const,
        error: e instanceof Error ? e.message : "The request failed.",
      }));
      if (!res.ok) {
        setStatus(`${res.error} Continue to retry from this act.`);
        break;
      }
      current = res.teleplay;
      putTeleplay(current);
      void runFactCheck(current.id, `act:${current.acts.length - 1}`);
      if (current.complete) setStatus(`Episode ${episode} is written: about ${current.pages} pages for about $${current.cost_usd.toFixed(2)}.`);
    }
    setBusy(null);
  }

  async function redoLastAct(tp: SavedTeleplay) {
    const res = await rewriteLastAct(tp.id);
    if (!res.ok) return setStatus(res.error);
    putTeleplay(res.teleplay);
    await writeEpisode(tp.episode, res.teleplay);
  }

  async function remove(tp: SavedTeleplay) {
    const res = await deleteTeleplay(tp.id);
    if (!res.ok) return setStatus(res.error);
    setTeleplays((prev) => prev.filter((t) => t.id !== tp.id));
    setStatus(`Episode ${tp.episode} teleplay deleted.`);
  }

  async function download(tp: SavedTeleplay, format: "docx" | "fdx") {
    const res = await downloadTeleplay(tp.id, format);
    if (!res.ok) return setStatus(res.error);
    saveFile(res.base64, res.filename, res.mime);
  }

  async function downloadMap() {
    if (!saved) return;
    const res = await downloadSeasonMapDocx(saved.id);
    if (!res.ok) return setStatus(res.error);
    saveFile(res.base64, res.filename, DOCX_MIME);
  }

  const running = busy !== null;
  const stale = saved && currentVersionId && saved.manuscript_version_id && saved.manuscript_version_id !== currentVersionId;
  const map = saved?.map;
  const chapterName = (i: number) => saved?.chapter_titles[i] ?? `Chapter index ${i}`;

  return (
    <div>
      <section className="mb-5 rounded-lg border border-accent/30 bg-paper p-3">
        <div className="flex flex-wrap items-end gap-3">
          <Choice
            label="Kind of series"
            value={options.format}
            disabled={running}
            onChange={(format) => setOptions({ ...options, format })}
            options={[
              { value: "limited", label: "Limited series (the whole book in one season)" },
              { value: "ongoing", label: "Ongoing series (season one)" },
            ]}
          />
          <Choice
            label="Episode length"
            value={options.runtime}
            disabled={running}
            onChange={(runtime) => setOptions({ ...options, runtime })}
            options={[
              { value: "hour", label: "One hour" },
              { value: "half_hour", label: "Half hour" },
            ]}
          />
          <Choice
            label="Where it airs"
            value={options.platform}
            disabled={running}
            onChange={(platform) => setOptions({ ...options, platform })}
            options={[
              { value: "streaming", label: "Streaming" },
              { value: "network", label: "Network TV (commercial act breaks)" },
            ]}
          />
          <Choice
            label="Episodes"
            value={String(options.episodeCount)}
            disabled={running}
            onChange={(v) => setOptions({ ...options, episodeCount: Number(v) })}
            options={[{ value: "0", label: "Let the expert decide" }, ...[4, 6, 8, 10, 12].map((n) => ({ value: String(n), label: String(n) }))]}
          />
          <button
            type="button"
            onClick={mapSeason}
            disabled={!loaded || running}
            className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {saved ? "Map the season again" : "Map the season"}
          </button>
          {saved && (
            <button type="button" onClick={downloadMap} disabled={running} className="text-sm underline disabled:opacity-50">
              Download the map as Word
            </button>
          )}
        </div>
        <p className="mt-2 text-xs text-black/55">
          The map reads the whole book once. A teleplay is written one act at a time from the chapters in that
          episode. Mapping again starts a new map; teleplays from the old map stay saved but are hidden.
        </p>
        {stale && (
          <p className="mt-2 text-sm">This map was made from an earlier draft. Map the season again to use your latest draft.</p>
        )}
        {status && <p className="mt-2 text-sm">{status}</p>}
      </section>

      {map && (
        <>
          <section className="mb-5">
            <h3 className="text-sm font-semibold">Logline</h3>
            <p className="text-sm">{map.logline}</p>
            <h3 className="mt-3 text-sm font-semibold">Pitch</h3>
            <p className="text-sm">{map.pitch}</p>
            {saved && (
              <ScreenFactCheck
                passId={saved.id}
                part="map"
                label="the season map"
                check={facts[factKey(saved.id, "map")] ?? null}
                checking={Boolean(checking[factKey(saved.id, "map")])}
                locked={busy === "map"}
                onRun={() => void runFactCheck(saved.id, "map")}
                onChange={(c) => setFacts((f) => ({ ...f, [factKey(saved.id, "map")]: c }))}
                onTextChanged={() => void reloadScripts()}
              />
            )}
          </section>

          <section className="mb-5">
            <h3 className="mb-2 text-sm font-semibold">Episodes</h3>
            <ol className="space-y-3">
              {map.episodes.map((e) => {
                const tp = teleplays.find((t) => t.episode === e.number);
                const thisBusy = busy === `ep${e.number}`;
                return (
                  <li key={e.number} className="rounded border border-black/10 p-3 text-sm">
                    <p className="font-medium">
                      Episode {e.number}: {e.title}
                    </p>
                    <p className="text-xs text-black/55">Adapts {e.chapters.map(chapterName).join(", ")}</p>
                    {e.summary && <p className="mt-1">{e.summary}</p>}
                    <dl className="mt-1 space-y-0.5 text-black/75">
                      {e.a_story && (
                        <div>
                          <dt className="inline font-medium">A story (main plot): </dt>
                          <dd className="inline">{e.a_story}</dd>
                        </div>
                      )}
                      {e.b_story && (
                        <div>
                          <dt className="inline font-medium">B story (second plot): </dt>
                          <dd className="inline">{e.b_story}</dd>
                        </div>
                      )}
                      {e.opening_image && (
                        <div>
                          <dt className="inline font-medium">Opening image: </dt>
                          <dd className="inline">{e.opening_image}</dd>
                        </div>
                      )}
                      {e.ending_hook && (
                        <div>
                          <dt className="inline font-medium">Ending hook: </dt>
                          <dd className="inline">{e.ending_hook}</dd>
                        </div>
                      )}
                    </dl>

                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      {thisBusy ? (
                        <button type="button" onClick={() => (stopRef.current = true)} className="rounded border border-black/20 px-2 py-1">
                          Stop after this act
                        </button>
                      ) : !tp ? (
                        <button
                          type="button"
                          onClick={() => writeEpisode(e.number)}
                          disabled={running}
                          className="rounded bg-accent px-2 py-1 font-medium text-white disabled:opacity-50"
                        >
                          Write this episode as a teleplay
                        </button>
                      ) : (
                        <>
                          <span className="text-black/60">
                            {tp.complete ? "Teleplay written" : `${tp.acts.length} of ${tp.outline.acts.length} acts written`}
                            {tp.pages > 0 && `, about ${tp.pages} pages`}, about ${tp.cost_usd.toFixed(2)}
                          </span>
                          {!tp.complete && (
                            <button type="button" onClick={() => writeEpisode(e.number)} disabled={running} className="underline disabled:opacity-50">
                              Continue writing
                            </button>
                          )}
                          {tp.acts.length > 0 && (
                            <>
                              <button type="button" onClick={() => setOpen(open === e.number ? null : e.number)} className="underline">
                                {open === e.number ? "Hide script" : "Read script"}
                              </button>
                              <button type="button" onClick={() => download(tp, "docx")} disabled={running} className="underline disabled:opacity-50">
                                Word
                              </button>
                              <button type="button" onClick={() => download(tp, "fdx")} disabled={running} className="underline disabled:opacity-50">
                                Final Draft
                              </button>
                              <button type="button" onClick={() => redoLastAct(tp)} disabled={running} className="text-black/55 underline disabled:opacity-50">
                                Rewrite the last act
                              </button>
                            </>
                          )}
                          <button type="button" onClick={() => remove(tp)} disabled={running} className="text-black/55 underline disabled:opacity-50">
                            Delete teleplay
                          </button>
                        </>
                      )}
                    </div>

                    {tp && open === e.number && (
                      <div className="mt-3">
                        <details className="mb-2">
                          <summary className="cursor-pointer text-xs text-black/60">Act outline</summary>
                          <ol className="mt-1 space-y-1 text-xs">
                            {tp.outline.acts.map((a) => (
                              <li key={a.name}>
                                <span className="font-medium">{a.name}:</span> {a.beats.join(" / ")}
                                {a.ends_on && <span className="text-black/55"> Ends on: {a.ends_on}</span>}
                              </li>
                            ))}
                          </ol>
                        </details>
                        {tp.acts.length > 0 && <ScriptPreview text={tp.acts.map((a) => a.text).join("\n\n")} />}
                        {tp.acts.map((a, i) => {
                          const part = `act:${i}` as ScreenPart;
                          const key = factKey(tp.id, part);
                          return (
                            <ScreenFactCheck
                              key={key}
                              passId={tp.id}
                              part={part}
                              label={a.name}
                              check={facts[key] ?? null}
                              checking={Boolean(checking[key])}
                              locked={thisBusy}
                              onRun={() => void runFactCheck(tp.id, part)}
                              onChange={(c) => setFacts((f) => ({ ...f, [key]: c }))}
                              onTextChanged={() => void reloadScripts()}
                            />
                          );
                        })}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>

          {map.arcs.length > 0 && (
            <section className="mb-5">
              <h3 className="mb-1 text-sm font-semibold">Storylines across the season</h3>
              <ul className="space-y-1 text-sm">
                {map.arcs.map((a) => (
                  <li key={a.name}>
                    <span className="font-medium">{a.name}</span>
                    <span className="text-black/55"> (episodes {a.episodes.join(", ")})</span>: {a.description}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {map.characters.length > 0 && (
            <section className="mb-5">
              <h3 className="mb-1 text-sm font-semibold">Characters</h3>
              <p className="mb-1 text-xs text-black/55">Proposals for the screen version. The novel stays as it is.</p>
              <ul className="space-y-1 text-sm">
                {map.characters.map((c) => (
                  <li key={c.name}>
                    <span className="font-medium">{c.name}:</span> {c.recommendation}
                    {c.recommendation === "combine" && c.with ? ` with ${c.with}` : ""}. {c.reason}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Problems
            title="Hard to film"
            intro="Passages that live inside a character's head or will not show on camera, with ways to put them on screen."
            list={map.hard_to_film}
          />
          <Problems
            title="Costly to shoot"
            intro="Scenes that would be expensive or hard to produce, with cheaper ways to keep the story beat."
            list={map.costly}
          />
        </>
      )}
    </div>
  );
}
