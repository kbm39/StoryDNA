import assert from "node:assert/strict";
import { test } from "node:test";
import { LE_SYSTEM } from "@/lib/law-enforcement-expert/law-enforcement-expert.ts";
import { MEDICAL_SYSTEM } from "@/lib/medical-expert/medical-expert.ts";
import { ROMANCE_SYSTEM } from "@/lib/romance-expert/romance-expert.ts";
import {
  buildScenePrompt,
  buildSceneSystem,
  cleanScene,
  INSERT_SUGGESTION_RULE,
  lastSentence,
  logLinesFromNotes,
  normalizeSceneLength,
  parseInsertNote,
  SCENE_EXPERTS,
} from "./scene-insert.ts";

test("the sparing insert rule reaches every suggesting expert", () => {
  for (const p of [ROMANCE_SYSTEM, MEDICAL_SYSTEM, LE_SYSTEM]) {
    assert.ok(p.includes(INSERT_SUGGESTION_RULE));
    assert.doesNotMatch(p, /[—–]/);
  }
  assert.match(INSERT_SUGGESTION_RULE, /At most one per passage/);
  assert.match(INSERT_SUGGESTION_RULE, /purpose/);
});

test("insert notes are read back with purpose and length", () => {
  const n = parseInsertNote(
    "Note: Insert a scene here (about 1,200 words; purpose: show Sloane choosing to trust him): They argue in the car, then she gives him the file. Want it written?",
  );
  assert.deepEqual(n, {
    words: 1200,
    purpose: "show Sloane choosing to trust him",
    outline: "They argue in the car, then she gives him the file.",
  });
  assert.deepEqual(parseInsertNote("Note: Insert a scene here: A briefing. Want it written?"), { words: 1200, purpose: "", outline: "A briefing." });
  assert.equal(parseInsertNote("Note: Check the unit name."), null);
  assert.equal(normalizeSceneLength(800), 600);
  assert.equal(normalizeSceneLength(1700), 2000);
});

test("each expert's scene system carries its limits and the house rules", () => {
  for (const key of Object.keys(SCENE_EXPERTS) as Array<keyof typeof SCENE_EXPERTS>) {
    const s = buildSceneSystem(key);
    assert.doesNotMatch(s, /[—–]/);
    assert.match(s, /No em dashes/);
  }
  assert.match(buildSceneSystem("romance_expert"), /under 18/);
  assert.match(buildSceneSystem("medical_expert"), /Never add doses/);
  assert.match(buildSceneSystem("us_law_enforcement"), /evade police/);
  assert.match(buildSceneSystem("military_expert"), /real instructions/);
  assert.equal(SCENE_EXPERTS.romance_expert.heat, true);
  assert.equal(SCENE_EXPERTS.developmental_editor.heat, false);
});

test("prompt, log and cleanup helpers", () => {
  const p = buildScenePrompt({ brief: "A briefing", words: 600, placement: "In Chapter 2", contextText: "x", logLines: ["Cole: thigh wound (Chapter 1); now limping"] });
  assert.doesNotMatch(p, /HEAT LEVEL/);
  assert.match(p, /Cole: thigh wound/);
  assert.match(buildScenePrompt({ heatLevel: "closed_door", brief: "b", words: 600, placement: "p", contextText: "x", logLines: [] }), /^HEAT LEVEL: CLOSED DOOR/);
  assert.equal(cleanScene("# Title\n\nShe ran — fast.\n\n\n\nGone."), "She ran, fast.\n\nGone.");
  assert.equal(lastSentence("First paragraph.\n\nHe left. The door shut behind him."), "The door shut behind him.");
  assert.deepEqual(logLinesFromNotes({ cases: [{ matter: "Hale", item: "warrant", chapter: "Ch 3", status: "signed" }] }), ["Hale: warrant (Ch 3); now signed"]);
});
