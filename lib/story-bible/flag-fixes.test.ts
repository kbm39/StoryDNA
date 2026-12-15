import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildFlagFixPrompt, parseFlagFixes } from "./flag-fixes.ts";

const draft =
  "It was eighteen forty-two ship time. He had a little less than an hour to brief his team.\n\n“We are wheels up at twenty-two hundred.”";

describe("parseFlagFixes", () => {
  it("keeps fixes whose passage is in the draft and drops the rest", () => {
    const raw = JSON.stringify({
      reply: "I would move the clock — it is the smallest change.",
      fixes: [
        { label: "Move the clock", passage: "It was eighteen forty-two ship time.", replacement: "It was twenty-one oh six ship time." },
        { label: "Invented", passage: "Not in the book.", replacement: "x" },
        { label: "Widen the window", passage: "a little less than an hour", replacement: "a little over three hours", note: "" },
      ],
    });
    const out = parseFlagFixes(`Here you go: ${raw}`, draft);
    assert.ok(out);
    assert.equal(out.fixes.length, 2);
    assert.equal(out.fixes[0]!.label, "Move the clock");
    assert.equal(out.fixes[1]!.note, undefined);
    assert.ok(!out.reply.includes("—"));
  });

  it("returns null when nothing usable comes back", () => {
    assert.equal(parseFlagFixes("no json", draft), null);
    assert.equal(parseFlagFixes(JSON.stringify({ fixes: [{ label: "x", passage: "missing", replacement: "y" }] }), draft), null);
  });
});

describe("buildFlagFixPrompt", () => {
  it("includes the flag, the evidence and the manuscript text", () => {
    const p = buildFlagFixPrompt({
      flagName: "author verification needed",
      detail: "Prep window does not match launch time.",
      evidence: [{ excerpt: "wheels up at twenty-two hundred", locator: "Brandt stateroom" }],
      contexts: ["...text..."],
    });
    assert.ok(p.includes("Prep window") && p.includes("Brandt stateroom") && p.includes("...text..."));
  });
});
