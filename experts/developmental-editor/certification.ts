/**
 * Draft Developmental Editor certification harness — reports draft_not_certified.
 * Does not enable catalog selection, runtime bootstrap, or live Execute Expert.
 */

import { deepFreeze } from "@/lib/expert-review-engine/deep-freeze.ts";
import { validateExpertRuntimeDefinition } from "@/lib/expert-review-engine/validate-runtime-definition.ts";
import { verifyAdvertisedModuleRefs } from "@/lib/expert-review-engine/verify-module-refs.ts";
import { validateExpertDefinition } from "@/lib/expert-registry/schema.ts";
import { hashExpertDefinition } from "@/lib/expert-registry/definition-hash.ts";
import { hashExpertRuntimeDefinition } from "@/lib/expert-review-engine/types.ts";
import { literaryAgentRuntimeDefinition } from "@/experts/literary-agent/runtime-definition.ts";
import { LITERARY_AGENT_CONSTITUTION_DEFINITION_HASH } from "@/lib/expert-review-engine/literary-agent-constitution-hash.ts";
import { literaryAgentRegistryDefinitionV1 } from "@/lib/expert-registry/seed/literary-agent-registry.v1.ts";
import { developmentalEditorDefinitionV1 } from "@/lib/expert-registry/seed/developmental-editor.v1.ts";
import { getExpertCatalogEntry } from "@/lib/expert-catalog.ts";
import {
  bootstrapExpertRuntimeRegistry,
  clearExpertRuntimeRegistryForTests,
  getExpertRuntimeDefinition,
} from "@/lib/expert-review-engine/registry/in-code.ts";
import { DEVELOPMENTAL_EDITOR } from "./definition.ts";
import {
  DEVELOPMENTAL_EDITOR_CONSTITUTION_DEFINITION_HASH,
  computeDevelopmentalEditorConstitutionDefinitionHash,
} from "./constitution-hash.ts";
import {
  DEVELOPMENTAL_EDITOR_CERTIFICATION_FIXTURES,
  DEVELOPMENTAL_EDITOR_CERTIFICATION_GATES,
  buildInvalidDevelopmentalEditorReview,
  buildValidDevelopmentalEditorReview,
  type DevelopmentalEditorCertificationFixture,
  type DevelopmentalEditorCertificationGate,
} from "./fixtures.ts";
import { normalizeDevelopmentalEditorReview } from "./normalization.ts";
import { validateDevelopmentalEditorReview } from "./validation.ts";
import { developmentalEditorRuntimeDefinition } from "./runtime-definition.ts";

export { DEVELOPMENTAL_EDITOR_CERTIFICATION_GATES };

export interface DevelopmentalEditorGateResult {
  gate: DevelopmentalEditorCertificationGate;
  passed: boolean;
  detail: string;
}

function evaluateCertificationFixture(
  fixture: DevelopmentalEditorCertificationFixture,
): string | null {
  // Validate the raw fixture so fail-closed authoritative=true cases are visible
  // before normalization clamps authoritative to false.
  const result = validateDevelopmentalEditorReview(fixture.review);
  if (result.ok !== fixture.expect_validation_ok) {
    return `${fixture.id}: expected validation_ok=${fixture.expect_validation_ok}, got ${result.ok}${
      result.errors.length ? ` (${result.errors[0]})` : ""
    }`;
  }
  return null;
}

function gateResults(fixtureFailures: string[]): DevelopmentalEditorGateResult[] {
  return DEVELOPMENTAL_EDITOR_CERTIFICATION_GATES.map((gate) => {
    const related = DEVELOPMENTAL_EDITOR_CERTIFICATION_FIXTURES.filter(
      (fixture) => fixture.gate === gate,
    );
    const failures = related
      .map(evaluateCertificationFixture)
      .filter((failure): failure is string => failure != null);
    const alsoInReport = fixtureFailures.filter((failure) =>
      related.some((fixture) => failure.startsWith(`${fixture.id}:`)),
    );
    const passed = failures.length === 0 && alsoInReport.length === 0;
    return {
      gate,
      passed,
      detail: passed
        ? `${related.length} fixture(s) matched expectations`
        : failures.concat(alsoInReport).join("; "),
    };
  });
}

const EXPECTED_LA_RUNTIME_HASH =
  "bb022e5dce030d053c13b7720c92f253fbc70d3e09eb9c474d3616e33eab813b";
const EXPECTED_LA_CONSTITUTION_HASH =
  "3c6f5df3f7dbef286f2f36aab82c807b66615005acd3153227287f33b4ee6ac2";
const EXPECTED_LA_REGISTRY_SEED_HASH =
  "beb0c2966feb87fd003dbf174b3ace22eb9a586ac92c8e1eddbcd19ffecaa64e";

export type DevelopmentalEditorCertificationStatus = "draft_not_certified";

export interface DevelopmentalEditorDraftCertificationReport {
  certification_status: DevelopmentalEditorCertificationStatus;
  expert_key: string;
  expert_version: string;
  constitution_definition_hash: string;
  runtime_definition_hash: string;
  registry_definition_hash: string;
  definition_validation_ok: boolean;
  runtime_validation_ok: boolean;
  module_refs_ok: boolean;
  valid_review_passes: boolean;
  invalid_review_fails_closed: boolean;
  normalization_deterministic: boolean;
  runtime_disabled: boolean;
  catalog_coming_soon: boolean;
  selection_disabled: boolean;
  excluded_from_production_bootstrap: boolean;
  fixtures_evaluated: number;
  fixture_failures: string[];
  gates: DevelopmentalEditorGateResult[];
  mandatory_gates_passed: boolean;
  literary_agent_runtime_hash_unchanged: boolean;
  literary_agent_constitution_hash_unchanged: boolean;
  literary_agent_registry_seed_hash_unchanged: boolean;
  errors: string[];
}

