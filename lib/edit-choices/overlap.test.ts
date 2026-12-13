import assert from "node:assert/strict";
import { test } from "node:test";
import { dedupeChoices, passageInDraft, passagesOverlap } from "./overlap.ts";

test("same, nested and shared-sentence passages overlap", () => {
  assert.ok(passagesOverlap("His knees ached.", "his knees  ached."));
  assert.ok(passagesOverlap("He stood. His knees ached from the long night on the floor.", "His knees ached from the long night on the floor."));
  assert.ok(
    passagesOverlap(
      "She said nothing. He didn't say anything either, not for a long time.",
      "He didn't say anything either, not for a long time. The kettle clicked off.",
    ),
  );
  assert.ok(!passagesOverlap("The kettle clicked off in the empty kitchen.", "Dalia stared at the window for an hour."));
});

test("curly quotes and spacing do not hide a passage in the draft", () => {
  assert.ok(passageInDraft("“Kaddish,” she said.", 'Then: "Kaddish,"  she said. Silence.'));
  assert.ok(!passageInDraft("A line that was rewritten.", "The new line is here."));
});

test("keeps the latest choice for each passage, in chosen order", () => {
  const choices = [
    { id: "a", before_text: "His knees ached. His body ached." },
    { id: "b", before_text: "The kettle clicked off." },
    { id: "c", before_text: "His body ached." },
  ];
  const r = dedupeChoices(choices);
  assert.deepEqual(r.kept.map((c) => c.id), ["b", "c"]);
  assert.equal(r.dropped[0]!.choice.id, "a");
  assert.equal(r.dropped[0]!.keptInstead.id, "c");
});
