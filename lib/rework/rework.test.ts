import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReworkUserPrompt, contextAround, parseRework, reworkSystem } from "./rework.ts";

test("context window finds the passage despite curly quotes", () => {
  const text = `${"x".repeat(3000)} He said, “Run.” Then he ran. ${"y".repeat(3000)}`;
  const ctx = contextAround(text, 'He said, "Run." Then he ran.', 100)!;
  assert.match(ctx, /^\[\.\.\.\] x+ He said/);
  assert.match(ctx, /Then he ran\. y+ \[\.\.\.\]$/);
  assert.equal(contextAround(text, "nowhere in the book"), null);
});

test("parse strips dashes, drops options identical to the passage, keeps [CUT]", () => {
  const out = parseRework(
    "```json\n" +
      JSON.stringify({ reply: "Angrier — as asked.", options: ["He slammed the door — hard.", "  It wasn't fear.  ", "[CUT]"] }) +
      "\n```",
    "It wasn't fear.",
  )!;
  assert.equal(out.reply, "Angrier, as asked.");
  assert.deepEqual(out.options, ["He slammed the door, hard.", "[CUT]"]);
  assert.equal(parseRework("no json here", "x"), null);
});

test("prompt carries the conversation and the author's instruction; system prompt names the expert and has no dashes", () => {
  const p = buildReworkUserPrompt({
    findingTitle: "Not X but Y",
    observation: "Names a feeling nobody claimed.",
    passage: "It wasn't fear.",
    context: "Cole stepped onto the dock. It wasn't fear.",
    originalOptions: ["Cold settled in him.", "[CUT]"],
    history: [{ role: "author", text: "Shorter." }, { role: "editor", text: "Here you go.", options: ["Cold."] }],
    instruction: "Keep option A but make it angrier.",
  });
  assert.match(p, /A\. Cold settled in him\./);
  assert.match(p, /Author: Shorter\.\nYou: Here you go\.\n  1\. Cold\./);
  assert.match(p, /THE AUTHOR NOW SAYS: Keep option A but make it angrier\./);
  const sys = reworkSystem("line_editor");
  assert.match(sys, /Line Editor/);
  assert.doesNotMatch(sys, /[–—]/);
});
