import { test } from "node:test";
import assert from "node:assert/strict";
import { findingsFromReviewJson } from "../editor-in-chief/consolidate.ts";
import {
  batchSubjects,
  buildComparePrompt,
  groupFacts,
  ledgerWindows,
  parseConflicts,
  parseExtracted,
  quoteHash,
  subjectKey,
  subjectsToCompare,
  type LedgerFact,
} from "./ledger.ts";
import { buildRecheckPrompt, locateFixedPassages, parseRecheck } from "./recheck.ts";
import { fixedReview, lineReview, MIN_PROPOSALS, sortForReview } from "./review.ts";

const WINDOW = [
  "CHAPTER EIGHT",
  "Bruce Masters had been a cop for twenty-five years. Monique worked nights in the ER at Cedars.",
  "Detective Masters was fifty-two that spring.",
].join("\n\n");

test("parseExtracted keeps only facts quoted word for word, with their chapter", () => {
  const raw = JSON.stringify({
    facts: [
      { quote: "Bruce Masters had been a cop for twenty-five years", subject: "Bruce Masters", attribute: "rank_or_job", value: "cop 25 years" },
      { quote: "Bruce was a cop for thirty years", subject: "Bruce Masters", attribute: "rank_or_job", value: "cop 30 years" },
      { quote: "Monique worked nights in the ER at Cedars", subject: "Monique Masters", attribute: "place", value: "ER at Cedars" },
      { quote: "x", subject: "", attribute: "age", value: "" },
    ],
  });
  const facts = parseExtracted(raw, WINDOW, () => "CHAPTER EIGHT");
  assert.equal(facts.length, 2);
  assert.equal(facts[0]!.locator, "CHAPTER EIGHT");
  assert.equal(parseExtracted("not json", WINDOW, () => null).length, 0);
});

test("subjects group across titles and short names", () => {
  assert.equal(subjectKey("Detective Masters"), "masters");
  const f = (subject: string, quote: string): LedgerFact => ({ quote, subject, attribute: "age", value: "x", locator: null });
  const groups = groupFacts([f("Bruce Masters", "a one"), f("Bruce", "a two"), f("Monique", "a three")]);
  assert.deepEqual([...groups.keys()].sort(), ["bruce masters", "monique"]);
  assert.equal(groups.get("bruce masters")!.length, 2);
  assert.deepEqual(subjectsToCompare(groups, "monique worked at cedars"), ["bruce masters", "monique"]);
  assert.deepEqual(subjectsToCompare(groups, ""), ["bruce masters"]);
  assert.deepEqual(batchSubjects(["a", "b", "c"], 2), [["a", "b"], ["c"]]);
});

test("parseConflicts needs both sides quoted, and never trusts an unverified bible entry", () => {
  const facts: LedgerFact[] = [
    { quote: "Bruce Masters had been a cop for twenty-five years", subject: "Bruce Masters", attribute: "rank_or_job", value: "25 years", locator: "CHAPTER EIGHT" },
    { quote: "Bruce had twenty-two years on the force", subject: "Bruce Masters", attribute: "rank_or_job", value: "22 years", locator: "CHAPTER TWO" },
  ];
  const groups: Array<[string, LedgerFact[]]> = [["bruce masters", facts]];
  const evidence = [
    { label: "Justice Through His Eyes, CHAPTER 3", text: "Bruce had been on the job twenty-two years when James met him." },
    { label: "Story bible (unverified): Bruce Masters", text: "Bruce served thirty years." },
  ];
  const raw = JSON.stringify({
    conflicts: [
      { quote: facts[0]!.quote, other_quote: facts[1]!.quote, other_source: "x", why: "Twenty-five years here — twenty-two earlier." },
      { quote: facts[1]!.quote, other_quote: "Bruce served thirty years.", other_source: "bible", why: "Bible says thirty." },
      { quote: "Not in the ledger at all", other_quote: facts[1]!.quote, other_source: "x", why: "No." },
    ],
  });
  const out = parseConflicts(raw, groups, evidence);
  assert.equal(out.length, 1);
  assert.equal(out[0]!.other_source, "CHAPTER TWO");
  assert.doesNotMatch(out[0]!.why, /[—–]/);

  const fromBook = parseConflicts(
    JSON.stringify({ conflicts: [{ quote: facts[0]!.quote, other_quote: "Bruce had been on the job twenty-two years", other_source: "E1", why: "Book one says twenty-two." }] }),
    groups,
    evidence,
  );
  assert.equal(fromBook[0]!.other_source, "Justice Through His Eyes, CHAPTER 3");
  assert.match(buildComparePrompt({ title: "PoR", textLabel: "the current draft", groups, evidence }), /SUBJECT: Bruce Masters/);
});

