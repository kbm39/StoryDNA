import assert from "node:assert/strict";
import { test } from "node:test";
import { baseDraftName, draftFileName, nextVersionTitle } from "./draft-name.ts";

test("version tags do not stack", () => {
  const stacked = "No_Mercy_REVISED-47 (Galleywright v2) (Galleywright v3).docx";
  assert.equal(baseDraftName(stacked), "No_Mercy_REVISED-47");
  assert.equal(draftFileName(stacked), "No_Mercy_REVISED-47 (Galleywright v3).docx");
  assert.equal(draftFileName(stacked, 4), "No_Mercy_REVISED-47 (Galleywright v4).docx");
  assert.equal(draftFileName("The Reckoning.docx"), "The Reckoning.docx");
  assert.equal(baseDraftName("Book (StoryDNA v2).docx"), "Book");
});

test("an uploaded draft takes the next revision number", () => {
  assert.equal(nextVersionTitle("Price_of_Redemption_REVISED-27", 2), "Price_of_Redemption_REVISED-28");
  assert.equal(nextVersionTitle("The Student REVISED-9", 3), "The Student REVISED-10");
  assert.equal(nextVersionTitle("Eleven Seconds Draft 03", 2), "Eleven Seconds Draft 04");
  assert.equal(nextVersionTitle("No_Mercy_v4", 5), "No_Mercy_v5");
  assert.equal(nextVersionTitle("The Price of Redemption - K.B. Martin", 6), "The Price of Redemption - K.B. Martin REVISED-6");
  assert.equal(nextVersionTitle("Price_of_Redemption 8.10", 2), "Price_of_Redemption 8.10 REVISED-2");
  assert.equal(nextVersionTitle("Not_Bad_For_A_Tuesday", 2), "Not_Bad_For_A_Tuesday_REVISED-2");
});
