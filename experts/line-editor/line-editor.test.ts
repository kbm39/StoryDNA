import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getExpertCatalogEntry } from "@/lib/expert-catalog.ts";
import { lineEditorDefinitionV1 } from "@/lib/expert-registry/seed/line-editor.v1.ts";
import {
  bootstrapExpertRuntimeRegistry,
  clearExpertRuntimeRegistryForTests,
  getExpertRuntimeDefinition,
} from "@/lib/expert-review-engine/registry/in-code.ts";
import { loadLineEditorDraftRuntimeDefinition } from "@/lib/expert-review-engine/registry/draft-experts.ts";
import { LINE_EDITOR_KEY, LINE_EDITOR_VERSION } from "./contracts.ts";
import { LINE_EDITOR } from "./definition.ts";
import { lineEditorRuntimeDefinition } from "./runtime-definition.ts";

describe("Line Editor scaffold", () => {
  it("pins draft identity and remains disabled", () => {
    const runtime = lineEditorRuntimeDefinition();
    assert.equal(LINE_EDITOR.id, LINE_EDITOR_KEY);
    assert.equal(runtime.expert_key, LINE_EDITOR_KEY);
    assert.equal(runtime.expert_version, LINE_EDITOR_VERSION);
    assert.equal(runtime.enabled, false);
    assert.equal(runtime.publishing_policy.authoritative, false);
    assert.equal(runtime.validation_plugins.length, 0);
    assert.equal(runtime.repair_plugins.length, 0);
    assert.equal(runtime.normalization_plugins.length, 0);
    assert.equal(runtime.next_best_action.includes("not yet available"), true);
  });

  it("keeps registry seed unwired and catalog Coming Soon", () => {
    const seed = lineEditorDefinitionV1();
    assert.equal(seed.registry_metadata.execution_wired, false);
    assert.equal(seed.versioning.lifecycle_status, "draft");

    const catalog = getExpertCatalogEntry("line_editor");
    assert.ok(catalog);
    assert.equal(catalog.availability, "coming_soon");
    assert.equal(catalog.selectionEnabled, false);
  });

  it("loads as draft only and stays out of production bootstrap", () => {
    const draft = loadLineEditorDraftRuntimeDefinition();
    assert.equal(draft.expert_key, LINE_EDITOR_KEY);
    assert.equal(draft.enabled, false);

    clearExpertRuntimeRegistryForTests();
    bootstrapExpertRuntimeRegistry();
    assert.equal(getExpertRuntimeDefinition("line_editor"), null);
    assert.equal(getExpertRuntimeDefinition("line_editor", { includeDisabled: true }), null);
    assert.ok(getExpertRuntimeDefinition("literary_agent"));
  });
});