export async function runDevelopmentalEditorDraftCertification(): Promise<DevelopmentalEditorDraftCertificationReport> {
  const errors: string[] = [];
  const runtime = developmentalEditorRuntimeDefinition();
  const registryDefinition = developmentalEditorDefinitionV1();

  const definitionValidation = validateExpertDefinition(registryDefinition);
  if (!definitionValidation.ok) {
    errors.push(...definitionValidation.errors);
  }

  const runtimeValidation = validateExpertRuntimeDefinition(runtime);
  if (!runtimeValidation.ok) {
    errors.push(...runtimeValidation.errors);
  }

  const moduleRefs = await verifyAdvertisedModuleRefs(runtime);
  if (!moduleRefs.ok) {
    errors.push(...moduleRefs.failures.map((failure) => failure.reason));
  }

  const validReview = normalizeDevelopmentalEditorReview(buildValidDevelopmentalEditorReview());
  validReview.definition_hash = runtime.runtime_versions.definition_hash;
  const validResult = validateDevelopmentalEditorReview(validReview, {
    expectedDefinitionHash: runtime.runtime_versions.definition_hash,
  });

  const invalidReview = buildInvalidDevelopmentalEditorReview();
  const invalidResult = validateDevelopmentalEditorReview(invalidReview);

  const normalizedOnce = normalizeDevelopmentalEditorReview(validReview);
  const normalizedTwice = normalizeDevelopmentalEditorReview(
    normalizeDevelopmentalEditorReview(validReview),
  );
  const normalizationDeterministic =
    JSON.stringify(normalizedOnce) === JSON.stringify(normalizedTwice);

  const constitutionHash = computeDevelopmentalEditorConstitutionDefinitionHash();
  const runtimeHash = hashExpertRuntimeDefinition(runtime);
  const registryHash = hashExpertDefinition(registryDefinition);

  const laRuntimeHash = hashExpertRuntimeDefinition(literaryAgentRuntimeDefinition());
  const laConstitutionHash = LITERARY_AGENT_CONSTITUTION_DEFINITION_HASH;
  const laRegistrySeedHash = hashExpertDefinition(literaryAgentRegistryDefinitionV1());

  deepFreeze(structuredClone(DEVELOPMENTAL_EDITOR));
  deepFreeze(structuredClone(runtime));

  if (constitutionHash !== DEVELOPMENTAL_EDITOR_CONSTITUTION_DEFINITION_HASH) {
    errors.push("constitution hash mismatch against canonical export");
  }

  if (runtimeHash !== runtime.runtime_versions.definition_hash) {
    errors.push("runtime hash mismatch against runtime_versions.definition_hash");
  }

  if (runtime.enabled) {
    errors.push("runtime.enabled must remain false for draft certification");
  }

  if (runtime.publishing_policy.authoritative !== false) {
    errors.push("publishing_policy.authoritative must remain false");
  }

  if (registryDefinition.registry_metadata?.execution_wired) {
    errors.push("registry execution_wired must remain false");
  }

  const catalog = getExpertCatalogEntry("developmental_editor");
  const catalogComingSoon = catalog?.availability === "coming_soon";
  const selectionDisabled = catalog?.selectionEnabled === false;
  if (!catalogComingSoon) errors.push("catalog availability must remain coming_soon");
  if (!selectionDisabled) errors.push("catalog selectionEnabled must remain false");
  if (catalog?.certificationStatus === "certified") {
    errors.push("catalog must not be marked certified while draft");
  }

  clearExpertRuntimeRegistryForTests();
  bootstrapExpertRuntimeRegistry();
  const bootstrapped = getExpertRuntimeDefinition("developmental_editor", {
    includeDisabled: true,
  });
  const excludedFromBootstrap = bootstrapped === null;
  if (!excludedFromBootstrap) {
    errors.push("Developmental Editor must remain excluded from production bootstrap");
  }

  const fixtureFailures = DEVELOPMENTAL_EDITOR_CERTIFICATION_FIXTURES.map(
    evaluateCertificationFixture,
  ).filter((failure): failure is string => failure != null);
  errors.push(...fixtureFailures);
  const gates = gateResults(fixtureFailures);
  const mandatory_gates_passed = gates.every((gate) => gate.passed);

  return {
    certification_status: "draft_not_certified",
    expert_key: runtime.expert_key,
    expert_version: runtime.expert_version,
    constitution_definition_hash: constitutionHash,
    runtime_definition_hash: runtimeHash,
    registry_definition_hash: registryHash,
    definition_validation_ok: definitionValidation.ok,
    runtime_validation_ok: runtimeValidation.ok,
    module_refs_ok: moduleRefs.ok,
    valid_review_passes: validResult.ok,
    invalid_review_fails_closed: !invalidResult.ok,
    normalization_deterministic: normalizationDeterministic,
    runtime_disabled: runtime.enabled === false,
    catalog_coming_soon: Boolean(catalogComingSoon),
    selection_disabled: Boolean(selectionDisabled),
    excluded_from_production_bootstrap: excludedFromBootstrap,
    fixtures_evaluated: DEVELOPMENTAL_EDITOR_CERTIFICATION_FIXTURES.length,
    fixture_failures: fixtureFailures,
    gates,
    mandatory_gates_passed,
    literary_agent_runtime_hash_unchanged: laRuntimeHash === EXPECTED_LA_RUNTIME_HASH,
    literary_agent_constitution_hash_unchanged: laConstitutionHash === EXPECTED_LA_CONSTITUTION_HASH,
    literary_agent_registry_seed_hash_unchanged: laRegistrySeedHash === EXPECTED_LA_REGISTRY_SEED_HASH,
    errors,
  };
}
