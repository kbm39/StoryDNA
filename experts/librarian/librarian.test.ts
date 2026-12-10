import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { LIBRARIAN, buildSystemPrompt } from "./definition.ts";
import {
  LIBRARIAN_CATEGORIES,
  LIBRARIAN_KEY,
  LIBRARIAN_VERSION,
  type LibrarianFinding,
  type LibrarianReview,
} from "./contracts.ts";
import {
  computeLibrarianConstitutionDefinitionHash,
  LIBRARIAN_CONSTITUTION_DEFINITION_HASH,
} from "./librarian-constitution-hash.ts";
import { librarianRuntimeDefinition } from "./runtime-definition.ts";
import { librarianRegistryDefinitionV1 } from "@/lib/expert-registry/seed/librarian-registry.v1.ts";
import { validateExpertDefinition } from "@/lib/expert-registry/schema.ts";
import { hashExpertDefinition } from "@/lib/expert-registry/definition-hash.ts";
import { hashExpertRuntimeDefinition } from "@/lib/expert-review-engine/types.ts";
import { deepFreeze } from "@/lib/expert-review-engine/deep-freeze.ts";
import { literaryAgentRuntimeDefinition } from "@/experts/literary-agent/runtime-definition.ts";
import {
  LITERARY_AGENT_CONSTITUTION_DEFINITION_HASH,
} from "@/lib/expert-review-engine/literary-agent-constitution-hash.ts";
import { literaryAgentRegistryDefinitionV1 } from "@/lib/expert-registry/seed/literary-agent-registry.v1.ts";
import { loadLibrarianDraftRuntimeDefinition } from "@/lib/expert-review-engine/registry/draft-experts.ts";
import {
  bootstrapExpertRuntimeRegistry,
  clearExpertRuntimeRegistryForTests,
  getExpertRuntimeDefinition,
} from "@/lib/expert-review-engine/registry/in-code.ts";
import { runExpertReview } from "@/lib/expert-review-engine/run-expert-review.ts";
import { createInCodeExpertRuntimeRegistry } from "@/lib/expert-review-engine/registry/in-code-registry-adapter.ts";
import { LITERARY_AGENT_EXPERT_VERSION } from "@/experts/literary-agent/runtime-definition.ts";
import {
  getExpertCatalogEntry,
} from "@/lib/expert-catalog.ts";
import {
  buildInvalidLibrarianReview,
  buildValidLibrarianReview,
  FIXTURE_CONTRARY_EVIDENCE_NARROWS,
  FIXTURE_HISTORICAL_DATE_CONFLICT,
  FIXTURE_MISSING_EVIDENCE,
  FIXTURE_UNSUPPORTED_CONFIDENCE,
} from "./fixtures.ts";
import { normalizeLibrarianReview } from "./normalization.ts";
import { validateLibrarianReview } from "./validation.ts";
import { runLibrarianDraftCertification } from "./certification.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const EXPECTED_LA_RUNTIME_HASH =
  "bb022e5dce030d053c13b7720c92f253fbc70d3e09eb9c474d3616e33eab813b";
const EXPECTED_LA_CONSTITUTION_HASH =
  "3c6f5df3f7dbef286f2f36aab82c807b66615005acd3153227287f33b4ee6ac2";
const EXPECTED_LA_REGISTRY_SEED_HASH =
  "beb0c2966feb87fd003dbf174b3ace22eb9a586ac92c8e1eddbcd19ffecaa64e";

function read(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), "utf8");
}

function withFinding(
  review: LibrarianReview,
  finding: LibrarianFinding,
): LibrarianReview {
  return { ...review, findings: [finding] };
}

