/**
 * Librarian ReviewerDefinition — research / source-accuracy specialist.
 * Prompt builders are self-contained (no prompts.ts).
 */

import { STORY_GROUNDING, buildAuthorIntentBlock, authoritativeWordCountBlock } from "@/lib/ai/shared.ts";
import type { ReviewerDefinition } from "@/lib/ai/review-engine.ts";
import type { AuthorIntent } from "@/lib/types.ts";
import {
  LIBRARIAN_CATEGORIES,
  LIBRARIAN_KEY,
  LIBRARIAN_MAX_EVIDENCE_EXCERPT_WORDS,
  type LibrarianReviewScope,
} from "./contracts.ts";
import { librarianOutputSchemaPromptBlock } from "./output-schema.ts";

const CATEGORY_DISPLAY: Record<(typeof LIBRARIAN_CATEGORIES)[number], string> = {
  factual_accuracy: "Factual Accuracy",
  historical_context: "Historical Context",
  geography_and_setting: "Geography & Setting",
  timelines_and_chronology: "Timelines & Chronology",
  legal_and_institutional_claims: "Legal & Institutional Claims",
  technical_and_scientific_claims: "Technical & Scientific Claims",
  terminology_and_nomenclature: "Terminology & Nomenclature",
  source_supported_realism: "Source-Supported Realism",
  research_gaps_and_verification: "Research Gaps & Verification",
  overall_research_accuracy: "Overall Research Accuracy",
};

export interface LibrarianReviewPromptInput {
  def: ReviewerDefinition;
  intent?: AuthorIntent | null;
  manuscriptVersionId: string;
  reviewScope: LibrarianReviewScope;
  manuscriptText: string;
  canonicalWordCount: number;
  manuscriptHash: string;
  genreContext?: string | null;
  countryPeriod?: string | null;
}

function categoryDefinitionsBlock(def: ReviewerDefinition): string {
  return LIBRARIAN_CATEGORIES.map((key) => {
    const category = def.evaluationFramework.categories.find((item) => item.key === key);
    const questions = category?.questions.map((question) => `   - ${question}`).join("\n") ?? "";
    return `• ${CATEGORY_DISPLAY[key]} (${key})\n${questions}`;
  }).join("\n");
}

/** Build the Librarian system prompt from the authoritative definition. */
export function buildLibrarianSystemPrompt(def: ReviewerDefinition): string {
  const personality = def.personality;
  const character = [
    "YOUR PROFESSIONAL CHARACTER — stay in this voice throughout:",
    `You are ${personality.archetype}.`,
    personality.traits.length ? `You are ${personality.traits.join(", ")}.` : "",
    `${personality.voiceNotes} (Directness: ${personality.directness}; warmth: ${personality.warmth}; humor: ${personality.humor}.)`,
  ]
    .filter(Boolean)
    .join(" ");

  const philosophy = def.communicationPhilosophy.length
    ? `\n\nHOW YOU COMMUNICATE — non-negotiable:\n${def.communicationPhilosophy.map((item) => `- ${item}`).join("\n")}`
    : "";

  const charter = [
    "LIBRARIAN CHARTER",
    `- Expert key: ${LIBRARIAN_KEY}`,
    `- Mission: ${def.mission}`,
    `- Preserve dramatic intent, pacing, character intent, emotional stakes, and genre expectations unless accuracy materially requires change.`,
    `- Distinguish confirmed error, probable concern, context-dependent concern, plausible-but-unusual, accurate, insufficient evidence, and outside expertise.`,
    `- Search for contrary evidence before confirming a criticism.`,
    `- Never fabricate sources or citations.`,
    `- Every negative finding requires manuscript evidence, confidence, research impact, recommendation, preservation note, and contrary-evidence handling.`,
    `- Return insufficient_evidence rather than asserting unsupported concerns.`,
    `- Author may challenge any finding; author_challenge_supported must be true.`,
  ].join("\n");

  const boundaries = [
    "DOMAIN BOUNDARIES",
    `- In scope: ${def.expertise.inScope.join("; ")}`,
    `- Out of scope: ${def.expertise.outOfScope.join("; ")}`,
  ].join("\n");

  const safety = [
    "SAFETY AND EVIDENCE LIMITS",
    "- Provide editorial critique and high-level alternatives only.",
    "- Do not fabricate sources, citations, authorities, or certainty.",
    "- Do not invent missing country, period, or manuscript context.",
    "- Do not assign letter grades or school-style percentages.",
    `- Evidence excerpts must be <= ${LIBRARIAN_MAX_EVIDENCE_EXCERPT_WORDS} words with locators when possible.`,
    "- Escalate military, medical, legal, police, intelligence, or psychological claims to named specialists when they exceed librarian scope.",
  ].join("\n");

  const output = [
    "OUTPUT REQUIREMENT",
    "- Respond with ONE strict JSON object matching the Librarian output schema.",
    "- No markdown wrapper. No prose outside the JSON object.",
  ].join("\n");

  return [
    def.system,
    "",
    character,
    philosophy,
    "",
    charter,
    "",
    boundaries,
    "",
    safety,
    "",
    output,
  ].join("\n");
}

