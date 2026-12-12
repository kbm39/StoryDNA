import { test } from "node:test";
import assert from "node:assert/strict";
import { currentDecisions, findingKey, raiseSightings, settledLinesFromDecisions, type DecisionRecord } from "./decisions.ts";

test("same quoted passage gives the same key across experts and quote styles", () => {
  const a = findingKey("line_editor", "Tag clutter", "He said, “Run now,”  and left.");
  const b = findingKey("humanizer", "Other title", 'He said, "Run now," and left.');
  assert.equal(a, b);
  assert.match(a, /^q:[0-9a-f]{16}$/);
});

test("without a quote, expert and title identify the finding", () => {
  assert.equal(findingKey("developmental_editor", "Act two sags", null), findingKey("developmental_editor", " act two  sags ", ""));
  assert.notEqual(findingKey("developmental_editor", "Act two sags", null), findingKey("literary_agent", "Act two sags", null));
});

const rec = (key: string, decision: DecisionRecord["decision"], at: string, extra: Partial<DecisionRecord> = {}): DecisionRecord => ({
  finding_key: key, expert_key: "line_editor", finding_title: "T", excerpt: null, decision, chosen_text: null, note: null, created_at: at, ...extra,
});

test("newest decision wins and reopening clears it", () => {
  const cur = currentDecisions([
    rec("k1", "rejected", "2026-12-01T00:00:00Z"),
    rec("k1", "accepted", "2026-12-02T00:00:00Z"),
    rec("k2", "deferred", "2026-12-01T00:00:00Z"),
    rec("k2", "reopened", "2026-12-03T00:00:00Z"),
  ]);
  assert.equal(cur.get("k1")!.decision, "accepted");
  assert.equal(cur.has("k2"), false);
});

test("settled lines cover rejected and deferred only", () => {
  const lines = settledLinesFromDecisions([
    rec("a", "rejected", "x", { excerpt: "It wasn't fear.", note: "It's his voice" }),
    rec("b", "accepted", "x"),
    rec("c", "deferred", "x", { finding_title: "Act two sags" }),
  ]);
  assert.equal(lines.length, 2);
  assert.match(lines[0]!, /rejected a change to "It wasn't fear\." \(reason: It's his voice\)/);
  assert.match(lines[1]!, /deferred a change to Act two sags/);
});

test("raised_again never changes the current decision, and sightings count distinct findings", () => {
  const recs = [
    rec("k", "rejected", "2026-12-01T00:00:00Z", { finding_id: "F1" }),
    rec("k", "raised_again", "2026-12-05T00:00:00Z", { finding_id: "F7" }),
    rec("k", "raised_again", "2026-12-06T00:00:00Z", { finding_id: "F7" }),
    rec("k", "raised_again", "2026-12-07T00:00:00Z", { finding_id: "h9-2" }),
  ];
  assert.equal(currentDecisions(recs).get("k")!.decision, "rejected");
  assert.equal(raiseSightings(recs).get("k")!.size, 3);
});

test("suppressed points tell experts never to raise them", () => {
  const lines = settledLinesFromDecisions([rec("s", "suppressed", "x", { excerpt: "Not X. Y." })]);
  assert.match(lines[0]!, /never to raise again any change to "Not X\. Y\."/);
});
