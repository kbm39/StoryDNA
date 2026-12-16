import { test } from "node:test";
import assert from "node:assert/strict";
import { findingsFromEditorialIssues } from "./consolidate.ts";
import {
  buildWalkUserPrompt,
  evidenceForPriority,
  joinWarning,
  paragraphNumberOf,
  paragraphs,
  parseWalkAnswer,
  parseWalkCard,
} from "./walkthrough.ts";

const DRAFT = [
  "“Is there?” Bruce turned to him. “Because from where I’m standing, they look pretty similar.”",
  "“Vengeance destroys the one who takes it. Justice…” Father Nick paused, choosing his words carefully. “Justice can be a tool of redemption. If wielded correctly.”",
  "He stared at the notebook.",
  "Rafi breathed out, slow, and found Castellano’s shape in the reticle, small and moving and getting smaller.",
].join("\n\n");
const paras = paragraphs(DRAFT);
const priority = { rank: 7, title: "Theme stated aloud", level: "scene" as const, why: "w", owner: "Line Editor", author_action: "a", refs: ["la-1"] };

test("join check catches a cut that leaves 'He' pointing at the wrong man", () => {
  const before = paras[1]!;
  const w = joinWarning(DRAFT, before, "");
  assert.match(w, /opens on "He"/);
  assert.equal(joinWarning(DRAFT, paras[3]!, paras[3]! + " More."), "", "a lengthening is not checked");
});

test("paragraph numbers ignore curly quotes", () => {
  assert.equal(paragraphNumberOf(paras, "\"Is there?\" Bruce turned to him."), 1);
  assert.equal(paragraphNumberOf(paras, "small and moving and getting smaller"), 4);
});

test("card options must quote the draft; a join problem loses the recommendation; Leave as is is always last", () => {
  const raw = JSON.stringify({
    verdict: { stance: "partly", why: "Mostly right — one line." },
    problem: { quote: "Justice can be a tool of redemption.", paragraph: 99, reader_stumbles: "x", conflicts_with: "y", severity: "major", severity_why: "z" },
    plan: { approach: "cut", keeps: "k", loses: "l", downstream: "d" },
    options: [
      { label: "Cut Father Nick's line", before: paras[1], after: "", recommended: true },
      { label: "Invented", before: "Text that is not in the book at all.", after: "x" },
      { label: "Stop the target", before: "small and moving and getting smaller.", after: "small and moving. At the edge of the light from the van, it stopped.", new_words: true },
    ],
  });
  const card = parseWalkCard(raw, { priority, draft: DRAFT, paras })!;
  assert.equal(card.problem.paragraph, 2, "paragraph comes from the draft, not the model");
  assert.equal(card.verdict.why, "Mostly right, one line.");
  assert.deepEqual(card.options.map((o) => o.label), ["Cut Father Nick's line", "Stop the target", "Leave as is"]);
  assert.ok(card.options[0]!.joinWarning);
  assert.equal(card.options[0]!.recommended, false);
  assert.equal(card.options[2]!.recommended, true);
  assert.equal(card.options[1]!.newWords, true);
});

test("evidence carries numbered paragraphs around the quoted passage", () => {
  const f = findingsFromEditorialIssues([{ text: "Father Nick states the theme of vengeance and justice.", area: null, severity: null, source_section: null, owning_reviewer: null }]);
  const ev = evidenceForPriority(paras, f);
  assert.ok(ev.includes("¶2:"));
  assert.ok(buildWalkUserPrompt({ title: "B", priority, findings: f, setAsideReasons: [], evidence: ev, decisions: [] }).includes("ITEM 7"));
});

test("an answer's option is kept only when its BEFORE is in the draft", () => {
  const ok = parseWalkAnswer(JSON.stringify({ reply: "Yes.", option: { label: "Ari in Russian", before: "He stared at the notebook.", after: "James stared at the notebook.", new_words: true } }), DRAFT);
  assert.equal(ok.option?.after, "James stared at the notebook.");
  const bad = parseWalkAnswer(JSON.stringify({ reply: "Yes.", option: { before: "Not in the book here.", after: "x" } }), DRAFT);
  assert.equal(bad.option, null);
});