test("lineReview gives a stable key and at least three proposals", () => {
  const c = { subject: "Bruce Masters", attribute: "age", quote: "Detective Masters was fifty-two that spring.", locator: "CHAPTER EIGHT", other_quote: "Bruce, forty-nine", other_source: "CHAPTER TWO", why: "Two ages." };
  const a = lineReview(c, quoteHash);
  const b = lineReview(c, quoteHash);
  assert.equal(a.item.item_key, b.item.item_key);
  assert.equal(a.check.target, "line");
  assert.equal(a.item.excerpt, c.quote);
  assert.ok(a.item.proposals.length >= MIN_PROPOSALS);
  assert.match(a.item.finding_title, /Bruce Masters: age/);
});

test("ledgerWindows splits on paragraphs within the limit", () => {
  const text = Array.from({ length: 10 }, (_, i) => `Paragraph ${i} `.repeat(20)).join("\n\n");
  const w = ledgerWindows(text, 600);
  assert.ok(w.length > 1);
  assert.ok(w.every((x) => x.length <= 900));
  assert.equal(w.join("\n\n").replace(/\s+/g, " "), text.replace(/\s+/g, " "));
});

test("revised passages are found in the draft and rechecked in place", () => {
  const [f] = findingsFromReviewJson("line_editor", [
    {
      title: "Weak verb",
      observation: "Tighten it.",
      manuscript_evidence: [{ excerpt: "Monique was working nights at the hospital.", locator: "Chapter 8" }],
      suggested_alternatives: ["Monique worked nights in the ER at Cedars."],
    },
  ]);
  const draft = WINDOW;
  const found = locateFixedPassages([f!], draft, () => [], () => "CHAPTER EIGHT");
  assert.equal(found.length, 1);
  assert.equal(found[0]!.now, "Monique worked nights in the ER at Cedars.");
  assert.match(found[0]!.context, /fifty-two that spring/);
  assert.equal(locateFixedPassages([f!], "Nothing like it here.", () => [], () => null).length, 0);

  const evidence = [{ label: "Book One, CHAPTER 1", text: "Monique worked days at St. Mary's." }];
  assert.match(buildRecheckPrompt({ title: "PoR", items: found, evidence }), /Revised wording: Monique worked nights/);
  const raw = JSON.stringify({
    issues: [
      { ref: f!.ref, kind: "flow", quote: "Detective Masters was fifty-two that spring.", why: "The next line jumps to Bruce — no transition." },
      { ref: f!.ref, kind: "fact", quote: "Monique worked nights in the ER at Cedars.", why: "Book one has her at St. Mary's.", evidence_quote: "Monique worked days at St. Mary's.", evidence_source: "x" },
      { ref: f!.ref, kind: "fact", quote: "Monique worked nights in the ER at Cedars.", why: "Unproven.", evidence_quote: "She never worked nights.", evidence_source: "x" },
      { ref: f!.ref, kind: "flow", quote: "Words not in the draft at all.", why: "No." },
    ],
  });
  const issues = parseRecheck(raw, found, evidence);
  assert.equal(issues.length, 2);
  assert.doesNotMatch(issues[0]!.why, /[—–]/);
  assert.equal(issues[1]!.evidence_source, "Book One, CHAPTER 1");

  const r = fixedReview(issues[0]!, f!, () => "fk", quoteHash, "CHAPTER EIGHT");
  assert.equal(r.item.verdict, "flow");
  assert.equal(r.check.target, "fixed");
  assert.ok(r.item.proposals.length >= MIN_PROPOSALS);
  const sorted = sortForReview([{ ...r.item }, { ...lineReview({ subject: "A", attribute: "age", quote: "q", locator: null, other_quote: "o", other_source: "s", why: "w" }, quoteHash).item }]);
  assert.equal(sorted[0]!.verdict, "contradicted");
});

