"use server";

import { assertManuscriptAccess, assertRowAccess } from "@/lib/auth/dal.ts";

import { Document, Packer } from "docx";
import { markdownToParagraphs } from "@/lib/docx-markdown";
import {
  estimateCallCostUsd,
  usageFromAnthropicMessage,
} from "@/lib/editorial-generation/literary-agent-cost.ts";
import {
  buildEicReportUserPrompt,
  EIC_REPORT_SYSTEM,
  eicReportMarkdown,
  findingsFromBibleFlags,
  flagsForManuscript,
  relevantDecisionLines,
  type BibleFlagRow,
  findingsFromEditorialIssues,
  findingsFromReviewJson,
  parseEicReport,
  type EicReport,
  type ExpertFinding,
} from "@/lib/editor-in-chief/consolidate.ts";
import {
  VERIFY_SYSTEM,
  applyVerdicts,
  buildVerifyUserPrompt,
  findingsToVerify,
  manuscriptWindows,
  mergeVerdicts,
  parseVerifyVerdicts,
  type FindingVerification,
} from "@/lib/editor-in-chief/verify-findings.ts";
import { AUTHOR_INTENTS } from "@/lib/editor-in-chief/team-plan.ts";
import { describeScope, filterFindingsToScope, normalizeScope, scopeText } from "@/lib/editor-in-chief/chapter-scope.ts";
import { listLineEditorChapterHeadings } from "@/experts/line-editor/live-hard-cap.ts";
import { getManuscriptMeta, getManuscriptReviewContext } from "@/lib/reviews.ts";
import { passageInDraft } from "@/lib/edit-choices/overlap.ts";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { loadCurrentDecisions } from "@/app/actions/decisions.ts";
import { findingKey, settledLinesFromDecisions } from "@/lib/decisions/decisions.ts";

type Fail = { ok: false; error: string };

const MIGRATION_HINT = "Database migration required. Apply supabase/migrations/0047_eic_reports.sql.";
const friendly = (m: string) => (m.includes("eic_reports") ? MIGRATION_HINT : m);

export interface SavedEicReport {
  id: string;
  intent_key: string;
  author_note: string | null;
  findings: ExpertFinding[];
  report: EicReport;
  manuscript_version_id: string | null;
  created_at: string;
}

const COLS = "id, intent_key, author_note, findings, report, manuscript_version_id, created_at";

type Row = { review_json: { findings?: unknown[] } | null; manuscript_version_id: string | null; created_at: string };

