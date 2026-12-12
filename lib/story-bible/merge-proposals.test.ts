import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeFields, mergeProposals } from "./merge-proposals.ts";

test("fields fill blanks, union lists and append new text once", () => {
  const out = mergeFields(
    { Status: "", Books: ["Book 1"], Summary: "Mossad officer." },
    { Status: "Alive", Books: ["Book 1", "Book 2"], Summary: "Wounded in the leg." },
  );
  assert.deepEqual(out, { Status: "Alive", Books: ["Book 1", "Book 2"], Summary: "Mossad officer. Wounded in the leg." });
  assert.equal(mergeFields({ Summary: "A. B." }, { Summary: "B." }).Summary, "A. B.");
});

test("a repeat proposal updates the existing entry; new ones insert once even if repeated in the batch", () => {
  const { updates, inserts } = mergeProposals(
    [{ id: "e1", kind: "character", name: "Ari Levinson", fields: { Summary: "Handler." }, evidence: [{ excerpt: "a" }] }],
    [
      { kind: "character", name: "ari  levinson", fields: { Status: "Alive" }, evidence: [{ excerpt: "b" }, { excerpt: "a" }] },
      { kind: "location", name: "Haifa", fields: { Summary: "Port." }, evidence: [{ excerpt: "c" }] },
      { kind: "location", name: "Haifa", fields: { Type: "City" }, evidence: [{ excerpt: "d" }] },
    ],
  );
  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0]!.fields, { Summary: "Handler.", Status: "Alive" });
  assert.deepEqual(updates[0]!.evidence.map((e) => e.excerpt), ["a", "b"]);
  assert.equal(inserts.length, 1);
  assert.deepEqual(inserts[0]!.fields, { Summary: "Port.", Type: "City" });
  assert.equal(inserts[0]!.evidence.length, 2);
});
