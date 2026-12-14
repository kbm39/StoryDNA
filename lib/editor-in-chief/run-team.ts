/**
 * Editor-in-Chief: turn the approved team plan into an ordered list of jobs.
 * Pure planning; the browser runner executes the jobs one at a time.
 *
 * Experts with a two-chapter limit per call (Line Editor, Humanizer, Military
 * Expert, Medical Expert, Librarian) and the Archivist (a whole novel runs past the hosting
 * time limit in one call) become one job per two chapters so they cover the whole
 * book. The others are one job each.
 */

import type { TeamPlanStep } from "./team-plan.ts";

export const BATCHED_EXPERTS = new Set(["line_editor", "humanizer", "military_expert", "librarian", "archivist", "medical_expert", "us_law_enforcement", "romance_expert"]);
export const BATCH_CAP_USD = 2;

export interface Chapter {
  index: number;
  title: string;
}

export interface TeamJob {
  id: string;
  expert_key: string;
  name: string;
  label: string;
  chapter_indices: number[];
}

export function chapterBatches(chapters: Chapter[], size = 2): Array<{ indices: number[]; label: string }> {
  const out: Array<{ indices: number[]; label: string }> = [];
  for (let i = 0; i < chapters.length; i += size) {
    const group = chapters.slice(i, i + size);
    out.push({
      indices: group.map((c) => c.index),
      label: group.length === 1 ? group[0]!.title : `${group[0]!.title} to ${group[group.length - 1]!.title}`,
    });
  }
  return out;
}

export function planTeamJobs(steps: TeamPlanStep[], chaptersByExpert: Record<string, Chapter[]>): TeamJob[] {
  const jobs: TeamJob[] = [];
  for (const step of steps) {
    if (!BATCHED_EXPERTS.has(step.expert_key)) {
      jobs.push({ id: step.expert_key, expert_key: step.expert_key, name: step.name, label: "Whole book", chapter_indices: [] });
      continue;
    }
    const chapters = chaptersByExpert[step.expert_key] ?? [];
    const batches = chapters.length ? chapterBatches(chapters) : [{ indices: [], label: "Whole book" }];
    batches.forEach((b, i) =>
      jobs.push({ id: `${step.expert_key}:${i}`, expert_key: step.expert_key, name: step.name, label: b.label, chapter_indices: b.indices }),
    );
  }
  return jobs;
}

/** Stop before a job that could push spending past the budget. */
export function canAffordJob(spentUsd: number, budgetUsd: number, jobCapUsd = BATCH_CAP_USD): boolean {
  return spentUsd + jobCapUsd <= budgetUsd + 1e-9;
}
