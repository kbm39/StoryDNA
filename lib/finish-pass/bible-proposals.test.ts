import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBiblePassPrompt, entriesTouchedBy, parseBiblePassProposals } from "./bible-proposals.ts";

const change = { before: "“Again,” Dalia said.", after: "Then Ari came on the line in a language Rafi didn't know. Katya answered him.", paragraph: 3535, chapter: "Chapter 29" };

test("entriesTouchedBy finds the character a change names", () => {
  const hit = entriesTouchedBy([change], [
    { kind: "character", name: "Katya", text: "Eleven-year-old Russian trafficking victim; seventeen girls rescued." },
    { kind: "location", name: "Venice Beach", text: "Boardwalk where nothing happens." },
  ]);
  assert.deepEqual(hit.map((e) => e.name), ["Katya"]);
  assert.ok(buildBiblePassPrompt("Price of Redemption", [change], hit).includes("¶3535"));
});

test("additions become proposed entries; alterations and defects become flags", () => {
  const raw = JSON.stringify({
    proposals: [
      { action: "add", kind: "character", name: "Katya", text: "Russian speaker — Ari calms her in Russian.", book_says: "Then Ari came on the line", paragraph: 3535, reason: "New in this pass." },
      { action: "bible_defect", name: "Katya", bible_says: "seventeen girls rescued", book_says: "All five are safe.", paragraph: 3721 },
      { action: "add", kind: "rule", name: "Bad kind", text: "x" },
    ],
  });
  const p = parseBiblePassProposals(raw, "Price of Redemption");
  assert.equal(p.length, 2);
  assert.equal(p[0]!.kind, "character");
  assert.ok(p[0]!.fields.Summary!.startsWith("Russian speaker, Ari calms her"));
  assert.equal(p[1]!.kind, "flag");
  assert.ok(p[1]!.fields.Detail!.includes("bible defect, not a manuscript defect"));
  assert.equal(p[1]!.fields.Where, "Price of Redemption, ¶3721");
});