/** Every saved expert finding for this book, current draft first. */
export async function gatherExpertFindings(
  manuscriptId: string,
): Promise<{ findings: ExpertFinding[]; currentVersionId: string | null; seriesId: string | null; title: string } | null> {
  await assertManuscriptAccess(manuscriptId);
  const meta = await getManuscriptMeta(manuscriptId);
  if (!meta) return null;
  const current = meta.current_version_id ?? null;
  const supabase = getSupabaseAdmin();

  const rows = async (table: string): Promise<Row[]> => {
    const { data, error } = await supabase
      .from(table)
      .select("review_json, manuscript_version_id, created_at")
      .eq("manuscript_id", manuscriptId)
      .order("created_at", { ascending: false })
      .limit(60);
    return error || !data ? [] : (data as Row[]);
  };
  /** Prefer runs on the current draft; fall back to the newest run. */
  const pick = (list: Row[], all: boolean): Row[] => {
    const onCurrent = list.filter((r) => current && r.manuscript_version_id === current);
    if (onCurrent.length) return all ? onCurrent.reverse() : onCurrent.slice(0, 1);
    return all ? list.slice(0, 20).reverse() : list.slice(0, 1);
  };
  const flatten = (key: string, picked: Row[]) => {
    const out: ExpertFinding[] = [];
    for (const r of picked) out.push(...findingsFromReviewJson(key, r.review_json?.findings ?? [], out.length + 1));
    return out;
  };

  const [deRows, leRows, milRows, libRows] = await Promise.all([
    rows("developmental_editor_draft_reviews"),
    rows("line_editor_draft_reviews"),
    rows("military_expert_draft_reviews"),
    rows("librarian_draft_reviews"),
  ]);

  const hu = await supabase
    .from("humanizer_passes")
    .select("findings, manuscript_version_id, created_at")
    .eq("manuscript_id", manuscriptId)
    .order("created_at", { ascending: true });
  const huRows = ((hu.data ?? []) as Array<{ findings: unknown[]; manuscript_version_id: string | null }>);
  const huPicked = huRows.some((r) => current && r.manuscript_version_id === current)
    ? huRows.filter((r) => r.manuscript_version_id === current)
    : huRows;
  const humanizer: ExpertFinding[] = [];
  for (const r of huPicked) humanizer.push(...findingsFromReviewJson("humanizer", r.findings ?? [], humanizer.length + 1));

  // Batch experts stored in expert_passes, preferring passes on the current draft.
  const passFindings = async (expertKey: string): Promise<ExpertFinding[]> => {
    const res = await supabase
      .from("expert_passes")
      .select("findings, manuscript_version_id, created_at")
      .eq("manuscript_id", manuscriptId)
      .eq("expert_key", expertKey)
      .order("created_at", { ascending: true });
    const rows = (res.data ?? []) as Array<{ findings: unknown[]; manuscript_version_id: string | null }>;
    const picked = rows.some((r) => current && r.manuscript_version_id === current)
      ? rows.filter((r) => r.manuscript_version_id === current)
      : rows;
    const out: ExpertFinding[] = [];
    for (const r of picked) out.push(...findingsFromReviewJson(expertKey, r.findings ?? [], out.length + 1));
    return out;
  };
  const medical = [
    ...(await passFindings("medical_expert")),
    ...(await passFindings("us_law_enforcement")),
    ...(await passFindings("romance_expert")),
  ];

  const issues = await supabase
    .from("editorial_issues")
    .select("text, area, severity, source_section, owning_reviewer, success_criterion, resolution_status, manuscript_version_id")
    .eq("manuscript_id", manuscriptId)
    .in("resolution_status", ["open", "in_progress"])
    .order("created_at", { ascending: true });
  const issueRows = (issues.data ?? []) as Array<{
    text: string; area: string | null; severity: string | null; source_section: string | null;
    owning_reviewer: string | null; success_criterion: string | null; manuscript_version_id: string | null;
  }>;
  const laIssues = issueRows.some((r) => current && r.manuscript_version_id === current)
    ? issueRows.filter((r) => r.manuscript_version_id === current)
    : issueRows;

  const seriesId = meta.series_id ?? null;
  const bible = await supabase
    .from("story_bibles")
    .select("id")
    .eq(seriesId ? "series_id" : "standalone_manuscript_id", seriesId ?? manuscriptId)
    .maybeSingle();
  let flags: ExpertFinding[] = [];
  const bibleId = (bible.data as { id?: string } | null)?.id;
  if (bibleId) {
    const { data } = await supabase
      .from("story_bible_entries")
      .select("name, fields, evidence, source_manuscript_id")
      .eq("bible_id", bibleId)
      .eq("kind", "flag")
      .neq("status", "rejected");
    // A series bible carries flags from every book in the series; keep only this book's.
    flags = findingsFromBibleFlags(flagsForManuscript((data ?? []) as BibleFlagRow[], manuscriptId));
  }

  const all = [
    ...findingsFromEditorialIssues(laIssues),
    ...flatten("developmental_editor", pick(deRows, false)),
    ...flatten("military_expert", pick(milRows, false)),
    ...medical,
    ...flatten("librarian", pick(libRows, false)),
    ...flags,
    ...flatten("line_editor", pick(leRows, true)),
    ...humanizer,
  ];
  // Findings from an earlier draft whose passage has since changed were
  // already handled (usually by an edit saved in an earlier round); offering
  // them again would repeat the change.
  const draftText = (await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "";
  const findings = draftText.trim() ? all.filter((f) => !f.excerpt || passageInDraft(f.excerpt, draftText)) : all;
  return { findings, currentVersionId: current, seriesId, title: meta.title.replace(/_/g, " ") };
}

export async function latestEicReport(
  manuscriptId: string,
): Promise<
  | { ok: true; report: SavedEicReport | null; available: Record<string, number>; currentVersionId: string | null; changedRefs: string[] }
  | Fail
> {
  await assertManuscriptAccess(manuscriptId);
  const gathered = await gatherExpertFindings(manuscriptId);
  if (!gathered) return { ok: false, error: "Manuscript not found." };
  const available: Record<string, number> = {};
  for (const f of gathered.findings) available[f.expert] = (available[f.expert] ?? 0) + 1;
  const { data, error } = await getSupabaseAdmin()
    .from("eic_reports")
    .select(COLS)
    .eq("manuscript_id", manuscriptId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return { ok: false, error: friendly(error.message) };
  const report = (data as SavedEicReport | null) ?? null;
  // Report findings whose passage is no longer in the current draft.
  const draftText = (await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "";
  const changedRefs =
    report && draftText.trim()
      ? (report.findings ?? []).filter((f) => f.excerpt && !passageInDraft(f.excerpt, draftText)).map((f) => f.ref)
      : [];
  return { ok: true, report, available, currentVersionId: gathered.currentVersionId, changedRefs };
}

/** Read every expert's saved findings and adjudicate them into one plan. */
export async function createEicReport(
  manuscriptId: string,
  intentKey: string,
  authorNote: string,
  chapterIndices: number[] | null = null,
): Promise<{ ok: true; report: SavedEicReport } | Fail> {
  await assertManuscriptAccess(manuscriptId);
  if (chapterIndices && chapterIndices.length === 0) return { ok: false, error: "Tick at least one chapter, or choose the whole book." };
  const intent = AUTHOR_INTENTS.find((i) => i.key === intentKey);
  if (!intent) return { ok: false, error: "Pick a goal for this pass." };
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { ok: false, error: "ANTHROPIC_API_KEY is not set." };

  const gathered = await gatherExpertFindings(manuscriptId);
  if (!gathered) return { ok: false, error: "Manuscript not found." };
  if (gathered.findings.length === 0) {
    return { ok: false, error: "No expert has saved findings for this book yet. Run the recommended experts first." };
  }
  // A chapter pass keeps findings quoting those chapters, plus book-wide story
  // and scene notes that quote no passage, so a structural problem is not hidden.
  const draftText = (await getManuscriptReviewContext(manuscriptId))?.extractedText ?? "";
  const headings = listLineEditorChapterHeadings(draftText);
  const scope = normalizeScope(chapterIndices, headings);
  if (scope) {
    gathered.findings = filterFindingsToScope(gathered.findings, scopeText(draftText, headings, scope));
    if (gathered.findings.length === 0) {
      return { ok: false, error: "No saved findings fall in the chapters you chose. Run the experts on those chapters first." };
    }
  }
  // Decided points leave the plan: accepted ones are being fixed, rejected and
  // deferred ones are the author's call (Constitution Section 9).
  const decided = await loadCurrentDecisions(manuscriptId);
  const open = gathered.findings.filter((f) => !decided.has(findingKey(f.expert_key, f.title, f.excerpt)));
  if (open.length === 0) {
    return { ok: false, error: "You have already decided on every finding on file. Run the experts again on your new draft for fresh findings." };
  }
  gathered.findings = open;

  const supabase = getSupabaseAdmin();
  const bible = await supabase
    .from("story_bibles")
    .select("id, title, overview")
    .eq(gathered.seriesId ? "series_id" : "standalone_manuscript_id", gathered.seriesId ?? manuscriptId)
    .maybeSingle();
  const b = bible.data as { id?: string; title?: string; overview?: string | null } | null;
  // The author's Resolved-Decisions Ledger in the story bible: settled calls the
  // EIC must not rank again as new defects (Constitution Section 9).
  let ledgerLines: string[] = [];
  if (b?.id) {
    const { data: ledger } = await supabase
      .from("story_bible_entries")
      .select("name, fields")
      .eq("bible_id", b.id)
      .eq("kind", "decision")
      .eq("status", "confirmed");
    ledgerLines = relevantDecisionLines(
      (ledger ?? []) as Array<{ name: string; fields: Record<string, unknown> }>,
      gathered.findings,
    );
  }

  const model = process.env.EIC_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";
  let raw = "";
  let resolvedModel = model;
  let costUsd: number | null = null;

  // Fact check: story and scene findings are checked against the whole
  // manuscript before ranking. A finding the page already answers is set aside
  // with the quote; the author can still overrule it. EIC_VERIFY=off skips it.
  const allFindings = gathered.findings;
  let toRank = allFindings;
  let verifiedSetAside: Array<{ ref: string; action: "set_aside"; reason: string }> = [];
  if (process.env.EIC_VERIFY?.trim().toLowerCase() !== "off" && draftText.trim()) {
    const checks = findingsToVerify(allFindings);
    if (checks.length) {
      const windows = manuscriptWindows(draftText);
      const known = new Set(checks.map((f) => f.ref));
      const verdicts: FindingVerification[] = [];
      try {
        const { default: Anthropic } = await import("@anthropic-ai/sdk");
        const client = new Anthropic();
        for (let i = 0; i < windows.length; i++) {
          const res = await client.messages
            .stream({
              model,
              max_tokens: 6_000,
              system: VERIFY_SYSTEM,
              messages: [
                {
                  role: "user",
                  content: buildVerifyUserPrompt({
                    title: gathered.title,
                    windowIndex: i,
                    windowCount: windows.length,
                    windowText: windows[i]!,
                    findings: checks,
                  }),
                },
              ],
            })
            .finalMessage();
          const text = res.content.map((x) => (x.type === "text" ? x.text : "")).join("");
          verdicts.push(...parseVerifyVerdicts(text, known, draftText));
          const c = estimateCallCostUsd(res.model || model, usageFromAnthropicMessage(res.usage));
          if (c != null) costUsd = (costUsd ?? 0) + c;
        }
        const applied = applyVerdicts(allFindings, mergeVerdicts(verdicts));
        toRank = applied.kept;
        verifiedSetAside = applied.setAside;
      } catch {
        // A failed check must not block the report; rank everything as before.
        toRank = allFindings;
        verifiedSetAside = [];
      }
    }
  }

  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const response = await new Anthropic().messages
      .stream({
        model,
        max_tokens: 12_000,
        system: EIC_REPORT_SYSTEM,
        messages: [
          {
            role: "user",
            content: buildEicReportUserPrompt({
              title: gathered.title,
              intentLabel: `${intent.label}. ${intent.hint}`,
              authorNote: scope
                ? `This plan covers only these chapters: ${describeScope(scope)}. Every finding below is on them or is a book-wide note. ${authorNote}`.trim()
                : authorNote,
              bibleSummary: b ? `${b.title}. ${(b.overview ?? "").slice(0, 1200)}` : null,
              findings: toRank,
              authorDecisions: [...settledLinesFromDecisions(decided.values()), ...ledgerLines],
            }),
          },
        ],
      })
      .finalMessage();
    raw = response.content.map((x) => (x.type === "text" ? x.text : "")).join("");
    resolvedModel = response.model || model;
    const eicCost = estimateCallCostUsd(resolvedModel, usageFromAnthropicMessage(response.usage));
    if (eicCost != null) costUsd = (costUsd ?? 0) + eicCost;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The Editor-in-Chief request failed." };
  }

  const report = parseEicReport(raw, toRank);
  if (!report) return { ok: false, error: "The Editor-in-Chief did not return a usable report. Try again." };
  report.scope = scope;
  report.set_aside = [...verifiedSetAside, ...report.set_aside];

  const { data, error } = await supabase
    .from("eic_reports")
    .insert({
      manuscript_id: manuscriptId,
      manuscript_version_id: gathered.currentVersionId,
      intent_key: intentKey,
      author_note: authorNote.trim() || null,
      findings: gathered.findings,
      report,
      model: resolvedModel,
      cost_usd: costUsd,
    })
    .select(COLS)
    .single();
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, report: data as SavedEicReport };
}

/** The saved report as a Word memo, returned as base64 for download. */
export async function downloadEicReportDocx(
  reportId: string,
): Promise<{ ok: true; base64: string; filename: string } | Fail> {
  await assertRowAccess("eic_reports", reportId);
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("eic_reports").select(`${COLS}, manuscript_id`).eq("id", reportId).maybeSingle();
  if (error || !data) return { ok: false, error: error ? friendly(error.message) : "Report not found." };
  const row = data as SavedEicReport & { manuscript_id: string };
  const meta = await getManuscriptMeta(row.manuscript_id);
  const title = meta?.title.replace(/_/g, " ") ?? "Manuscript";
  const md = eicReportMarkdown({
    title,
    intentLabel: AUTHOR_INTENTS.find((i) => i.key === row.intent_key)?.label ?? row.intent_key,
    date: row.created_at.slice(0, 10),
    report: row.report,
    findings: row.findings,
  });
  const doc = new Document({ sections: [{ children: markdownToParagraphs(md) }] });
  const buf = await Packer.toBuffer(doc);
  const safe = title.replace(/[^A-Za-z0-9 ._-]/g, "").trim() || "Manuscript";
  return { ok: true, base64: Buffer.from(buf).toString("base64"), filename: `${safe} Editor-in-Chief report.docx` };
}
