import assert from "node:assert/strict";
import { test } from "node:test";
import { editAlreadyInDraft, recommendedAlternative, recommendedIndex } from "./recommended.ts";

test("the first usable option is recommended by default", () => {
  assert.equal(recommendedIndex({ suggested_alternatives: ["A fix.", "Another fix."] }), 0);
  assert.equal(recommendedAlternative({ suggested_alternatives: ["A fix.", "Another fix."] }), "A fix.");
});

test("an explicit recommended index wins when it points at a real option", () => {
  assert.equal(recommendedIndex({ suggested_alternatives: ["A.", "B."], recommended_alternative: 1 }), 1);
  assert.equal(recommendedIndex({ suggested_alternatives: ["A.", "B."], recommended_alternative: 5 }), 0);
});

test("notes and blanks are never recommended", () => {
  assert.equal(recommendedIndex({ suggested_alternatives: ["Note: no change needed.", "B."] }), 1);
  assert.equal(recommendedIndex({ suggested_alternatives: ["Note: keep it."] }), null);
  assert.equal(recommendedIndex({ suggested_alternatives: [] }), null);
  assert.equal(recommendedIndex({ suggested_alternatives: ["  ", "B."] }), 0);
});

test("an added sentence already in the draft is recognized", () => {
  const draft = "We figure out what leverage we have. Men who take Castellano’s money scare easier. And we pray.";
  assert.ok(
    editAlreadyInDraft(
      "We figure out what leverage we have.",
      "We figure out what leverage we have. Men who take Castellano’s money scare easier.",
      draft,
    ),
  );
  assert.ok(!editAlreadyInDraft("We figure out what leverage we have.", "We find leverage.", draft));
  assert.ok(!editAlreadyInDraft("And we pray.", "And we pray. Hard.", draft));
});
