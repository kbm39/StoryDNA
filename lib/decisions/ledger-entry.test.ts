import { test } from "node:test";
import assert from "node:assert/strict";
import { isLedgerEligible, ledgerEntryForDecision, retiresLedgerEntry } from "./ledger-entry.ts";

const base = {
  bookTitle: "Price of Redemption",
  versionLabel: "Price of Redemption REVISED-29",
  expertKey: "literary_agent",
  findingKey: "t:abc",
  findingTitle: "James never earns the climactic confrontation",
  excerpt: null,
  chosenText: null,
  note: "The cellar standoff is the confrontation — keep it.",
  date: "2026-12-15",
};

test("a rejected story finding becomes a withdrawn-finding ledger entry", () => {
  const e = ledgerEntryForDecision({ ...base, decision: "rejected" })!;
  assert.equal(e.name, "Price of Redemption: James never earns the climactic confrontation");
  assert.equal(e.fields.Category, "Withdrawn finding");
  assert.equal(e.fields.Key, "t:abc");
  assert.ok(e.fields.Detail.startsWith("Rejected; leave as is."));
  assert.ok(e.fields.Detail.includes("Reasoning: The cellar standoff is the confrontation, keep it."));
  assert.ok(!/[–—]/.test(e.fields.Detail));
});

test("accepted sentence polish is not logged; accepted story changes and line rejections are", () => {
  assert.equal(isLedgerEligible("accepted", "line_editor"), false);
  assert.equal(isLedgerEligible("accepted_modified", "humanizer"), false);
  assert.equal(isLedgerEligible("rejected", "line_editor"), true);
  assert.equal(isLedgerEligible("accepted", "developmental_editor"), true);
  assert.equal(isLedgerEligible("deferred", "developmental_editor"), false);
  assert.equal(isLedgerEligible("raised_again", "medical_expert"), false);
  assert.equal(ledgerEntryForDecision({ ...base, expertKey: "line_editor", decision: "accepted" }), null);
});

test("accepted with changes records the new text", () => {
  const e = ledgerEntryForDecision({ ...base, expertKey: "medical_expert", decision: "accepted_modified", chosenText: "At the edge of the light from the van, it stopped.", excerpt: "small and moving and getting smaller" })!;
  assert.ok(e.fields.Detail.includes('New text: "At the edge of the light from the van, it stopped."'));
  assert.equal(e.fields.Anchor, "small and moving and getting smaller");
  assert.equal(e.fields.Category, "Accepted change");
});

test("reopened retires the entry", () => {
  assert.equal(retiresLedgerEntry("reopened"), true);
  assert.equal(retiresLedgerEntry("rejected"), false);
});
