import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildMedicalUserPrompt,
  MEDICAL_SYSTEM,
  medicalSettledFromBible,
  mergeInjuryLog,
  parseMedicalResult,
  stripDashes,
} from "./medical-expert.ts";

const passage = `Chapter 3

The round took Cole high in the thigh. Blood pulsed bright between his fingers.
Two minutes later he was sprinting across the courtyard, vaulting the wall without a limp.
Reyes cinched the tourniquet and wrote the time on his forehead.`;

test("system prompt keeps the house rules", () => {
  assert.doesNotMatch(MEDICAL_SYSTEM, /[—–]/);
  assert.match(MEDICAL_SYSTEM, /Never add doses/);
  assert.match(MEDICAL_SYSTEM, /INJURY LOG/);
});

test("keeps findings whose quote is in the passage and drops the rest", () => {
  const raw = JSON.stringify({
    findings: [
      {
        chapter: "Chapter 3",
        topic: "recovery too fast",
        verdict: "stretch",
        quote: "Two minutes later he was sprinting across the courtyard, vaulting the wall without a limp.",
        why: "A thigh wound with arterial bleeding would put him on the ground — not over a wall.",
        real: "Bright, pulsing blood means an artery; he would be in shock within minutes.",
        keep: "the courtyard chase",
        fixes: [
          "Two minutes later he was dragging himself across the courtyard, leaving a dark smear on the stones.",
          "Note: Should Reyes treat him before the escape, so he can move?",
        ],
      },
      { chapter: "Chapter 3", topic: "invented", verdict: "wrong", quote: "Not in the book at all.", fixes: ["x"] },
      { chapter: "Chapter 3", topic: "no fixes", verdict: "wrong", quote: "Blood pulsed bright between his fingers.", fixes: [] },
      { chapter: "Chapter 3", topic: "bad verdict", verdict: "fine", quote: "Reyes cinched the tourniquet", fixes: ["y"] },
    ],
    injuries: [{ character: "Cole", injury: "gunshot wound, left thigh", chapter: "Chapter 3", status: "tourniquet on" }],
    strengths: ["Chapter 3: writing the tourniquet time on the forehead is real field practice"],
  });
  const r = parseMedicalResult(raw, passage, "t");
  assert.equal(r.findings.length, 1);
  const f = r.findings[0]!;
  assert.equal(f.severity, "medium");
  assert.equal(f.title, "Recovery too fast");
  assert.doesNotMatch(f.observation, /[—–]/);
  assert.match(f.recommendation, /What would really happen/);
  assert.match(f.recommendation, /Keep: the courtyard chase/);
  assert.equal(f.suggested_alternatives.length, 2);
  assert.match(f.suggested_alternatives[1]!, /^Note:/);
  assert.equal(r.injuries.length, 1);
  assert.equal(r.strengths.length, 1);
});

test("orders findings wrong first", () => {
  const raw = JSON.stringify({
    findings: [
      { verdict: "plausible but unusual", topic: "a", quote: "Reyes cinched the tourniquet", fixes: ["Reyes cranked the tourniquet"] },
      { verdict: "wrong", topic: "b", quote: "Blood pulsed bright between his fingers.", fixes: ["Blood welled between his fingers."] },
    ],
  });
  const r = parseMedicalResult(raw, passage, "t");
  assert.deepEqual(r.findings.map((f) => f.severity), ["high", "low"]);
});

test("survives junk output", () => {
  const r = parseMedicalResult("I could not do it.", passage, "t");
  assert.deepEqual(r, { findings: [], injuries: [], strengths: [] });
});

test("injury log merges, newest status wins", () => {
  const merged = mergeInjuryLog(
    [{ character: "Cole", injury: "Gunshot wound, left thigh", chapter: "Chapter 3", status: "tourniquet on" }],
    [
      { character: "cole", injury: "gunshot wound,  left thigh", chapter: "Chapter 3", status: "stitched, limping" },
      { character: "Ari", injury: "concussion", chapter: "Chapter 5", status: "headaches" },
    ],
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0]!.status, "stitched, limping");
});

test("prompt carries the injury log and settled decisions", () => {
  const p = buildMedicalUserPrompt({
    batchLabel: "Chapters 5 to 6",
    chapterText: "text",
    settledDecisions: ["Cole heals fast: author's choice"],
    injuryLog: [{ character: "Cole", injury: "thigh wound", chapter: "Chapter 3", status: "limping" }],
  });
  assert.match(p, /Cole: thigh wound \(Chapter 3\); now limping/);
  assert.match(p, /Cole heals fast/);
});

test("bible filter keeps only medical rules", () => {
  const lines = medicalSettledFromBible([
    { kind: "rule", name: "Cole's scar", fields: { Detail: "Scar on left forearm from Kandahar" } },
    { kind: "rule", name: "Dialogue", fields: { Detail: "Fragments are voice", Category: "Style" } },
    { kind: "character", name: "Nurse", fields: {} },
  ]);
  assert.deepEqual(lines, ["Cole's scar: Scar on left forearm from Kandahar"]);
});

test("stripDashes replaces dashes with commas", () => {
  assert.equal(stripDashes("He fell — hard."), "He fell, hard.");
  assert.equal(stripDashes("Wait -- no."), "Wait, no.");
});
