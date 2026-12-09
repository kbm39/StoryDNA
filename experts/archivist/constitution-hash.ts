/**
 * Archivist constitution definition hash via reviewerDefinitionToExpertDefinition adapter.
 */

import { ARCHIVIST } from "./definition.ts";
import { reviewerDefinitionToExpertDefinition } from "@/lib/expert-registry/adapters/reviewer-definition.ts";
import { hashExpertDefinition } from "@/lib/expert-registry/definition-hash.ts";
import type { ExpertDefinitionV1 } from "@/lib/expert-registry/types.ts";
import { ARCHIVIST_CONSTITUTION } from "./constitution.ts";

export const ARCHIVIST_CONSTITUTION_ADAPTER_OPTIONS: {
  category: ExpertDefinitionV1["identity"]["category"];
  department: string;
  version: string;
  lifecycleStatus: ExpertDefinitionV1["versioning"]["lifecycle_status"];
  evidenceProfileRefs: string[];
  changeSummary: string;
  registryMetadata: ExpertDefinitionV1["registry_metadata"];
} = {
  category: "archivist_continuity",
  department: "Research",
  version: "v1.0.0-certified",
  lifecycleStatus: "active",
  evidenceProfileRefs: ["EDITORIAL", "RESEARCH"],
  changeSummary: "Slice F commercial enablement — certified Archivist registry definition.",
  registryMetadata: {
    execution_wired: true,
    notes: "Certified Archivist — Expert Team selectable; live Execute Expert gated by live-flags.",
  },
};

export function computeArchivistConstitutionDefinitionHash(): string {
  return hashExpertDefinition(
    reviewerDefinitionToExpertDefinition(ARCHIVIST, ARCHIVIST_CONSTITUTION_ADAPTER_OPTIONS),
  );
}

export function computeArchivistConstitutionObjectHash(): string {
  return hashExpertDefinition(ARCHIVIST_CONSTITUTION);
}

export const ARCHIVIST_CONSTITUTION_DEFINITION_HASH =
  computeArchivistConstitutionDefinitionHash();

export const ARCHIVIST_CONSTITUTION_OBJECT_HASH = computeArchivistConstitutionObjectHash();
