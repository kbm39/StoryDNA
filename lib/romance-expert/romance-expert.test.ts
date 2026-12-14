import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildRomanceUserPrompt,
  heatLevelText,
  normalizeHeatLevel,
  parseRomanceResult,
  ROMANCE_KEY,
  ROMANCE_SYSTEM,
} from "./romance-expert.ts";

const passage = `Chapter 12

Sloane felt drawn to him in a way she couldn't explain.
They kissed.
Adrian's arm, still in the sling, pulled her close with both hands.`;

test("prompt keeps the limits and house rules", () => {
  assert.equal(ROMANCE_KEY, "romance_expert");
  assert.doesNotMatch(ROMANCE_SYSTEM, /[—–]/);
  assert.match(ROMANCE_SYSTEM, /Never write graphic sex/);
  assert.match(ROMANCE_SYSTEM, /under 18/);
  assert.match(ROMANCE_SYSTEM, /Choreography/);
});

test("heat level reaches the prompt and defaults safely", () => {
  assert.equal(normalizeHeatLevel("closed_door"), "closed_door");
  assert.equal(normalizeHeatLevel("anything else"), "sensual");
  const p = buildRomanceUserPrompt({ heatLevel: "closed_door", batchLabel: "Chapter 12", chapterText: "x", settledDecisions: [], caseLog: [] });
  assert.ok(p.startsWith(`HEAT LEVEL: ${heatLevelText("closed_door")}`));
  assert.match(heatLevelText("sensual"), /never describe sex acts/);
});

test("a choreography fix that expands the line is kept, and continuity is caught", () => {
  const raw = JSON.stringify({
    findings: [
      {
        chapter: "Chapter 12",
        topic: "kiss choreography",
        verdict: "stretch",
        quote: "They kissed.",
        why: "Two words skip the moment the reader waited eleven chapters for.",
        real: "Readers expect the first kiss to be staged: who closes the distance, the hesitation, the reaction.",
        keep: "the restraint",
        fixes: [
          "He stopped a hand's width from her. Sloane closed the last of it herself, and for a second neither of them breathed.",
        ],
      },
      {
        chapter: "Chapter 12",
        topic: "continuity",
        verdict: "wrong",
        quote: "Adrian's arm, still in the sling, pulled her close with both hands.",
        why: "His arm is in a sling, so he has one free hand.",
        real: "With one arm in a sling he can only reach with the other.",
        keep: "",
        fixes: ["Adrian pulled her close with his good arm, the sling caught between them."],
      },
    ],
    cases: [{ matter: "Sloane and Adrian", item: "first kiss", chapter: "Chapter 12", status: "together, unsure" }],
  });
  const r = parseRomanceResult(raw, passage, "t");
  assert.deepEqual(r.findings.map((f) => f.severity), ["high", "medium"]);
  assert.match(r.findings[0]!.issue_type, /^romance/);
  assert.equal(r.cases[0]!.item, "first kiss");
});

test("scene writer keeps the limits and cleans output", async () => {
  const { SCENE_SYSTEM, buildScenePrompt, cleanScene, normalizeSceneLength } = await import("./romance-expert.ts");
  assert.match(SCENE_SYSTEM, /Never write graphic sex/);
  assert.match(SCENE_SYSTEM, /under 18/);
  assert.match(ROMANCE_SYSTEM, /Insert scene/);
  const p = buildScenePrompt({ heatLevel: "closed_door", brief: "They argue, then almost kiss.", words: 600, placement: "In Chapter 9", contextText: "x", relationshipLog: [] });
  assert.match(p, /^HEAT LEVEL: CLOSED DOOR/);
  assert.match(p, /about 600 words/);
  assert.equal(cleanScene("## Scene\n\nShe waited — then left.\n\n\n\nHe stayed."), "She waited, then left.\n\nHe stayed.");
  assert.equal(normalizeSceneLength(9999), 1200);
});