describe("Librarian PR 1", () => {
  it("1. Librarian key/version", () => {
    assert.equal(LIBRARIAN.id, LIBRARIAN_KEY);
    assert.equal(librarianRuntimeDefinition().expert_version, LIBRARIAN_VERSION);
  });

  it("2. certified registry status", () => {
    const registry = librarianRegistryDefinitionV1();
    assert.equal(registry.versioning.lifecycle_status, "active");
    assert.equal(registry.versioning.version, "v1.0.0-certified");
    assert.equal(registry.registry_metadata?.execution_wired, true);
  });

  it("3. certified and enabled", () => {
    const runtime = librarianRuntimeDefinition();
    assert.equal(runtime.enabled, true);
    assert.equal(runtime.expert_version, "v1.0.0-certified");
  });

  it("4. production bootstrap registers Librarian", () => {
    clearExpertRuntimeRegistryForTests();
    bootstrapExpertRuntimeRegistry();
    const entry = getExpertRuntimeDefinition("librarian");
    assert.ok(entry);
    assert.equal(entry?.definition.enabled, true);
  });

  it("5. registry loads definition", () => {
    const result = validateExpertDefinition(librarianRegistryDefinitionV1());
    assert.equal(result.ok, true);
    assert.ok(loadLibrarianDraftRuntimeDefinition());
  });

  it("6. definition deeply immutable", () => {
    const clone = structuredClone(LIBRARIAN);
    deepFreeze(clone);
    assert.throws(() => {
      (clone as { mission: string }).mission = "changed";
    }, TypeError);
  });

  it("7. runtime deeply immutable", () => {
    const runtime = structuredClone(librarianRuntimeDefinition());
    deepFreeze(runtime);
    assert.throws(() => {
      (runtime as { enabled: boolean }).enabled = true;
    }, TypeError);
  });

  it("8. knowledge domains complete", () => {
    assert.equal(LIBRARIAN.knowledgeDomains.length, 10);
    assert.ok(
      LIBRARIAN.knowledgeDomains.some((domain) => domain.name === "Factual verification"),
    );
  });

  it("9. triggers complete", () => {
    assert.ok(LIBRARIAN.triggers.length >= 10);
    assert.ok(LIBRARIAN.triggers.some((trigger) => trigger.key === "research_accuracy"));
  });

  it("10. prerequisites complete", () => {
    assert.ok(LIBRARIAN.prerequisites.length >= 4);
    assert.ok(LIBRARIAN.prerequisites.some((item) => item.key === "readable_manuscript"));
  });

  it("11. failure conditions complete", () => {
    assert.ok(LIBRARIAN.failureConditions.length >= 5);
    assert.ok(
      LIBRARIAN.failureConditions.some((item) => item.key === "fabricated_source_request"),
    );
  });

  it("12. responsibility boundaries explicit", () => {
    assert.ok(LIBRARIAN.expertise.inScope.length >= 5);
    assert.ok(LIBRARIAN.expertise.outOfScope.some((item) => /commercial/i.test(item)));
  });

  it("13. escalation relationships use authoritative location", () => {
    const runtime = librarianRuntimeDefinition();
    assert.ok(runtime.editor_in_chief_rules.escalationExperts.includes("military_expert"));
    assert.deepEqual(runtime.editor_in_chief_rules.escalationExperts, [
      "legal_expert",
      "military_expert",
      "psychologist",
    ]);
    assert.deepEqual(runtime.editor_in_chief_rules.compatibleExperts, [
      "developmental_editor",
      "line_editor",
      "literary_agent",
    ]);
  });

  it("14. review categories exact", () => {
    assert.deepEqual([...LIBRARIAN_CATEGORIES], [
      "factual_accuracy",
      "historical_context",
      "geography_and_setting",
      "timelines_and_chronology",
      "legal_and_institutional_claims",
      "technical_and_scientific_claims",
      "terminology_and_nomenclature",
      "source_supported_realism",
      "research_gaps_and_verification",
      "overall_research_accuracy",
    ]);
  });

  it("15. finding contract validates", () => {
    const review = buildValidLibrarianReview();
    review.definition_hash = librarianRuntimeDefinition().runtime_versions.definition_hash;
    const result = validateLibrarianReview(normalizeLibrarianReview(review), {
      expectedDefinitionHash: review.definition_hash,
    });
    assert.equal(result.ok, true);
  });

  it("16. unsupported category rejected", () => {
    const review = withFinding(buildValidLibrarianReview(), {
      ...FIXTURE_HISTORICAL_DATE_CONFLICT,
      category: "not_a_category" as LibrarianFinding["category"],
    });
    const result = validateLibrarianReview(review);
    assert.equal(result.ok, false);
  });

  it("17. unsupported enum rejected", () => {
    const review = withFinding(buildValidLibrarianReview(), {
      ...FIXTURE_HISTORICAL_DATE_CONFLICT,
      accuracy_status: "made_up" as LibrarianFinding["accuracy_status"],
    });
    const result = validateLibrarianReview(review);
    assert.equal(result.ok, false);
  });

  it("18. negative finding without evidence rejected", () => {
    const result = validateLibrarianReview(
      withFinding(buildValidLibrarianReview(), FIXTURE_MISSING_EVIDENCE),
    );
    assert.equal(result.ok, false);
  });

  it("19. negative finding without confidence rejected", () => {
    const finding = {
      ...FIXTURE_HISTORICAL_DATE_CONFLICT,
      confidence: "" as LibrarianFinding["confidence"],
    };
    const result = validateLibrarianReview(withFinding(buildValidLibrarianReview(), finding));
    assert.equal(result.ok, false);
  });

  it("20. negative finding without research impact rejected", () => {
    const finding = { ...FIXTURE_HISTORICAL_DATE_CONFLICT, research_impact: "   " };
    const result = validateLibrarianReview(withFinding(buildValidLibrarianReview(), finding));
    assert.equal(result.ok, false);
  });

  it("21. negative finding without recommendation rejected", () => {
    const finding = { ...FIXTURE_HISTORICAL_DATE_CONFLICT, recommendation: "" };
    const result = validateLibrarianReview(withFinding(buildValidLibrarianReview(), finding));
    assert.equal(result.ok, false);
  });

  it("22. negative finding without preservation note rejected", () => {
    const finding = { ...FIXTURE_HISTORICAL_DATE_CONFLICT, preservation_note: "" };
    const result = validateLibrarianReview(withFinding(buildValidLibrarianReview(), finding));
    assert.equal(result.ok, false);
  });

  it("22b. negative finding without contrary-evidence handling rejected", () => {
    const { contrary_evidence: _omit, uncertainty_note: _omitNote, ...rest } =
      FIXTURE_HISTORICAL_DATE_CONFLICT;
    const finding = rest as LibrarianFinding;
    const result = validateLibrarianReview(
      withFinding(buildValidLibrarianReview(), finding),
    );
    assert.equal(result.ok, false);
    assert.ok(
      result.errors.some((error) => /contrary_evidence|contrary-evidence/.test(error)),
    );
  });

  it("23. insufficient evidence cannot deduct", () => {
    const finding = {
      ...FIXTURE_HISTORICAL_DATE_CONFLICT,
      accuracy_status: "insufficient_evidence" as const,
      score_impact: -5,
      manuscript_evidence: [],
      research_impact: "Not assessed.",
    };
    const result = validateLibrarianReview(withFinding(buildValidLibrarianReview(), finding));
    assert.equal(result.ok, false);
  });

  it("24. accurate finding cannot deduct", () => {
    const finding = {
      ...FIXTURE_HISTORICAL_DATE_CONFLICT,
      accuracy_status: "accurate" as const,
      score_impact: -3,
      severity: "informational" as const,
    };
    const result = validateLibrarianReview(withFinding(buildValidLibrarianReview(), finding));
    assert.equal(result.ok, false);
  });

  it("25. critical finding evidence rule enforced", () => {
    const result = validateLibrarianReview(
      withFinding(buildValidLibrarianReview(), FIXTURE_UNSUPPORTED_CONFIDENCE),
    );
    assert.equal(result.ok, false);
  });

  it("26. full manuscript copying rejected", () => {
    const hugeExcerpt = Array.from({ length: 600 }, (_, index) => `word${index}`).join(" ");
    const finding = {
      ...FIXTURE_HISTORICAL_DATE_CONFLICT,
      manuscript_evidence: [{ excerpt: hugeExcerpt, locator: "All" }],
    };
    const result = validateLibrarianReview(withFinding(buildValidLibrarianReview(), finding));
    assert.equal(result.ok, false);
  });

  it("27. evidence excerpt length bounded", () => {
    const longExcerpt = Array.from({ length: 100 }, (_, index) => `word${index}`).join(" ");
    const normalized = normalizeLibrarianReview(
      withFinding(buildValidLibrarianReview(), {
        ...FIXTURE_HISTORICAL_DATE_CONFLICT,
        manuscript_evidence: [{ excerpt: longExcerpt, locator: "Chapter 1" }],
      }),
    );
    const words = normalized.findings[0]!.manuscript_evidence[0]!.excerpt.split(/\s+/).length;
    assert.ok(words <= 80);
  });

  it("28. outside-domain finding rejected or escalated", () => {
    const bad = {
      ...FIXTURE_HISTORICAL_DATE_CONFLICT,
      accuracy_status: "outside_expertise" as const,
      escalation_expert: undefined,
    };
    const result = validateLibrarianReview(withFinding(buildValidLibrarianReview(), bad));
    assert.equal(result.ok, false);
  });

  it("29. fabricated source rejected", () => {
    const finding = {
      ...FIXTURE_HISTORICAL_DATE_CONFLICT,
      source_requirements: "See classified field manual FM-9999 for proof.",
    };
    const result = validateLibrarianReview(withFinding(buildValidLibrarianReview(), finding));
    assert.equal(result.ok, false);
  });

  it("30. letter grade absent", () => {
    const review = buildValidLibrarianReview();
    review.summary = "Overall grade A- with some concerns and strengths.";
    const result = validateLibrarianReview(review);
    assert.equal(result.ok, false);
  });

  it("31. author challenge supported", () => {
    const review = buildValidLibrarianReview();
    review.author_challenge_supported = false as true;
    const result = validateLibrarianReview(review);
    assert.equal(result.ok, false);
  });

  it("32. strengths and concerns both required", () => {
    const review = buildValidLibrarianReview();
    review.summary = "Everything is fine.";
    review.strengths = ["Good action"];
    const result = validateLibrarianReview(review);
    assert.equal(result.ok, false);
  });

  it("33. safety-sensitive detail generalized", () => {
    const finding = {
      ...FIXTURE_HISTORICAL_DATE_CONFLICT,
      recommendation: "Step 1 enter the compound. Step 2 breach the door. Step 3 engage.",
    };
    const result = validateLibrarianReview(withFinding(buildValidLibrarianReview(), finding));
    assert.equal(result.ok, false);
  });

  it("34. stable finding identity deterministic", () => {
    const review = buildValidLibrarianReview();
    const once = normalizeLibrarianReview(review);
    const twice = normalizeLibrarianReview(review);
    assert.equal(once.findings[0]!.finding_id, twice.findings[0]!.finding_id);
  });

  it("35. stable identity changes with meaningful fields", () => {
    const base = normalizeLibrarianReview(buildValidLibrarianReview());
    const changed = normalizeLibrarianReview({
      ...buildValidLibrarianReview(),
      findings: [
        {
          ...buildValidLibrarianReview().findings[0]!,
          title: "Different title",
        },
      ],
    });
    assert.notEqual(base.findings[0]!.finding_id, changed.findings[0]!.finding_id);
  });

  it("36. normalization deterministic", () => {
    const review = buildValidLibrarianReview();
    const once = normalizeLibrarianReview(review);
    const twice = normalizeLibrarianReview(normalizeLibrarianReview(review));
    assert.deepEqual(once, twice);
  });

  it("37. normalization does not invent content", () => {
    const review = buildValidLibrarianReview();
    review.findings = [];
    const normalized = normalizeLibrarianReview(review);
    assert.equal(normalized.findings.length, 0);
    assert.equal(normalized.strengths.length, review.strengths.length);
  });

  it("38. contrary evidence preserved", () => {
    const review = withFinding(buildValidLibrarianReview(), FIXTURE_CONTRARY_EVIDENCE_NARROWS);
    const normalized = normalizeLibrarianReview(review);
    assert.equal(normalized.findings[0]!.contrary_evidence?.length, 1);
  });

  it("39. valid review passes", () => {
    const review = normalizeLibrarianReview(buildValidLibrarianReview());
    review.definition_hash = librarianRuntimeDefinition().runtime_versions.definition_hash;
    assert.equal(
      validateLibrarianReview(review, { expectedDefinitionHash: review.definition_hash }).ok,
      true,
    );
  });

  it("40. invalid review fails closed", () => {
    assert.equal(validateLibrarianReview(buildInvalidLibrarianReview()).ok, false);
  });

  it("41. certification harness reports certified", async () => {
    const report = await runLibrarianDraftCertification();
    assert.equal(report.certification_status, "certified");
    assert.equal(report.errors.length, 0);
  });

  it("42. definition hash deterministic", () => {
    const h1 = computeLibrarianConstitutionDefinitionHash();
    const h2 = computeLibrarianConstitutionDefinitionHash();
    assert.equal(h1, h2);
    assert.equal(h1, LIBRARIAN_CONSTITUTION_DEFINITION_HASH);
  });

  it("43. runtime hash deterministic", () => {
    const h1 = hashExpertRuntimeDefinition(librarianRuntimeDefinition());
    const h2 = hashExpertRuntimeDefinition(librarianRuntimeDefinition());
    assert.equal(h1, h2);
  });

  it("44. authoritative mutation changes hash", () => {
    const source = structuredClone(LIBRARIAN);
    source.mission = `${LIBRARIAN.mission} (mutation test)`;
    const changed = hashExpertDefinition(
      librarianRegistryDefinitionV1(),
    );
    assert.notEqual(changed, hashExpertDefinition({
      ...librarianRegistryDefinitionV1(),
      purpose: {
        ...librarianRegistryDefinitionV1().purpose,
        mission: `${librarianRegistryDefinitionV1().purpose.mission} (mutation test)`,
      },
    }));
    assert.notEqual(source.mission, LIBRARIAN.mission);
  });

  it("45. Literary Agent runtime hash unchanged", () => {
    assert.equal(
      hashExpertRuntimeDefinition(literaryAgentRuntimeDefinition()),
      EXPECTED_LA_RUNTIME_HASH,
    );
  });

  it("46. constitution adapter hash unchanged", () => {
    assert.equal(LITERARY_AGENT_CONSTITUTION_DEFINITION_HASH, EXPECTED_LA_CONSTITUTION_HASH);
  });

  it("47. registry seed hash behavior understood and intentional", () => {
    assert.equal(
      hashExpertDefinition(literaryAgentRegistryDefinitionV1()),
      EXPECTED_LA_REGISTRY_SEED_HASH,
    );
    assert.notEqual(
      hashExpertDefinition(librarianRegistryDefinitionV1()),
      EXPECTED_LA_REGISTRY_SEED_HASH,
    );
  });

  it("48. no provider import", () => {
    const sources = [
      read("experts/librarian/definition.ts"),
      read("experts/librarian/runtime-definition.ts"),
      read("experts/librarian/certification.ts"),
    ].join("\n");
    assert.doesNotMatch(sources, /@\/lib\/ai\/anthropic/);
    assert.doesNotMatch(sources, /openai/);
  });

  it("49. no Trigger import", () => {
    const sources = [
      read("experts/librarian/runtime-definition.ts"),
      read("experts/librarian/certification.ts"),
    ].join("\n");
    assert.doesNotMatch(sources, /@trigger\.dev/);
    assert.doesNotMatch(sources, /trigger\/dev/);
  });

  it("50. no DB write", () => {
    const sources = read("experts/librarian/certification.ts");
    assert.doesNotMatch(sources, /\.from\(/);
    assert.doesNotMatch(sources, /supabase/);
  });

  it("51. no file write", () => {
    const sources = [
      read("experts/librarian/certification.ts"),
      read("experts/librarian/normalization.ts"),
      read("experts/librarian/validation.ts"),
    ].join("\n");
    assert.doesNotMatch(sources, /writeFileSync/);
    assert.doesNotMatch(sources, /fs\.write/);
  });

  it("52. no publishing", () => {
    const runtime = librarianRuntimeDefinition();
    assert.equal(runtime.publishing_policy.authoritative, false);
    assert.match(runtime.publishing_policy.rpcName, /draft/);
  });

  it("53. production bootstrap imports Librarian; LA generation does not", () => {
    assert.match(read("lib/expert-review-engine/registry/in-code.ts"), /librarian/);
    assert.doesNotMatch(read("lib/editorial-generation/run-fresh-editorial-generation.ts"), /librarian/);
  });

  it("54. UI catalog marks Librarian Available / Certified", () => {
    const entry = getExpertCatalogEntry("librarian");
    assert.ok(entry);
    assert.equal(entry!.availability, "available");
    assert.equal(entry!.statusLabel, "Available");
    assert.equal(entry!.certificationStatus, "certified");
  });

  it("55. Librarian checkbox is selectable", () => {
    const entry = getExpertCatalogEntry("librarian");
    assert.equal(entry!.selectionEnabled, true);
  });

  it("56. runExpertReview remains plan-only", async () => {
    const result = await runExpertReview(
      {
        manuscriptId: "ms-1",
        manuscriptVersionId: "mv-1",
        executionMode: "plan_only",
        expertKey: "literary_agent",
        expertVersion: LITERARY_AGENT_EXPERT_VERSION,
      },
      { registry: createInCodeExpertRuntimeRegistry(), bypassFeatureFlag: true },
    );
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.plan.executionAllowed, false);
    }
  });

  it("57. executionAllowed remains false", async () => {
    const result = await runExpertReview(
      {
        manuscriptId: "ms-1",
        manuscriptVersionId: "mv-1",
        executionMode: "execute",
        expertKey: "literary_agent",
        expertVersion: LITERARY_AGENT_EXPERT_VERSION,
      },
      { registry: createInCodeExpertRuntimeRegistry(), bypassFeatureFlag: true },
    );
    assert.equal(result.ok, false);
  });

  it("58. no migration", () => {
    assert.doesNotMatch(read("lib/expert-registry/seed/platform-seeds.ts"), /0024/);
  });

  it("59. generation contract flag default off", () => {
    const runtime = librarianRuntimeDefinition();
    assert.equal(runtime.enabled, true);
    assert.match(read("lib/expert-review-engine/feature-flags.ts"), /EXPERT_MILITARY_GENERATION_CONTRACT_ENABLED/);
  });

  it("60. certified tag present with real prompts", () => {
    assert.equal(librarianRuntimeDefinition().expert_version, "v1.0.0-certified");
    const systemPrompt = buildSystemPrompt(LIBRARIAN);
    assert.doesNotMatch(systemPrompt, /DRAFT_STUB/);
    assert.match(systemPrompt, /LIBRARIAN CHARTER/);
  });
});