test("screen fixes replace one line of the script or one field of the season map", async () => {
  const { replaceInMap, replaceInText, quoteInMap, adaptationChoices, screenReview, actIndex, mapStrings } = await import("./screen.ts");
  const map = {
    logline: "A cop and his partner hunt a ghost.",
    pitch: "Bruce Masters, a twenty-year veteran, joins James.",
    episodes: [],
    arcs: [],
    characters: [{ name: "Tommy", recommendation: "combine" as const, with: "Rafi", reason: "Same role." }],
    hard_to_film: [],
    costly: [],
  };
  assert.ok(quoteInMap(map, "Bruce Masters, a twenty-year veteran"));
  assert.ok(!quoteInMap(map, "hunt a ghost. Bruce Masters"), "a quote across two fields cannot be fixed in one place");
  const next = replaceInMap(map, "a twenty-year veteran", "a twenty-two-year veteran")!;
  assert.equal(next.pitch, "Bruce Masters, a twenty-two-year veteran, joins James.");
  assert.equal(map.pitch, "Bruce Masters, a twenty-year veteran, joins James.", "the original is not changed");
  assert.equal(replaceInMap(map, "not there at all", "x"), null);
  assert.equal(replaceInText("BRUCE\nI've got   twenty years.", "I've got twenty years.", "I've got twenty-two years."), "BRUCE\nI've got twenty-two years.");
  assert.equal(adaptationChoices(map), "Tommy: combine with Rafi");
  assert.equal(actIndex("act:2"), 2);
  assert.equal(actIndex("map"), null);
  assert.equal(mapStrings(map).length, 6);
  const r = screenReview({ subject: "Bruce", attribute: "age", quote: "a twenty-year veteran", locator: "the season map", other_quote: "twenty-two years", other_source: "Book 1", why: "Book one says twenty-two." }, "map");
  assert.match(r.item.item_key, /^screen:map:/);
  assert.ok(r.item.proposals.length >= MIN_PROPOSALS);
});

test("a subject with many statements keeps every different value in the comparison", async () => {
  const { distinctFacts } = await import("./ledger.ts");
  const many: LedgerFact[] = [
    ...Array.from({ length: 60 }, (_, i) => ({ quote: `Bruce, fifty-two, said line ${i}`, subject: "Bruce", attribute: "age" as const, value: "52", locator: null })),
    { quote: "Bruce, forty-nine, said", subject: "Bruce", attribute: "age", value: "49", locator: "CHAPTER 30" },
  ];
  const d = distinctFacts(many);
  assert.equal(d.length, 2);
  const prompt = buildComparePrompt({ title: "PoR", textLabel: "the draft", groups: [["bruce", many]], evidence: [] });
  assert.match(prompt, /forty-nine/);
});

test("a subject with more distinct facts than one comparison holds is split, keeping its first facts in every part", async () => {
  const { expandGroups } = await import("./ledger.ts");
  const facts: LedgerFact[] = Array.from({ length: 150 }, (_, i) => ({ quote: `q${i} words here`, subject: "Bruce", attribute: "event" as const, value: `v${i}`, locator: null }));
  const out = expandGroups(new Map([["bruce", facts]]), 80);
  assert.deepEqual([...out.keys()], ["bruce", "bruce#2", "bruce#3"]);
  const covered = new Set([...out.values()].flat().map((f) => f.value));
  assert.equal(covered.size, 150);
  for (const part of out.values()) {
    assert.ok(part.length <= 80);
    assert.equal(part[0]!.value, "v0");
  }
});

test("a span edit in a script changes only the flagged passage, not an earlier copy of the same words", async () => {
  const { replaceInText } = await import("./screen.ts");
  const act = "BRUCE\nI'm twenty years in.\n\nLATER\n\nBRUCE\nI'm twenty years in, James. Twenty.";
  const passage = "I'm twenty years in, James. Twenty.";
  const out = replaceInText(act, passage, "twenty-two years", "twenty years")!;
  assert.equal(out, "BRUCE\nI'm twenty years in.\n\nLATER\n\nBRUCE\nI'm twenty-two years in, James. Twenty.");
  assert.equal(replaceInText(act, passage, "x", "not in the passage"), null);
});