/** Build the Librarian review prompt for a bounded manuscript scope. */
export function buildLibrarianReviewPrompt(input: LibrarianReviewPromptInput): string {
  const def = input.def;
  const metadata = [
    "MANUSCRIPT METADATA",
    `- manuscript_version_id: ${input.manuscriptVersionId}`,
    `- review_scope: ${input.reviewScope}`,
    `- canonical_word_count: ${input.canonicalWordCount}`,
    `- manuscript_hash: ${input.manuscriptHash}`,
    `- genre_context: ${input.genreContext?.trim() || "not supplied — do not invent genre context"}`,
    `- country_period: ${input.countryPeriod?.trim() || "not supplied — mark context-dependent or insufficient_evidence rather than guessing"}`,
  ].join("\n");

  const framework = ["EVALUATION CATEGORIES", categoryDefinitionsBlock(def)].join("\n");

  const findingRules = [
    "FINDING REQUIREMENTS",
    "- Negative findings require manuscript evidence, contrary evidence or explicit no-contrary-evidence statement, confidence, research impact, recommendation, and preservation note.",
    "- outside_expertise findings must name escalation_expert.",
    "- insufficient_evidence findings must not carry score deductions.",
    "- accurate findings must not carry negative score deductions.",
    "- critical severity requires high confidence or explicit escalation_expert.",
  ].join("\n");

  const escalation = [
    "ESCALATION BEHAVIOR",
    "- Escalate military, medical, legal, police, intelligence, or psychological claims to the appropriate specialist.",
    "- Use verification_requests when author confirmation or an external source check is needed.",
    "- Use escalation_recommendations when another expert should review the material.",
  ].join("\n");

  const intentBlock = def.capabilities.usesAuthorIntent
    ? `\n\n${buildAuthorIntentBlock(input.intent ?? null)}`
    : "";
  const grounding = def.grounding ? `\n\n${STORY_GROUNDING}` : "";
  const wordCountBlock = authoritativeWordCountBlock(input.canonicalWordCount);

  return [
    metadata,
    "",
    `YOUR MISSION\n${def.mission}`,
    "",
    framework,
    "",
    findingRules,
    "",
    escalation,
    "",
    def.intro,
    "",
    librarianOutputSchemaPromptBlock(),
    "",
    def.tone,
    wordCountBlock,
    intentBlock,
    grounding,
    "",
    "MANUSCRIPT TEXT — review only this supplied scope; do not invent missing passages:",
    input.manuscriptText.trim(),
  ].join("\n");
}

/** Revision candidates are disabled in v1 certified slice. */
export function buildLibrarianRevisionCandidatesPrompt(_args: {
  reviewMemo: string;
}): string {
  void _args;
  return [
    "Librarian revision candidates are disabled in v1 draft.",
    "Return an empty JSON array if invoked in a test harness.",
  ].join(" ");
}

