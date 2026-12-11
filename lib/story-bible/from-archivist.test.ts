import assert from "node:assert/strict";
import { test } from "node:test";
import { proposalsFromArchivistReview } from "./from-archivist.ts";

test("groups facts per entity into one proposal with evidence", () => {
  const out = proposalsFromArchivistReview(
    {
      canon_delta: [
        {
          entity: { alias: "Tommy", canonical_name: "Tommy Nichols", entity_type: "person" },
          entity_type: "person",
          fact_type: "age",
          proposed_fact_value: { value: 8 },
          evidence: [{ excerpt: "Tommy, eight, ran ahead.", locator: "Ch 3" }],
        },
        {
          entity: { alias: "Tommy", canonical_name: "Tommy Nichols", entity_type: "person" },
          entity_type: "person",
          fact_type: "alive_status",
          proposed_fact_value: { value: "alive" },
          evidence: [],
        },
        {
          entity: { alias: "Silver Lake office", entity_type: "place" },
          entity_type: "place",
          fact_type: "other",
          proposed_fact_value: { description: "The firm's office" },
          evidence: [{ excerpt: "the Silver Lake office" }],
        },
      ],
      findings: [
        {
          subject_entity: "Frank Sullivan",
          explanation: "Age given as 16 in Ch 2 and 17 in Ch 9.",
          suggested_resolution: "Pick one age.",
          current_location: { locator: "Ch 9" },
          current_evidence: [{ excerpt: "Frank, seventeen", locator: "Ch 9" }],
        },
      ],
    },
    "Book 2",
  );
  const tommy = out.find((p) => p.name === "Tommy Nichols")!;
  assert.equal(tommy.kind, "character");
  assert.equal(tommy.fields.Status, "Alive");
  assert.deepEqual(tommy.fields.Books, ["Book 2"]);
  assert.match(String(tommy.fields.Summary), /Age: 8/);
  assert.equal(tommy.evidence.length, 1);
  assert.equal(out.find((p) => p.name === "Silver Lake office")!.kind, "location");
  const flag = out.find((p) => p.kind === "flag")!;
  assert.equal(flag.name, "Frank Sullivan");
  assert.match(String(flag.fields.Detail), /Pick one age/);
});
