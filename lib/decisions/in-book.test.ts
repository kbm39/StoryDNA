import { test } from "node:test";
import assert from "node:assert/strict";
import { acceptancesNowInBook, bookTitleOf, editIsInDraft, waitsForBook, type ListedEdit } from "./in-book.ts";
import type { DecisionRecord } from "./decisions.ts";

const edit = (o: Partial<ListedEdit> = {}): ListedEdit => ({
  expert_key: "medical_expert",
  finding_id: "f1",
  finding_title: "Graze severity",
  before_text: "The round opened a shallow line across his arm.",
  after_text: "The round gouged a ragged line across his arm.",
  ...o,
});
const accepted = (o: Partial<DecisionRecord> = {}): DecisionRecord => ({
  finding_key: "q:1",
  finding_id: "f1",
  expert_key: "medical_expert",
  finding_title: "Graze severity",
  excerpt: "The round opened a shallow line across his arm.",
  decision: "accepted",
  chosen_text: "The round gouged a ragged line across his arm.",
  note: null,
  created_at: "2026-12-24T00:00:00Z",
  ...o,
});
const keys = (d: DecisionRecord[]) => d.map((x) => x.finding_key);

test("only an acceptance of new wording waits", () => {
  assert.equal(waitsForBook("accepted", "New words."), true);
  assert.equal(waitsForBook("accepted_modified", "[cut]"), true);
  assert.equal(waitsForBook("accepted", null), false);
  assert.equal(waitsForBook("accepted", "Note: move this scene."), false);
  assert.equal(waitsForBook("rejected", null), false);
  assert.equal(waitsForBook("suppressed", "x"), false);
});

test("an edit held back by the check is not settled", () => {
  assert.deepEqual(acceptancesNowInBook([accepted()], [], [edit()]), []);
});

test("an edit that went in is settled, and only that one", () => {
  const other = accepted({ finding_key: "q:2", finding_id: "f2", finding_title: "Knockout", excerpt: "He jerked awake in the metal chair.", chosen_text: "He came to in the metal chair." });
  assert.deepEqual(keys(acceptancesNowInBook([accepted(), other], [edit()], [])), ["q:1"]);
});

test("a plan with one edit still waiting is not settled", () => {
  const plan = accepted({ chosen_text: "Slow the reveal" });
  const second = edit({ before_text: "She already knew the answer to that.", after_text: "" });
  assert.deepEqual(acceptancesNowInBook([plan], [edit()], [second]), []);
  assert.deepEqual(keys(acceptancesNowInBook([plan], [edit(), second], [])), ["q:1"]);
});

test("one edit settles every finding it answered", () => {
  const twin = accepted({ finding_key: "q:3", expert_key: "military_expert", finding_id: "m9", finding_title: "Wound reads wrong", excerpt: "Another line entirely, elsewhere." });
  assert.deepEqual(keys(acceptancesNowInBook([accepted(), twin], [edit()], [])), ["q:1", "q:3"]);
});

test("rejections are never settled by an edit", () => {
  assert.deepEqual(acceptancesNowInBook([accepted({ decision: "rejected", chosen_text: null })], [edit()], []), []);
});

test("the uploaded draft proves an edit only when it shows it", () => {
  const e = edit();
  assert.equal(editIsInDraft(e, `One. ${e.after_text} Two.`), true);
  assert.equal(editIsInDraft(e, `One. ${e.before_text} Two.`), false);
  assert.equal(editIsInDraft(e, "One. The author wrote something else. Two."), false);
  assert.equal(editIsInDraft(e, ""), false);
  // The new words turn up elsewhere, but the old passage still stands.
  assert.equal(editIsInDraft(e, `${e.after_text} ${e.before_text}`), false);
});

test("cuts, additions and curly quotes", () => {
  const cut = edit({ after_text: "" });
  assert.equal(editIsInDraft(cut, "Nothing of it here."), true);
  assert.equal(editIsInDraft(cut, `Still here. ${cut.before_text}`), false);
  const add = edit({ before_text: "He raised the gun.", after_text: "He raised the gun, and it hurt." });
  assert.equal(editIsInDraft(add, "He raised the gun. Then he fired."), false);
  assert.equal(editIsInDraft(add, "He raised the gun, and it hurt. Then he fired."), true);
  const q = edit({ before_text: '"I don\'t know," he said.', after_text: '"I can\'t say," he said.' });
  assert.equal(editIsInDraft(q, "“I can’t say,” he said."), true);
});

test("drafts of one book share a title", () => {
  assert.equal(bookTitleOf("My_Book_REVISED-42"), "My Book");
  assert.equal(bookTitleOf("My_Book_REVISED-43 - Galleywright tracked changes"), "My Book");
  assert.equal(bookTitleOf("My Book"), "My Book");
  assert.equal(bookTitleOf("My_Book - Galleywright tracked changes"), "My Book");
  assert.equal(bookTitleOf("My Book (Galleywright v3) - Galleywright tracked changes (1)"), "My Book");
});
