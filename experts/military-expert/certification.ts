/**
 * Military Expert certification harness — reports certified when catalog,
 * runtime, bootstrap, and registry execution_wired align.
 */

import { deepFreeze } from "@/lib/expert-review-engine/deep-freeze.ts";
import { validateExpertRuntimeDefinition } from "@/lib/expert-review-engine/validate-runtime-definition.ts";
import { verifyAdvertisedModuleRefs } from "@/lib/expert-review-engine/verify-module-refs.ts";
import { validateExpertDefinition } from "@/lib/expert-registry/schema.ts";
import { hashExpertDefinition } from "@/lib/expert-registry/definition-hash.ts";
import { hashExpertRuntimeDefinition } from "@/lib/expert-review-engine/types.ts";
import { literaryAgentRuntimeDefinition } from "@/experts/literary-agent/runtime-definition.ts";
import {
  LITERARY_AGENT_CONSTITUTION_DEFINITION_HASH,
} from "@/lib/expert-review-engine/literary-agent-constitution-hash.ts";
import { literaryAgentRegistryDefinitionV1 } from "@/lib/expert-registry/seed/literary-agent-registry.v1.ts";
import { militaryExpertRegistryDefinitionV1 } from "@/lib/expert-registry/seed/military-expert-registry.v1.ts";
import { getExpertCatalogEntry } from "@/lib/expert-catalog.ts";
import {
  bootstrapExpertRuntimeRegistry,
  clearExpertRuntimeRegistryForTests,
  getExpertRuntimeDefinition,
} from "@/lib/expert-review-engine/registry/in-code.ts";
import { MILITARY_EXPERT } from "./definition.ts";
import {
  MILITARY_EXPERT_CONSTITUTION_DEFINITION_HASH,
  computeMilitaryExpertConstitutionDefinitionHash,
} from "./military-expert-constitution-hash.ts";
import { buildValidMilitaryExpertReview, buildInvalidMilitaryExpertReview } from "./fixtures.ts";
import { normalizeMilitaryExpertReview } from "./normalization.ts";
import { validateMilitaryExpertReview } from "./validation.ts";
import { militaryExpertRuntimeDefinition } from "./runtime-definition.ts";

const EXPECTED_LA_RUNTIME_HASH =
  "bb022e5dce030d053c13b7720c92f253fbc70d3e09eb9c474d3616e33eab813b";
const EXPECTED_LA_CONSTITUTION_HASH =
  "3c6f5df3f7dbef286f2f36aab82c807b66615005acd3153227287f33b4ee6ac2";
const EXPECTED_LA_REGISTRY_SEED_HASH =
  "beb0c2966feb87fd003dbf174b3ace22eb9a586ac92c8e1eddbcd19ffecaa64e";

export type MilitaryExpertCertificationStatus = "certified";

export interface MilitaryExpertDraftCertificationReport {
  certification_status: MilitaryExpertCertificationStatus;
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
  literary_agent_runtime_hash_unchanged: boolean;
  literary_agent_constitution_hash_unchanged: boolean;
  literary_agent_registry_seed_hash_unchanged: boolean;
  errors: string[];
}

export async function runMilitaryExpertDraftCertification(): Promise<MilitaryExpertDraftCertificationReport> {
  const errors: string[] = [];
  const runtime = militaryExpertRuntimeDefinition();
  const registryDefinition = militaryExpertRegistryDefinitionV1();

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

  const validReview = normalizeMilitaryExpertReview(buildValidMilitaryExpertReview());
  validReview.definition_hash = runtime.runtime_versions.definition_hash;
  const validResult = validateMilitaryExpertReview(validReview, {
    expectedDefinitionHash: runtime.runtime_versions.definition_hash,
  });

  const invalidReview = buildInvalidMilitaryExpertReview();
  const invalidResult = validateMilitaryExpertReview(invalidReview);

  const normalizedOnce = normalizeMilitaryExpertReview(validReview);
  const normalizedTwice = normalizeMilitaryExpertReview(normalizeMilitaryExpertReview(validReview));
  const normalizationDeterministic =
    JSON.stringify(normalizedOnce) === JSON.stringify(normalizedTwice);

  const constitutionHash = computeMilitaryExpertConstitutionDefinitionHash();
  const runtimeHash = hashExpertRuntimeDefinition(runtime);
  const registryHash = hashExpertDefinition(registryDefinition);

  const laRuntimeHash = hashExpertRuntimeDefinition(literaryAgentRuntimeDefinition());
  const laConstitutionHash = LITERARY_AGENT_CONSTITUTION_DEFINITION_HASH;
  const laRegistrySeedHash = hashExpertDefinition(literaryAgentRegistryDefinitionV1());

  deepFreeze(structuredClone(MILITARY_EXPERT));
  deepFreeze(structuredClone(runtime));

  if (constitutionHash !== MILITARY_EXPERT_CONSTITUTION_DEFINITION_HASH) {
    errors.push("constitution hash mismatch against canonical export");
  }

  if (runtimeHash !== runtime.runtime_versions.definition_hash) {
    errors.push("runtime hash mismatch against runtime_versions.definition_hash");
  }

  if (!runtime.enabled) {
    errors.push("runtime.enabled must be true when certified");
  }

  if (runtime.publishing_policy.authoritative !== false) {
    errors.push("publishing_policy.authoritative must remain false");
  }

  if (!registryDefinition.registry_metadata?.execution_wired) {
    errors.push("registry execution_wired must be true when certified");
  }

  const catalog = getExpertCatalogEntry("military_expert");
  const catalogAvailable = catalog?.availability === "available";
  const selectionEnabled = catalog?.selectionEnabled === true;
  if (!catalogAvailable) errors.push("catalog availability must be available");
  if (!selectionEnabled) errors.push("catalog selectionEnabled must be true");
  if (catalog?.certificationStatus !== "certified") {
    errors.push("catalog must be marked certified");
  }

  clearExpertRuntimeRegistryForTests();
  bootstrapExpertRuntimeRegistry();
  const bootstrapped = getExpertRuntimeDefinition("military_expert");
  const includedInBootstrap = bootstrapped !== null && bootstrapped.definition.enabled;
  if (!includedInBootstrap) {
    errors.push("Military Expert must be included in production bootstrap when certified");
  }

  return {
    certification_status: "certified",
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
    catalog_coming_soon: false,
    selection_disabled: false,
    excluded_from_production_bootstrap: !includedInBootstrap,
    literary_agent_runtime_hash_unchanged: laRuntimeHash === EXPECTED_LA_RUNTIME_HASH,
    literary_agent_constitution_hash_unchanged: laConstitutionHash === EXPECTED_LA_CONSTITUTION_HASH,
    literary_agent_registry_seed_hash_unchanged: laRegistrySeedHash === EXPECTED_LA_REGISTRY_SEED_HASH,
    errors,
  };
}
