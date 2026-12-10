import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SQL = readFileSync(
  join(ROOT, "supabase/migrations/0031_military_expert_draft_review_publish.sql"),
  "utf8",
);

describe("migration 0031 Military Expert draft review publish", () => {
  it("creates dedicated draft table and publish RPC", () => {
    assert.match(SQL, /create table if not exists public\.military_expert_draft_reviews/);
    assert.match(SQL, /create or replace function public\.publish_military_expert_review_draft\(/);
    assert.match(SQL, /perspective\s+text not null default 'military_realism'/);
    assert.match(SQL, /expert_key = 'military_expert'/);
  });

  it("forces non-authoritative drafts and does not expand LA workflow types or canon tables", () => {
    assert.match(SQL, /authoritative = false/);
    assert.match(SQL, /AUTHORITATIVE_PUBLISH_FORBIDDEN/);
    assert.doesNotMatch(SQL, /editorial_workflows_type_check/);
    assert.doesNotMatch(SQL, /alter table public\.(reviews|canon_facts|series_bible|editorial_workflows)\b/i);
    assert.doesNotMatch(SQL, /insert into public\.(reviews|canon_facts)\b/i);
  });

  it("locks RPC to service_role and enables RLS deny-select for anon", () => {
    assert.match(SQL, /grant execute on function public\.publish_military_expert_review_draft/);
    assert.match(SQL, /to service_role/);
    assert.match(SQL, /enable row level security/);
    assert.match(SQL, /using \(false\)/);
  });
});
