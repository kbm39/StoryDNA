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
  it("pins certified identity and remains non-authoritative for publish", () => {
    const runtime = lineEditorRuntimeDefinition();
    assert.equal(LINE_EDITOR.id, LINE_EDITOR_KEY);
    assert.equal(runtime.expert_key, LINE_EDITOR_KEY);
    assert.equal(runtime.expert_version, LINE_EDITOR_VERSION);
    assert.equal(runtime.enabled, true);
    assert.equal(runtime.publishing_policy.authoritative, false);
    assert.equal(runtime.validation_plugins.length, 1);
    assert.equal(runtime.repair_plugins.length, 1);
    assert.equal(runtime.normalization_plugins.length, 1);
  });

  it("keeps registry seed wired and catalog certified/selectable", () => {
    const seed = lineEditorDefinitionV1();
    assert.equal(seed.registry_metadata.execution_wired, true);
    assert.equal(seed.versioning.lifecycle_status, "active");

    const catalog = getExpertCatalogEntry("line_editor");
    assert.ok(catalog);
    assert.equal(catalog.availability, "available");
    assert.equal(catalog.selectionEnabled, true);
    assert.equal(catalog.certificationStatus, "certified");
  });

  it("loads certified runtime and is production-bootstrapped", () => {
    const draft = loadLineEditorDraftRuntimeDefinition();
    assert.equal(draft.expert_key, LINE_EDITOR_KEY);
    assert.equal(draft.enabled, true);

    clearExpertRuntimeRegistryForTests();
    bootstrapExpertRuntimeRegistry();
    assert.ok(getExpertRuntimeDefinition("line_editor"));
    assert.ok(getExpertRuntimeDefinition("literary_agent"));
  });
});
