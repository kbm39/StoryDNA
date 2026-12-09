import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SQL = readFileSync(
  join(ROOT, "supabase/migrations/0030_de_le_draft_review_publish.sql"),
  "utf8",
);

function names(sql: string, pattern: RegExp): string[] {
  return [...sql.matchAll(pattern)].map((match) => match[1]).sort();
}

describe("migration 0030 DE/LE draft review publish", () => {
  it("creates dedicated draft tables and both publish RPCs", () => {
    assert.deepEqual(names(SQL, /create table if not exists public\.(\w+)/g), [
      "developmental_editor_draft_reviews",
      "line_editor_draft_reviews",
    ]);
    assert.match(SQL, /create or replace function public\.publish_developmental_editor_review_draft\(/);
    assert.match(SQL, /create or replace function public\.publish_line_editor_review_draft\(/);
  });

  it("forces non-authoritative drafts and does not expand LA workflow types or canon tables", () => {
    assert.match(SQL, /authoritative = false/);
    assert.match(SQL, /AUTHORITATIVE_PUBLISH_FORBIDDEN/);
    assert.doesNotMatch(SQL, /editorial_workflows_type_check/);
    assert.doesNotMatch(SQL, /alter table public\.(reviews|canon_facts|series_bible|editorial_workflows)\b/i);
    assert.doesNotMatch(SQL, /insert into public\.(reviews|canon_facts)\b/i);
  });

  it("locks RPCs to service_role and enables RLS deny-select for anon", () => {
    assert.match(SQL, /grant execute on function public\.publish_developmental_editor_review_draft/);
    assert.match(SQL, /grant execute on function public\.publish_line_editor_review_draft/);
    assert.match(SQL, /to service_role/);
    assert.match(SQL, /enable row level security/);
    assert.match(SQL, /using \(false\)/);
  });
});
