/**
 * Live Librarian enablement gates for Execute Expert.
 * Slice F certified/selectable flips must stay aligned; authoritative publish remains closed.
 * Non-authoritative draft DB publish uses publish_librarian_review_draft.
 */

import { getExpertCatalogEntry } from "@/lib/expert-catalog.ts";
import { librarianRegistryDefinitionV1 } from "@/lib/expert-registry/seed/librarian-registry.v1.ts";
import { librarianRuntimeDefinition } from "./runtime-definition.ts";

export class LibrarianLiveDisabledError extends Error {
  readonly code = "live_execution_not_wired" as const;
  constructor(message = "Live Librarian execution is not enabled") {
    super(message);
    this.name = "LibrarianLiveDisabledError";
  }
}

export class LibrarianLiveHardCapError extends Error {
  readonly code = "hard_cap_exceeded" as const;
  readonly accruedUsd: number;
  readonly nextCallHighUsd: number;
  readonly hardCapUsd: number;
  constructor(args: {
    accruedUsd: number;
    nextCallHighUsd: number;
    hardCapUsd: number;
  }) {
    super(
      `Hard cap blocked Librarian live call: accrued $${args.accruedUsd.toFixed(4)} + ` +
        `worst-case $${args.nextCallHighUsd.toFixed(4)} would exceed $${args.hardCapUsd.toFixed(2)}.`,
    );
    this.name = "LibrarianLiveHardCapError";
    this.accruedUsd = args.accruedUsd;
    this.nextCallHighUsd = args.nextCallHighUsd;
    this.hardCapUsd = args.hardCapUsd;
  }
}

export function librarianLiveGateSnapshot(): {
  runtime_enabled: boolean;
  registry_execution_wired: boolean;
  catalog_available: boolean;
  catalog_certified: boolean;
  catalog_selectable: boolean;
  authoritative_publish: false;
} {
  const catalog = getExpertCatalogEntry("librarian");
  return {
    runtime_enabled: librarianRuntimeDefinition().enabled,
    registry_execution_wired: Boolean(
      librarianRegistryDefinitionV1().registry_metadata?.execution_wired,
    ),
    catalog_available: catalog?.availability === "available",
    catalog_certified: catalog?.certificationStatus === "certified",
    catalog_selectable: catalog?.selectionEnabled === true,
    authoritative_publish: false,
  };
}

export function librarianLiveDisableReasons(): string[] {
  const reasons: string[] = [];
  const gates = librarianLiveGateSnapshot();
  if (!gates.runtime_enabled) reasons.push("runtime enabled=false");
  if (!gates.registry_execution_wired) reasons.push("registry execution_wired=false");
  if (!gates.catalog_available) reasons.push("catalog not available");
  if (!gates.catalog_certified) reasons.push("catalog not certified");
  if (!gates.catalog_selectable) reasons.push("catalog selectionEnabled=false");
  return reasons;
}

export function isLibrarianLiveExecutionAllowed(): boolean {
  return librarianLiveDisableReasons().length === 0;
}

export function assertLibrarianLiveExecutionAllowed(args?: {
  allowUnwiredForTests?: boolean;
}): void {
  if (args?.allowUnwiredForTests) return;
  if (isLibrarianLiveExecutionAllowed()) return;
  throw new LibrarianLiveDisabledError(
    `Live Librarian is disabled (${librarianLiveDisableReasons().join("; ")})`,
  );
}
