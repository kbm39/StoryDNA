/**
 * Librarian constitution definition hash via reviewerDefinitionToExpertDefinition adapter.
 * Certified for Expert Team selection; live Execute Expert remains non-authoritative.
 *
 * Note: runtime definition hash is computed by hashExpertRuntimeDefinition in
 * runtime-definition.ts (not a hand-maintained placeholder).
 */

import { LIBRARIAN } from "./definition.ts";
import { reviewerDefinitionToExpertDefinition } from "@/lib/expert-registry/adapters/reviewer-definition.ts";
import { hashExpertDefinition } from "@/lib/expert-registry/definition-hash.ts";
import type { ExpertDefinitionV1 } from "@/lib/expert-registry/types.ts";

export const LIBRARIAN_CONSTITUTION_ADAPTER_OPTIONS: {
  category: ExpertDefinitionV1["identity"]["category"];
  department: string;
  version: string;
  lifecycleStatus: ExpertDefinitionV1["versioning"]["lifecycle_status"];
  evidenceProfileRefs: string[];
  changeSummary: string;
  registryMetadata: ExpertDefinitionV1["registry_metadata"];
} = {
  category: "librarian",
  department: "Research",
  version: "v1.0.0-certified",
  lifecycleStatus: "active",
  evidenceProfileRefs: ["EDITORIAL", "RESEARCH"],
  changeSummary:
    "Librarian certified for Expert Team selection; non-authoritative live Execute Expert.",
  registryMetadata: {
    execution_wired: true,
    notes:
      "Certified Librarian — Expert Team selectable; live Execute Expert hard-capped and non-authoritative.",
  },
};

export function computeLibrarianConstitutionDefinitionHash(): string {
  return hashExpertDefinition(
    reviewerDefinitionToExpertDefinition(LIBRARIAN, LIBRARIAN_CONSTITUTION_ADAPTER_OPTIONS),
  );
}

export const LIBRARIAN_CONSTITUTION_DEFINITION_HASH =
  computeLibrarianConstitutionDefinitionHash();
