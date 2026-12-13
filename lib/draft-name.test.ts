import assert from "node:assert/strict";
import { test } from "node:test";
import { baseDraftName, draftFileName } from "./draft-name.ts";

test("version tags do not stack", () => {
  const stacked = "No_Mercy_REVISED-47 (Galleywright v2) (Galleywright v3).docx";
  assert.equal(baseDraftName(stacked), "No_Mercy_REVISED-47");
  assert.equal(draftFileName(stacked), "No_Mercy_REVISED-47 (Galleywright v3).docx");
  assert.equal(draftFileName(stacked, 4), "No_Mercy_REVISED-47 (Galleywright v4).docx");
  assert.equal(draftFileName("The Reckoning.docx"), "The Reckoning.docx");
  assert.equal(baseDraftName("Book (StoryDNA v2).docx"), "Book");
});
