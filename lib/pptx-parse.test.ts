import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseSlides } from "./pptx-parse.ts";

describe("parseSlides", () => {
  it("reads titles, bullets and speaker notes", () => {
    const md = "## Not Bad for a Tuesday\n- One last mission.\nNotes: Open quiet.\n\n## The Hook\n- **A SEAL** loses a man.\n- Leaves to become a cop.\n**Notes:** Pause here.";
    const s = parseSlides(md);
    assert.equal(s.length, 2);
    assert.deepEqual(s[0], { title: "Not Bad for a Tuesday", bullets: ["One last mission."], notes: "Open quiet." });
    assert.deepEqual(s[1]!.bullets, ["A SEAL loses a man.", "Leaves to become a cop."]);
    assert.equal(s[1]!.notes, "Pause here.");
  });
});
