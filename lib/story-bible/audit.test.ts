import { test } from "node:test";
import assert from "node:assert/strict";
import type { AskBook } from "./ask.ts";
import {
  auditBatches,
  auditEvidence,
  buildAuditPrompt,
  countsAsProof,
  entryTerms,
  parseAudit,
  verifyOnConfirm,
  type AuditEntry,
} from "./audit.ts";

const TEXT = [
  "CHAPTER ONE",
  "Bruce Masters had been a cop for twenty-five years.",
  "Sofia turned seven that spring and asked Rafi for a bike.",
].join("\n\n");
const books: AskBook[] = [{ title: "Price of Redemption", order: 2, text: TEXT, chapters: [{ title: "CHAPTER ONE", start: 0, end: TEXT.length }] }];

const entries: AuditEntry[] = [
  { id: "e1", kind: "character", name: "Bruce Masters", fields: { Summary: "LAPD detective with 25 years on the force." } },
  { id: "e2", kind: "character", name: "Sofia Rodriguez", fields: { Summary: "Rafi's daughter, age five." } },
  { id: "e3", kind: "location", name: "Malibu safe house", fields: { Summary: "Owned by Ari." } },
];

test("countsAsProof accepts only backed entries and the author's decisions", () => {
  assert.ok(countsAsProof("supported"));
  assert.ok(countsAsProof("author_decision"));
  for (const v of ["partly", "contradicted", "not_found", null, undefined]) assert.ok(!countsAsProof(v));
});

test("entryTerms and auditEvidence find the passages an entry depends on", () => {
  assert.ok(entryTerms(entries[0]!).includes("Bruce"));
  const passages = auditEvidence(books, [entries[0]!, entries[1]!]);
  assert.equal(passages.length, 2);
  const prompt = buildAuditPrompt({ seriesTitle: "JTHE", entries: [entries[0]!], passages });
  assert.match(prompt, /\[e1\] character: Bruce Masters/);
  assert.match(prompt, /\[P1\] Price of Redemption, CHAPTER ONE/);
  assert.equal(auditBatches(entries, 2).length, 2);
});

test("parseAudit keeps quoted verdicts, downgrades unquoted ones and fills in missing entries", () => {
  const passages = auditEvidence(books, entries);
  const raw = JSON.stringify({
    results: [
      { id: "e1", verdict: "supported", quote: "Bruce Masters had been a cop for twenty-five years.", source: "x", why: "Backed — 25 years." },
      { id: "e2", verdict: "contradicted", quote: "Sofia turned seven that spring", source: "x", why: "She is seven, not five." },
      { id: "e3", verdict: "supported", quote: "Ari bought the Malibu house in 2019.", source: "x", why: "made up" },
    ],
  });
  const r = parseAudit(raw, entries, passages);
  assert.deepEqual(r.map((x) => x.verification), ["supported", "contradicted", "not_found"]);
  assert.equal(r[0]!.source, "Price of Redemption, CHAPTER ONE");
  assert.doesNotMatch(r[0]!.why, /[—–]/);
  assert.equal(r[2]!.quote, null);
  const missing = parseAudit("not json", entries, passages);
  assert.ok(missing.every((x) => x.verification === "not_found"));
});

test("verifyOnConfirm backs a proposal only when its passage is in the books", () => {
  assert.equal(verifyOnConfirm([{ excerpt: "Sofia turned seven that spring", locator: "Ch. 1" }], books).verification, "supported");
  assert.equal(verifyOnConfirm([{ excerpt: "Sofia turned five that winter" }], books).verification, "not_found");
  assert.equal(verifyOnConfirm([], books).verification, "not_found");
});
