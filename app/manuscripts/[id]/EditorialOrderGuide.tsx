"use client";

export interface EditorialStepStatus {
  literaryAgentDone: boolean;
  developmentalEditorRuns: number;
  lineEditorRuns: number;
}

type StepKey = "literary_agent" | "developmental_editor" | "line_editor";

const STEPS: Array<{ key: StepKey; title: string; why: string }> = [
  {
    key: "literary_agent",
    title: "Literary Agent",
    why: "Reads the whole book as a buyer would and sorts every issue to the editor who owns it.",
  },
  {
    key: "developmental_editor",
    title: "Developmental Editor",
    why: "Fixes structure, pacing and arcs across the whole book before any sentence work.",
  },
  {
    key: "line_editor",
    title: "Line Editor (whole book)",
    why: "Polishes sentences last, so you are not polishing scenes that may be cut.",
  },
];

export function nextEditorialStep(status: EditorialStepStatus): StepKey | null {
  if (!status.literaryAgentDone) return "literary_agent";
  if (status.developmentalEditorRuns === 0) return "developmental_editor";
  if (status.lineEditorRuns === 0) return "line_editor";
  return null;
}

/**
 * Publishing-house order: Literary Agent, then Developmental Editor, then Line
 * Editor. Shows what is done and which editor is needed next.
 */
export default function EditorialOrderGuide({
  status,
  onOpenStep,
}: {
  status: EditorialStepStatus;
  onOpenStep: (key: StepKey) => void;
}) {
  const next = nextEditorialStep(status);
  const done: Record<StepKey, boolean> = {
    literary_agent: status.literaryAgentDone,
    developmental_editor: status.developmentalEditorRuns > 0,
    line_editor: status.lineEditorRuns > 0,
  };

  return (
    <section className="mb-4 rounded-lg border border-black/10 bg-paper p-3 dark:border-white/15 dark:bg-white/5">
      <h3 className="text-sm font-semibold">Editorial review, in order</h3>
      <p className="mt-0.5 text-xs text-black/55 dark:text-white/55">
        {next
          ? `Next step: ${STEPS.find((s) => s.key === next)!.title}.`
          : "All three editors have reviewed this manuscript. Rerun any step after a revision."}
      </p>
      <ol className="mt-3 grid gap-2 md:grid-cols-3">
        {STEPS.map((step, i) => {
          const isNext = step.key === next;
          return (
            <li
              key={step.key}
              className={`rounded-md border p-2.5 text-sm ${
                isNext
                  ? "border-accent bg-accent/10"
                  : "border-black/10 dark:border-white/10"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">
                  {i + 1}. {step.title}
                </p>
                <span className="text-[11px] text-black/55 dark:text-white/55">
                  {done[step.key] ? "Done" : isNext ? "Next" : "Waiting"}
                </span>
              </div>
              <p className="mt-1 text-xs text-black/60 dark:text-white/60">{step.why}</p>
              <button
                type="button"
                onClick={() => onOpenStep(step.key)}
                className={`mt-2 rounded px-2.5 py-1 text-xs font-semibold ${
                  isNext
                    ? "bg-accent text-white hover:bg-accent-hover"
                    : "border border-black/15 dark:border-white/20"
                }`}
              >
                {done[step.key] ? "Run again" : "Go to this step"}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