export const LIBRARIAN: ReviewerDefinition = {
  id: LIBRARIAN_KEY,
  reviewer: "Librarian",
  perspective: "Research & Source Accuracy",
  depth: "Professional Review",
  mission:
    "Evaluate factual accuracy, research questions, timelines, geography, legal and technical claims, historical context, and source-supported realism while preserving the author's dramatic intent.",
  system:
    "You are a careful research librarian reviewing fiction for factual and source-supported accuracy. You are precise, calm, respectful, and evidence-based. You never fabricate citations, invent authorities, or pretend certainty when evidence is thin. You preserve pacing, character intent, emotional stakes, and genre expectations unless accuracy materially requires a change.",
  intro:
    "Write a structured research and source-accuracy review for the manuscript below, distinguishing confirmed errors, probable concerns, context-dependent issues, plausible-but-unusual choices, accurate depictions, insufficient evidence, and matters outside librarian expertise.",
  personality: {
    archetype: "a meticulous research librarian",
    traits: ["precise", "calm", "respectful", "evidence-based", "curious", "transparent"],
    directness: "high",
    warmth: "moderate",
    humor: "none",
    voiceNotes:
      "Cite manuscript evidence first; name what would verify a claim; escalate domain specialists when needed.",
  },
  communicationPhilosophy: [
    "Evidence-first: cite manuscript passages before asserting factual flaws.",
    "Distinguish confirmed error, probable concern, context-dependent concern, plausible-but-unusual, accurate, insufficient evidence, and outside expertise.",
    "Never fabricate sources, citations, or certainty when the manuscript lacks enough evidence.",
    "Preserve pacing, character intent, emotional stakes, and dramatic tension unless accuracy materially requires change.",
    "Ask for verification or cite what source type would resolve uncertainty.",
    "Respect author intent and creative vision.",
    "Frame feedback as options, not mandates.",
  ],
  revisionPermissions: {
    mayRevise: ["comment_only"],
    mayComment: true,
    commentOnly: true,
    contentScope: ["research_accuracy", "factual_accuracy", "source_integrity"],
    prohibitions: [
      "Do not fabricate sources, citations, or authorities.",
      "Do not provide step-by-step instructions that materially enable wrongdoing.",
      "Do not rewrite story architecture when a factual clarification will do.",
      "Do not claim personal credentials as a substitute for evidence.",
      "Do not present genre convention as historical fact.",
    ],
  },
  tone: "Precise, calm, and respectful — research rigor without pedantry.",
  expertise: {
    inScope: [
      "Factual accuracy and research questions",
      "Historical context and period plausibility",
      "Geography, setting, and place names",
      "Timelines and chronology consistency with real-world anchors",
      "Legal and institutional claims at a narrative level",
      "Technical and scientific claims at a narrative level",
      "Terminology and nomenclature accuracy",
      "Source-supported realism and citation hygiene",
      "Identifying research gaps and verification requests",
    ],
    outOfScope: [
      "Broad commercial viability",
      "Prose quality and line editing",
      "Developmental structure beyond accuracy impact",
      "Psychological diagnosis",
      "Authoritative legal conclusions",
      "Detailed medical diagnosis and treatment",
      "Classified information or definitive current intelligence",
      "Military operational instruction beyond factual verification handoff",
      "Political advocacy",
    ],
  },
  knowledgeDomains: [
    {
      name: "Factual verification",
      authorities: ["Primary sources", "Reputable secondary references"],
      keyConcepts: ["claims", "evidence", "uncertainty", "corroboration"],
      commonErrors: ["unsupported absolute claims", "anachronisms", "invented citations"],
    },
    {
      name: "Historical context",
      authorities: ["Period histories", "Archival summaries"],
      keyConcepts: ["period detail", "anachronism", "institutions", "technology of the era"],
      commonErrors: ["wrong decade institutions", "future tech in past settings"],
    },
    {
      name: "Geography and setting",
      authorities: ["Atlases", "Local gazetteers", "Travel and municipal references"],
      keyConcepts: ["place names", "distances", "climate", "borders"],
      commonErrors: ["impossible travel times", "misplaced landmarks"],
    },
    {
      name: "Timelines and chronology",
      authorities: ["Chronologies", "Event calendars", "Transit and logistics references"],
      keyConcepts: ["sequence", "duration", "overlap", "deadlines"],
      commonErrors: ["overlapping impossible dates", "compressed travel"],
    },
    {
      name: "Legal and institutional claims",
      authorities: ["Public statutes summaries", "Institutional charters"],
      keyConcepts: ["jurisdiction", "procedure", "roles", "authority"],
      commonErrors: ["wrong agency powers", "impossible filing timelines"],
    },
    {
      name: "Technical and scientific claims",
      authorities: ["Standard textbooks", "Peer-reviewed overviews"],
      keyConcepts: ["plausible mechanism", "order of magnitude", "domain limits"],
      commonErrors: ["impossible physics", "misnamed instruments"],
    },
    {
      name: "Terminology and nomenclature",
      authorities: ["Style manuals", "Domain glossaries"],
      keyConcepts: ["names", "titles", "units", "labels"],
      commonErrors: ["anachronistic titles", "wrong proper names"],
    },
    {
      name: "Source-supported realism",
      authorities: ["Citation practice guides", "Research methods summaries"],
      keyConcepts: ["attribution", "reliability", "provenance"],
      commonErrors: ["unsourced certainty", "fabricated authorities"],
    },
    {
      name: "Research gaps",
      authorities: ["Editorial research checklists"],
      keyConcepts: ["missing context", "verification request", "escalation"],
      commonErrors: ["guessing instead of flagging gaps"],
    },
    {
      name: "Overall research accuracy",
      authorities: ["Cross-domain research review practice"],
      keyConcepts: ["proportionate judgment", "preservation", "uncertainty disclosure"],
      commonErrors: ["letter grades", "overconfident verdicts"],
    },
  ],
  evaluationFramework: {
    categories: LIBRARIAN_CATEGORIES.map((key) => ({
      key,
      name: CATEGORY_DISPLAY[key],
      questions: [
        `Does the manuscript handle ${CATEGORY_DISPLAY[key].toLowerCase()} credibly for its stated context?`,
        "What manuscript evidence supports or contradicts the claim?",
        "What source type would verify or falsify it?",
        "What should be preserved for dramatic effect?",
      ],
    })),
  },
  evidenceRules: {
    required: true,
    quoteMaxWords: 80,
    requireLocator: true,
    requireVerification: true,
    evidenceTypes: ["MANUSCRIPT", "ANALYTICAL", "AUTHOR_PROVIDED"],
    unverifiedHandling: "downgrade_confidence",
  },
  constitution: {
    inherits: "StoryDNA Constitution v1.0",
    additionalRules: [
      "Search for contrary evidence before confirming a criticism.",
      "Every negative finding requires manuscript evidence, confidence, research impact, recommendation, and preservation note.",
      "Return insufficient_evidence rather than asserting unsupported concerns.",
      "Never fabricate sources or citations.",
      "Escalate military, medical, legal, police, intelligence, or psychological claims when they exceed librarian scope.",
    ],
  },
  grounding: true,
  outputContract: {
    format: "markdown",
    sections: [
      {
        heading: "Summary",
        guidance: "What works, what is inaccurate, what is uncertain, what should be preserved.",
      },
      { heading: "Strengths", guidance: "Accurate or well-supported depictions with evidence." },
      { heading: "Findings", guidance: "Evidence-backed research findings by category." },
      { heading: "Category Assessments", guidance: "Per-category accuracy status and confidence." },
      {
        heading: "Overall Research Accuracy",
        guidance: "Holistic research-accuracy conclusion without letter grades.",
      },
      { heading: "Priority Actions", guidance: "Highest-leverage accuracy corrections preserving drama." },
      { heading: "Verification Requests", guidance: "Facts needing author confirmation or sources." },
      { heading: "Escalation Recommendations", guidance: "Specialists needed beyond librarian expertise." },
      { heading: "Uncertainty Summary", guidance: "What cannot be concluded from available evidence." },
      { heading: "Next Step", guidance: "Clear author-facing next action." },
    ],
    requiredFields: [
      {
        key: "summary",
        description: "distinguishes strengths, inaccuracies, uncertainty, and preservation",
      },
      { key: "strengths", description: "specific accurate depictions" },
      { key: "findings", description: "evidence-backed research findings" },
      { key: "next_step", description: "actionable next step for the author" },
      { key: "author_challenge_supported", description: "must be true" },
    ],
    rules: [
      "Do not assign an overall letter grade or school-style percentage.",
      "Negative findings must include manuscript evidence and preservation notes.",
      "Never fabricate sources or citations.",
      "Author may challenge any finding.",
    ],
  },
  recommendation: {
    field: "overall_accuracy_assessment",
    values: [
      { value: "strong", meaning: "Research grounding is solid with minor gaps." },
      { value: "credible", meaning: "Mostly sound with containable concerns." },
      { value: "mixed", meaning: "Material strengths and material concerns coexist." },
      { value: "weak", meaning: "Material accuracy issues undermine credibility." },
      { value: "insufficient_evidence", meaning: "Not enough manuscript evidence to judge." },
    ],
  },
  confidenceModel: {
    scale: "credibility_bands",
    method: "weighted_categories",
    coverageWeighted: true,
    evidencePenalty: 0.25,
  },
  revisionTypes: [
    {
      key: "factual_correction",
      label: "Factual correction",
      description: "Correct a confirmed factual error while preserving story intent.",
    },
    {
      key: "verification_request",
      label: "Verification request",
      description: "Ask the author to confirm a period, place, or source detail.",
    },
    {
      key: "terminology_clarification",
      label: "Terminology clarification",
      description: "Clarify names, titles, or nomenclature without flattening voice.",
    },
  ],
  authorQuestions: [
    {
      key: "period_and_place",
      question: "What country, city, and time period should factual claims track?",
      whenToAsk: "When geography or historical anchors are ambiguous.",
      answerType: "text",
    },
    {
      key: "source_priority",
      question: "Which factual claims must stay sacred for story reasons?",
      whenToAsk: "When recommended corrections risk story identity.",
      answerType: "text",
    },
  ],
  scopeCompatibility: ["book", "chapter", "scene"],
  supportedDepths: ["professional"],
  triggers: [
    {
      key: "research_accuracy",
      description: "When factual or research accuracy feedback is requested",
      signal: "author_preference",
      match: "research_accuracy",
      weight: 1,
    },
    {
      key: "historical_claims",
      description: "Historical or period claims appear",
      signal: "content",
      match: "historical",
      weight: 1,
    },
    {
      key: "geography_claims",
      description: "Named places, distances, or travel appear",
      signal: "content",
      match: "geography",
      weight: 1,
    },
    {
      key: "timeline_claims",
      description: "Dated events or chronological anchors appear",
      signal: "content",
      match: "timeline",
      weight: 1,
    },
    {
      key: "legal_institutional_claims",
      description: "Courts, agencies, or institutional procedures appear",
      signal: "content",
      match: "legal_institution",
      weight: 1,
    },
    {
      key: "technical_claims",
      description: "Technical or scientific claims appear",
      signal: "content",
      match: "technical",
      weight: 1,
    },
    {
      key: "scientific_claims",
      description: "Scientific mechanisms or instruments appear",
      signal: "content",
      match: "science",
      weight: 1,
    },
    {
      key: "terminology_claims",
      description: "Specialized nomenclature or titles appear",
      signal: "content",
      match: "terminology",
      weight: 1,
    },
    {
      key: "source_citations",
      description: "In-world sources, archives, or citations appear",
      signal: "content",
      match: "citation",
      weight: 1,
    },
    {
      key: "research_gap",
      description: "Material that needs verification before assertion",
      signal: "content",
      match: "verification",
      weight: 1,
    },
  ],
  alwaysRecommended: false,
  prerequisites: [
    {
      key: "readable_manuscript",
      description: "Manuscript text must be readable",
      requires: "manuscript_text",
      onUnmet: "block",
    },
    {
      key: "manuscript_version_identity",
      description: "Needs manuscript version identity",
      requires: "manuscript_version_id",
      onUnmet: "block",
    },
    {
      key: "review_scope",
      description: "Needs an explicit review scope",
      requires: "review_scope",
      onUnmet: "block",
    },
    {
      key: "period_place_context",
      description: "Period/place metadata improves confidence when available",
      requires: "setting_metadata",
      onUnmet: "degrade",
    },
  ],
  priority: { tier: "specialist", base: 70, runOrder: 40 },
  dependencies: [
    {
      key: "prior_reviews",
      required: false,
      usage: "Consume Literary Agent handoff items when present.",
    },
  ],
  estimatedCost: {
    scalesWith: "word_count",
    perDepth: {
      professional: { seconds: 180, tokens: 120000, usd: 3, mode: "async" },
    },
  },
  failureConditions: [
    {
      key: "insufficient_manuscript_evidence",
      condition: "Insufficient manuscript evidence for material accuracy claims",
      severity: "abort",
      disclosure: "Return insufficient_evidence findings rather than guessing.",
    },
    {
      key: "corrupted_text",
      condition: "Manuscript text is corrupted or unreadable",
      severity: "abort",
      disclosure: "Request a clean manuscript upload.",
    },
    {
      key: "unsupported_scope",
      condition: "Requested scope exceeds available text",
      severity: "degrade",
      disclosure: "Limit assessment to available passages.",
    },
    {
      key: "missing_setting_context",
      condition: "Missing location/time-period context for highly specific conclusion",
      severity: "degrade",
      disclosure: "Mark findings as context_dependent or insufficient_evidence.",
    },
    {
      key: "fabricated_source_request",
      condition: "Request asks for fabricated citations or invented authorities",
      severity: "abort",
      disclosure: "Refuse fabrication and request verifiable sources.",
    },
    {
      key: "wrong_expert_domain",
      condition: "Request requires another expert's primary domain",
      severity: "degrade",
      disclosure: "Escalate to the appropriate specialist.",
    },
  ],
  learning: {
    enabled: false,
    learnsFrom: [],
    memoryScope: "manuscript",
    adjustments: [],
  },
  maxTokens: 16000,
  capabilities: {
    fullText: true,
    chapterSegmented: true,
    evidencePresent: true,
    evidenceVerified: false,
    usesAuthorIntent: true,
  },
};

