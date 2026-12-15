import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanScreenDoc, screenContextBlock } from "./screen-docs.ts";

describe("cleanScreenDoc", () => {
  it("turns label dashes into colons, other dashes into commas, ranges into words", () => {
    const md = [
      "# Hold Fast — Limited Series Treatment",
      "- **Episode 1 — The Letter**",
      "A 6–8 episode season — tight and fast.",
      "Kandahar · Norfolk · Los Angeles",
    ].join("\n");
    const out = cleanScreenDoc(md);
    assert.equal(
      out,
      [
        "# Hold Fast: Limited Series Treatment",
        "- **Episode 1: The Letter**",
        "A 6 to 8 episode season, tight and fast.",
        "Kandahar, Norfolk, Los Angeles",
      ].join("\n"),
    );
    assert.ok(!/[—–·]/.test(out));
  });
});

describe("screenContextBlock", () => {
  it("is empty with nothing to add", () => {
    assert.equal(screenContextBlock({ bible: [], map: null }), "");
  });
  it("includes canon, the season map and the author", () => {
    const out = screenContextBlock({
      authorName: "Kevin Martin",
      authorEmail: "k@example.com",
      bible: [{ kind: "character", name: "James Nichols", summary: "Ex-SEAL turned LAPD detective." }],
      map: { logline: "L", pitch: "P", episodes: [{ number: 1, title: "Not Bad", summary: "S" }] },
    });
    assert.ok(out.includes("James Nichols") && out.includes("Episode 1: Not Bad") && out.includes("Kevin Martin"));
  });
});
