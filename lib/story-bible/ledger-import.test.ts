import { test } from "node:test";
import assert from "node:assert/strict";
import { ledgerRowsFromCsv, parseCsv } from "./ledger-import.ts";

const CSV = [
  "﻿Question,Decision,Reasoning,Date Decided,Status,Scope",
  '"PoR: Nobu scene reveals the attack","Keep order as is","Dramatic irony, ""deliberate""",December 15 2026,Settled,JTHE',
  'Old Zvi name,Renamed Oren,Ledger,October 30 2026,Superseded,Hold Fast',
  '"Multi\nline question",Keep — as is,,,"",',
  'Hold Fast only,Keep,,,Settled,Hold Fast',
  '"PoR: Nobu scene reveals the attack","Keep order as is",dup,,Settled,JTHE',
].join("\r\n");

test("parseCsv handles quotes, doubled quotes and newlines in fields", () => {
  const t = parseCsv('a,"b ""x""","c\nd"\n1,2,3');
  assert.deepEqual(t, [["a", 'b "x"', "c\nd"], ["1", "2", "3"]]);
});

test("ledgerRowsFromCsv keeps settled rows, drops superseded and duplicates, strips dashes", () => {
  const { rows, skipped } = ledgerRowsFromCsv(CSV);
  assert.deepEqual(rows.map((r) => r.name), ["PoR: Nobu scene reveals the attack", "Multi line question", "Hold Fast only"]);
  assert.equal(skipped, 2);
  assert.equal(rows[0]!.fields.Detail, 'Keep order as is Reasoning: Dramatic irony, "deliberate"');
  assert.equal(rows[1]!.fields.Detail, "Keep, as is");
  assert.equal(rows[0]!.fields.Scope, "JTHE");
});

test("scope filter keeps matching and unscoped rows only", () => {
  const { rows } = ledgerRowsFromCsv(CSV, { scopeFilter: ["JTHE", " "] });
  assert.deepEqual(rows.map((r) => r.name), ["PoR: Nobu scene reveals the attack", "Multi line question"]);
});

test("a file without Question and Decision columns is refused", () => {
  assert.match(ledgerRowsFromCsv("A,B\n1,2").error ?? "", /Question column/);
});

import { ledgerCsv } from "./ledger-import.ts";

test("ledgerCsv round-trips through the importer", () => {
  const csv = ledgerCsv([
    { name: 'PoR: "Two headshots"', fields: { Detail: "Keep, both on the page", Date: "2026-12-15", Scope: "Price of Redemption" }, status: "confirmed" },
    { name: "Old call", fields: { Detail: "Was settled" }, status: "rejected" },
  ]);
  const { rows, skipped } = ledgerRowsFromCsv(csv);
  assert.deepEqual(rows.map((r) => r.name), ['PoR: "Two headshots"']);
  assert.equal(rows[0]!.fields.Detail, "Keep, both on the page");
  assert.equal(skipped, 1);
});