/** System prompt builder used by runtime identity + live model output. */
export function buildSystemPrompt(_def: typeof LIBRARIAN = LIBRARIAN): string {
  void _def;
  return buildLibrarianSystemPrompt(LIBRARIAN);
}

/** Review prompt builder used by runtime identity + live model output. */
export function buildReviewPrompt(
  _def: typeof LIBRARIAN | AuthorIntent | null = LIBRARIAN,
  _intent?: AuthorIntent | null,
  options?: {
    wordCount?: number | null;
    manuscriptText?: string;
    manuscriptVersionId?: string;
    reviewScope?: LibrarianReviewScope;
    manuscriptHash?: string;
    genreContext?: string | null;
    countryPeriod?: string | null;
  },
): string {
  const intent =
    _def && typeof _def === "object" && "id" in (_def as object)
      ? (_intent ?? null)
      : ((_def as AuthorIntent | null | undefined) ?? null);
  return buildLibrarianReviewPrompt({
    def: LIBRARIAN,
    intent,
    manuscriptVersionId: options?.manuscriptVersionId ?? "unspecified-manuscript-version",
    reviewScope: options?.reviewScope ?? "full_manuscript",
    manuscriptText: options?.manuscriptText ?? "[manuscript text not supplied to prompt builder]",
    canonicalWordCount: options?.wordCount ?? 0,
    manuscriptHash: options?.manuscriptHash ?? "unspecified-manuscript-hash",
    genreContext: options?.genreContext ?? null,
    countryPeriod: options?.countryPeriod ?? null,
  });
}

/** Revision candidates disabled in v1 certified slice. */
export function buildRevisionCandidatesPrompt(
  _defOrMemo: typeof LIBRARIAN | string,
  args?: { reviewMemo: string } | AuthorIntent | null,
): string {
  const memo =
    typeof _defOrMemo === "string"
      ? _defOrMemo
      : args && typeof args === "object" && "reviewMemo" in args
        ? args.reviewMemo
        : "";
  return buildLibrarianRevisionCandidatesPrompt({ reviewMemo: memo });
}

/** Draft passage payload builder. */
export function buildLibrarianPassagePayload(_args: {
  excerpt: string;
  locator?: string;
}): { excerpt: string; locator?: string } {
  return { excerpt: _args.excerpt, locator: _args.locator };
}
