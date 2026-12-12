import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ACT_SYSTEM,
  actNames,
  cleanActText,
  estimatePages,
  normalizeOptions,
  OUTLINE_SYSTEM,
  parseOutline,
  parseScreenplay,
  parseSeasonMap,
  SEASON_MAP_SYSTEM,
  seasonMapMarkdown,
  tailOf,
  toFdx,
} from "./screen-adaptation.ts";

const chapters = [
  { index: 0, title: "Prologue", text: "Cole watched the convoy burn. He thought of his father, and of the promise he never kept." },
  { index: 1, title: "Chapter 1", text: "Ari met him at the airport in Tel Aviv." },
  { index: 2, title: "Chapter 2", text: "The safe house was empty." },
  { index: 3, title: "Chapter 3", text: "Three helicopters lifted off the deck at dawn." },
];

test("prompts keep the house rules", () => {
  for (const p of [SEASON_MAP_SYSTEM, OUTLINE_SYSTEM, ACT_SYSTEM]) assert.doesNotMatch(p, /[—–]|\s--\s/);
});

test("options are normalized", () => {
  assert.deepEqual(normalizeOptions({ format: "ongoing", runtime: "half_hour", platform: "network", episodeCount: 40 }), {
    format: "ongoing",
    runtime: "half_hour",
    platform: "network",
    episodeCount: 0,
  });
  assert.equal(normalizeOptions(null).format, "limited");
  assert.deepEqual(actNames("hour", "network"), ["TEASER", "ACT ONE", "ACT TWO", "ACT THREE", "ACT FOUR", "ACT FIVE"]);
});

test("season map covers every chapter once and drops invented quotes", () => {
  const raw = JSON.stringify({
    logline: "A soldier — broken — hunts the men who burned his convoy.",
    pitch: "Pitch.",
    episodes: [
      { number: 2, title: "Tel Aviv", chapters: [1, 9], summary: "s" },
      { number: 1, title: "Fire", chapters: [0], summary: "s" },
      { number: 3, title: "Empty", chapters: [1], summary: "dupe only" },
    ],
    arcs: [{ name: "Revenge", episodes: [1, 2, 7], description: "d" }],
    characters: [{ name: "Ari", recommendation: "EXPAND", reason: "r" }, { name: "Nobody" }],
    hard_to_film: [
      { chapter: 0, quote: "He thought of his father, and of the promise he never kept.", problem: "Inner thought.", options: ["A photo", "A call"] },
      { chapter: 0, quote: "Invented line.", problem: "Made up.", options: ["x"] },
      { chapter: 0, quote: "Cole watched the convoy burn.", problem: "No options.", options: [] },
    ],
    costly: [{ chapter: 3, scene: "Three helicopters", why: "Aircraft.", options: ["One helicopter, heard not seen"] }],
  });
  const map = parseSeasonMap(raw, chapters)!;
  assert.ok(map);
  assert.doesNotMatch(map.logline, /[—–]/);
  assert.deepEqual(map.episodes.map((e) => e.title), ["Fire", "Tel Aviv"]);
  assert.deepEqual(map.episodes.map((e) => e.number), [1, 2]);
  const all = map.episodes.flatMap((e) => e.chapters).sort();
  assert.deepEqual(all, [0, 1, 2, 3]);
  assert.deepEqual(map.arcs[0]!.episodes, [1, 2]);
  assert.equal(map.characters.length, 1);
  assert.equal(map.characters[0]!.recommendation, "expand");
  assert.equal(map.hard_to_film.length, 2);
  assert.equal(map.hard_to_film[1]!.quote, "");
  assert.equal(map.costly[0]!.chapter_title, "Chapter 3");
  const md = seasonMapMarkdown("Hold Fast", map, normalizeOptions(null), "December 12, 2026");
  assert.match(md, /Leave as is/);
  assert.doesNotMatch(md, /[—–]/);
});

test("season map rejects junk", () => {
  assert.equal(parseSeasonMap("no json", chapters), null);
  assert.equal(parseSeasonMap(JSON.stringify({ episodes: [{ chapters: [99] }] }), chapters), null);
});

test("outline maps beats onto the fixed act names", () => {
  const raw = JSON.stringify({ acts: [{ name: "Teaser", beats: ["Convoy burns"], chapters: [0, 7], ends_on: "fire" }, { beats: ["Airport"] }] });
  const o = parseOutline(raw, ["COLD OPEN", "ACT ONE", "ACT TWO"], [0, 1])!;
  assert.deepEqual(o.acts.map((a) => a.name), ["COLD OPEN", "ACT ONE", "ACT TWO"]);
  assert.deepEqual(o.acts[0]!.chapters, [0]);
  assert.deepEqual(o.acts[2]!.chapters, [0, 1]);
  assert.equal(parseOutline("{}", ["ACT ONE"], [0]), null);
});

const script = `Here is the act:

ACT ONE

EXT. KANDAHAR HIGHWAY - DAY

A convoy burns. Black smoke climbs.

COLE (V.O.)
I made a promise.

COLE
(quietly)
I'm coming back for you — all of you.
Every one.

SMASH CUT TO:

INT. BEN GURION AIRPORT - NIGHT

ARI
Welcome home...

END OF ACT ONE`;

test("cleans and parses a screenplay", () => {
  const clean = cleanActText(script, "ACT ONE");
  assert.ok(clean.startsWith("ACT ONE"));
  assert.doesNotMatch(clean, /[—–]/);
  const els = parseScreenplay(clean);
  assert.deepEqual(
    els.map((e) => e.type),
    ["act", "scene", "action", "character", "dialogue", "character", "parenthetical", "dialogue", "transition", "scene", "character", "dialogue", "end"],
  );
  assert.equal(els[7]!.text, "I'm coming back for you, all of you. Every one.");
  assert.ok(estimatePages(els) >= 1);
  const fdx = toFdx(els, ["HOLD FAST", "Episode 1"]);
  assert.match(fdx, /<Paragraph Type="Scene Heading"><Text>EXT. KANDAHAR HIGHWAY - DAY<\/Text>/);
  assert.match(fdx, /<Paragraph Type="Parenthetical"><Text>\(quietly\)<\/Text>/);
  assert.match(fdx, /I&apos;m|I'm/);
});

test("adds the act name when the model leaves it off", () => {
  assert.ok(cleanActText("INT. ROOM - DAY\n\nQuiet.", "TEASER").startsWith("TEASER\n\nINT. ROOM"));
});

test("tail starts on a whole element", () => {
  const t = tailOf("A".repeat(3000) + "\n\nCOLE\nHello.", 20);
  assert.equal(t, "COLE\nHello.");
});
