import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bootstrapExpertRuntimeRegistry,
  clearExpertRuntimeRegistryForTests,
  getExpertRuntimeDefinition,
} from "./in-code.ts";
import {
  loadArchivistDraftRuntimeDefinition,
  loadDevelopmentalEditorDraftRuntimeDefinition,
  loadLineEditorDraftRuntimeDefinition,
  loadMilitaryExpertDraftRuntimeDefinition,
} from "./draft-experts.ts";

describe("draft expert runtime loaders", () => {
  it("loads and validates Military Expert draft runtime definition", () => {
    const definition = loadMilitaryExpertDraftRuntimeDefinition();
    assert.equal(definition.expert_key, "military_expert");
    assert.equal(definition.enabled, false);
    assert.equal(definition.expert_version, "v1.0.0-draft");
  });

  it("loads and validates Archivist certified runtime definition", () => {
    const definition = loadArchivistDraftRuntimeDefinition();
    assert.equal(definition.expert_key, "archivist");
    assert.equal(definition.enabled, true);
    assert.equal(definition.expert_version, "v1.0.0-certified");
    assert.equal(definition.manuscript_scope, "full_manuscript");
    assert.equal(definition.series_scope, "optional");
  });

  it("loads and validates Developmental Editor certified runtime definition", () => {
    const definition = loadDevelopmentalEditorDraftRuntimeDefinition();
    assert.equal(definition.expert_key, "developmental_editor");
    assert.equal(definition.enabled, true);
    assert.equal(definition.expert_version, "v1.0.0-certified");
    assert.equal(definition.manuscript_scope, "full_manuscript");
  });

  it("loads and validates Line Editor certified runtime definition", () => {
    const definition = loadLineEditorDraftRuntimeDefinition();
    assert.equal(definition.expert_key, "line_editor");
    assert.equal(definition.enabled, true);
    assert.equal(definition.expert_version, "v1.0.0-certified");
    assert.equal(definition.manuscript_scope, "full_manuscript");
  });

  it("registers certified specialists in production bootstrap and keeps Military out", () => {
    clearExpertRuntimeRegistryForTests();
    bootstrapExpertRuntimeRegistry();
    assert.equal(getExpertRuntimeDefinition("military_expert"), null);
    assert.equal(getExpertRuntimeDefinition("military_expert", { includeDisabled: true }), null);
    assert.ok(getExpertRuntimeDefinition("archivist"));
    assert.ok(getExpertRuntimeDefinition("developmental_editor"));
    assert.ok(getExpertRuntimeDefinition("line_editor"));
    assert.ok(getExpertRuntimeDefinition("literary_agent"));
  });
});
