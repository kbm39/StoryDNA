import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildLawEnforcementUserPrompt,
  LAW_ENFORCEMENT_KEY,
  lawEnforcementSettledFromBible,
  LE_SYSTEM,
  mergeCaseLog,
  parseLawEnforcementResult,
} from "./law-enforcement-expert.ts";

const passage = `Chapter 7

Detective Mercer kicked the door before the judge had even read the affidavit.
Special Agent Reyes took over the homicide the moment she walked in; the county sheriff just nodded.
He read the suspect his rights after the interview was over.`;

test("prompt keeps house rules, scope and the safety line", () => {
  assert.equal(LAW_ENFORCEMENT_KEY, "us_law_enforcement");
  assert.doesNotMatch(LE_SYSTEM, /[—–]/);
  assert.match(LE_SYSTEM, /FBI, DEA, ATF, US Marshals Service, Homeland Security Investigations/);
  assert.match(LE_SYSTEM, /Never add step-by-step instructions/);
  assert.match(LE_SYSTEM, /CASE LOG/);
});

test("keeps quoted findings with fixes and the case log", () => {
  const raw = JSON.stringify({
    findings: [
      {
        chapter: "Chapter 7",
        topic: "jurisdiction",
        verdict: "wrong",
        quote: "Special Agent Reyes took over the homicide the moment she walked in; the county sheriff just nodded.",
        why: "A local murder stays with local police unless a federal crime is involved — readers who know this will balk.",
        real: "The FBI joins a homicide only with a federal hook, such as a kidnapping across state lines.",
        keep: "the sheriff's silent handover",
        fixes: [
          "Special Agent Reyes walked in with the kidnapping file, and the county sheriff, outranked by federal law, just nodded.",
          "Note: What federal crime gives the FBI this case?",
        ],
      },
      { verdict: "wrong", topic: "made up", quote: "Not in the chapter.", fixes: ["x"] },
    ],
    cases: [{ matter: "Hale homicide", item: "lead agency: FBI", chapter: "Chapter 7", status: "open" }],
    strengths: ["Chapter 7: the affidavit beat is real"],
  });
  const r = parseLawEnforcementResult(raw, passage, "t");
  assert.equal(r.findings.length, 1);
  assert.equal(r.findings[0]!.severity, "high");
  assert.match(r.findings[0]!.issue_type, /^law enforcement realism/);
  assert.doesNotMatch(r.findings[0]!.observation, /[—–]/);
  assert.equal(r.findings[0]!.suggested_alternatives.length, 2);
  assert.deepEqual(r.cases[0], { matter: "Hale homicide", item: "lead agency: FBI", chapter: "Chapter 7", status: "open" });
});

test("case log merges with the newest status", () => {
  const m = mergeCaseLog(
    [{ matter: "Hale homicide", item: "Search warrant, Elm St", chapter: "Chapter 6", status: "requested" }],
    [{ matter: "hale homicide", item: "search warrant,  Elm St", chapter: "Chapter 6", status: "signed" }],
  );
  assert.equal(m.length, 1);
  assert.equal(m[0]!.status, "signed");
});

test("prompt carries the case log", () => {
  const p = buildLawEnforcementUserPrompt({
    batchLabel: "Chapters 8 to 9",
    chapterText: "x",
    settledDecisions: [],
    caseLog: [{ matter: "Hale homicide", item: "arrest of Dorsey", chapter: "Chapter 7", status: "charged" }],
  });
  assert.match(p, /Hale homicide: arrest of Dorsey \(Chapter 7\); now charged/);
});

test("bible filter keeps law enforcement rules only", () => {
  const lines = lawEnforcementSettledFromBible([
    { kind: "rule", name: "Sloane's badge", fields: { Detail: "FBI special agent, Los Angeles field office" } },
    { kind: "rule", name: "Dialogue", fields: { Detail: "Fragments are voice" } },
  ]);
  assert.equal(lines.length, 1);
});
